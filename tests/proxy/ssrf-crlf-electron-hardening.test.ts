import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  isPrivateOrReservedIp,
  validateOutboundUrl,
  validateOutboundUrlSync,
} from '../../src/main/utils/outboundUrlValidator'
import { CustomProviderManager } from '../../src/main/providers/custom'
import { GenericTokenValidator } from '../../src/main/store/validator'
import { matchesUrlPattern } from '../../src/main/oauth/inAppLogin'
import {
  MAX_CURL_INPUT_LENGTH,
  parseCurlCommand,
  parseCurlForProvider,
} from '../../src/main/oauth/curlParser'

test('isPrivateOrReservedIp blocks loopback, link-local metadata, RFC1918, and IPv6 ULA/mapped IPv4', () => {
  for (const blocked of [
    '127.0.0.1',
    '127.255.255.254',
    '169.254.169.254',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.10',
    '0.0.0.0',
    '::1',
    '::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:7f00:1',
  ]) {
    assert.equal(isPrivateOrReservedIp(blocked), true, `Expected ${blocked} to be blocked`)
  }

  for (const allowed of ['1.1.1.1', '8.8.8.8', '93.184.216.34', '2606:4700:4700::1111']) {
    assert.equal(isPrivateOrReservedIp(allowed), false, `Expected ${allowed} to be allowed`)
  }
})

test('validateOutboundUrl blocks DNS-resolved private IPs and supports QUOTA2API_ALLOW_PRIVATE_NETWORK override', async () => {
  const prev = process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK
  try {
    delete process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK

    assert.equal(validateOutboundUrlSync('http://127.0.0.1:11434/v1').valid, false)
    assert.equal(validateOutboundUrlSync('http://169.254.169.254/latest/meta-data').valid, false)
    assert.equal(validateOutboundUrlSync('http://localhost:8080/hook').valid, false)
    assert.equal(validateOutboundUrlSync('http://metadata.google.internal/computeMetadata').valid, false)

    const dnsRebindBlocked = await validateOutboundUrl('https://evil-rebind.example.com/hook', {
      dnsLookup: async () => [{ address: '169.254.169.254', family: 4 }],
    })
    assert.equal(dnsRebindBlocked.valid, false)

    const dnsPublicAllowed = await validateOutboundUrl('https://api.example.com/v1', {
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
    })
    assert.equal(dnsPublicAllowed.valid, true)

    process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK = 'true'
    assert.equal(validateOutboundUrlSync('http://127.0.0.1:11434/v1').valid, true)
    assert.equal((await validateOutboundUrl('http://localhost:11434/v1')).valid, true)
  } finally {
    if (prev === undefined) delete process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK
    else process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK = prev
  }
})

test('CustomProviderManager.validateHeaders rejects CR/LF in both header keys and values', () => {
  assert.equal(CustomProviderManager.validateHeaders({ 'X-Custom': 'safe-value' }).valid, true)
  assert.equal(CustomProviderManager.validateHeaders({ 'X-Bad\rKey': 'ok' }).valid, false)
  assert.equal(CustomProviderManager.validateHeaders({ 'X-Bad\nKey': 'ok' }).valid, false)
  assert.equal(CustomProviderManager.validateHeaders({ 'X-Ok': 'val\r\nInjected: 1' }).valid, false)
  assert.equal(CustomProviderManager.validateHeaders({ 'X-Ok': 'val\nInjected: 1' }).valid, false)
})

test('GenericTokenValidator blocks private/metadata apiEndpoint before sending token', async () => {
  const prev = process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK
  try {
    delete process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK
    const validator = new GenericTokenValidator('http://169.254.169.254/latest')
    const res = await validator.validate({ apiKey: 'secret-token' })
    assert.equal(res.valid, false)
    assert.ok(res.error?.includes('blocked'))
  } finally {
    if (prev === undefined) delete process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK
    else process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK = prev
  }
})

test('parseCurlCommand and parseCurlForProvider enforce MAX_CURL_INPUT_LENGTH guard', () => {
  const oversized = `curl 'https://chat.deepseek.com/api' -H 'Authorization: Bearer ${'a'.repeat(MAX_CURL_INPUT_LENGTH)}'`
  assert.throws(() => parseCurlCommand(oversized), /maximum length/i)
  const parsed = parseCurlForProvider(oversized, 'deepseek')
  assert.equal(parsed.success, false)
  assert.ok(parsed.error?.includes('maximum allowed length'))
})

test('Electron windows, CSP, and InAppLogin satisfy sandbox, partition, and non-RegExp hardening', () => {
  const root = process.cwd()
  const windowMgr = readFileSync(join(root, 'src/main/window/manager.ts'), 'utf8')
  assert.match(windowMgr, /sandbox:\s*true/)

  const trayWin = readFileSync(join(root, 'src/main/tray/TrayWindow.ts'), 'utf8')
  assert.match(trayWin, /sandbox:\s*true/)
  assert.match(trayWin, /webSecurity:\s*true/)
  assert.match(trayWin, /setWindowOpenHandler/)
  assert.match(trayWin, /will-navigate/)

  const indexHtml = readFileSync(join(root, 'src/renderer/index.html'), 'utf8')
  assert.match(indexHtml, /http-equiv="Content-Security-Policy"/)

  const inAppLogin = readFileSync(join(root, 'src/main/oauth/inAppLogin.ts'), 'utf8')
  assert.ok(!inAppLogin.includes('persist:oauth-'))
  assert.match(inAppLogin, /clearStorageData/)
  assert.ok(!inAppLogin.includes('new RegExp('))

  // Linear wildcard matching handles edge cases cleanly
  assert.equal(matchesUrlPattern('https://chat.deepseek.com/api/v0/chat', '*://chat.deepseek.com/api/*'), true)
  assert.equal(matchesUrlPattern('https://evil.example.com/chat.deepseek.com/api/x', '*://chat.deepseek.com/api/*'), false)
})
