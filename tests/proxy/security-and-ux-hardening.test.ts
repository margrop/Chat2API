import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isSafeExternalUrl } from '../../src/main/utils/safeExternalUrl.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '../..')

test('isSafeExternalUrl allows only http and https protocols', () => {
  assert.equal(isSafeExternalUrl('https://github.com/margrop/Quota2API'), true)
  assert.equal(isSafeExternalUrl('http://127.0.0.1:8080/health'), true)
  assert.equal(isSafeExternalUrl('  https://example.com/path?a=1  '), true)

  assert.equal(isSafeExternalUrl('file:///etc/passwd'), false)
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false)
  assert.equal(isSafeExternalUrl('smb://evil.host/share'), false)
  assert.equal(isSafeExternalUrl('ms-msdt:/id PCWDiagnostic'), false)
  assert.equal(isSafeExternalUrl('data:text/html,<h1>hi</h1>'), false)
  assert.equal(isSafeExternalUrl(''), false)
  assert.equal(isSafeExternalUrl('not-a-url'), false)
})

test('store.ts never logs plaintext or encrypted account credentials', () => {
  const storeSource = fs.readFileSync(path.join(ROOT_DIR, 'src/main/store/store.ts'), 'utf8')
  assert.equal(storeSource.includes('oldCredentialsDecrypted'), false)
  assert.equal(storeSource.includes('encryptData input length'), false)
  assert.equal(storeSource.includes('savedCredentials'), false)
  assert.equal(storeSource.includes('[Store] Encrypted credentials:'), false)
})

test('IPC handlers and window manager enforce shared proxyServer singleton and openSafeExternalUrl', () => {
  const handlersSource = fs.readFileSync(path.join(ROOT_DIR, 'src/main/ipc/handlers.ts'), 'utf8')
  const windowManagerSource = fs.readFileSync(path.join(ROOT_DIR, 'src/main/window/manager.ts'), 'utf8')
  const indexSource = fs.readFileSync(path.join(ROOT_DIR, 'src/main/index.ts'), 'utf8')

  assert.equal(handlersSource.includes('new ProxyServer()'), false, 'handlers.ts must reuse shared proxyServer singleton')
  assert.equal(handlersSource.includes('proxyServer.isRunning()'), true)
  assert.equal(handlersSource.includes('openSafeExternalUrl'), true)
  assert.equal(handlersSource.includes('shell.openExternal'), false)

  assert.equal(windowManagerSource.includes('openSafeExternalUrl'), true)
  assert.equal(windowManagerSource.includes('shell.openExternal'), false)

  assert.equal(indexSource.includes('loadAppContent(recreated)'), true, 'macOS activate must load content into recreated window')
  assert.equal(indexSource.includes('proxyServer.stop()'), true, 'cleanup must stop running proxyServer')
})

test('UX consistency: Settings ?tab= deep-link, repository URLs, and zh/en i18n parity', () => {
  const settingsSource = fs.readFileSync(path.join(ROOT_DIR, 'src/renderer/src/pages/Settings.tsx'), 'utf8')
  const aboutSource = fs.readFileSync(path.join(ROOT_DIR, 'src/renderer/src/pages/About.tsx'), 'utf8')
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'))

  assert.equal(settingsSource.includes('useSearchParams'), true)
  assert.equal(aboutSource.includes('https://github.com/margrop/Quota2API'), true)
  assert.equal(aboutSource.includes('xiaoY233/Quota2API'), false)
  assert.equal(pkg.homepage, 'https://github.com/margrop/Quota2API')

  const zh = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'src/renderer/src/i18n/locales/zh-CN.json'), 'utf8'))
  const en = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'src/renderer/src/i18n/locales/en-US.json'), 'utf8'))
  assert.ok(zh.dashboard.proxyStartFailed && en.dashboard.proxyStartFailed)
  assert.ok(zh.quickActions.autoCheckin && en.quickActions.autoCheckin)
})
