import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

import { storeManager } from '../../src/main/store/store.ts'
import { ProxyServer } from '../../src/main/proxy/server.ts'
import { checkinManager } from '../../src/main/checkin/index.ts'

async function startMockUpstreamServer(): Promise<{
  server: http.Server
  baseUrl: string
  requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: any }>
}> {
  const requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: any }> = []

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      let parsed: any = raw
      try {
        parsed = raw ? JSON.parse(raw) : null
      } catch {
        // keep raw
      }
      requests.push({
        method: req.method || 'GET',
        url: req.url || '/',
        headers: req.headers,
        body: parsed,
      })

      if (req.url === '/v1/chat/completions' && req.method === 'POST') {
        if (parsed?.stream) {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          })
          const chunk1 = {
            id: 'chatcmpl-mock-stream',
            object: 'chat.completion.chunk',
            created: 1700000000,
            model: parsed.model || 'e2e-mock-model',
            choices: [{ index: 0, delta: { role: 'assistant', content: 'Hello ' }, finish_reason: null }],
          }
          const chunk2 = {
            id: 'chatcmpl-mock-stream',
            object: 'chat.completion.chunk',
            created: 1700000000,
            model: parsed.model || 'e2e-mock-model',
            choices: [{ index: 0, delta: { content: 'from E2E!' }, finish_reason: 'stop' }],
          }
          res.write(`data: ${JSON.stringify(chunk1)}\n\n`)
          res.write(`data: ${JSON.stringify(chunk2)}\n\n`)
          res.write('data: [DONE]\n\n')
          res.end()
          return
        }

        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            id: 'chatcmpl-mock-1',
            object: 'chat.completion',
            created: 1700000000,
            model: parsed?.model || 'e2e-mock-model',
            choices: [
              {
                index: 0,
                message: { role: 'assistant', content: 'E2E non-stream reply' },
                finish_reason: 'stop',
              },
            ],
            usage: { prompt_tokens: 5, completion_tokens: 4, total_tokens: 9 },
          })
        )
        return
      }

      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'not found' }))
    })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const addr = server.address() as AddressInfo
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
    requests,
  }
}

async function getFreePort(): Promise<number> {
  const probe = http.createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', () => resolve()))
  const port = (probe.address() as AddressInfo).port
  await new Promise<void>((resolve) => probe.close(() => resolve()))
  return port
}

