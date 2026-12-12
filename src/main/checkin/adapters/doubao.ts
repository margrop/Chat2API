/**
 * Doubao (豆包) Daily Auto Check-in Adapter
 * Protocol reference: CreditDaddy src/doubaoClient.js
 *   POST https://www.doubao.com/alice/ug/campaign/v3/detail/
 *   POST https://www.doubao.com/alice/ug/campaign/landing/checkin
 */

import { createHash } from 'crypto'
import type { Account } from '../../store/types'
import {
  CheckinAdapter,
  CheckinAdapterContext,
  CheckinAdapterResult,
  fetchWithTimeout,
} from '../types'

const DETAIL_URL = 'https://www.doubao.com/alice/ug/campaign/v3/detail/'
const CHECKIN_URL = 'https://www.doubao.com/alice/ug/campaign/landing/checkin'
const CAMPAIGN_GROUP = 'pc_incentive_task_mvp_v3'
const LOGIN_INVALID_CODE = 710012001
const RISK_BLOCKED_CODE = 710010702

const WEB_CLIENT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) DoubaoDesktop/2.32.6 Chrome/147.0.7727.149 Safari/537.36'

function parseCookieHeader(cookieHeader: string): Record<string, string> {
  const map: Record<string, string> = {}
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const k = part.slice(0, idx).trim()
    const v = part.slice(idx + 1).trim()
    if (k) map[k] = v
  }
  return map
}

function buildDoubaoUrl(base: string, seedKey: string, deviceId?: string): string {
  const seed = createHash('sha256').update(`doubao-dev:${seedKey || 'anonymous'}`).digest()
  const webId = '76' + [...seed.subarray(0, 8)].map((b) => b % 10).join('')
  const teaUuid = [...seed.subarray(8, 16)].map((b) => b % 10).join('').padEnd(16, '7')

  if (deviceId) {
    const params = new URLSearchParams({
      version_code: '20800',
      language: 'zh',
      device_platform: 'web',
      doubao_device_platform: 'desktop',
      aid: '582478',
      os: 'windows',
      real_aid: '582478',
      pkg_type: 'release_version',
      device_id: deviceId,
      pc_version: '2.37.16',
      doubao_pc_version: '2.37.16',
      web_id: webId,
      tea_uuid: deviceId,
      region: 'CN',
      sys_region: 'CN',
      samantha_web: '1',
      web_platform: 'desktop',
      'use-olympus-account': '1',
      runtime: 'web',
      runtime_version: '3.47.0',
      client_platform: 'pc_client',
      channel: 'win',
      fp: `verify_${deviceId}`,
    })
    return `${base}?${params.toString()}`
  }

  const params = new URLSearchParams({
    version_code: '20800',
    language: 'zh',
    device_platform: 'web',
    doubao_device_platform: 'web',
    aid: '497858',
    real_aid: '497858',
    pkg_type: 'release_version',
    pc_version: '2.32.6',
    doubao_pc_version: '5.72.66',
    samantha_web: '1',
    web_platform: 'desktop',
    'use-olympus-account': '1',
    web_tab_id: '0',
    web_id: webId,
    tea_uuid: teaUuid,
    device_id: '',
    region: '',
    sys_region: '',
  })
  return `${base}?${params.toString()}`
}

async function postDoubao(
  url: string,
  cookie: string,
  body: Record<string, unknown>,
  deviceId: string | undefined,
  ctx?: CheckinAdapterContext
): Promise<{ status: number; data: any }> {
  const cookieMap = parseCookieHeader(cookie)
  const csrfToken = cookieMap.passport_csrf_token || cookieMap.passport_csrf_token_default || ''
  const ua = deviceId
    ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 SamanthaDoubao/2.37.16'
    : WEB_CLIENT_UA

  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        Referer: 'https://www.doubao.com/pc/agent-explore',
        Origin: 'https://www.doubao.com',
        'User-Agent': ua,
        'Agw-Js-Conv': 'str',
        ...(csrfToken ? { 'x-tt-passport-csrf-token': csrfToken } : {}),
      },
      body: JSON.stringify(body),
    },
    ctx
  )

  const text = await res.text().catch(() => '')
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  return { status: res.status, data }
}

