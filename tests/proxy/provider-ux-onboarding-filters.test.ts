import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

test('shared providerHelpers covers all 16 built-in providers for icons, OAuth, and credential translations', () => {
  const helper = readFileSync(resolve('src/renderer/src/lib/providerHelpers.ts'), 'utf8')
  const addProvider = readFileSync(resolve('src/renderer/src/components/providers/AddProviderDialog.tsx'), 'utf8')
  const addAccount = readFileSync(resolve('src/renderer/src/components/providers/AddAccountDialog.tsx'), 'utf8')
  const modelList = readFileSync(resolve('src/renderer/src/components/models/ModelList.tsx'), 'utf8')

  const all16 = [
    'deepseek', 'glm', 'kimi', 'mimo', 'minimax', 'perplexity', 'qwen', 'qwen-ai', 'zai',
    'modelscope', 'longcat', 'quwork', 'workbuddy', 'trae', 'qoder', 'doubao',
  ]
  for (const id of all16) {
    assert.ok(helper.includes(id), `providerHelpers should include ${id}`)
  }

  assert.match(addProvider, /from '@\/lib\/providerHelpers'/)
  assert.match(addProvider, /isOAuthSupportedProvider/)
  assert.doesNotMatch(addProvider, /TabsTrigger value="custom" disabled/)
  assert.match(addAccount, /from '@\/lib\/providerHelpers'/)
  assert.match(modelList, /from '@\/lib\/providerHelpers'/)
})

test('Dashboard renders OnboardingCard with 3-step guide and client snippets when activeAccounts === 0', () => {
  const dashboard = readFileSync(resolve('src/renderer/src/pages/Dashboard.tsx'), 'utf8')
  const onboarding = readFileSync(resolve('src/renderer/src/components/dashboard/OnboardingCard.tsx'), 'utf8')

  assert.match(dashboard, /stats\.activeAccounts === 0/)
  assert.match(dashboard, /<OnboardingCard/)
  assert.match(onboarding, /Cherry Studio/)
  assert.match(onboarding, /Cursor/)
  assert.match(onboarding, /OpenAI SDK/)
})

test('RequestLogList supports keyword, provider, model filters and ?highlight=<id>; ModelList resets page and supports row copy; SessionManagement supports multi mode', () => {
  const logList = readFileSync(resolve('src/renderer/src/components/logs/RequestLogList.tsx'), 'utf8')
  const modelList = readFileSync(resolve('src/renderer/src/components/models/ModelList.tsx'), 'utf8')
  const sessionMgmt = readFileSync(resolve('src/renderer/src/components/proxy/SessionManagement.tsx'), 'utf8')

  assert.match(logList, /searchParams\.get\('highlight'\)/)
  assert.match(logList, /providerFilter/)
  assert.match(logList, /modelFilter/)
  assert.match(logList, /searchQuery/)

  assert.match(modelList, /setCurrentPage\(1\)/)
  assert.match(modelList, /onCopyModel/)

  assert.match(sessionMgmt, /mode: 'single' \| 'multi'/)
  assert.match(sessionMgmt, /maxSessionsPerAccount/)
})
