import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

test('Sidebar wires navigation blocker to navigationStore.setPendingNavigation without dead pendingHref', () => {
  const sidebarSource = readFileSync(resolve('src/renderer/src/components/layout/Sidebar.tsx'), 'utf8')
  assert.match(sidebarSource, /setPendingNavigation\(\(\) => navigate\(href\)\)/)
  assert.doesNotMatch(sidebarSource, /pendingHref/)
})

test('settingsStore, ProxyConfigForm, and LoadBalanceConfig persist settings to backend and sync on hydration', () => {
  const settingsStore = readFileSync(resolve('src/renderer/src/stores/settingsStore.ts'), 'utf8')
  const proxyConfigForm = readFileSync(resolve('src/renderer/src/components/proxy/ProxyConfigForm.tsx'), 'utf8')
  const loadBalanceConfig = readFileSync(resolve('src/renderer/src/components/proxy/LoadBalanceConfig.tsx'), 'utf8')

  for (const field of ['minimizeToTray', 'closeBehavior', 'enableNotifications', 'logLevel', 'logRetentionDays', 'maxLogs']) {
    assert.match(settingsStore, new RegExp(`config\\.update\\(\\{\\s*${field}:`))
  }
  assert.match(settingsStore, /redactSensitiveData:\s*enabled/)
  assert.match(proxyConfigForm, /enableCors:\s*newConfig\.enableCors/)
  assert.match(proxyConfigForm, /corsOrigin:\s*newConfig\.corsOrigin/)
  assert.match(proxyConfigForm, /\[proxyConfig\.port,\s*proxyConfig\.host,\s*proxyConfig\.enableCors,\s*proxyConfig\.corsOrigin,\s*hasChanges\]/)
  assert.match(loadBalanceConfig, /accountWeights:\s*accountWeightsRecord/)
  assert.match(loadBalanceConfig, /\[loadBalanceStrategy,\s*accountWeights,\s*hasChanges\]/)
})

test('DataManagement uses dynamic app version, exports backend config, validates import JSON, and closes reset dialog on cancel', () => {
  const dmSource = readFileSync(resolve('src/renderer/src/components/settings/DataManagement.tsx'), 'utf8')
  assert.doesNotMatch(dmSource, /version:\s*'1\.1\.2'/)
  assert.match(dmSource, /electronAPI\?\.app\?\.getVersion/)
  assert.match(dmSource, /appConfig:\s*safeAppConfig/)
  assert.match(dmSource, /if \(!hasSettings && !hasAppConfig\)/)
  assert.match(dmSource, /setIsResetDialogOpen\(false\)/)
  assert.doesNotMatch(dmSource, /onClick=\{\(\) => \{\}\}/)
})
