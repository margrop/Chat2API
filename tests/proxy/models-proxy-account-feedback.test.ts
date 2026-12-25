import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

test('ModelMappingConfig fixes edit button label, wildcard prefill, and DeepSeek default model', () => {
  const source = readFileSync(resolve('src/renderer/src/components/proxy/ModelMappingConfig.tsx'), 'utf8')
  assert.doesNotMatch(source, /editingMapping \? t\('providers\.updateSuccess'\) : t\('common\.add'\)/)
  assert.match(source, /editingMapping \? t\('common\.save'\)/)
  assert.match(source, /handleOpenDialog\(undefined,\s*example\.pattern\)/)
  assert.match(source, /actualModel:\s*'deepseek-v4\.1-flash'/)
  assert.doesNotMatch(source, /actualModel:\s*'deepseek-v4-flash'/)
  assert.match(source, /wildcardExamplePrefix/)
  assert.match(source, /wildcardExampleSuffix/)
  assert.match(source, /wildcardExampleMiddle/)
})

test('Models page fetches providers and accounts on mount for direct /models navigation', () => {
  const source = readFileSync(resolve('src/renderer/src/pages/Models.tsx'), 'utf8')
  assert.match(source, /useProvidersStore/)
  assert.match(source, /providers\?\.getAll/)
  assert.match(source, /accounts\?\.getAll/)
})

test('Header and ProxyStatus handle proxy start/stop failures accurately without hardcoded English or wrong titles', () => {
  const headerSource = readFileSync(resolve('src/renderer/src/components/layout/Header.tsx'), 'utf8')
  const proxyStatusSource = readFileSync(resolve('src/renderer/src/components/proxy/ProxyStatus.tsx'), 'utf8')

  assert.match(headerSource, /const stopped = await window\.electronAPI\.proxy\.stop\(\)/)
  assert.match(headerSource, /const started = await window\.electronAPI\.proxy\.start\(\)/)
  assert.match(headerSource, /dashboard\.proxyStartFailed/)
  assert.match(headerSource, /dashboard\.proxyStopFailed/)
  assert.match(headerSource, /Loader2/)
  assert.doesNotMatch(headerSource, />\.\.\.</)

  assert.doesNotMatch(proxyStatusSource, /Unable to stop proxy service/)
  assert.match(proxyStatusSource, /dashboard\.proxyStartFailed/)
  assert.match(proxyStatusSource, /dashboard\.proxyStopFailed/)
  assert.match(proxyStatusSource, /proxy\.requestStatistics/)
  assert.doesNotMatch(proxyStatusSource, /<CardTitle>\{t\('logs\.title'\)\}<\/CardTitle>/)
})

test('AccountList, ModelEditor, and BatchImportDialog avoid window.confirm, add confirmation/toasts, and show failed line details', () => {
  const accountList = readFileSync(resolve('src/renderer/src/components/providers/AccountList.tsx'), 'utf8')
  const modelEditor = readFileSync(resolve('src/renderer/src/components/models/ModelEditor.tsx'), 'utf8')
  const batchImport = readFileSync(resolve('src/renderer/src/components/providers/BatchImportDialog.tsx'), 'utf8')

  assert.doesNotMatch(accountList, /window\.confirm/)
  assert.doesNotMatch(modelEditor, /window\.confirm/)
  assert.match(accountList, /setAccountToDelete\(account\)/)
  assert.match(accountList, /providers\.clickToAddAccount/)
  assert.doesNotMatch(accountList, /providers\.clickToAddProvider/)
  assert.match(accountList, /providers\.clearChatsFailed/)
  assert.match(batchImport, /failedLines\.map/)
  assert.match(batchImport, /providers\.batchFailedDetails/)
})

test('ToolCallingPanel and ManagementApiSettings provide error feedback and accurate default port/host', () => {
  const toolPanel = readFileSync(resolve('src/renderer/src/components/models/ToolCallingPanel.tsx'), 'utf8')
  const mgmtApi = readFileSync(resolve('src/renderer/src/components/settings/ManagementApiSettings.tsx'), 'utf8')

  assert.match(toolPanel, /setSmokeError/)
  assert.match(toolPanel, /useToast/)
  assert.match(mgmtApi, /useState<number>\(8080\)/)
  assert.doesNotMatch(mgmtApi, /8181/)
  assert.match(mgmtApi, /useToast/)
  assert.match(mgmtApi, /proxyHost/)
})
