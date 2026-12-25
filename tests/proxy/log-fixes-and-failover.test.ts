import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PassThrough } from 'node:stream'
import test from 'node:test'

import {
  createAuthError,
  extractErrorMessage,
  extractErrorStatus,
  extractResponseErrorMessage,
  isAuthFailure,
  isRetryableFailure,
} from '../../src/main/proxy/utils/errorClassification.ts'

test('extractErrorStatus identifies auth errors including DeepSeek Authorization Failed', () => {
  assert.equal(
    extractErrorStatus(new Error('Failed to acquire token: Authorization Failed')),
    401
  )
  assert.equal(
    extractErrorStatus(new Error('Token invalid or expired, please get a new Token')),
    401
  )
  assert.equal(
    extractErrorStatus(createAuthError('Failed to acquire token: Authorization Failed', 401)),
    401
  )
  assert.equal(
    extractErrorStatus(new Error('Qwen ticket not configured, please add ticket in account settings')),
    401
  )
  assert.equal(
    extractErrorStatus(new Error('Mimo credentials not configured')),
    401
  )
  assert.equal(
    extractErrorStatus({ response: { status: 403 }, message: 'Request failed with status code 403' }),
    403
  )
  assert.equal(
    extractErrorStatus({ status: 429, message: 'Too Many Requests' }),
    429
  )
  assert.equal(extractErrorStatus(new Error('ECONNRESET')), undefined)
})

test('isRetryableFailure stops retrying unrecoverable auth and 4xx errors', () => {
  assert.equal(
    isRetryableFailure(undefined, new Error('Failed to acquire token: Authorization Failed')),
    false
  )
  assert.equal(isRetryableFailure(401, 'Authorization Failed'), false)
  assert.equal(isRetryableFailure(403, 'Forbidden'), false)
  assert.equal(isRetryableFailure(400, 'Bad Request'), false)

  assert.equal(isRetryableFailure(429, 'Rate limited'), true)
  assert.equal(isRetryableFailure(500, 'Internal Server Error'), true)
  assert.equal(isRetryableFailure(503, 'Service Unavailable'), true)
  assert.equal(isRetryableFailure(undefined, new Error('socket hang up')), true)
})

test('isAuthFailure accurately distinguishes auth failures from transient errors', () => {
  assert.equal(isAuthFailure(401, 'Unauthorized'), true)
  assert.equal(isAuthFailure(403, 'Forbidden'), false)
  assert.equal(isAuthFailure(403, 'Forbidden: invalid api key'), true)
  assert.equal(isAuthFailure(undefined, 'Failed to acquire token: Authorization Failed'), true)
  assert.equal(isAuthFailure(undefined, createAuthError('Custom auth failure')), true)

  assert.equal(isAuthFailure(500, 'Internal Server Error'), false)
  assert.equal(isAuthFailure(429, 'Too many requests'), false)
  assert.equal(isAuthFailure(undefined, 'ETIMEDOUT'), false)
})

test('extractErrorMessage normalizes strings, Error instances, and plain objects', () => {
  assert.equal(extractErrorMessage('plain error'), 'plain error')
  assert.equal(extractErrorMessage(new Error('boom')), 'boom')
  assert.equal(extractErrorMessage({ message: 'obj error' }), 'obj error')
  assert.equal(extractErrorMessage(null), 'Unknown error')
})