export const doubaoCheckinAdapter: CheckinAdapter = {
  providerId: 'doubao',
  refreshHourUtc8: 0,
  unit: 'credits',

  async checkin(account: Account, ctx?: CheckinAdapterContext): Promise<CheckinAdapterResult> {
    const creds = account.credentials || {}
    const cookie = (creds.cookie || creds.token || '').trim()
    if (!cookie) {
      return { status: 'failed', error: 'Missing Doubao session cookie' }
    }

    const deviceId = creds.deviceId?.trim() || undefined
    const seedKey = account.id

    try {
      // 1. Fetch campaign detail first
      const detail = await postDoubao(
        buildDoubaoUrl(DETAIL_URL, seedKey, deviceId),
        cookie,
        { campaign_group_code: CAMPAIGN_GROUP },
        deviceId,
        ctx
      )

      if (!detail.data || typeof detail.data !== 'object') {
        return { status: 'failed', error: `Doubao detail request failed (HTTP ${detail.status})` }
      }

      const detailCode = Number(detail.data.code)
      if (detailCode === LOGIN_INVALID_CODE) {
        return { status: 'failed', error: 'Doubao session cookie expired (code 710012001)' }
      }

      const tasks: any[] = Array.isArray(detail.data?.data?.tasks) ? detail.data.data.tasks : []
      const task = tasks.find((t) => t?.task_kind === 'daily_signin')
      const dc = task?.daily_checkin || {}
      const totalAmount = Number(detail.data?.data?.progress?.total_amount) || undefined

      if (dc.checked_in_today === true) {
        return {
          status: 'already',
          claimedAmount: 0,
          unit: 'credits',
          streakDays: Number(dc.continuous_days) || 0,
          balance: totalAmount,
          message: `Already checked in today (Streak: ${Number(dc.continuous_days) || 0} days)`,
        }
      }

      // 2. Claim daily check-in
      const claim = await postDoubao(
        buildDoubaoUrl(CHECKIN_URL, seedKey, deviceId),
        cookie,
        { campaign_group_code: CAMPAIGN_GROUP },
        deviceId,
        ctx
      )

      const claimCode = Number(claim.data?.code)
      if (claimCode === LOGIN_INVALID_CODE) {
        return { status: 'failed', error: 'Doubao session cookie expired (code 710012001)' }
      }
      if (claimCode === RISK_BLOCKED_CODE) {
        return {
          status: 'limited',
          claimedAmount: 0,
          unit: 'credits',
          message: 'Doubao temporary risk control (code 710010702); retry later rather than retrying repeatedly',
        }
      }
      if (claimCode !== 0) {
        return {
          status: 'failed',
          error: `Doubao check-in failed: ${claim.data?.msg || claim.data?.message || `code ${claimCode}`}`,
        }
      }

      const resData = claim.data?.data || {}
      if (resData.idempotent === true) {
        return {
          status: 'already',
          claimedAmount: 0,
          unit: 'credits',
          streakDays: Number(dc.continuous_days) || 0,
          balance: totalAmount,
          message: 'Already checked in today',
        }
      }

      const reward = Number(resData.reward_amount ?? dc?.reward?.reward_amount ?? 200) || 200
      const nextStreak = (Number(dc.continuous_days) || 0) + 1
      return {
        status: 'checked-in',
        claimedAmount: reward,
        unit: 'credits',
        streakDays: nextStreak,
        balance: totalAmount !== undefined ? totalAmount + reward : undefined,
        message: `Checked in successfully (Streak: ${nextStreak} days, +${reward} credits)`,
      }
    } catch (err) {
      return {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      }
    }
  },
}
