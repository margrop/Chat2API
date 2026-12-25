import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

function read(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('date formatting uses i18n.language instead of hardcoded zh-CN/en-US locales', () => {
  const files = [
    'src/renderer/src/pages/ApiKeys.tsx',
    'src/renderer/src/components/providers/AccountList.tsx',
    'src/renderer/src/components/providers/AccountDetail.tsx',
    'src/renderer/src/components/logs/LogStats.tsx',
    'src/renderer/src/components/logs/LogList.tsx',
    'src/renderer/src/components/logs/RequestLogList.tsx',
    'src/renderer/src/components/logs/RequestLogDetail.tsx',
  ]
  for (const file of files) {
    const src = read(file)
    assert.ok(!src.includes("toLocaleString('zh-CN'"), `Hardcoded zh-CN in ${file}`)
    assert.ok(!src.includes("toLocaleDateString('zh-CN'"), `Hardcoded zh-CN in ${file}`)
    assert.ok(!src.includes("toLocaleString('en-US'"), `Hardcoded en-US in ${file}`)
    assert.ok(!src.includes("toLocaleTimeString('en-US'"), `Hardcoded en-US in ${file}`)
    assert.ok(src.includes('i18n.language'), `Expected i18n.language in ${file}`)
  }
})

test('WebAuthGate, ErrorBoundary, index.html, and settingsStore satisfy i18n and theme-flash fixes', () => {
  const webAuth = read('src/renderer/src/components/WebAuthGate.tsx')
  assert.ok(webAuth.includes('useTranslation'))
  assert.ok(!webAuth.includes('Enter your management password to continue'))

  const errorBoundary = read('src/renderer/src/components/ErrorBoundary.tsx')
  assert.ok(errorBoundary.includes("i18n.t('errorBoundary.title')"))
  assert.ok(!errorBoundary.includes('#1a1a1a'))
  assert.ok(errorBoundary.includes('bg-background'))

  const indexHtml = read('src/renderer/index.html')
  assert.ok(!indexHtml.includes('data-theme="dark"'))

  const settingsStore = read('src/renderer/src/stores/settingsStore.ts')
  assert.ok(!settingsStore.includes("language: 'en-US',"))
  assert.ok(settingsStore.includes("window.localStorage.getItem('quota2api-settings')"))
})

test('Settings, About, Sidebar, AccountList, RequestLogList, and dialogs satisfy responsive, dark-mode, and a11y fixes', () => {
  const settings = read('src/renderer/src/pages/Settings.tsx')
  assert.ok(settings.includes('overflow-x-auto'))
  assert.ok(settings.includes('aria-label={t('))

  const about = read('src/renderer/src/pages/About.tsx')
  assert.ok(about.includes('sm:grid-cols-2'))
  assert.ok(!about.includes("'Download failed'"))

  const sidebar = read('src/renderer/src/components/layout/Sidebar.tsx')
  assert.ok(sidebar.includes("t('settings.expandSidebar')"))
  assert.ok(sidebar.includes("t('settings.collapseSidebar')"))

  const accountList = read('src/renderer/src/components/providers/AccountList.tsx')
  assert.ok(accountList.includes('dark:bg-green-950/40'))
  assert.ok(accountList.includes('role="button"'))
  assert.ok(accountList.includes('tabIndex={0}'))
  assert.ok(accountList.includes('onKeyDown='))

  const requestLogList = read('src/renderer/src/components/logs/RequestLogList.tsx')
  assert.ok(requestLogList.includes('role="button"'))
  assert.ok(requestLogList.includes('tabIndex={0}'))
  assert.ok(requestLogList.includes('onKeyDown='))

  const healthCheck = read('src/renderer/src/components/settings/HealthCheckSettings.tsx')
  assert.ok(!/if \(loading\)\s*\{\s*return null\s*\}/.test(healthCheck))

  const checkin = read('src/renderer/src/components/settings/CheckinSettings.tsx')
  assert.ok(checkin.includes('useToast'))
  assert.ok(checkin.includes("t('settings.checkin.saveFailed')"))
  assert.ok(checkin.includes("t('settings.checkin.runFailed')"))
})
