/**
 * WorkBuddy (Tencent CodeBuddy) Daily Auto Check-in Adapter
 * Protocol reference: CreditDaddy src/workbuddyClient.js
 *   POST https://{host}/v2/billing/meter/checkin-activity-status
 *   POST https://{host}/v2/billing/meter/daily-checkin
 *   POST https://{host}/v2/plugin/auth/token/refresh
 */

import type { Account } from '../../store/types'
import {
  CheckinAdapter,
  CheckinAdapterContext,
  CheckinAdapterResult,
  decodeJwtPayload,
  fetchWithTimeout,
} from '../types'

const USER_AGENT = 'CLI/2.108.1 CodeBuddy/2.108.1'
const DEFAULT_CN_HOST = 'www.codebuddy.cn'
const EXPIRY_SKEW_MS = 5 * 60 * 1000
const ALREADY_RE = /已签到|签到过|重复签到|already|repeat/i

function inspectWorkbuddyJwt(token: string): {
  host: string | null
  uid: string | null
  expiresAtMs: number | null
} {
  const payload = decodeJwtPayload(token) || {}
  let host: string | null = null
  if (typeof payload.iss === 'string') {
    try {
      host = new URL(payload.iss).host
    } catch {
      host = null
    }
  }
  const uid = typeof payload.sub === 'string' ? payload.sub : null
  const expiresAtMs = typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp * 1000 : null
  return { host, uid, expiresAtMs }
}

function resolveWorkbuddyHost(credentials: Record<string, string>, jwtHost: string | null): string {
  const explicit = (credentials.domain || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  if (explicit) return explicit
  if (jwtHost && jwtHost !== 'copilot.tencent.com') return jwtHost
  return DEFAULT_CN_HOST
}

function buildWorkbuddyHeaders(host: string, token: string, uid: string | null, enterpriseId?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    'X-User-Id': uid || '',
    'X-Domain': host,
    'X-Product': 'SaaS',
    'User-Agent': USER_AGENT,
  }
  if (enterpriseId) {
    headers['X-Enterprise-Id'] = enterpriseId
    headers['X-Tenant-Id'] = enterpriseId
  }
  return headers
}

async function refreshWorkbuddyJwt(
  host: string,
  refreshToken: string,
  enterpriseId: string | undefined,
  ctx?: CheckinAdapterContext
): Promise<{ token: string; refreshToken: string } | null> {
  const hosts = [host]
  if (host.endsWith('.cn') && !hosts.includes('copilot.tencent.com')) {
    hosts.push('copilot.tencent.com')
  }

  for (const h of hosts) {
    try {
      const res = await fetchWithTimeout(
        `https://${h}/v2/plugin/auth/token/refresh`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': USER_AGENT,
            'X-Requested-With': 'XMLHttpRequest',
            'X-Domain': h === 'copilot.tencent.com' ? 'copilot.tencent.com' : host,
            'X-Refresh-Token': refreshToken,
            'X-Auth-Refresh-Source': 'plugin',
            'X-Product': 'SaaS',
            ...(enterpriseId ? { 'X-Enterprise-Id': enterpriseId } : {}),
          },
          body: '{}',
        },
        ctx
      )
      const json = (await res.json().catch(() => null)) as any
      if (res.ok && json?.code === 0 && json?.data?.accessToken) {
        return {
          token: String(json.data.accessToken),
          refreshToken: String(json.data.refreshToken || refreshToken),
        }
      }
    } catch {
      // Try next host
    }
  }
  return null
}

async function postWorkbuddy(
  host: string,
  path: string,
  token: string,
  uid: string | null,
  enterpriseId: string | undefined,
  ctx?: CheckinAdapterContext
): Promise<{ status: number; body: any; text: string }> {
  const res = await fetchWithTimeout(
    `https://${host}${path}`,
    {
      method: 'POST',
      headers: buildWorkbuddyHeaders(host, token, uid, enterpriseId),
      body: '{}',
    },
    ctx
  )
  const text = await res.text().catch(() => '')
  let body: any = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }
  return { status: res.status, body, text }
}

