import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isAuthFailure } from '../../src/main/proxy/utils/errorClassification'
import { ToolCallingEngine } from '../../src/main/proxy/toolCalling/ToolCallingEngine'
import { ToolStreamParser } from '../../src/main/proxy/toolCalling/ToolStreamParser'
import { normalizeToolCallingConfig } from '../../src/shared/toolCalling'
import { CheckinManager } from '../../src/main/checkin/scheduler'

test('isAuthFailure does not mark generic 403 WAF/geo errors as permanent auth failures', () => {
  assert.equal(isAuthFailure(403, 'Cloudflare WAF blocked'), false)
  assert.equal(isAuthFailure(403, 'Region not supported'), false)
  assert.equal(isAuthFailure(403, 'Invalid API key provided'), true)
  assert.equal(isAuthFailure(401, 'Unauthorized'), true)
})

test('ToolCallingEngine applies customPromptTemplate even when diagnosticsEnabled is false', () => {
  const config = normalizeToolCallingConfig({
    mode: 'auto',
    diagnosticsEnabled: false,
    advanced: {
      customPromptTemplate: 'CUSTOM_WRAPPER::{{tool_names}}::{{tools}}',
    },
  })
  const engine = new ToolCallingEngine(config)
  const result = engine.transformRequest({
    request: {
      model: 'deepseek-v4.1-flash',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [
        {
          type: 'function',
          function: { name: 'get_weather', description: 'Weather', parameters: { type: 'object', properties: {} } },
        },
      ],
    },
    provider: {
      id: 'deepseek',
      name: 'DeepSeek',
      type: 'builtin',
      authType: 'token',
      apiEndpoint: 'https://chat.deepseek.com',
      headers: {},
      enabled: true,
      createdAt: 0,
      updatedAt: 0,
    },
    actualModel: 'deepseek-v4.1-flash',
  })

  const systemMsg = result.messages.find((m) => m.role === 'system')
  assert.ok(systemMsg && typeof systemMsg.content === 'string')
  assert.match(systemMsg.content, /^CUSTOM_WRAPPER::get_weather::/)
})

test('ToolStreamParser preserves trailing text after a tool call in the same chunk', () => {
  const parser = new ToolStreamParser({
    mode: 'managed',
    protocol: 'managed_bracket',
    shouldInjectPrompt: true,
    shouldParseResponse: true,
    toolChoicePolicy: { mode: 'auto' },
    tools: [{ name: 'get_weather', description: 'Weather', parameters: {} }],
    diagnostics: {
      adapterId: 'openai_standard',
      mode: 'managed',
      protocol: 'managed_bracket',
      declaredToolCount: 1,
      parsedToolCallCount: 0,
      invalidToolNames: [],
    },
  })

  const chunks = parser.push(
    'Before [function_calls][call:get_weather]{"city":"LA"}[/call][/function_calls] After',
    { id: 'c1', object: 'chat.completion.chunk', created: 0, model: 'test' },
    true,
  )

  const contentParts = chunks
    .map((c) => c.choices?.[0]?.delta?.content)
    .filter((v): v is string => typeof v === 'string')
  const toolCalls = chunks.flatMap((c) => c.choices?.[0]?.delta?.tool_calls || [])

  assert.equal(toolCalls.length, 1)
  assert.equal(toolCalls[0].function.name, 'get_weather')
  assert.equal(contentParts.join(''), 'Before  After')
})

test('CheckinManager isolates adapter exceptions and does not reschedule after stop()', async () => {
  const accounts: any[] = [
    { id: 'a1', providerId: 'p1', name: 'Bad', status: 'active', credentials: {} },
    { id: 'a2', providerId: 'p2', name: 'Good', status: 'active', credentials: {} },
  ]
  const updates: Array<{ id: string; patch: any }> = []
  const fakeStore: any = {
    getConfig: () => ({
      checkinConfig: { enabled: true, intervalMinutes: 60, jitterMinutes: 0, runOnStartup: false },
    }),
    getProviders: () => [
      { id: 'p1', enabled: true },
      { id: 'p2', enabled: true },
    ],
    getAccounts: () => accounts,
    getAccountsByProviderId: (pid: string) => accounts.filter((a) => a.providerId === pid),
    getAccountById: (id: string) => accounts.find((a) => a.id === id),
    updateAccount: (id: string, patch: any) => updates.push({ id, patch }),
    addLog: () => {},
  }

  const mgr = new CheckinManager({
    store: fakeStore,
    adapterLookup: (pid) =>
      pid === 'p1'
        ? {
            providerId: 'p1',
            refreshHourUtc8: 0,
            unit: 'pts',
            checkin: async () => {
              throw new Error('boom')
            },
          }
        : {
            providerId: 'p2',
            refreshHourUtc8: 0,
            unit: 'pts',
            checkin: async () => ({ status: 'checked-in', message: 'ok' }),
          },
  })

  const summary = await mgr.runCheckin({ force: true })
  assert.equal(summary.failed, 1)
  assert.equal(summary.checkedIn, 1)
  assert.equal(updates.length, 2)

  mgr.start()
  mgr.stop()
  assert.equal(mgr.getStatus().nextTickAt, null)
})

test('proxyPool, forwarder, AccountHealthManager, store recovery, statistics, and SSE hardening are in place', () => {
  const proxyPoolSource = readFileSync(resolve('src/main/proxy/utils/proxyPool.ts'), 'utf8')
  const forwarderSource = readFileSync(resolve('src/main/proxy/forwarder.ts'), 'utf8')
  const healthSource = readFileSync(resolve('src/main/health/AccountHealthManager.ts'), 'utf8')
  const storeSource = readFileSync(resolve('src/main/store/store.ts'), 'utf8')
  const handlersSource = readFileSync(resolve('src/main/ipc/handlers.ts'), 'utf8')
  const statsSource = readFileSync(resolve('src/main/proxy/routes/management/statistics.ts'), 'utf8')
  const webSource = readFileSync(resolve('src/web/server.ts'), 'utf8')

  assert.match(proxyPoolSource, /PROXY_HANDSHAKE_TIMEOUT_MS/)
  assert.match(proxyPoolSource, /MAX_AGENT_CACHE_SIZE/)
  assert.match(proxyPoolSource, /MAX_SOCKS5_FIELD_BYTES/)
  assert.match(proxyPoolSource, /outboundProxyPool\.selectProxy\(providerId\)/)
  assert.doesNotMatch(proxyPoolSource, /status === 403 \|\|/)
  assert.doesNotMatch(proxyPoolSource, /status === 429 \|\|/)
  assert.doesNotMatch(forwarderSource, /installOutboundProxyInterceptors\(axios\)/)
  assert.doesNotMatch(forwarderSource, /originalModel: request\.originalModel/)
  assert.match(healthSource, /account\.status === 'inactive'/)
  assert.match(storeSource, /this\.initializeDefaultModelMappings\(\)\s+await this\.initializeDefaultProviders\(\)/)
  assert.match(handlersSource, /await registerCoreHandlers\(transport, options\)/)
  assert.match(statsSource, /Number\.isFinite\(parsedPage\)/)
  assert.match(webSource, /MAX_SSE_CLIENTS/)
  assert.match(webSource, /MAX_SSE_CLIENT_BACKLOG_BYTES/)
})
