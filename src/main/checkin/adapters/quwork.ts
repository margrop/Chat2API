/**
 * QuWork (QurWork) Daily Auto Check-in Adapter
 * Protocol reference: CreditDaddy src/quworkClient.js (quwork-auth MIT protocol)
 *   GET  https://llm.rrzu.com/api/user/daily-reward/status
 *   POST https://llm.rrzu.com/api/user/daily-reward/claim
 *   GET  https://llm.rrzu.com/api/user/refresh
 */

import type { Account } from '../../store/types'
import {
  CheckinAdapter,
  CheckinAdapterContext,
  CheckinAdapterResult,
  fetchWithTimeout,
} from '../types'

const QUWORK_AUTH_API = 'https://llm.rrzu.com'
const QUWORK_HEADERS = {
  Accept: 'application/json',
  'X-QurWork-Env': 'prod',
  'X-QurWork-Version': '1.7.5',
}

interface QuworkApiResponse {
  auth: boolean
  ok: boolean
  status: number
  code: string
  message: string
  data: any
}

async function quworkRequest(
  path: string,
  options: {
    method?: 'GET' | 'POST'
    accessToken: string
    json?: Record<string, unknown>
  },
  ctx?: CheckinAdapterContext
): Promise<QuworkApiResponse> {
  const headers: Record<string, string> = {
    ...QUWORK_HEADERS,
    Authorization: `Bearer ${options.accessToken}`,
  }
  let body: string | undefined
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.json)
  }

  const res = await fetchWithTimeout(
    `${QUWORK_AUTH_API}${path}`,
    {
      method: options.method ?? 'GET',
      headers,
      body,
    },
    ctx
  )

  const text = await res.text().catch(() => '')
  let payload: any = {}
  try {
    payload = text ? JSON.parse(text) : {}
  } catch {
    payload = {}
  }

  if (res.status === 405) {
    return {
      auth: true,
      ok: false,
      status: 405,
      code: 'waf_blocked',
      message: 'QuWork WAF blocked request (HTTP 405: CN mainland IP required)',
      data: null,
    }
  }
  if (res.status === 401 || res.status === 403) {
    return {
      auth: false,
      ok: false,
      status: res.status,
      code: String(payload?.code || ''),
      message: String(payload?.message || 'QuWork session expired'),
      data: null,
    }
  }
  if (payload && typeof payload === 'object' && 'success' in payload && !payload.success) {
    const code = String(payload?.data?.error_code || payload?.error_code || payload?.code || '')
    return {
      auth: true,
      ok: false,
      status: res.status,
      code,
      message: String(payload?.message || code || 'QuWork API returned failure'),
      data: payload?.data ?? null,
    }
  }
  if (!res.ok) {
    return {
      auth: true,
      ok: false,
      status: res.status,
      code: `HTTP ${res.status}`,
      message: `QuWork HTTP ${res.status}`,
      data: null,
    }
  }

  const data = payload && typeof payload === 'object' && 'data' in payload ? payload.data ?? {} : payload
  return {
    auth: true,
    ok: true,
    status: res.status,
    code: String(payload?.code || ''),
    message: String(payload?.message || ''),
    data,
  }
}

export const quworkCheckinAdapter: CheckinAdapter = {
  providerId: 'quwork',
  refreshHourUtc8: 0,
  unit: 'points',

  async checkin(account: Account, ctx?: CheckinAdapterContext): Promise<CheckinAdapterResult> {
    const creds = account.credentials || {}
    let accessToken = (creds.accessToken || '').trim()
    if (!accessToken) {
      return {
        status: 'no-activity',
        claimedAmount: 0,
        unit: 'points',
        message: 'Configure QuWork Account Access Token to enable daily check-in',
      }
    }

    let updatedCredentials: Record<string, string> | undefined
    let refreshed = false

    const tryRefresh = async (): Promise<boolean> => {
      if (refreshed) return false
      refreshed = true
      const r = await quworkRequest('/api/user/refresh', { accessToken }, ctx)
      const next = String(r.data?.token || '').trim()
      if (!r.ok || !next) return false
      accessToken = next
      updatedCredentials = { accessToken: next }
      await ctx?.onCredentialsUpdated?.(updatedCredentials)
      return true
    }

    try {
      // 1. Gate with status check first (never blind-fire claim)
      let st = await quworkRequest('/api/user/daily-reward/status', { accessToken }, ctx)
      if (!st.auth && (await tryRefresh())) {
        st = await quworkRequest('/api/user/daily-reward/status', { accessToken }, ctx)
      }
      if (!st.auth) {
        return { status: 'failed', error: st.message || 'QuWork authentication failed' }
      }
      if (!st.ok) {
        return { status: 'failed', error: st.message || `QuWork status failed (${st.code})` }
      }

      const s = st.data || {}
      if (s.wechat_required && s.can_claim) {
        return {
          status: 'limited',
          claimedAmount: 0,
          unit: 'points',
          message: 'WeChat binding required in QuWork client before daily check-in',
          updatedCredentials,
        }
      }
      if (s.claimed === true || s.can_claim === false) {
        return {
          status: 'already',
          claimedAmount: 0,
          unit: 'points',
          message: 'Already checked in today',
          updatedCredentials,
        }
      }

      // 2. Claim daily reward
      let cl = await quworkRequest(
        '/api/user/daily-reward/claim',
        { method: 'POST', accessToken, json: {} },
        ctx
      )
      if (!cl.auth && (await tryRefresh())) {
        cl = await quworkRequest(
          '/api/user/daily-reward/claim',
          { method: 'POST', accessToken, json: {} },
          ctx
        )
      }
      if (!cl.auth) {
        return { status: 'failed', error: cl.message || 'QuWork authentication failed', updatedCredentials }
      }
      if (!cl.ok) {
        if (
          /already|claimed|signed|received/i.test(cl.code) ||
          /已领|已签到|已领取/.test(cl.message)
        ) {
          return {
            status: 'already',
            claimedAmount: 0,
            unit: 'points',
            message: 'Already checked in today',
            updatedCredentials,
          }
        }
        return {
          status: 'failed',
          error: cl.message || `QuWork claim failed (${cl.code})`,
          updatedCredentials,
        }
      }

      const after = cl.data || {}
      const points = Number(after.points ?? after.reward_points ?? after.amount ?? 0) || 0
      return {
        status: 'checked-in',
        claimedAmount: points,
        unit: 'points',
        message: points > 0 ? `Checked in successfully (+${points} points)` : 'Checked in successfully',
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
