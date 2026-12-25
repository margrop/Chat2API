import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

test('extension manifest uses optional_host_permissions and removes broad parent domains', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8'))

  assert.ok(Array.isArray(manifest.host_permissions))
  assert.ok(!manifest.host_permissions.includes('http://*/*'))
  assert.ok(!manifest.host_permissions.includes('https://*/*'))
  assert.ok(!manifest.host_permissions.includes('https://*.aliyun.com/*'))
  assert.ok(!manifest.host_permissions.includes('https://*.xiaomi.com/*'))
  assert.ok(manifest.host_permissions.includes('https://*.tongyi.aliyun.com/*'))
  assert.ok(manifest.host_permissions.includes('https://*.xiaomimimo.com/*'))

  assert.ok(Array.isArray(manifest.optional_host_permissions))
  assert.ok(manifest.optional_host_permissions.includes('http://*/*'))
  assert.ok(manifest.optional_host_permissions.includes('https://*/*'))
})

test('extension popup narrows domains/allowlists, warns on plaintext HTTP, and omits token from JSON body', () => {
  const popupJs = fs.readFileSync(path.join(ROOT, 'extension/popup.js'), 'utf8')
  const popupHtml = fs.readFileSync(path.join(ROOT, 'extension/popup.html'), 'utf8')

  // Narrowed domains (no bare aliyun.com or xiaomi.com)
  assert.ok(!popupJs.includes("'aliyun.com'"))
  assert.ok(!popupJs.includes("'xiaomi.com'"))
  assert.ok(popupJs.includes("'tongyi.aliyun.com'"))
  assert.ok(popupJs.includes("'xiaomimimo.com'"))

  // Allowlist-based cookie & localStorage extraction
  assert.ok(popupJs.includes('cookieNames:'))
  assert.ok(popupJs.includes('localStorageKeys:'))
  assert.ok(popupJs.includes('allowedNames.has(c.name)'))
  assert.ok(!popupJs.includes('window.localStorage.length'))

  // On-demand origin permission request
  assert.ok(popupJs.includes('chrome.permissions.contains'))
  assert.ok(popupJs.includes('chrome.permissions.request'))

  // Plaintext HTTP warning and explicit confirmation
  assert.ok(popupHtml.includes('id="httpWarningBox"'))
  assert.ok(popupHtml.includes('id="confirmInsecureHttp"'))
  assert.ok(popupJs.includes('isInsecureHttp'))
  assert.ok(popupJs.includes('confirmInsecureHttp.checked'))

  // No duplicate token in JSON body, Authorization header retained
  assert.ok(popupJs.includes("headers['Authorization'] = `Bearer ${effectiveToken}`"))
  assert.ok(!popupJs.includes('token: effectiveToken'))

  // Does not persist authToken in chrome.storage.local
  assert.ok(!/chrome\.storage\.local\.set\(\{[^}]*authToken/s.test(popupJs))
})
