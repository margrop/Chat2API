import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { OutboundProxyPool, parseProxyUrlList } from '../../src/main/proxy/utils/proxyPool'

describe('Outbound Multi-Proxy Pool', () => {
  it('parses valid HTTP/HTTPS/SOCKS5 proxy URLs and filters invalid entries', () => {
    const urlsDefault = parseProxyUrlList(`
      socks5://warp:1080,
      http://user:pass@10.0.0.2:7890/
      http://169.254.169.254:80/
      https://proxy.example.com:8443
      ftp://invalid.example.com:21
      not-a-url
      socks5://warp:1080
    `)
    assert.deepEqual(urlsDefault, [
      'socks5://warp:1080',
      'https://proxy.example.com:8443',
    ])
    const urlsWithPrivate = parseProxyUrlList(
      'http://user:pass@10.0.0.2:7890/',
      { allowPrivateNetwork: true },
    )
    assert.deepEqual(urlsWithPrivate, ['http://user:pass@10.0.0.2:7890'])
  })

  it('rotates proxies via round-robin and skips proxies in failure cooldown', () => {
    const pool = new OutboundProxyPool()
    const t0 = 1_700_000_000_000
    pool.configure({
      enabled: true,
      urls: ['socks5://p1:1080', 'socks5://p2:1080', 'http://p3:8080'],
      strategy: 'round-robin',
      cooldownSeconds: 60,
    })

    assert.equal(pool.selectProxy(undefined, t0), 'socks5://p1:1080')
    assert.equal(pool.selectProxy(undefined, t0), 'socks5://p2:1080')

    // Mark p1 as failed; subsequent calls should skip p1 until cooldown expires
    pool.markProxyFailed('socks5://p1:1080', 60, t0)
    assert.equal(pool.isProxyInCooldown('socks5://p1:1080', t0 + 10_000), true)

    const pickedDuringCooldown = new Set([
      pool.selectProxy(undefined, t0 + 10_000),
      pool.selectProxy(undefined, t0 + 10_000),
      pool.selectProxy(undefined, t0 + 10_000),
    ])
    assert.equal(pickedDuringCooldown.has('socks5://p1:1080'), false)
    assert.equal(pickedDuringCooldown.has('socks5://p2:1080'), true)
    assert.equal(pickedDuringCooldown.has('http://p3:8080'), true)

    // After cooldown expires, p1 re-enters rotation
    assert.equal(pool.isProxyInCooldown('socks5://p1:1080', t0 + 61_000), false)
  })

  it('supports per-provider proxy overrides and env variable fallback', () => {
    const prevEnv = process.env.QUOTA2API_PROXY_URLS
    try {
      process.env.QUOTA2API_PROXY_URLS = 'socks5://warp:1080,http://backup:8080'
      const pool = new OutboundProxyPool()
      assert.deepEqual(pool.getEffectiveUrls(), ['socks5://warp:1080', 'http://backup:8080'])

      pool.configure({
        enabled: true,
        urls: ['http://global:8080'],
        providerOverrides: {
          perplexity: ['socks5://warp:1080'],
        },
      })
      assert.deepEqual(pool.getEffectiveUrls('perplexity'), ['socks5://warp:1080'])
      assert.deepEqual(pool.getEffectiveUrls('deepseek'), ['http://global:8080'])
    } finally {
      if (prevEnv === undefined) delete process.env.QUOTA2API_PROXY_URLS
      else process.env.QUOTA2API_PROXY_URLS = prevEnv
    }
  })
})