test('periodic provider status checks use batch updateStatuses instead of noisy ProviderManager.update', () => {
  const handlersSource = readFileSync(resolve('src/main/ipc/handlers.ts'), 'utf8')
  const providersSource = readFileSync(resolve('src/main/store/providers.ts'), 'utf8')
  const storeSource = readFileSync(resolve('src/main/store/store.ts'), 'utf8')

  assert.match(handlersSource, /ProviderManager\.updateStatus\(providerId,\s*result\.status/)
  assert.match(handlersSource, /ProviderManager\.updateStatuses\(statusUpdates\)/)
  assert.match(providersSource, /Provider status changed:/)
  assert.match(storeSource, /updateProviderStatuses\(/)
  assert.match(storeSource, /if \(hasChanges\) \{\s*this\.store!\.set\('providers', nextProviders\)/)
})

test('DeepSeek proxy and OAuth adapters handle auth failures cleanly without credential leaks', () => {
  const proxyAdapterSource = readFileSync(resolve('src/main/proxy/adapters/deepseek.ts'), 'utf8')
  const oauthAdapterSource = readFileSync(resolve('src/main/oauth/adapters/deepseek.ts'), 'utf8')

  assert.doesNotMatch(proxyAdapterSource, /Account credentials:/)
  assert.match(proxyAdapterSource, /function uuid\(withHyphens: boolean = true\)/)
  assert.match(proxyAdapterSource, /throw createAuthError\(`Failed to acquire token: \$\{errorMsg\}`, 401\)/)
  assert.match(oauthAdapterSource, /response\.data\?\.data\?\.biz_data\?\.token \|\| response\.data\?\.biz_data\?\.token/)
})

test('extractResponseErrorMessage reads and destroys Readable error streams', async () => {
  const jsonStream = new PassThrough()
  jsonStream.end(JSON.stringify({ data: { biz_msg: 'Authorization Failed' } }))
  const jsonMsg = await extractResponseErrorMessage({ status: 401, data: jsonStream })
  assert.equal(jsonMsg, 'Authorization Failed')
  assert.equal(jsonStream.destroyed, true)

  const textStream = new PassThrough()
  textStream.end('Upstream rate limit exceeded')
  const textMsg = await extractResponseErrorMessage({ status: 429, data: textStream })
  assert.equal(textMsg, 'Upstream rate limit exceeded')
  assert.equal(textStream.destroyed, true)

  assert.equal(
    await extractResponseErrorMessage({ status: 502, data: Buffer.from('{"error":{"message":"Bad gateway"}}') }),
    'Bad gateway'
  )
  assert.equal(await extractResponseErrorMessage({ status: 500 }), 'HTTP 500')
})

test('forwarder preserves error status on failure and extracts stream error bodies', () => {
  const forwarderSource = readFileSync(resolve('src/main/proxy/forwarder.ts'), 'utf8')
  const chatRouteSource = readFileSync(resolve('src/main/proxy/routes/chat.ts'), 'utf8')
  const completionsRouteSource = readFileSync(resolve('src/main/proxy/routes/completions.ts'), 'utf8')
  const failoverSource = readFileSync(resolve('src/main/proxy/utils/accountFailover.ts'), 'utf8')

  assert.match(forwarderSource, /status:\s*lastStatus/)
  assert.match(forwarderSource, /!isRetryableFailure\(lastStatus, lastError\)/)
  assert.match(forwarderSource, /await extractResponseErrorMessage\(response\)/)
  assert.doesNotMatch(forwarderSource, /let errorMessage = `HTTP \$\{response\.status\}`/)

  const streamPipelineSource = readFileSync(
    'src/main/proxy/routes/streamPipeline.ts',
    'utf8'
  )
  assert.match(chatRouteSource, /executeWithAccountFailover\(/)
  assert.match(chatRouteSource, /attachSSEStreamPipeline\(/)
  assert.match(completionsRouteSource, /executeWithAccountFailover\(/)
  assert.match(completionsRouteSource, /attachSSEStreamPipeline\(/)
  assert.match(streamPipelineSource, /ctx\.res\.once\('close'/)
  assert.match(streamPipelineSource, /skipTransform/)
  assert.match(failoverSource, /MAX_ACCOUNT_FAILOVER_ATTEMPTS/)
  assert.match(failoverSource, /if \(attempt === 0\) \{\s*proxyStatusManager\.recordRequestStart\(/)
  assert.match(failoverSource, /status:\s*'expired'/)
  assert.match(failoverSource, /loadBalancer\.markAccountFailed\(account\.id, true\)/)
})

test('renderer CSS avoids continuous infinite background animations that spike GPU CPU', () => {
  const indexCss = readFileSync(resolve('src/renderer/src/index.css'), 'utf8')
  assert.doesNotMatch(indexCss, /animation:\s*float\s+/)
  assert.doesNotMatch(indexCss, /\.status-dot-online\s*\{[^}]*animation:\s*pulse/)
})

test('provider checker guards empty credentials, supports Z.ai, and wires tray toggle handler', () => {
  const checkerSource = readFileSync(resolve('src/main/providers/checker.ts'), 'utf8')
  const traySource = readFileSync(resolve('src/main/tray/TrayManager.ts'), 'utf8')
  const handlersSource = readFileSync(resolve('src/main/ipc/handlers.ts'), 'utf8')

  assert.match(checkerSource, /buildBuiltinCheckUrl\(/)
  assert.match(checkerSource, /case 'zai':/)
  assert.match(checkerSource, /private static checkZaiToken\(/)
  assert.doesNotMatch(checkerSource, /Validating Token:', token\.substring/)

  assert.match(traySource, /setProxyToggleHandler\(/)
  assert.match(traySource, /app\.getLocale\(\)/)
  assert.match(handlersSource, /TrayManager\.getInstance\(\)\.setProxyToggleHandler\(/)
})
