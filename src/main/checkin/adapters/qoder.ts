/**
 * Qoder (CN / Intl) Daily Auto Check-in Adapter
 * Protocol reference: CreditDaddy src/qoderClient.js
 *   POST {base}/api/v1/jobToken/exchange           (PAT pt-... -> short-lived jt-...)
 *   GET  {base}/sash/api/v1/me/campaigns?clientType=10
 *   POST {base}/sash/api/v1/me/campaigns/{id}/claim
 * Business day reset: 10:00 UTC+8
 */

import type { Account } from '../../store/types'
import {
  CheckinAdapter,
  CheckinAdapterContext,
  CheckinAdapterResult,
  fetchWithTimeout,
} from '../types'

const QODER_CN_BASE = 'https://openapi.qoder.com.cn'
const QODER_INTL_BASE = 'https://openapi.qoder.sh'

function buildQoderHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'Cosy-ClientType': '10',
    'Cosy-Version': '0.3.3',
    'Cosy-MachineOS':
      process.platform === 'win32'
        ? 'windows'
        : process.platform === 'darwin'
          ? 'macos'
          : 'linux',
    'User-Agent': 'Qoder',
    Accept: 'application/json',
  }
}

async function exchangePatToJobToken(
  base: string,
  pat: string,
  ctx?: CheckinAdapterContext
): Promise<string> {
  const res = await fetchWithTimeout(
    `${base}/api/v1/jobToken/exchange`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'qodercli/1.0.0',
        'Cosy-Version': '1.0.0',
        'Cosy-ClientType': '5',
      },
      body: JSON.stringify({ personal_token: pat }),
    },
    ctx
  )
  if (!res.ok) {
    throw new Error(`Qoder PAT exchange failed: HTTP ${res.status}`)
  }
  const data = (await res.json().catch(() => null)) as any
  if (!data?.token) {
    throw new Error('Qoder PAT exchange returned no job token')
  }
  return String(data.token)
}

export const qoderCheckinAdapter: CheckinAdapter = {
  providerId: 'qoder',
  refreshHourUtc8: 10,
  unit: 'credits',

  async checkin(account: Account, ctx?: CheckinAdapterContext): Promise<CheckinAdapterResult> {
    const creds = account.credentials || {}
    const rawToken = (creds.token || '').trim()
    if (!rawToken) {
      return { status: 'failed', error: 'Missing Qoder PAT or job token' }
    }

    const region = (creds.region || 'cn').trim().toLowerCase()
    const base = region === 'intl' || region === 'global' ? QODER_INTL_BASE : QODER_CN_BASE

    try {
      const token = rawToken.startsWith('pt-')
        ? await exchangePatToJobToken(base, rawToken, ctx)
        : rawToken
      const headers = buildQoderHeaders(token)

      const listRes = await fetchWithTimeout(
        `${base}/sash/api/v1/me/campaigns?clientType=10`,
        { method: 'GET', headers },
        ctx
      )

      if (listRes.status === 401 || listRes.status === 403) {
        return { status: 'failed', error: `Qoder authentication failed (HTTP ${listRes.status})` }
      }
      if (!listRes.ok) {
        return { status: 'failed', error: `Qoder campaigns query failed: HTTP ${listRes.status}` }
      }

      const payload = (await listRes.json().catch(() => null)) as any
      const campaigns: any[] = Array.isArray(payload?.campaigns) ? payload.campaigns : []
      const benefitCampaigns = campaigns.filter((c) => c?.actionType === 'CLAIM_BENEFIT')
      const claimable = benefitCampaigns.filter((c) => c?.claimStatus === 'CLAIMABLE')

      if (claimable.length === 0) {
        if (benefitCampaigns.length === 0) {
          return {
            status: 'no-activity',
            claimedAmount: 0,
            unit: 'credits',
            message: 'No active Qoder benefit campaigns available',
          }
        }
        return {
          status: 'already',
          claimedAmount: 0,
          unit: 'credits',
          message: 'Already claimed today',
        }
      }

      let totalClaimed = 0
      const errors: string[] = []
      for (const campaign of claimable) {
        const claimRes = await fetchWithTimeout(
          `${base}/sash/api/v1/me/campaigns/${encodeURIComponent(String(campaign.campaignId))}/claim`,
          { method: 'POST', headers },
          ctx
        )
        if (claimRes.ok) {
          const rj = (await claimRes.json().catch(() => ({}))) as any
          const amount = Number(rj?.benefit?.amount ?? campaign?.benefit?.amount ?? 0) || 0
          totalClaimed += amount
        } else {
          errors.push(`campaign ${campaign.campaignId}: HTTP ${claimRes.status}`)
        }
      }

      if (errors.length > 0 && totalClaimed === 0) {
        return {
          status: 'failed',
          error: `Qoder claim failed: ${errors.join('; ')}`,
        }
      }

      return {
        status: 'checked-in',
        claimedAmount: totalClaimed,
        unit: 'credits',
        message: `Claimed ${claimable.length - errors.length} campaign(s) (+${totalClaimed} credits)`,
      }
    } catch (err) {
      return {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      }
    }
  },
}
