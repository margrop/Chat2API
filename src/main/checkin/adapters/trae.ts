/**
 * ByteDance Trae CN Daily Auto Check-in Adapter
 * Protocol reference: CreditDaddy src/traeClient.js
 *   POST https://api.trae.cn/trae/api/v2/ug/checkin_credits/status
 *   POST https://api.trae.cn/trae/api/v2/ug/checkin_credits/claim
 */

import { createHash, randomBytes } from 'crypto'
import type { Account } from '../../store/types'
import {
  CheckinAdapter,
  CheckinAdapterContext,
  CheckinAdapterResult,
  decodeJwtPayload,
  fetchWithTimeout,
} from '../types'

const TRAE_API = 'https://api.trae.cn'
const STATUS_URL = `${TRAE_API}/trae/api/v2/ug/checkin_credits/status`
const CLAIM_URL = `${TRAE_API}/trae/api/v2/ug/checkin_credits/claim`
const TRAE_DEFAULT_DAILY_CREDITS = 100
const ALREADY_RE = /已经签到|已签到|already.*sign/i

function seededBytes(uid: string, salt: string, count: number): number[] {
  const out: number[] = []
  for (let counter = 0; out.length < count; counter++) {
    const digest = createHash('sha256').update(`${salt}:${uid}:${counter}`).digest()
    for (const b of digest) out.push(b)
  }
  return out.slice(0, count)
}

export function deriveTraeDevice(
  uid: string,
  storedDeviceId?: string,
  attempt: number = 0
): { deviceId: string; marketUserId: string; sessionId: string } {
  const m = seededBytes(uid, `market:${attempt}`, 16)
  m[6] = (m[6] & 0x0f) | 0x40
  m[8] = (m[8] & 0x3f) | 0x80
  const hexUuid = m.map((b) => b.toString(16).padStart(2, '0')).join('')
  const marketUserId = `${hexUuid.slice(0, 8)}-${hexUuid.slice(8, 12)}-${hexUuid.slice(12, 16)}-${hexUuid.slice(16, 20)}-${hexUuid.slice(20, 32)}`
  const sessionId = seededBytes(uid, 'sess', 32)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

  if (attempt === 0 && storedDeviceId && /^\d{8,}$/.test(storedDeviceId.trim())) {
    return {
      deviceId: storedDeviceId.trim(),
      marketUserId,
      sessionId,
    }
  }

  const deviceId = seededBytes(uid, `devid:${attempt}`, 15)
    .map((b) => String(48 + (b % 10)))
    .join('')

  return { deviceId, marketUserId, sessionId }
}

function buildTraeHeaders(jwt: string, dev: { deviceId: string; marketUserId: string; sessionId: string }): Record<string, string> {
  const auth = jwt.startsWith('Cloud-IDE-JWT ') ? jwt : `Cloud-IDE-JWT ${jwt.trim()}`
  return {
    accept: '*/*',
    'accept-language': 'zh-CN',
    authorization: auth,
    'content-type': 'application/json',
    'user-agent': 'VSCode 1.107.1 (TRAE SOLO CN)',
    'x-market-client-id': 'VSCode 1.107.1',
    'x-market-user-id': dev.marketUserId,
    'x-user-region': 'CN',
    'x-device-id': dev.deviceId,
    'x-lgw-req-sdk-type': '3',
    'package-type': 'stable_cn',
    'x-request-id': randomBytes(16).toString('hex'),
    'x-lscbd-aid': '787976',
    'x-lscbd-platform': process.platform === 'win32' ? 'windows' : process.platform,
    'app-version': '0.1.45',
    'x-tt-trace-id': `00-${randomBytes(8).toString('hex')}-01`,
    'vscode-sessionid': dev.sessionId,
  }
}

function findField(obj: any, key: string, depth: number = 0): any {
  if (!obj || typeof obj !== 'object' || depth > 2) return undefined
  if (key in obj) return obj[key]
  for (const child of [obj.data, obj.result, obj.Result]) {
    const v = findField(child, key, depth + 1)
    if (v !== undefined) return v
  }
  return undefined
}

