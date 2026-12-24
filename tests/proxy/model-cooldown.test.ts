import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  ModelCooldownManager,
  parseRetryAfterSeconds,
  isRateLimitError,
} from '../../src/main/proxy/utils/modelCooldown'

describe('Account x Model Rate-Limit Cooldown', () => {
  it('parses Retry-After headers and upstream error cooldown hints', () => {
    const now = 1_700_000_000_000
    assert.equal(parseRetryAfterSeconds(45, undefined, now), 45)
    assert.equal(parseRetryAfterSeconds('120', undefined, now), 120)
    assert.equal(
      parseRetryAfterSeconds(new Date(now + 90_000).toUTCString(), undefined, now),
      90
    )
    assert.equal(parseRetryAfterSeconds(undefined, '{"clears_in": 180}', now), 180)
    assert.equal(parseRetryAfterSeconds(undefined, 'Please try again in 5 minutes', now), 300)
    assert.equal(parseRetryAfterSeconds(undefined, '请求频繁，请于 2 分钟后重试', now), 120)
  })

  it('detects 429 and rate-limit error messages accurately', () => {
    assert.equal(isRateLimitError(429, 'Any error'), true)
    assert.equal(isRateLimitError(400, 'Too Many Requests'), true)
    assert.equal(isRateLimitError(undefined, '请求过于频繁，请稍后重试'), true)
    assert.equal(isRateLimitError(500, 'Internal server error'), false)
  })

  it('isolates cooldowns per (accountId, model) and auto-expires', () => {
    const mgr = new ModelCooldownManager()
    const t0 = 1_700_000_000_000

    mgr.markRateLimited('acc-1', 'deepseek-reasoner', {
      providerId: 'deepseek',
      cooldownSeconds: 60,
      now: t0,
    })

    // Cooled down for deepseek-reasoner, NOT for deepseek-chat or other accounts
    assert.equal(mgr.isInCooldown('acc-1', 'deepseek-reasoner', t0 + 10_000), true)
    assert.equal(mgr.isInCooldown('acc-1', 'deepseek-chat', t0 + 10_000), false)
    assert.equal(mgr.isInCooldown('acc-2', 'deepseek-reasoner', t0 + 10_000), false)

    const active = mgr.getActiveCooldowns('acc-1', t0 + 10_000)
    assert.equal(active.length, 1)
    assert.equal(active[0].model, 'deepseek-reasoner')
    assert.equal(active[0].remainingSeconds, 50)

    // Automatically expires after 60s
    assert.equal(mgr.isInCooldown('acc-1', 'deepseek-reasoner', t0 + 61_000), false)
    assert.equal(mgr.getActiveCooldowns('acc-1', t0 + 61_000).length, 0)
  })

  it('supports manual cooldown clearing for a model or whole account', () => {
    const mgr = new ModelCooldownManager()
    const t0 = 1_700_000_000_000
    mgr.markRateLimited('acc-1', 'model-a', { cooldownSeconds: 120, now: t0 })
    mgr.markRateLimited('acc-1', 'model-b', { cooldownSeconds: 120, now: t0 })

    mgr.clearCooldown('acc-1', 'model-a')
    assert.equal(mgr.isInCooldown('acc-1', 'model-a', t0 + 1000), false)
    assert.equal(mgr.isInCooldown('acc-1', 'model-b', t0 + 1000), true)

    mgr.clearCooldown('acc-1')
    assert.equal(mgr.isInCooldown('acc-1', 'model-b', t0 + 1000), false)
  })
})
