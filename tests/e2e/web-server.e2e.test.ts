import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Ensure standalone Web runtime & isolated temp data dir before importing server
const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat2api-web-e2e-data-'))
const tempStaticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat2api-web-e2e-static-'))
fs.writeFileSync(
  path.join(tempStaticDir, 'index.html'),
  '<!doctype html><html><head><title>Chat2API Web</title></head><body><div id="root"></div></body></html>',
  'utf8'
)

process.env.CHAT2API_RUNTIME = 'web'
process.env.CHAT2API_DATA_DIR = tempDataDir

import { startWebServer, type RunningWebServer } from '../../src/web/server'
import { IpcChannels } from '../../src/shared/ipcChannels'

describe('Standalone Web / Docker Server E2E', () => {
  let webServer: RunningWebServer
  let baseUrl: string
  const password = 'test-web-password-123'
  let sessionCookie = ''

  before(async () => {
    webServer = await startWebServer({
      port: 0,
      host: '127.0.0.1',
      staticDir: tempStaticDir,
      webPassword: password,
      autoStartProxy: true,
      startBackgroundSchedulers: false,
    })
    baseUrl = `http://127.0.0.1:${webServer.port}`
  })

  after(async () => {
    await webServer.close()
    fs.rmSync(tempDataDir, { recursive: true, force: true })
    fs.rmSync(tempStaticDir, { recursive: true, force: true })
  })

  it('serves the built renderer SPA at GET /', async () => {
    const res = await fetch(`${baseUrl}/`)
    assert.equal(res.status, 200)
    const html = await res.text()
    assert.ok(html.includes('Chat2API Web'))
  })

  it('enforces Web password authentication on /api/web/rpc and supports cookie login', async () => {
    const statusBefore = await fetch(`${baseUrl}/api/web/auth/status`)
    assert.equal(statusBefore.status, 200)
    const statusJson = (await statusBefore.json()) as { authRequired: boolean; authenticated: boolean }
    assert.equal(statusJson.authRequired, true)
    assert.equal(statusJson.authenticated, false)

    // Unauthenticated RPC must be rejected with 401
    const unauthRpc = await fetch(`${baseUrl}/api/web/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: IpcChannels.APP_GET_VERSION, args: [] }),
    })
    assert.equal(unauthRpc.status, 401)

    // Wrong password rejected
    const badLogin = await fetch(`${baseUrl}/api/web/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password' }),
    })
    assert.equal(badLogin.status, 401)

    // Correct password sets session cookie
    const goodLogin = await fetch(`${baseUrl}/api/web/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })
    assert.equal(goodLogin.status, 200)
    const setCookie = goodLogin.headers.get('set-cookie')
    assert.ok(setCookie && setCookie.includes('chat2api_web_session='))
    sessionCookie = setCookie.split(';')[0]

    const statusAfter = await fetch(`${baseUrl}/api/web/auth/status`, {
      headers: { Cookie: sessionCookie },
    })
    const statusAfterJson = (await statusAfter.json()) as { authenticated: boolean }
    assert.equal(statusAfterJson.authenticated, true)
  })

  it('executes shared IPC handlers over /api/web/rpc and persists data to FileStore', async () => {
    const invoke = async (channel: string, args: unknown[] = []) => {
      const res = await fetch(`${baseUrl}/api/web/rpc`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: sessionCookie,
        },
        body: JSON.stringify({ channel, args }),
      })
      assert.equal(res.status, 200)
      const json = (await res.json()) as { ok: boolean; result: any }
      assert.equal(json.ok, true)
      return json.result
    }

    const version = await invoke(IpcChannels.APP_GET_VERSION)
    assert.equal(typeof version, 'string')
    assert.ok(version.length > 0)

    const builtinProviders = await invoke(IpcChannels.PROVIDERS_GET_BUILTIN)
    assert.ok(Array.isArray(builtinProviders) && builtinProviders.length > 0)

    const config = await invoke(IpcChannels.CONFIG_GET)
    assert.equal(typeof config.proxyPort, 'number')

    // Verify FileStore persisted data.json into CHAT2API_DATA_DIR
    assert.ok(fs.existsSync(path.join(tempDataDir, 'data.json')))

    // Desktop-only in-app OAuth returns a friendly non-crashing error in Web mode
    const oauthRes = await invoke(IpcChannels.OAUTH_START_IN_APP_LOGIN, [
      { providerId: 'deepseek', providerType: 'deepseek' },
    ])
    assert.equal(oauthRes.success, false)
    assert.ok(String(oauthRes.error).toLowerCase().includes('web mode'))
  })

  it('serves /health, /api/health, and /v1/models on the same port and keeps Web UI alive when proxy is stopped', async () => {
    const healthRes = await fetch(`${baseUrl}/health`)
    assert.equal(healthRes.status, 200)
    const healthJson = (await healthRes.json()) as { status: string }
    assert.equal(healthJson.status, 'running')

    const apiHealthRes = await fetch(`${baseUrl}/api/health`)
    assert.equal(apiHealthRes.status, 200)

    const modelsRes = await fetch(`${baseUrl}/v1/models`)
    assert.equal(modelsRes.status, 200)
    const modelsJson = (await modelsRes.json()) as { object: string; data: unknown[] }
    assert.equal(modelsJson.object, 'list')

    // Stop proxy via Web RPC
    const stopRes = await fetch(`${baseUrl}/api/web/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ channel: IpcChannels.PROXY_STOP, args: [] }),
    })
    assert.equal(stopRes.status, 200)

    // /v1/models should now return 503 while Web UI and /api/web/rpc remain online
    const stoppedModels = await fetch(`${baseUrl}/v1/models`)
    assert.equal(stoppedModels.status, 503)

    const uiStillAlive = await fetch(`${baseUrl}/`)
    assert.equal(uiStillAlive.status, 200)

    // Restart proxy via Web RPC
    const startRes = await fetch(`${baseUrl}/api/web/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ channel: IpcChannels.PROXY_START, args: [] }),
    })
    assert.equal(startRes.status, 200)

    const restartedModels = await fetch(`${baseUrl}/v1/models`)
    assert.equal(restartedModels.status, 200)
  })
})