test('P0 HTTP E2E: ProxyServer OpenAI forwarding (non-stream + SSE), API Key auth, and Management Check-in API', async () => {
  await storeManager.initialize()

  const upstream = await startMockUpstreamServer()
  const proxyServer = new ProxyServer()
  let proxyStarted = false

  try {
    const proxyPort = await getFreePort()
    const apiKey = 'sk-e2e-valid-key-123456'
    const mgmtSecret = 'mgmt_e2e_secret_987654'
    const now = Date.now()

    storeManager.updateConfig({
      proxyHost: '127.0.0.1',
      proxyPort,
      enableApiKey: true,
      apiKeys: [
        {
          id: 'key-e2e-1',
          name: 'E2E Key',
          key: apiKey,
          enabled: true,
          createdAt: now,
          usageCount: 0,
        },
      ],
      managementApi: {
        enableManagementApi: true,
        managementApiSecret: mgmtSecret,
      },
    })

    const customProviderId = 'e2e-mock-openai'
    storeManager.addProvider({
      id: customProviderId,
      name: 'E2E Mock OpenAI',
      type: 'custom',
      authType: 'token',
      apiEndpoint: `${upstream.baseUrl}/v1`,
      chatPath: '/chat/completions',
      headers: { 'Content-Type': 'application/json' },
      enabled: true,
      supportedModels: ['e2e-mock-model'],
      modelMappings: { 'e2e-mock-model': 'e2e-mock-model' },
      createdAt: now,
      updatedAt: now,
    })

    storeManager.addAccount({
      id: 'acc-e2e-upstream-1',
      providerId: customProviderId,
      name: 'e2e-upstream-acc',
      credentials: { token: 'upstream-secret-token' },
      status: 'active',
      createdAt: now,
      updatedAt: now,
      requestCount: 0,
      todayUsed: 0,
    })

    proxyStarted = await proxyServer.start(proxyPort, '127.0.0.1')
    assert.equal(proxyStarted, true, 'ProxyServer should start on ephemeral port')

    const baseUrl = `http://127.0.0.1:${proxyPort}`

    // 1. Public health check & CORS preflight
    const healthRes = await fetch(`${baseUrl}/health`)
    assert.equal(healthRes.status, 200, `health: ${healthRes.status} ${await healthRes.clone().text()}`)
    const healthBody = (await healthRes.json()) as any
    assert.equal(healthBody.status, 'running')

    const corsRes = await fetch(`${baseUrl}/v1/chat/completions`, { method: 'OPTIONS' })
    assert.equal(corsRes.status, 204)
    assert.match(corsRes.headers.get('access-control-allow-headers') || '', /X-Management-Secret/)

    // 2. Fail-closed API Key auth enforcement
    const unauthRes = await fetch(`${baseUrl}/v1/models`)
    assert.equal(unauthRes.status, 401)

    const wrongKeyRes = await fetch(`${baseUrl}/v1/models`, {
      headers: { Authorization: 'Bearer sk-wrong-key' },
    })
    assert.equal(wrongKeyRes.status, 401)

    // 3. /v1/models with valid API key includes our custom E2E model
    const modelsRes = await fetch(`${baseUrl}/v1/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    })
    assert.equal(modelsRes.status, 200, `models: ${modelsRes.status} ${await modelsRes.clone().text()}`)
    const modelsJson = (await modelsRes.json()) as any
    assert.ok(
      Array.isArray(modelsJson.data) && modelsJson.data.some((m: any) => m.id === 'e2e-mock-model'),
      'e2e-mock-model should be listed in /v1/models'
    )

    // 4. Empty / non-object body guard returns 400
    const badBodyRes = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: '[]',
    })
    assert.equal(badBodyRes.status, 400)

    // 5. Non-streaming /v1/chat/completions E2E forwarding to Mock Upstream
    const chatRes = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'e2e-mock-model',
        messages: [{ role: 'user', content: 'Say hello' }],
        stream: false,
      }),
    })
    const chatText = await chatRes.text()
    assert.equal(chatRes.status, 200, `Expected 200 from /v1/chat/completions, got ${chatRes.status}: ${chatText}`)
    const chatJson = JSON.parse(chatText) as any
    assert.equal(chatJson.choices?.[0]?.message?.content, 'E2E non-stream reply')
    assert.equal(upstream.requests.length, 1)
    assert.equal(upstream.requests[0].headers.authorization, 'Bearer upstream-secret-token')

    // 6. Streaming SSE /v1/chat/completions E2E forwarding
    const streamRes = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'e2e-mock-model',
        messages: [{ role: 'user', content: 'Stream hello' }],
        stream: true,
      }),
    })
    assert.equal(streamRes.status, 200, `stream: ${streamRes.status} ${await streamRes.clone().text()}`)
    const sseText = await streamRes.text()
    assert.match(sseText, /Hello /)
    assert.match(sseText, /from E2E!/)
    assert.match(sseText, /data: \[DONE\]/)

    // 7. Management API /v0/management/checkin/* auth & lifecycle E2E
    const mgmtUnauth = await fetch(`${baseUrl}/v0/management/checkin/status`)
    assert.equal(mgmtUnauth.status, 401)

    const mgmtStatusRes = await fetch(`${baseUrl}/v0/management/checkin/status`, {
      headers: { Authorization: `Bearer ${mgmtSecret}` },
    })
    assert.equal(mgmtStatusRes.status, 200, `mgmtStatus: ${mgmtStatusRes.status} ${await mgmtStatusRes.clone().text()}`)
    const mgmtStatusJson = (await mgmtStatusRes.json()) as any
    assert.equal(mgmtStatusJson.success, true)
    assert.equal(mgmtStatusJson.data.status.supportedProviders.length, 8)

    const mgmtUpdateRes = await fetch(`${baseUrl}/v0/management/checkin/config`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${mgmtSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ enabled: false, intervalMinutes: 180, jitterMinutes: 5 }),
    })
    assert.equal(mgmtUpdateRes.status, 200, `mgmtUpdate: ${mgmtUpdateRes.status} ${await mgmtUpdateRes.clone().text()}`)
    const mgmtUpdateJson = (await mgmtUpdateRes.json()) as any
    assert.equal(mgmtUpdateJson.data.config.enabled, false)
    assert.equal(mgmtUpdateJson.data.config.intervalMinutes, 180)
    assert.equal(mgmtUpdateJson.data.config.jitterMinutes, 5)

    // 8. Trigger /v0/management/checkin/run E2E with a real modelscope account (no cookie -> no-activity, no external network)
    storeManager.addAccount({
      id: 'acc-e2e-ms-1',
      providerId: 'modelscope',
      name: 'e2e-ms-account',
      credentials: { token: 'ms-e2e-token' },
      status: 'active',
      createdAt: now,
      updatedAt: now,
      requestCount: 0,
      todayUsed: 0,
    })

    const mgmtRunRes = await fetch(`${baseUrl}/v0/management/checkin/run`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mgmtSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ providerId: 'modelscope', force: true }),
    })
    assert.equal(mgmtRunRes.status, 200, `mgmtRun: ${mgmtRunRes.status} ${await mgmtRunRes.clone().text()}`)
    const mgmtRunJson = (await mgmtRunRes.json()) as any
    assert.equal(mgmtRunJson.success, true)
    assert.equal(mgmtRunJson.data.total, 1)
    assert.equal(mgmtRunJson.data.noActivity, 1)
    assert.equal(mgmtRunJson.data.results[0].providerId, 'modelscope')
    assert.equal(mgmtRunJson.data.results[0].status, 'no-activity')
  } finally {
    checkinManager.stop()
    if (proxyStarted) {
      await proxyServer.stop()
    }
    await new Promise<void>((resolve) => upstream.server.close(() => resolve()))
  }
})
