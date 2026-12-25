import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FileStore } from '../../src/main/store/fileStore'
import {
  isForbiddenObjectKey,
  maskConfig,
  maskProxyUrl,
  maskSensitiveObject,
  maskSensitiveValue,
} from '../../src/main/utils/configMasking'
import { OutboundProxyPool } from '../../src/main/proxy/utils/proxyPool'
import { DEFAULT_CONFIG } from '../../src/main/store/types'

test('FileStore rejects __proto__, constructor, and prototype in dot-path and object operations', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'q2a-issue34-'))
  try {
    const store = new FileStore<Record<string, unknown>>({
      cwd: tmpDir,
      name: 'proto-test',
      defaults: { config: { port: 8080 } },
    })

    for (const badKey of [
      '__proto__',
      '__proto__.polluted',
      'config.__proto__.polluted',
      'constructor',
      'constructor.prototype.polluted',
      'prototype',
      'config.prototype.x',
    ]) {
      assert.throws(() => store.get(badKey), /Forbidden store key segment/)
      assert.throws(() => store.set(badKey, 'evil'), /Forbidden store key segment/)
      assert.throws(() => store.delete(badKey), /Forbidden store key segment/)
      assert.throws(() => store.has(badKey), /Forbidden store key segment/)
    }

    assert.equal(({} as Record<string, unknown>).polluted, undefined)

    // Inherited Object.prototype properties must not be returned via hasOwnProperty guard
    assert.equal(store.get('toString'), undefined)
    assert.equal(store.get('valueOf', 'fallback'), 'fallback')
    assert.equal(store.get('config.toString'), undefined)
    assert.equal(store.has('toString'), false)

    // Object-form set with __proto__ own property must be rejected
    const payload = JSON.parse('{"__proto__":{"polluted":true}}')
    assert.throws(() => store.set(payload), /Forbidden store key/)
    assert.equal(({} as Record<string, unknown>).polluted, undefined)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('maskProxyUrl and configMasking redact secrets, webhooks, tokens, passwords, and proxy userinfo', () => {
  assert.equal(
    maskProxyUrl('http://alice:s3cr3t@proxy.example.com:8080'),
    'http://***:***@proxy.example.com:8080'
  )
  assert.equal(
    maskProxyUrl('socks5://onlyuser@10.0.0.2:1080'),
    'socks5://***@10.0.0.2:1080'
  )
  assert.equal(maskProxyUrl('http://127.0.0.1:7890'), 'http://127.0.0.1:7890')

  const config = {
    ...DEFAULT_CONFIG,
    managementApi: {
      ...DEFAULT_CONFIG.managementApi,
      managementApiSecret: 'mgmt-super-secret',
    },
    apiKeys: [
      {
        id: 'k1',
        name: 'Key 1',
        key: 'sk-live-12345',
        enabled: true,
        createdAt: Date.now(),
        usageCount: 0,
      },
    ],
    outboundProxyPool: {
      enabled: true,
      urls: ['http://user1:pass1@1.2.3.4:8080', 'socks5://u2:p2@5.6.7.8:1080'],
      strategy: 'round-robin' as const,
      cooldownSeconds: 60,
      providerOverrides: {
        deepseek: ['http://dsuser:dspass@9.9.9.9:3128'],
      },
    },
  }

  const masked = maskConfig(config)
  assert.equal((masked.managementApi as Record<string, unknown>).managementApiSecret, '***')
  assert.equal((masked.apiKeys as Array<Record<string, unknown>>)[0].key, '***')

  const maskedPool = masked.outboundProxyPool as {
    urls: string[]
    providerOverrides: Record<string, string[]>
  }
  assert.deepEqual(maskedPool.urls, [
    'http://***:***@1.2.3.4:8080',
    'socks5://***:***@5.6.7.8:1080',
  ])
  assert.deepEqual(maskedPool.providerOverrides.deepseek, ['http://***:***@9.9.9.9:3128'])

  const webhookObj = maskSensitiveObject({
    webhookSecret: 'whsec_123',
    webhookUrl: 'https://hooks.example.com/services/T00/B00/XXXX',
    apiToken: 'tok_abc',
    dbPassword: 'pw_xyz',
    normalField: 'visible',
  })
  assert.equal(webhookObj.webhookSecret, '***')
  assert.equal(webhookObj.webhookUrl, '***')
  assert.equal(webhookObj.apiToken, '***')
  assert.equal(webhookObj.dbPassword, '***')
  assert.equal(webhookObj.normalField, 'visible')

  assert.equal(maskSensitiveValue('whsec_direct', 'webhookSecret'), '***')
  assert.equal(maskSensitiveValue('https://hooks.example.com/secret', 'webhookUrl'), '***')
  assert.equal(isForbiddenObjectKey('__proto__'), true)
  assert.equal(isForbiddenObjectKey('constructor'), true)
  assert.equal(isForbiddenObjectKey('prototype'), true)
  assert.equal(isForbiddenObjectKey('proxyPort'), false)
})

test('OutboundProxyPool.getStatus masks proxy URL userinfo in urls and cooldowns', () => {
  const pool = new OutboundProxyPool()
  const rawUrl = 'http://proxyuser:proxypass@198.51.100.10:8080'
  pool.configure({
    enabled: true,
    urls: [rawUrl],
    strategy: 'round-robin',
    cooldownSeconds: 60,
  })
  pool.markProxyFailed(rawUrl)

  const status = pool.getStatus()
  assert.equal(status.enabled, true)
  assert.deepEqual(status.urls, ['http://***:***@198.51.100.10:8080'])
  assert.ok(!status.urls[0].includes('proxyuser'))
  assert.ok(!status.urls[0].includes('proxypass'))
  assert.deepEqual(Object.keys(status.cooldowns), ['http://***:***@198.51.100.10:8080'])
  assert.ok(status.cooldowns['http://***:***@198.51.100.10:8080'] > 0 && status.cooldowns['http://***:***@198.51.100.10:8080'] <= 60)
})

test('IPC handlers enforce STORE_* allowlist, Web RPC credential redaction, and hasOwnProperty in management config', () => {
  const handlersSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/main/ipc/handlers.ts'),
    'utf8'
  )
  assert.match(handlersSrc, /ALLOWED_STORE_GET_KEYS/)
  assert.match(handlersSrc, /ALLOWED_STORE_SET_KEYS/)
  assert.match(handlersSrc, /ALLOWED_STORE_DELETE_KEYS/)
  assert.match(handlersSrc, /Boolean\(includeCredentials\)\s*&&\s*!isWebRuntime\(\)/)
  assert.match(handlersSrc, /MANAGEMENT_API_GET_CONFIG[\s\S]*?isWebRuntime\(\)/)

  const mgmtConfigSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/main/proxy/routes/management/config.ts'),
    'utf8'
  )
  assert.doesNotMatch(mgmtConfigSrc, /!\(key in config\)/)
  assert.match(mgmtConfigSrc, /Object\.prototype\.hasOwnProperty\.call\(config,\s*key\)/)
})
