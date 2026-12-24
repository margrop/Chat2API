import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseCurlCommand,
  parseCurlForProvider,
  extractCredentialsForProvider,
  detectProviderTypeFromHost,
} from '../../src/main/oauth/curlParser'

describe('cURL & Browser Credential Parser', () => {
  it('parses POSIX bash Copy as cURL with Bearer token for DeepSeek', () => {
    const curl = `curl 'https://chat.deepseek.com/api/v0/users/current' \\
  -H 'accept: */*' \\
  -H 'authorization: Bearer ds_live_token_abc123' \\
  -H 'user-agent: Mozilla/5.0'`

    const result = parseCurlForProvider(curl)
    assert.equal(result.success, true)
    assert.equal(result.providerType, 'deepseek')
    assert.equal(result.detectedProviderType, 'deepseek')
    assert.equal(result.credentials.token, 'ds_live_token_abc123')
    assert.deepEqual(result.missingFields, [])
  })

  it('parses Windows cmd Copy as cURL with ^ escapes for Mimo multi-cookie', () => {
    const curl = `curl ^"https://aistudio.xiaomimimo.com/api/chat^" ^
  -H ^"cookie: serviceToken=st_123; userId=u_456; xiaomichatbot_ph=ph_789^" ^
  -H ^"origin: https://aistudio.xiaomimimo.com^"`

    const result = parseCurlForProvider(curl, 'mimo')
    assert.equal(result.success, true)
    assert.equal(result.credentials.service_token, 'st_123')
    assert.equal(result.credentials.user_id, 'u_456')
    assert.equal(result.credentials.ph_token, 'ph_789')
  })

  it('parses -b cookie flag for GLM, Qwen, and Perplexity', () => {
    const glm = parseCurlForProvider(
      `curl 'https://chatglm.cn/chatglm/backend-api/v1/user' -b 'chatglm_refresh_token=glm_ref_999'`,
      'glm'
    )
    assert.equal(glm.success, true)
    assert.equal(glm.credentials.refresh_token, 'glm_ref_999')

    const qwen = parseCurlForProvider(
      `curl 'https://www.qianwen.com/api/me' --cookie 'foo=bar; tongyi_sso_ticket=qwen_ticket_xyz'`,
      'qwen'
    )
    assert.equal(qwen.success, true)
    assert.equal(qwen.credentials.ticket, 'qwen_ticket_xyz')

    const pplx = parseCurlForProvider(
      `curl 'https://www.perplexity.ai/api/auth/session' -H 'Cookie: __Secure-next-auth.session-token=pplx_sess_001'`,
      'perplexity'
    )
    assert.equal(pplx.success, true)
    assert.equal(pplx.credentials.sessionToken, 'pplx_sess_001')
  })

  it('extracts JSON-wrapped DeepSeek userToken and MiniMax localStorage fields', () => {
    const ds = extractCredentialsForProvider('deepseek', {
      localStorage: {
        userToken: JSON.stringify({ value: 'ds_from_ls_777', __version: '0' }),
      },
    })
    assert.equal(ds.success, true)
    assert.equal(ds.credentials.token, 'ds_from_ls_777')

    const mm = extractCredentialsForProvider('minimax', {
      localStorage: {
        _token: '"mm_tok_888"',
        user_detail_agent: JSON.stringify({ realUserID: 'real_u_999' }),
      },
    })
    assert.equal(mm.success, true)
    assert.equal(mm.credentials.token, 'mm_tok_888')
    assert.equal(mm.credentials.realUserID, 'real_u_999')
  })

  it('supports Kimi, Qwen-AI, and Doubao extraction and host detection', () => {
    assert.equal(detectProviderTypeFromHost('https://www.kimi.com/chat/123'), 'kimi')
    assert.equal(detectProviderTypeFromHost('chat.qwen.ai'), 'qwen-ai')
    assert.equal(detectProviderTypeFromHost('www.doubao.com'), 'doubao')

    const kimi = parseCurlForProvider(
      `curl 'https://www.kimi.com/api/chat' -H 'Cookie: kimi-auth=kimi_jwt_111'`,
      'kimi'
    )
    assert.equal(kimi.success, true)
    assert.equal(kimi.credentials.token, 'kimi_jwt_111')

    const doubao = parseCurlForProvider(
      `curl 'https://www.doubao.com/samantha/chat' -H 'Cookie: sessionid=db_sess_1; passport_csrf_token=csrf_2'`,
      'doubao'
    )
    assert.equal(doubao.success, true)
    assert.ok(doubao.credentials.cookie.includes('sessionid=db_sess_1'))
  })

  it('returns clear error when required credentials are missing', () => {
    const parsed = parseCurlCommand(`curl 'https://chat.deepseek.com/api/v0/ping'`)
    assert.equal(parsed.host, 'chat.deepseek.com')

    const res = parseCurlForProvider(`curl 'https://chat.deepseek.com/api/v0/ping'`, 'deepseek')
    assert.equal(res.success, false)
    assert.deepEqual(res.missingFields, ['token'])
    assert.ok(res.error && res.error.includes('token'))
  })
})
