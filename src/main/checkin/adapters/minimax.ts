/**
 * MiniMax Daily Auto Check-in Adapter
 * Protocol reference: CreditDaddy src/minimaxClient.js
 *   GET  {agent}/minimax-cloud/api/v1/signin/status
 *   POST {agent}/minimax-cloud/api/v1/signin/claim
 */

import { createHash } from 'crypto'
import type { Account } from '../../store/types'
import {
  CheckinAdapter,
  CheckinAdapterContext,
  CheckinAdapterResult,
  decodeJwtPayload,
  fetchWithTimeout,
} from '../types'

const MINIMAX_SIGN_SECRET = 'I*7Cf%WZ#S&%1RlZJ&C2'

// MiniMax silently returns a synthetic fake-success response for /signin/claim
// when User-Agent is not a full desktop Electron/browser string.
export const MINIMAX_DESKTOP_USER_AGENT =
  'MiniMaxAgent Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) MiniMax/3.1.27 Chrome/148.0.7778.280 Safari/537.36'
export const MINIMAX_DESKTOP_CHANNEL = 'desktop'

const MINIMAX_ORIGINS = {
  cn: 'https://agent.minimax.cn',
  global: 'https://agent.minimax.io',
} as const

function md5Hex(input: string): string {
  return createHash('md5').update(input).digest('hex')
}

export function parseMiniMaxTokenCredential(credentials: Record<string, string>): {
  accessToken: string
  userId: string
  flavor: 'cn' | 'global'
} {
  const raw = (credentials.token || credentials.accessToken || '').trim()
  let accessToken = raw
  let userId = (credentials.realUserID || credentials.userId || '').trim()

  if (raw.includes('+')) {
    const idx = raw.indexOf('+')
    const left = raw.slice(0, idx).trim()
    const right = raw.slice(idx + 1).trim()
    if (right) {
      if (!userId && left) userId = left
      accessToken = right
    }
  } else if (raw.includes('_') && !raw.startsWith('eyJ')) {
    const idx = raw.indexOf('_')
    const left = raw.slice(0, idx).trim()
    const right = raw.slice(idx + 1).trim()
    if (right.startsWith('eyJ')) {
      if (!userId && left) userId = left
      accessToken = right
    }
  }

  if (!userId && accessToken) {
    const payload = decodeJwtPayload(accessToken)
    const candidate = payload?.user_id ?? payload?.sub ?? payload?.uid
    if (typeof candidate === 'string' || typeof candidate === 'number') {
      userId = String(candidate)
    }
  }

  const flavor: 'cn' | 'global' =
    (credentials.region || credentials.flavor || '').toLowerCase() === 'global' ||
    (credentials.region || credentials.flavor || '').toLowerCase() === 'intl'
      ? 'global'
      : 'cn'

  return { accessToken, userId: userId || '0', flavor }
}

export function buildSignedMiniMaxRequest(
  flavor: 'cn' | 'global',
  path: string,
  options: {
    accessToken: string
    userId: string
    body?: Record<string, unknown>
    nowMs?: number
  }
): { url: string; headers: Record<string, string>; body?: string } {
  const now = options.nowMs ?? Date.now()
  const lang = flavor === 'global' ? 'en' : 'zh'
  const url = new URL(path, MINIMAX_ORIGINS[flavor])
  url.search = new URLSearchParams({
    device_platform: 'mcode',
    biz_id: '3',
    app_id: '3001',
    version_code: '22201',
    unix: String(now),
    timezone_offset: String(new Date(now).getTimezoneOffset() * -60),
    sys_language: lang,
    lang,
    device_id: '0',
    os_name: process.platform,
    browser_name: 'mcode',
    user_id: options.userId || '0',
    client: 'mcode',
  }).toString()

  const at = url.pathname + url.search
  const ts = Math.floor(now / 1000)
  const json = options.body === undefined ? undefined : JSON.stringify(options.body)
  const yy =
    json === undefined
      ? md5Hex(`${encodeURIComponent(at)}_{}${md5Hex(String(now))}ooui`)
      : md5Hex(`${encodeURIComponent(at)}_${json}${md5Hex(String(now))}ooui`)
  const xSignature =
    json === undefined
      ? md5Hex(`${ts}${MINIMAX_SIGN_SECRET}`)
      : md5Hex(`${ts}${MINIMAX_SIGN_SECRET}${json}`)

  return {
    url: url.toString(),
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': MINIMAX_DESKTOP_USER_AGENT,
      'x-mavis-desktop-channel': MINIMAX_DESKTOP_CHANNEL,
      Authorization: `Bearer ${options.accessToken}`,
      yy,
      'x-timestamp': String(ts),
      'x-signature': xSignature,
    },
    body: json,
  }
}

type MiniMaxStatusResult =
  | { ok: true; today: any | undefined }
  | { ok: false; error: string }

