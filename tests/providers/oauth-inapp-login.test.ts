import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodeJwtPayload, extractStoredTokenValue, matchesUrlPattern } from '../../src/main/oauth/inAppLogin.ts'
import { TOKEN_EXTRACTION_CONFIGS } from '../../src/main/oauth/tokenExtractionConfig.ts'
import { TokenProviderOAuthAdapter, TOKEN_PROVIDER_SPECS } from '../../src/main/oauth/adapters/token-provider.ts'
import { ZaiAdapter } from '../../src/main/oauth/adapters/zai.ts'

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
  // Pre-login DeepSeek localStorage placeholder must not be treated as a token
  assert.equal(extractStoredTokenValue(JSON.stringify({ value: null, __version: '0' })), null)
  assert.equal(extractStoredTokenValue(JSON.stringify({ value: '', __version: '0' })), null)
  assert.equal(extractStoredTokenValue(JSON.stringify({})), null)
})

test('decodeJwtPayload and ZaiAdapter decode base64url JWTs containing - and _ characters', async () => {
  // Craft a payload whose base64url encoding contains both '-' and '_'
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payloadObj = { id: '>>>???~~~', email: 'u@e.com' }
  const payloadB64Url = Buffer.from(JSON.stringify(payloadObj)).toString('base64url')
  assert.equal(payloadB64Url.includes('-') && payloadB64Url.includes('_'), true)
  const jwt = `${header}.${payloadB64Url}.sig`

  const decoded = decodeJwtPayload(jwt)
  assert.ok(decoded)
  assert.equal(decoded?.id, payloadObj.id)
  assert.equal(decoded?.email, payloadObj.email)

  const zaiAdapter = new ZaiAdapter({
    providerId: 'zai',
    providerType: 'zai',
    authMethods: ['manual'],
  })
  const res = await zaiAdapter.validateToken({ token: jwt })
  assert.equal(res.valid, true)
  assert.equal(res.accountInfo?.userId, payloadObj.id)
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
  assert.equal(inAppSource.includes('fetchWithSession'), true)
  assert.equal(inAppSource.includes('did-create-window'), true)

  assert.equal(managerSource.includes('this.focusMainWindow()'), true)
  assert.equal(managerSource.includes('pendingRevalidate'), true)
  assert.equal(managerSource.includes('accountInfo: result.accountInfo'), true)
  assert.equal(managerSource.includes('clearTimeout(validationTimeout)'), true)
  assert.equal(managerSource.includes('FAILED_VALIDATION_COOLDOWN_MS'), true)
  assert.equal(managerSource.includes('validateViaLoginSession'), true)
  assert.equal(managerSource.includes("providerType === 'minimax'"), true)
  assert.equal(managerSource.includes("app.focus({ steal: true })"), true)

  const baseAdapterSource = fs.readFileSync(path.join(ROOT_DIR, 'src/main/oauth/adapters/base.ts'), 'utf8')
  assert.equal(baseAdapterSource.includes(".replace(/-/g, '+').replace(/_/g, '/')"), true)
})

test('OAuth adapters avoid unsupported zstd Accept-Encoding and Kimi/Qwen/Mimo extraction configs include fallbacks', () => {
  const adapterFiles = ['deepseek.ts', 'glm.ts', 'kimi.ts', 'minimax.ts', 'qwen.ts', 'qwen-ai.ts', 'zai.ts']
  for (const file of adapterFiles) {
    const src = fs.readFileSync(path.join(ROOT_DIR, 'src/main/oauth/adapters', file), 'utf8')
    assert.equal(src.includes('zstd'), false, `${file} must not request zstd encoding from Node axios`)
  }

  const kimi = TOKEN_EXTRACTION_CONFIGS.kimi
  assert.equal(kimi.tokenSources.some((s) => s.type === 'cookie' && s.key === 'kimi-auth'), true)
  assert.equal(kimi.tokenSources.some((s) => s.type === 'localStorage' && s.key === 'access_token'), true)

  const minimax = TOKEN_EXTRACTION_CONFIGS.minimax
  assert.equal(
    minimax.tokenSources.some((s) => s.type === 'networkHeader' && s.headerName === 'token'),
    true
  )

  const checkerSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/main/providers/checker.ts'), 'utf8')
  assert.equal(checkerSrc.includes('zstd'), false, 'checker.ts must not request zstd encoding')
  assert.equal(checkerSrc.includes('DEEPSEEK_CHECK_HEADERS'), true)
  assert.equal(checkerSrc.includes('fetchJsonViaElectronNet'), true)

  const minimaxAdapterSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/main/oauth/adapters/minimax.ts'), 'utf8')
  assert.equal(minimaxAdapterSrc.includes('/v1/api/user/device/register'), true)

  const addProviderSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/renderer/src/components/providers/AddProviderDialog.tsx'),
    'utf8'
  )
  assert.equal(addProviderSrc.includes("'qwen-ai': 'token'"), true)
  assert.equal(addProviderSrc.includes("'zai': 'token'"), true)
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
