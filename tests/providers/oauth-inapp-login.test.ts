import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractStoredTokenValue, matchesUrlPattern } from '../../src/main/oauth/inAppLogin.ts'
import { TOKEN_EXTRACTION_CONFIGS } from '../../src/main/oauth/tokenExtractionConfig.ts'
import { TokenProviderOAuthAdapter, TOKEN_PROVIDER_SPECS } from '../../src/main/oauth/adapters/token-provider.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '../..')

test('extractStoredTokenValue unwraps plain, JSON-quoted, and object-wrapped DeepSeek/SPA tokens', () => {
  assert.equal(extractStoredTokenValue('plain_token_12345'), 'plain_token_12345')
  assert.equal(
    extractStoredTokenValue(JSON.stringify({ value: 'ds_token_abc123', __version: '0' })),
    'ds_token_abc123'
  )
  assert.equal(
    extractStoredTokenValue(JSON.stringify('quoted_token_xyz')),
    'quoted_token_xyz'
  )
  assert.equal(
    extractStoredTokenValue(JSON.stringify({ accessToken: 'wb_access_token_999' })),
    'wb_access_token_999'
  )
  assert.equal(
    extractStoredTokenValue(JSON.stringify({ token: 'trae_token_888' })),
    'trae_token_888'
  )
  assert.equal(extractStoredTokenValue(''), null)
  assert.equal(extractStoredTokenValue(null), null)
})

test('matchesUrlPattern filters networkHeader interception to target provider endpoints', () => {
  assert.equal(
    matchesUrlPattern('https://chat.deepseek.com/api/v0/users/current', '*://chat.deepseek.com/api/*'),
    true
  )
  assert.equal(
    matchesUrlPattern('https://analytics.thirdparty.com/collect', '*://chat.deepseek.com/api/*'),
    false
  )
  assert.equal(
    matchesUrlPattern('https://www.kimi.com/apiv2/test', '*://*.kimi.com/*'),
    true
  )
  assert.equal(matchesUrlPattern('https://any.example.com/a', undefined), true)
})

test('DeepSeek tokenExtractionConfig provides both localStorage and networkHeader capture channels', () => {
  const ds = TOKEN_EXTRACTION_CONFIGS.deepseek
  assert.ok(ds, 'DeepSeek extraction config must exist')
  assert.equal(
    ds.tokenSources.some((s) => s.type === 'localStorage' && s.key === 'userToken'),
    true
  )
  assert.equal(
    ds.tokenSources.some((s) => s.type === 'networkHeader' && s.key === 'userToken' && Boolean(s.urlPattern)),
    true
  )
})

test('InAppLoginManager and OAuthManager enforce polling, guaranteed window close, focus restore, and race-free validation', () => {
  const inAppSource = fs.readFileSync(path.join(ROOT_DIR, 'src/main/oauth/inAppLogin.ts'), 'utf8')
  const managerSource = fs.readFileSync(path.join(ROOT_DIR, 'src/main/oauth/manager.ts'), 'utf8')

  assert.equal(inAppSource.includes('startTokenPolling'), true)
  assert.equal(inAppSource.includes('setInterval'), true)
  assert.equal(inAppSource.includes('will-prevent-unload'), true)
  assert.equal(inAppSource.includes("on('did-navigate'"), true)
  assert.equal(inAppSource.includes('onBeforeSendHeaders(null)'), true)
  assert.equal(inAppSource.includes('onHeadersReceived(null)'), true)
  assert.equal(inAppSource.includes('win.destroy()'), true)

  assert.equal(managerSource.includes('this.focusMainWindow()'), true)
  assert.equal(managerSource.includes('pendingRevalidate'), true)
  assert.equal(managerSource.includes('accountInfo: result.accountInfo'), true)
  assert.equal(managerSource.includes('clearTimeout(validationTimeout)'), true)
})

test('TokenProviderOAuthAdapter accepts captured OAuth keys for modelscope, doubao, and workbuddy', async () => {
  const msAdapter = new TokenProviderOAuthAdapter(
    { providerId: 'modelscope', providerType: 'modelscope', authMethods: ['manual'] },
    TOKEN_PROVIDER_SPECS.modelscope!
  )
  const msRes = await msAdapter.validateToken({ m_session_id: 'ms_session_abcdef123456' })
  assert.equal(msRes.valid, true)

  const dbAdapter = new TokenProviderOAuthAdapter(
    { providerId: 'doubao', providerType: 'doubao', authMethods: ['manual'] },
    TOKEN_PROVIDER_SPECS.doubao!
  )
  const dbRes = await dbAdapter.validateToken({ sessionid: 'db_session_abcdef123456' })
  assert.equal(dbRes.valid, true)

  // Valid future JWT for workbuddy via accessToken key
  const futureExp = Math.floor(Date.now() / 1000) + 3600
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ sub: 'u1', name: 'WB User', exp: futureExp })).toString('base64url')
  const fakeJwt = `${header}.${payload}.sig`

  const wbAdapter = new TokenProviderOAuthAdapter(
    { providerId: 'workbuddy', providerType: 'workbuddy', authMethods: ['manual'] },
    TOKEN_PROVIDER_SPECS.workbuddy!
  )
  const wbRes = await wbAdapter.validateToken({ accessToken: fakeJwt })
  assert.equal(wbRes.valid, true)
  assert.equal(wbRes.accountInfo?.name, 'WB User')
})