async function fetchMiniMaxCheckinStatus(
  flavor: 'cn' | 'global',
  accessToken: string,
  userId: string,
  nowMs: number,
  ctx?: CheckinAdapterContext
): Promise<MiniMaxStatusResult> {
  const statusReq = buildSignedMiniMaxRequest(flavor, '/minimax-cloud/api/v1/signin/status', {
    accessToken,
    userId,
    nowMs,
  })
  const statusRes = await fetchWithTimeout(
    statusReq.url,
    { method: 'GET', headers: statusReq.headers },
    ctx
  )

  if (statusRes.status === 401 || statusRes.status === 403) {
    return { ok: false, error: `MiniMax authentication failed (HTTP ${statusRes.status})` }
  }
  if (!statusRes.ok) {
    return { ok: false, error: `MiniMax status check failed: HTTP ${statusRes.status}` }
  }

  const statusData = (await statusRes.json().catch(() => null)) as any
  if (!statusData || statusData.base_resp?.status_code !== 0) {
    return {
      ok: false,
      error: `MiniMax status error: ${statusData?.base_resp?.status_msg || 'unknown error'}`,
    }
  }

  const days: any[] = Array.isArray(statusData.data?.days) ? statusData.data.days : []
  const today = days.find((d) => d?.is_today)
  return { ok: true, today }
}

export const minimaxCheckinAdapter: CheckinAdapter = {
  providerId: 'minimax',
  refreshHourUtc8: 0,
  unit: 'credits',

  async checkin(account: Account, ctx?: CheckinAdapterContext): Promise<CheckinAdapterResult> {
    const { accessToken, userId, flavor } = parseMiniMaxTokenCredential(account.credentials || {})
    if (!accessToken) {
      return {
        status: 'failed',
        error: 'Missing MiniMax access token',
      }
    }

    const nowMs = ctx?.now ? ctx.now() : Date.now()
    try {
      // 1. Query check-in status first (never blind-fire claim)
      const initialStatus = await fetchMiniMaxCheckinStatus(flavor, accessToken, userId, nowMs, ctx)
      if (!initialStatus.ok) {
        return { status: 'failed', error: initialStatus.error }
      }

      const today = initialStatus.today

      // status: 3 = already claimed, 1/2 = claimable/pending
      if (today && today.status === 3) {
        const pts = (Number(today.points) || 0) + (Number(today.bonus_points) || 0)
        return {
          status: 'already',
          claimedAmount: 0,
          unit: 'credits',
          streakDays: Number(today.day_no) || 0,
          message: `Already checked in today (Day ${today.day_no || 1}, +${pts} credits)`,
        }
      }

      // 2. Claim today's check-in reward
      const claimReq = buildSignedMiniMaxRequest(flavor, '/minimax-cloud/api/v1/signin/claim', {
        accessToken,
        userId,
        body: {},
        nowMs: ctx?.now ? ctx.now() : Date.now(),
      })
      const claimRes = await fetchWithTimeout(
        claimReq.url,
        { method: 'POST', headers: claimReq.headers, body: claimReq.body },
        ctx
      )

      if (claimRes.status === 401 || claimRes.status === 403) {
        return { status: 'failed', error: `MiniMax authentication failed (HTTP ${claimRes.status})` }
      }
      if (!claimRes.ok) {
        return { status: 'failed', error: `MiniMax claim failed: HTTP ${claimRes.status}` }
      }

      const claimData = (await claimRes.json().catch(() => null)) as any
      if (!claimData || claimData.base_resp?.status_code !== 0) {
        return {
          status: 'failed',
          error: `MiniMax claim error: ${claimData?.base_resp?.status_msg || 'unknown error'}`,
        }
      }

      const cdata = claimData.data || {}
      // claim_result: 1 = claimed now, 2 = already claimed today
      if (cdata.claim_result !== 1 && cdata.claim_result !== 2) {
        return {
          status: 'failed',
          error: `MiniMax claim rejected (claim_result=${String(cdata.claim_result ?? 'unknown')})`,
        }
      }

      // 3. Re-verify server status to guard against silent synthetic fake-success responses
      const verifiedStatus = await fetchMiniMaxCheckinStatus(
        flavor,
        accessToken,
        userId,
        ctx?.now ? ctx.now() : Date.now(),
        ctx
      )
      if (!verifiedStatus.ok) {
        return {
          status: 'failed',
          error: `MiniMax check-in verification failed: ${verifiedStatus.error}`,
        }
      }
      if (!verifiedStatus.today || verifiedStatus.today.status !== 3) {
        return {
          status: 'failed',
          error: 'MiniMax check-in was not confirmed by server status',
        }
      }

      const pts =
        Number(cdata.points) ||
        (today ? (Number(today.points) || 0) + (Number(today.bonus_points) || 0) : 0)
      const streakDays = Number(cdata.day_no || verifiedStatus.today?.day_no || today?.day_no) || 1

      if (cdata.claim_result === 2) {
        return {
          status: 'already',
          claimedAmount: 0,
          unit: 'credits',
          streakDays,
          message: `Already claimed today (+${pts} credits)`,
        }
      }

      return {
        status: 'checked-in',
        claimedAmount: pts,
        unit: 'credits',
        streakDays,
        message: `Checked in Day ${streakDays} (+${pts} credits)`,
      }
    } catch (err) {
      return {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      }
    }
  },
}