async function postTrae(
  url: string,
  jwt: string,
  uid: string,
  storedDeviceId: string | undefined,
  attempt: number,
  ctx?: CheckinAdapterContext
): Promise<{ status: number; code: number | null; message: string; body: any; authError?: boolean }> {
  const dev = deriveTraeDevice(uid, storedDeviceId, attempt)
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: buildTraeHeaders(jwt, dev),
      body: '{}',
    },
    ctx
  )

  if (res.status === 401) {
    return { status: 401, code: 401, message: 'Trae JWT authentication failed (HTTP 401)', body: null, authError: true }
  }

  const parsed = (await res.json().catch(() => null)) as any
  if (!parsed || typeof parsed !== 'object') {
    return { status: res.status, code: null, message: `Invalid Trae response (HTTP ${res.status})`, body: null }
  }

  const code = Number(parsed.code)
  const message = String(parsed.message || '')
  if (code === 1001) {
    return { status: res.status, code, message: message || 'Trae JWT revoked (code 1001)', body: parsed, authError: true }
  }

  return { status: res.status, code: Number.isFinite(code) ? code : null, message, body: parsed }
}

export const traeCheckinAdapter: CheckinAdapter = {
  providerId: 'trae',
  refreshHourUtc8: 0,
  unit: 'credits',

  async checkin(account: Account, ctx?: CheckinAdapterContext): Promise<CheckinAdapterResult> {
    const creds = account.credentials || {}
    const jwt = (creds.token || '').trim()
    if (!jwt) {
      return { status: 'failed', error: 'Missing Trae Cloud-IDE-JWT token' }
    }

    const payload = decodeJwtPayload(jwt)
    const uid =
      (typeof (payload?.data as any)?.id === 'string' || typeof (payload?.data as any)?.id === 'number'
        ? String((payload?.data as any).id)
        : '') ||
      creds.uid ||
      account.id
    const storedDeviceId = creds.deviceId?.trim() || undefined

    const backoff = ctx?.retryDelaysMs ?? [0, 3000, 8000, 15000]

    const claimWithRetry = async (fallbackCredits: number): Promise<CheckinAdapterResult> => {
      let res = await postTrae(CLAIM_URL, jwt, uid, storedDeviceId, 0, ctx)
      for (let i = 1; i < backoff.length && res.code === 9074; i++) {
        const delayMs = backoff[i]
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs))
        }
        res = await postTrae(CLAIM_URL, jwt, uid, storedDeviceId, i, ctx)
      }

      if (res.authError) {
        return { status: 'failed', error: res.message }
      }
      if (res.code !== 0) {
        if (ALREADY_RE.test(res.message)) {
          return { status: 'already', claimedAmount: 0, unit: 'credits', message: res.message || 'Already checked in today' }
        }
        return {
          status: 'failed',
          error: `${res.message || `code ${res.code}`}${res.code ? ` (code ${res.code})` : ''}`,
        }
      }
      const claimed = Number(findField(res.body, 'credits')) || fallbackCredits
      return {
        status: 'checked-in',
        claimedAmount: claimed,
        unit: 'credits',
        message: `Checked in successfully (+${claimed} credits)`,
      }
    }

    try {
      const statusRes = await postTrae(STATUS_URL, jwt, uid, storedDeviceId, 0, ctx)
      if (statusRes.authError) {
        return { status: 'failed', error: statusRes.message }
      }
      if (statusRes.code !== 0) {
        if (ALREADY_RE.test(statusRes.message)) {
          return { status: 'already', claimedAmount: 0, unit: 'credits', message: statusRes.message || 'Already checked in today' }
        }
        if (statusRes.code === 9074) {
          return await claimWithRetry(TRAE_DEFAULT_DAILY_CREDITS)
        }
        return {
          status: 'failed',
          error: `${statusRes.message || `code ${statusRes.code}`}${statusRes.code ? ` (code ${statusRes.code})` : ''}`,
        }
      }

      const checkedIn = findField(statusRes.body, 'checked_in')
      if (checkedIn === true || checkedIn === 1) {
        return { status: 'already', claimedAmount: 0, unit: 'credits', message: 'Already checked in today' }
      }

      const expectedCredits =
        Number(findField(statusRes.body, 'credits') ?? findField(statusRes.body, 'extra_credits')) ||
        TRAE_DEFAULT_DAILY_CREDITS

      return await claimWithRetry(expectedCredits)
    } catch (err) {
      return {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      }
    }
  },
}