export const workbuddyCheckinAdapter: CheckinAdapter = {
  providerId: 'workbuddy',
  refreshHourUtc8: 0,
  unit: 'credits',

  async checkin(account: Account, ctx?: CheckinAdapterContext): Promise<CheckinAdapterResult> {
    const creds = account.credentials || {}
    let token = (creds.token || '').replace(/^Bearer\s+/i, '').trim()
    let refreshToken = (creds.refreshToken || '').trim()
    const enterpriseId = (creds.enterpriseId || '').trim() || undefined

    if (!token) {
      return { status: 'failed', error: 'Missing WorkBuddy JWT token' }
    }

    const nowMs = ctx?.now ? ctx.now() : Date.now()
    let jwtInfo = inspectWorkbuddyJwt(token)
    const host = resolveWorkbuddyHost(creds, jwtInfo.host)
    let updatedCredentials: Record<string, string> | undefined
    let refreshed = false

    const tryRefresh = async (): Promise<boolean> => {
      if (refreshed || !refreshToken) return false
      refreshed = true
      const next = await refreshWorkbuddyJwt(host, refreshToken, enterpriseId, ctx)
      if (!next) return false
      token = next.token
      refreshToken = next.refreshToken
      jwtInfo = inspectWorkbuddyJwt(token)
      updatedCredentials = { token, refreshToken }
      await ctx?.onCredentialsUpdated?.(updatedCredentials)
      return true
    }

    try {
      if (jwtInfo.expiresAtMs && jwtInfo.expiresAtMs - EXPIRY_SKEW_MS <= nowMs) {
        await tryRefresh()
      }

      // 1. Check status first
      let st = await postWorkbuddy(
        host,
        '/v2/billing/meter/checkin-activity-status',
        token,
        jwtInfo.uid,
        enterpriseId,
        ctx
      )
      if (st.status === 401 && (await tryRefresh())) {
        st = await postWorkbuddy(
          host,
          '/v2/billing/meter/checkin-activity-status',
          token,
          jwtInfo.uid,
          enterpriseId,
          ctx
        )
      }

      if (st.status === 401) {
        return { status: 'failed', error: 'WorkBuddy authentication failed (HTTP 401)' }
      }

      const sd = st.status === 200 && st.body?.code === 0 ? st.body.data || {} : null
      const streakDays = sd ? Number(sd.streak_days) || 0 : undefined
      if (sd && (sd.today_checked_in === true || sd.checked_in === true)) {
        return {
          status: 'already',
          claimedAmount: 0,
          unit: 'credits',
          streakDays,
          message: `Already checked in today (Streak: ${streakDays ?? 0} days)`,
          updatedCredentials,
        }
      }

      // 2. Claim daily check-in
      let res = await postWorkbuddy(
        host,
        '/v2/billing/meter/daily-checkin',
        token,
        jwtInfo.uid,
        enterpriseId,
        ctx
      )
      if (res.status === 401 && (await tryRefresh())) {
        res = await postWorkbuddy(
          host,
          '/v2/billing/meter/daily-checkin',
          token,
          jwtInfo.uid,
          enterpriseId,
          ctx
        )
      }

      const code = res.body?.code ?? res.body?.error_code
      const msg = String(res.body?.msg ?? res.body?.message ?? '')

      if (res.status >= 200 && res.status < 300 && (code === 0 || code === undefined)) {
        const d = res.body?.data || {}
        const amount =
          Number(d.credit ?? d.today_credit ?? d.daily_credit ?? sd?.today_credit ?? sd?.daily_credit ?? 0) || 0
        const nextStreak = (streakDays ?? 0) + 1
        return {
          status: 'checked-in',
          claimedAmount: amount,
          unit: 'credits',
          streakDays: nextStreak,
          message: `Checked in successfully (Streak: ${nextStreak} days, +${amount} credits)`,
          updatedCredentials,
        }
      }

      if (
        (res.status === 400 || (res.status === 200 && code !== 0)) &&
        (String(code) === '10001' || ALREADY_RE.test(msg))
      ) {
        return {
          status: 'already',
          claimedAmount: 0,
          unit: 'credits',
          streakDays,
          message: 'Already checked in today',
          updatedCredentials,
        }
      }

      if (res.status === 404) {
        return {
          status: 'no-activity',
          claimedAmount: 0,
          unit: 'credits',
          message: `${host} has no active check-in campaign (HTTP 404)`,
          updatedCredentials,
        }
      }

      return {
        status: 'failed',
        error: `WorkBuddy check-in failed: HTTP ${res.status} ${msg || res.text.slice(0, 120)}`.trim(),
        updatedCredentials,
      }
    } catch (err) {
      return {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
        updatedCredentials,
      }
    }
  },
}
