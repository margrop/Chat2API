import test from 'node:test'
import assert from 'node:assert/strict'

import { builtinProviderMap, builtinProviders } from '../../src/main/providers/builtin/index.ts'
import { MANUAL_TOKEN_CONFIGS } from '../../src/main/oauth/types.ts'
import {
  CheckinManager,
  normalizeCheckinConfig,
} from '../../src/main/checkin/scheduler.ts'
import { computeDayKey } from '../../src/main/checkin/types.ts'
import {
  getSupportedCheckinProviders,
  minimaxCheckinAdapter,
  workbuddyCheckinAdapter,
  traeCheckinAdapter,
  qoderCheckinAdapter,
  quworkCheckinAdapter,
  doubaoCheckinAdapter,
  modelscopeCheckinAdapter,
  longcatCheckinAdapter,
} from '../../src/main/checkin/adapters/index.ts'
import {
  buildSignedMiniMaxRequest,
  MINIMAX_DESKTOP_CHANNEL,
  MINIMAX_DESKTOP_USER_AGENT,
  parseMiniMaxTokenCredential,
} from '../../src/main/checkin/adapters/minimax.ts'
import { deriveTraeDevice } from '../../src/main/checkin/adapters/trae.ts'
import type { Account, CheckinConfig } from '../../src/main/store/types.ts'

function makeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${header}.${body}.sig`
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function makeAccount(providerId: string, credentials: Record<string, string>, overrides?: Partial<Account>): Account {
  return {
    id: `acc-${providerId}-1`,
    providerId,
    name: `${providerId}-test`,
    credentials,
    status: 'active',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  }
}

test('all 16 built-in providers and 7 new CreditDaddy-inspired providers are registered', () => {
  assert.equal(builtinProviders.length, 16)
  const newIds = ['modelscope', 'longcat', 'quwork', 'workbuddy', 'trae', 'qoder', 'doubao'] as const
  for (const id of newIds) {
    assert.ok(builtinProviderMap[id], `missing builtin provider: ${id}`)
    assert.ok(MANUAL_TOKEN_CONFIGS[id]?.length > 0, `missing MANUAL_TOKEN_CONFIGS for: ${id}`)
  }

  assert.deepEqual(
    getSupportedCheckinProviders().sort(),
    ['doubao', 'longcat', 'minimax', 'modelscope', 'qoder', 'quwork', 'trae', 'workbuddy']
  )
})

test('computeDayKey respects UTC+8 midnight and Qoder 10:00 UTC+8 business-day reset', () => {
  // 2026-12-12 09:30 UTC+8 == 2026-12-12T01:30:00Z
  const beforeTenUtc8 = Date.parse('2026-12-12T01:30:00Z')
  assert.equal(computeDayKey(beforeTenUtc8, 0), '2026-12-12')
  assert.equal(computeDayKey(beforeTenUtc8, 10), '2026-12-11')

  // 2026-12-12 10:05 UTC+8 == 2026-12-12T02:05:00Z
  const afterTenUtc8 = Date.parse('2026-12-12T02:05:00Z')
  assert.equal(computeDayKey(afterTenUtc8, 0), '2026-12-12')
  assert.equal(computeDayKey(afterTenUtc8, 10), '2026-12-12')
})

test('MiniMax check-in adapter signs requests and handles claim & already states', async () => {
  const parsed = parseMiniMaxTokenCredential({ token: '123456+eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig' })
  assert.equal(parsed.userId, '123456')
  assert.equal(parsed.flavor, 'cn')

  const signed = buildSignedMiniMaxRequest('cn', '/minimax-cloud/api/v1/signin/status', {
    accessToken: 'tok',
    userId: '123456',
    nowMs: 1_700_000_000_000,
  })
  assert.equal(signed.headers.yy.length, 32)
  assert.equal(signed.headers['x-signature'].length, 32)
  assert.equal(signed.headers['x-timestamp'], '1700000000')
  assert.equal(signed.headers['User-Agent'], MINIMAX_DESKTOP_USER_AGENT)
  assert.match(signed.headers['User-Agent'], /^MiniMaxAgent Mozilla\/5\.0 .*AppleWebKit\/537\.36 .*Chrome\/.* Safari\/537\.36$/)
  assert.equal(signed.headers['x-mavis-desktop-channel'], MINIMAX_DESKTOP_CHANNEL)

  const calls: Array<{ url: string; headers: Record<string, string> }> = []
  let statusCalls = 0
  const account = makeAccount('minimax', { token: '123456+tok' })
  const res = await minimaxCheckinAdapter.checkin(account, {
    now: () => 1_700_000_000_000,
    fetchImpl: async (input, init) => {
      const url = String(input)
      calls.push({ url, headers: (init?.headers || {}) as Record<string, string> })
      if (url.includes('/signin/status')) {
        statusCalls += 1
        return jsonResponse({
          base_resp: { status_code: 0 },
          data: {
            days: [
              { is_today: true, status: statusCalls === 1 ? 2 : 3, day_no: 3, points: 50, bonus_points: 10 },
            ],
          },
        })
      }
      return jsonResponse({
        base_resp: { status_code: 0 },
        data: { claim_result: 1, day_no: 3, points: 60 },
      })
    },
  })

  assert.equal(calls.length, 3)
  assert.ok(calls[0].url.includes('/signin/status'))
  assert.ok(calls[1].url.includes('/signin/claim'))
  assert.ok(calls[2].url.includes('/signin/status'))
  for (const call of calls) {
    assert.equal(call.headers['User-Agent'], MINIMAX_DESKTOP_USER_AGENT)
    assert.equal(call.headers['x-mavis-desktop-channel'], 'desktop')
  }
  assert.equal(res.status, 'checked-in')
  assert.equal(res.claimedAmount, 60)
  assert.equal(res.streakDays, 3)
})

test('MiniMax check-in adapter rejects synthetic fake-success and invalid claim_result', async () => {
  const account = makeAccount('minimax', { token: '123456+tok' })

  // Case 1: claim returns claim_result=1, but post-claim status stays 2 (not confirmed)
  const fakeRes = await minimaxCheckinAdapter.checkin(account, {
    now: () => 1_798_160_616_933,
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.includes('/signin/status')) {
        return jsonResponse({
          base_resp: { status_code: 0 },
          data: { days: [{ is_today: true, status: 2, day_no: 3, points: 400, bonus_points: 0 }] },
        })
      }
      return jsonResponse({
        base_resp: { status_code: 0 },
        data: {
          claim_result: 1,
          day_no: 3,
          points: 400,
          claim_id: '1798160616933307521',
          expire_at_ms: 1_800_752_616_933,
        },
      })
    },
  })
  assert.equal(fakeRes.status, 'failed')
  assert.match(fakeRes.error || '', /not confirmed/i)

  // Case 2: claim returns unexpected claim_result
  let statusCount = 0
  const rejectedRes = await minimaxCheckinAdapter.checkin(account, {
    now: () => 1_798_160_616_933,
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.includes('/signin/status')) {
        statusCount += 1
        return jsonResponse({
          base_resp: { status_code: 0 },
          data: { days: [{ is_today: true, status: 2, day_no: 3, points: 400, bonus_points: 0 }] },
        })
      }
      return jsonResponse({
        base_resp: { status_code: 0 },
        data: { claim_result: 0, day_no: 3, points: 0 },
      })
    },
  })
  assert.equal(statusCount, 1)
  assert.equal(rejectedRes.status, 'failed')
  assert.match(rejectedRes.error || '', /claim_result=0/)

  // Case 3: claim_result=2 confirmed by post-claim status=3 -> already
  let alreadyStatusCount = 0
  const alreadyRes = await minimaxCheckinAdapter.checkin(account, {
    now: () => 1_798_160_616_933,
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.includes('/signin/status')) {
        alreadyStatusCount += 1
        return jsonResponse({
          base_resp: { status_code: 0 },
          data: {
            days: [
              { is_today: true, status: alreadyStatusCount === 1 ? 2 : 3, day_no: 3, points: 400, bonus_points: 0 },
            ],
          },
        })
      }
      return jsonResponse({
        base_resp: { status_code: 0 },
        data: { claim_result: 2, day_no: 3, points: 400 },
      })
    },
  })
  assert.equal(alreadyStatusCount, 2)
  assert.equal(alreadyRes.status, 'already')
})

test('WorkBuddy check-in adapter refreshes expired JWT and persists rotated credentials', async () => {
  const expiredJwt = makeJwt({
    iss: 'https://www.codebuddy.cn/auth',
    sub: 'wb-uid-1',
    exp: Math.floor(Date.now() / 1000) - 60,
  })
  const freshJwt = makeJwt({
    iss: 'https://www.codebuddy.cn/auth',
    sub: 'wb-uid-1',
    exp: Math.floor(Date.now() / 1000) + 3600,
  })

  let persisted: Record<string, string> | null = null
  const account = makeAccount('workbuddy', { token: expiredJwt, refreshToken: 'rt-old' })

  const res = await workbuddyCheckinAdapter.checkin(account, {
    onCredentialsUpdated: (updates) => {
      persisted = updates
    },
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.includes('/token/refresh')) {
        return jsonResponse({ code: 0, data: { accessToken: freshJwt, refreshToken: 'rt-new' } })
      }
      if (url.includes('/checkin-activity-status')) {
        return jsonResponse({ code: 0, data: { today_checked_in: false, streak_days: 4, daily_credit: 25 } })
      }
      return jsonResponse({ code: 0, data: { credit: 25 } })
    },
  })

  assert.equal(res.status, 'checked-in')
  assert.equal(res.claimedAmount, 25)
  assert.equal(res.streakDays, 5)
  assert.deepEqual(persisted, { token: freshJwt, refreshToken: 'rt-new' })
})

test('Trae check-in adapter derives deterministic device IDs and retries on code 9074', async () => {
  const d1 = deriveTraeDevice('user-42', undefined, 0)
  const d2 = deriveTraeDevice('user-42', undefined, 0)
  const d3 = deriveTraeDevice('user-42', undefined, 1)
  assert.equal(d1.deviceId, d2.deviceId)
  assert.notEqual(d1.deviceId, d3.deviceId)

  let claimAttempts = 0
  const jwt = makeJwt({ data: { id: 'user-42' }, exp: Math.floor(Date.now() / 1000) + 3600 })
  const account = makeAccount('trae', { token: jwt })

  const res = await traeCheckinAdapter.checkin(account, {
    retryDelaysMs: [0, 0, 0],
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.includes('/status')) {
        return jsonResponse({ code: 0, data: { checked_in: false, credits: 150 } })
      }
      claimAttempts += 1
      if (claimAttempts === 1) {
        return jsonResponse({ code: 9074, message: 'device limit' })
      }
      return jsonResponse({ code: 0, data: { credits: 150 } })
    },
  })

  assert.equal(claimAttempts, 2)
  assert.equal(res.status, 'checked-in')
  assert.equal(res.claimedAmount, 150)
})

test('Qoder check-in adapter exchanges PAT to jobToken and claims active campaigns', async () => {
  const account = makeAccount('qoder', { token: 'pt-test-pat', region: 'cn' })
  const res = await qoderCheckinAdapter.checkin(account, {
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.includes('/jobToken/exchange')) {
        return jsonResponse({ token: 'jt-ephemeral' })
      }
      if (url.includes('/me/campaigns?')) {
        return jsonResponse({
          uid: 'qoder-u1',
          campaigns: [
            { campaignId: 'c1', actionType: 'CLAIM_BENEFIT', claimStatus: 'CLAIMABLE', benefit: { amount: 100 } },
          ],
        })
      }
      return jsonResponse({ benefit: { amount: 100 } })
    },
  })

  assert.equal(res.status, 'checked-in')
  assert.equal(res.claimedAmount, 100)
})

test('QuWork check-in adapter refreshes on 401 and gates on wechat_required', async () => {
  let statusCalls = 0
  let savedToken: string | undefined
  const account = makeAccount('quwork', { token: 'sk-llm', accessToken: 'old-acc-tok' })

  const res = await quworkCheckinAdapter.checkin(account, {
    onCredentialsUpdated: (u) => {
      savedToken = u.accessToken
    },
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.includes('/daily-reward/status')) {
        statusCalls += 1
        if (statusCalls === 1) return jsonResponse({ success: false, message: 'expired' }, 401)
        return jsonResponse({ success: true, data: { wechat_required: true, can_claim: true } })
      }
      if (url.includes('/api/user/refresh')) {
        return jsonResponse({ success: true, data: { token: 'new-acc-tok' } })
      }
      throw new Error('claim must not be called when wechat_required is true')
    },
  })

  assert.equal(savedToken, 'new-acc-tok')
  assert.equal(res.status, 'limited')
})

test('Doubao check-in adapter maps risk control 710010702 to limited without throwing', async () => {
  const account = makeAccount('doubao', { cookie: 'sessionid=abc; passport_csrf_token=csrf123' })
  const res = await doubaoCheckinAdapter.checkin(account, {
    fetchImpl: async (input, init) => {
      const url = String(input)
      const headers = init?.headers as Record<string, string>
      assert.equal(headers['x-tt-passport-csrf-token'], 'csrf123')
      if (url.includes('/campaign/v3/detail/')) {
        return jsonResponse({
          code: 0,
          data: {
            tasks: [{ task_kind: 'daily_signin', daily_checkin: { checked_in_today: false, continuous_days: 2 } }],
          },
        })
      }
      return jsonResponse({ code: 710010702, msg: 'risk blocked' })
    },
  })

  assert.equal(res.status, 'limited')
})

test('ModelScope and LongCat adapters refresh Magicubes balance and quota', async () => {
  const msRes = await modelscopeCheckinAdapter.checkin(
    makeAccount('modelscope', { token: 'ms-1', cookie: 'm_session_id=ok' }),
    {
      fetchImpl: async (input) => {
        if (String(input).includes('/magicubes/balance')) {
          return jsonResponse({ Success: true, Data: { Balance: 350 } })
        }
        return jsonResponse({ Success: true })
      },
    }
  )
  assert.equal(msRes.status, 'checked-in')
  assert.equal(msRes.balance, 350)

  const lcRes = await longcatCheckinAdapter.checkin(
    makeAccount('longcat', { token: 'ak_1', cookie: 'token=ok' }),
    {
      fetchImpl: async () => jsonResponse({ code: 0, data: { remainingTokens: 500000 } }),
    }
  )
  assert.equal(lcRes.status, 'checked-in')
  assert.equal(lcRes.balance, 500000)
})

test('CheckinManager deduplicates by business day and supports force manual trigger', async () => {
  let config: CheckinConfig = normalizeCheckinConfig({ intervalMinutes: 5, jitterMinutes: 999 })
  assert.equal(config.intervalMinutes, 15)
  assert.equal(config.jitterMinutes, 60)

  const fixedNow = Date.parse('2026-12-12T04:00:00Z') // 12:00 UTC+8
  const accounts: Account[] = [
    makeAccount('minimax', { token: '123+tok' }),
    makeAccount('qoder', { token: 'jt-1' }, { status: 'inactive' }),
  ]

  let adapterCalls = 0
  const manager = new CheckinManager({
    now: () => fixedNow,
    random: () => 0.5,
    store: {
      getConfig: () => config,
      updateConfig: (u) => {
        config = normalizeCheckinConfig({ ...config, ...u })
        return config
      },
      getAccounts: () => accounts,
      getAccountById: (id) => accounts.find((a) => a.id === id),
      updateAccount: (id, updates) => {
        const acc = accounts.find((a) => a.id === id)
        if (!acc) return null
        Object.assign(acc, updates)
        return acc
      },
      addLog: () => undefined,
    },
    adapterLookup: (pid) =>
      pid === 'minimax'
        ? {
            providerId: 'minimax',
            refreshHourUtc8: 0,
            unit: 'credits',
            async checkin() {
              adapterCalls += 1
              return { status: 'checked-in', claimedAmount: 50, streakDays: 1, message: 'ok' }
            },
          }
        : undefined,
    supportedProvidersFn: () => ['minimax'],
  })

  // First run checks in the active minimax account and ignores inactive qoder
  const first = await manager.runCheckin({ force: false })
  assert.equal(first.total, 1)
  assert.equal(first.checkedIn, 1)
  assert.equal(adapterCalls, 1)
  assert.equal(accounts[0].lastCheckin?.dayKey, '2026-12-12')

  // Second non-forced run on the same business day skips already-checked-in account
  const second = await manager.runCheckin({ force: false })
  assert.equal(second.skipped, 1)
  assert.equal(adapterCalls, 1)

  // Forced manual run executes again
  const forced = await manager.runCheckin({ force: true })
  assert.equal(forced.checkedIn, 1)
  assert.equal(adapterCalls, 2)
})
