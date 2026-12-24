import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseBatchAccountsInput,
  computeCredentialFingerprint,
} from '../../src/main/oauth/batchImport'

describe('Batch Account Import Parser', () => {
  it('parses multi-line plain tokens and Name|Token rows while ignoring comments', () => {
    const input = `
      # DeepSeek pool
      acct-alpha|tok_alpha_111
      acct-beta,tok_beta_222
      tok_gamma_333
    `
    const res = parseBatchAccountsInput('deepseek', input, 'DS')
    assert.equal(res.failedLines.length, 0)
    assert.equal(res.items.length, 3)
    assert.equal(res.items[0].name, 'acct-alpha')
    assert.equal(res.items[0].credentials.token, 'tok_alpha_111')
    assert.equal(res.items[1].name, 'acct-beta')
    assert.equal(res.items[1].credentials.token, 'tok_beta_222')
    assert.equal(res.items[2].name, 'DS-3')
    assert.equal(res.items[2].credentials.token, 'tok_gamma_333')
  })

  it('maps provider-specific primary fields and multi-field rows (GLM, Mimo, MiniMax)', () => {
    const glm = parseBatchAccountsInput('glm', 'glm-1|refresh_xyz')
    assert.equal(glm.items[0].credentials.refresh_token, 'refresh_xyz')

    const mimo = parseBatchAccountsInput('mimo', 'mimo-1|st_1|uid_2|ph_3\nst_4|uid_5|ph_6')
    assert.equal(mimo.items.length, 2)
    assert.deepEqual(mimo.items[0].credentials, {
      service_token: 'st_1',
      user_id: 'uid_2',
      ph_token: 'ph_3',
    })
    assert.deepEqual(mimo.items[1].credentials, {
      service_token: 'st_4',
      user_id: 'uid_5',
      ph_token: 'ph_6',
    })

    const mm = parseBatchAccountsInput('minimax', 'mm-1|jwt_1|real_99')
    assert.deepEqual(mm.items[0].credentials, { token: 'jwt_1', realUserID: 'real_99' })
  })

  it('parses JSON array and multi-block cURL commands', () => {
    const jsonRes = parseBatchAccountsInput(
      'qwen',
      JSON.stringify([
        { name: 'Qwen-A', ticket: 't_111', dailyLimit: 500 },
        't_222',
      ])
    )
    assert.equal(jsonRes.items.length, 2)
    assert.equal(jsonRes.items[0].credentials.ticket, 't_111')
    assert.equal(jsonRes.items[0].dailyLimit, 500)
    assert.equal(jsonRes.items[1].credentials.ticket, 't_222')

    const curlRes = parseBatchAccountsInput(
      'deepseek',
      `curl 'https://chat.deepseek.com/api/v0/me' -H 'authorization: Bearer ds_1'

curl 'https://chat.deepseek.com/api/v0/me' -H 'authorization: Bearer ds_2'`
    )
    assert.equal(curlRes.items.length, 2)
    assert.equal(curlRes.items[0].credentials.token, 'ds_1')
    assert.equal(curlRes.items[1].credentials.token, 'ds_2')
  })

  it('produces order-independent credential fingerprints for deduplication', () => {
    const fp1 = computeCredentialFingerprint({ b: '2', a: '1' })
    const fp2 = computeCredentialFingerprint({ a: '1', b: '2' })
    assert.equal(fp1, fp2)
  })
})
