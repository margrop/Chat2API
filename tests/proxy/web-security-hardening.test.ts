import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

import { SlidingWindowRateLimiter } from '../../src/main/utils/rateLimiter.ts'
import { validateProxyBindOptions } from '../../src/main/utils/networkValidation.ts'

const root = process.cwd()

test('SlidingWindowRateLimiter enforces maxAttempts, computes Retry-After, and resets on success', () => {
  const limiter = new SlidingWindowRateLimiter({ maxAttempts: 3, windowMs: 60_000 })
  const t0 = 1_000_000

  assert.equal(limiter.check('10.0.0.1', t0).allowed, true)
  assert.equal(limiter.recordFailure('10.0.0.1', t0 + 100).allowed, true)
  assert.equal(limiter.recordFailure('10.0.0.1', t0 + 200).allowed, true)

  const third = limiter.recordFailure('10.0.0.1', t0 + 300)
  assert.equal(third.allowed, false)
  assert.equal(third.remaining, 0)
  assert.ok(third.retryAfterSeconds >= 59 && third.retryAfterSeconds <= 60)

  // Different IP is unaffected
  assert.equal(limiter.check('10.0.0.2', t0 + 300).allowed, true)

  // After window expires, IP is allowed again
  assert.equal(limiter.check('10.0.0.1', t0 + 61_000).allowed, true)

  // Reset clears failures immediately
  limiter.recordFailure('10.0.0.1', t0 + 62_000)
  limiter.reset('10.0.0.1')
  assert.equal(limiter.check('10.0.0.1', t0 + 62_000).remaining, 3)
})

test('validateProxyBindOptions accepts valid bind addresses/ports and rejects invalid inputs', () => {
  assert.equal(validateProxyBindOptions(8080, '127.0.0.1'), null)
  assert.equal(validateProxyBindOptions(443, '0.0.0.0'), null)
  assert.equal(validateProxyBindOptions(8080, 'localhost'), null)
  assert.equal(validateProxyBindOptions(8080, '::1'), null)
  assert.equal(validateProxyBindOptions(undefined, undefined), null)

  assert.ok(validateProxyBindOptions(0, '127.0.0.1'))
  assert.ok(validateProxyBindOptions(70000, '127.0.0.1'))
  assert.ok(validateProxyBindOptions(80.5, '127.0.0.1'))
  assert.ok(validateProxyBindOptions(8080, 'evil.example.com'))
  assert.ok(validateProxyBindOptions(8080, '127.0.0.1\r\nX-Injected: 1'))
  assert.ok(validateProxyBindOptions(8080, ''))
})

test('Web server defaults to loopback, enforces auth on non-loopback, hardens OAuth callback, and handles malformed URIs', () => {
  const source = readFileSync(resolve(root, 'src/web/server.ts'), 'utf8')

  assert.match(source, /process\.env\.HOST \|\| '127\.0\.0\.1'/)
  assert.match(source, /resolveOrGenerateWebPassword/)
  assert.match(source, /mode:\s*0o600/)
  assert.match(source, /!hasValidSessionToken && !hasExplicitPasswordToken\(req\)/)
  assert.match(source, /AccountManager\.create\(/)
  assert.doesNotMatch(source, /credentials:\s*extracted\.credentials,\s*\n\s*detectedFields:/)
  assert.match(source, /const secureFlag = isSecureRequest\(req\) \? '; Secure' : ''/)
  assert.match(source, /process\.exit\(1\)/)
})

test('ProxyServer drops query-string API keys, lowers bodyParser limit to 10mb, and restricts management CORS', () => {
  const source = readFileSync(resolve(root, 'src/main/proxy/server.ts'), 'utf8')

  assert.doesNotMatch(source, /ctx\.query\.api_key/)
  assert.match(source, /jsonLimit:\s*'10mb'/)
  assert.match(source, /resolveAllowedOrigin/)
  assert.match(source, /ctx\.path\.startsWith\('\/v0\/management'\)/)
})

test('WebAuthGate fails closed on auth status errors and ApiKeys uses crypto.getRandomValues', () => {
  const gateSource = readFileSync(resolve(root, 'src/renderer/src/components/WebAuthGate.tsx'), 'utf8')
  assert.doesNotMatch(gateSource, /catch\s*\{[^}]*setAuthenticated\(true\)/)
  assert.match(gateSource, /setStatusError/)
  assert.match(gateSource, /Retry|webAuth\.retry/)

  const apiKeysSource = readFileSync(resolve(root, 'src/renderer/src/pages/ApiKeys.tsx'), 'utf8')
  assert.match(apiKeysSource, /crypto\.getRandomValues/)
  assert.doesNotMatch(apiKeysSource, /Math\.random\(\)/)
})
