/**
 * Daily Quota / Balance Refresh Check-in Adapters (ModelScope & LongCat)
 * Protocol references:
 *   - CreditDaddy src/modelscopeClient.js:
 *       GET https://modelscope.cn/api/v1/users/login/info
 *       GET https://modelscope.cn/openapi/v1/magicubes/balance
 *   - CreditDaddy src/longcatClient.js:
 *       POST https://longcat.chat/api/pay/quota/metering/token-packs/summary
 */

import type { Account } from '../../store/types'
import {
  CheckinAdapter,
  CheckinAdapterContext,
  CheckinAdapterResult,
  fetchWithTimeout,
} from '../types'

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export const modelscopeCheckinAdapter: CheckinAdapter = {
  providerId: 'modelscope',
  refreshHourUtc8: 0,
  unit: 'Magicubes',

  async checkin(account: Account, ctx?: CheckinAdapterContext): Promise<CheckinAdapterResult> {
    const cookie = (account.credentials?.cookie || '').trim()
    if (!cookie) {
      return {
        status: 'no-activity',
        claimedAmount: 0,
        unit: 'Magicubes',
        message: 'Configure ModelScope web session cookie to refresh daily Magicubes balance',
      }
    }

    const headers = {
      Cookie: cookie,
      Accept: 'application/json',
      Referer: 'https://modelscope.cn/my/overview',
      'User-Agent': BROWSER_UA,
    }

    try {
      // Touch login info to trigger ModelScope's automatic daily Magicubes grant on session access
      await fetchWithTimeout('https://modelscope.cn/api/v1/users/login/info', { method: 'GET', headers }, ctx).catch(
        () => null
      )

      const res = await fetchWithTimeout(
        'https://modelscope.cn/openapi/v1/magicubes/balance',
        { method: 'GET', headers },
        ctx
      )
      if (res.status === 401 || res.status === 403) {
        return { status: 'failed', error: `ModelScope cookie expired (HTTP ${res.status})` }
      }
      if (!res.ok) {
        return { status: 'failed', error: `ModelScope Magicubes query failed (HTTP ${res.status})` }
      }

      const json = (await res.json().catch(() => null)) as any
      if (json && json.Success === false) {
        return { status: 'failed', error: String(json.Message || 'ModelScope session invalid') }
      }

      const d = json?.Data ?? json?.data ?? json ?? {}
      const balance = Number(d.Balance ?? d.balance ?? d.Total ?? d.total ?? d.Remaining ?? 0) || 0

      return {
        status: 'checked-in',
        claimedAmount: 0,
        balance,
        unit: 'Magicubes',
        message: `Daily session refreshed (Magicubes balance: ${balance})`,
      }
    } catch (err) {
      return {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      }
    }
  },
}

export const longcatCheckinAdapter: CheckinAdapter = {
  providerId: 'longcat',
  refreshHourUtc8: 0,
  unit: 'tokens',

  async checkin(account: Account, ctx?: CheckinAdapterContext): Promise<CheckinAdapterResult> {
    const cookie = (account.credentials?.cookie || '').trim()
    if (!cookie) {
      return {
        status: 'no-activity',
        claimedAmount: 0,
        unit: 'tokens',
        message: 'Configure LongCat web session cookie to check daily free token pack quota',
      }
    }

    try {
      const res = await fetchWithTimeout(
        'https://longcat.chat/api/pay/quota/metering/token-packs/summary',
        {
          method: 'POST',
          headers: {
            Cookie: cookie,
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Origin: 'https://longcat.chat',
            Referer: 'https://longcat.chat/platform/usage',
            'User-Agent': BROWSER_UA,
          },
          body: '{}',
        },
        ctx
      )

      if (res.status === 401 || res.status === 403) {
        return { status: 'failed', error: `LongCat cookie expired (HTTP ${res.status})` }
      }
      if (!res.ok) {
        return { status: 'failed', error: `LongCat quota query failed (HTTP ${res.status})` }
      }

      const json = (await res.json().catch(() => null)) as any
      if (json && typeof json.code === 'number' && json.code !== 0) {
        return { status: 'failed', error: String(json.msg || json.message || `LongCat code ${json.code}`) }
      }

      const d = json?.data ?? json ?? {}
      const remaining =
        Number(d.remainingTokens ?? d.remaining ?? d.totalRemaining ?? d.available ?? 0) || 0

      return {
        status: 'checked-in',
        claimedAmount: 0,
        balance: remaining,
        unit: 'tokens',
        message: `Daily quota verified (remaining: ${remaining})`,
      }
    } catch (err) {
      return {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      }
    }
  },
}
