import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { RequestLogEntry } from '../../src/main/store/types.ts'
import type { RequestLogConfig } from '../../src/main/requestLogs/types.ts'
import {
  redactSensitiveText,
  sanitizeRequestLogEntry,
  sanitizeRequestLogUpdates,
  trimRequestLogsToMaxEntries,
} from '../../src/main/requestLogs/sanitizer.ts'
import { RequestLogManager } from '../../src/main/requestLogs/manager.ts'
import { AppLogManager } from '../../src/main/appLogs/manager.ts'

function createEntry(overrides: Partial<RequestLogEntry> = {}): Omit<RequestLogEntry, 'id'> {
  return {
    timestamp: 1_746_000_000_000,
    status: 'success',
    statusCode: 200,
    method: 'POST',
    url: '/v1/chat/completions',
    model: 'gpt-test',
    responseStatus: 200,
    latency: 123,
    isStream: false,
    requestBody: JSON.stringify({
      authorization: 'Bearer secret-token',
      nested: { api_key: 'super-secret' },
    }),
    responseBody: 'x'.repeat(128),
    responsePreview: 'y'.repeat(64),
    userInput: 'z'.repeat(600),
    errorMessage: 'e'.repeat(80),
    errorStack: 'very long stack trace',
    ...overrides,
  }
}

function createConfig(overrides: Partial<RequestLogConfig> = {}): RequestLogConfig {
  return {
    enabled: true,
    maxEntries: 2,
    includeBodies: true,
    maxBodyChars: 32,
    redactSensitiveData: true,
    ...overrides,
  }
}

test('sanitizeRequestLogEntry redacts and truncates persisted fields', () => {
  const sanitized = sanitizeRequestLogEntry(createEntry(), createConfig())

  assert.equal(sanitized.errorStack, undefined)
  assert.ok(sanitized.userInput?.includes('[truncated'))
  assert.ok(sanitized.requestBody?.includes('[REDACTED]'))
  assert.ok(!sanitized.requestBody?.includes('secret-token'))
  assert.ok(!sanitized.requestBody?.includes('super-secret'))
  assert.ok(sanitized.requestBody?.includes('[truncated'))
  assert.ok(sanitized.responseBody?.includes('[truncated'))
})

test('sanitizeRequestLogEntry drops request and response bodies when disabled', () => {
  const sanitized = sanitizeRequestLogEntry(
    createEntry(),
    createConfig({ includeBodies: false }),
  )

  assert.equal(sanitized.requestBody, undefined)
  assert.equal(sanitized.responseBody, undefined)
  assert.equal(sanitized.errorStack, undefined)
})

test('sanitizeRequestLogUpdates applies the same persistence rules to updates', () => {
  const sanitized = sanitizeRequestLogUpdates(
    {
      requestBody: JSON.stringify({ token: 'secret-token' }),
      responseBody: 'x'.repeat(128),
      errorStack: 'stack',
    },
    createConfig(),
  )

  assert.equal(sanitized.errorStack, undefined)
  assert.ok(sanitized.requestBody?.includes('[REDACTED]'))
  assert.ok(!sanitized.requestBody?.includes('secret-token'))
  assert.ok(sanitized.responseBody?.includes('[truncated'))
})

test('trimRequestLogsToMaxEntries keeps the newest entries only', () => {
  const trimmed = trimRequestLogsToMaxEntries(
    [
      { id: '1', ...createEntry({ timestamp: 1 }) },
      { id: '2', ...createEntry({ timestamp: 2 }) },
      { id: '3', ...createEntry({ timestamp: 3 }) },
    ],
    createConfig({ maxEntries: 2 }),
  )

  assert.deepEqual(
    trimmed.map((entry) => entry.id),
    ['2', '3'],
  )
})

test('redactSensitiveText completely redacts Bearer tokens, multi-value cookies, and extended keys', () => {
  const headerText = [
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
    'Cookie: a=1; sessionid=secret-sid-123; ph_token=ph-secret-456',
    'Set-Cookie: tongyi_sso_ticket=ticket-secret-789; Path=/; HttpOnly',
    'x-api-key: key-abc-999',
    'x-management-secret: mgmt-secret-000',
  ].join('\n')

  const redactedHeaders = redactSensitiveText(headerText)
  for (const leak of [
    'eyJhbGciOiJIUzI1NiJ9',
    'payload.sig',
    'secret-sid-123',
    'ph-secret-456',
    'ticket-secret-789',
    'key-abc-999',
    'mgmt-secret-000',
  ]) {
    assert.ok(!redactedHeaders.includes(leak), `Expected ${leak} to be redacted in:\n${redactedHeaders}`)
  }

  const jsonText = JSON.stringify({
    authorization: 'Bearer json-bearer-secret',
    sessionToken: 'sess-tok-1',
    session_token: 'sess-tok-2',
    sessionid: 'sid-3',
    service_token: 'svc-tok-4',
    ph_token: 'ph-5',
    ticket: 'tkt-6',
    tongyi_sso_ticket: 'ty-7',
    secret: 'sec-8',
    managementApiSecret: 'mgmt-9',
    'x-api-key': 'xak-10',
    'x-management-secret': 'xms-11',
  })
  const redactedJson = redactSensitiveText(jsonText)
  for (const leak of [
    'json-bearer-secret',
    'sess-tok-1',
    'sess-tok-2',
    'sid-3',
    'svc-tok-4',
    'ph-5',
    'tkt-6',
    'ty-7',
    'sec-8',
    'mgmt-9',
    'xak-10',
    'xms-11',
  ]) {
    assert.ok(!redactedJson.includes(leak), `Expected ${leak} to be redacted in:\n${redactedJson}`)
  }
})

test('sanitizeRequestLogEntry and Updates redact userInput, responsePreview, and errorMessage', () => {
  const entry = createEntry({
    userInput: 'Please test Authorization: Bearer user-secret-token',
    responsePreview: 'Cookie: sessionid=preview-secret; other=1',
    errorMessage: 'Upstream rejected x-api-key=err-secret-key with Bearer err-bearer-999',
  })

  const sanitized = sanitizeRequestLogEntry(entry, createConfig({ includeBodies: false }))
  assert.ok(!sanitized.userInput?.includes('user-secret-token'))
  assert.ok(!sanitized.responsePreview?.includes('preview-secret'))
  assert.ok(!sanitized.errorMessage?.includes('err-secret-key'))
  assert.ok(!sanitized.errorMessage?.includes('err-bearer-999'))

  const sanitizedUpdate = sanitizeRequestLogUpdates(
    {
      userInput: 'managementApiSecret=upd-secret-1',
      responsePreview: 'tongyi_sso_ticket=upd-secret-2',
      errorMessage: 'Authorization: Bearer upd-secret-3',
    },
    createConfig({ includeBodies: false }),
  )
  assert.ok(!sanitizedUpdate.userInput?.includes('upd-secret-1'))
  assert.ok(!sanitizedUpdate.responsePreview?.includes('upd-secret-2'))
  assert.ok(!sanitizedUpdate.errorMessage?.includes('upd-secret-3'))
})

test('RequestLogManager and AppLogManager enforce 0700 dir and 0600 file permissions', async () => {
  if (process.platform === 'win32') return
  const baseDir = mkdtempSync(join(tmpdir(), 'quota2api-log-perms-'))
  try {
    const reqDir = join(baseDir, 'req-logs')
    const reqManager = new RequestLogManager({ storageDir: reqDir, config: createConfig({ maxEntries: 10 }) })
    await reqManager.initialize()
    reqManager.addRequestLog(createEntry())
    reqManager.flushSync()
    assert.equal(statSync(reqDir).mode & 0o777, 0o700)
    assert.equal(statSync(join(reqDir, 'request-logs.ndjson')).mode & 0o777, 0o600)

    const appDir = join(baseDir, 'app-logs')
    const appManager = new AppLogManager({ storageDir: appDir })
    await appManager.initialize()
    appManager.addLog({ id: '1', timestamp: Date.now(), level: 'info', message: 'test log entry' })
    appManager.flushSync()
    assert.equal(statSync(appDir).mode & 0o777, 0o700)
    assert.equal(statSync(join(appDir, 'app-logs.ndjson')).mode & 0o777, 0o600)
  } finally {
    rmSync(baseDir, { recursive: true, force: true })
  }
})
