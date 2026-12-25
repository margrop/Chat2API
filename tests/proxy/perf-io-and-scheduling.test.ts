import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

test('chat.ts uses debounced recordAccountUsage and gates JSON.stringify(request) behind includeBodies', () => {
  const src = readFileSync(join(process.cwd(), 'src/main/proxy/routes/chat.ts'), 'utf8')
  assert.match(src, /storeManager\.recordAccountUsage\(account\.id\)/)
  assert.match(src, /const includeBodies = Boolean\(config\.requestLogConfig\?\.includeBodies\)/)
  assert.match(src, /const serializedRequestBody = includeBodies \? JSON\.stringify\(request\) : undefined/)
})

test('store.ts debounces statistics/usage flushes, skips idle session writes, and reads raw logLevel', () => {
  const src = readFileSync(join(process.cwd(), 'src/main/store/store.ts'), 'utf8')
  assert.match(src, /recordAccountUsage\(accountId: string/)
  assert.match(src, /flushAccountUsageAndStats\(\): void/)
  assert.match(src, /if \(removedCount > 0\) \{\s*this\.store!\.set\('sessions', remainingSessions\)/)
  const shouldRecordIdx = src.indexOf('private shouldRecordLog(')
  assert.ok(shouldRecordIdx !== -1)
  const shouldRecordBody = src.slice(shouldRecordIdx, shouldRecordIdx + 300)
  assert.ok(!shouldRecordBody.includes('normalizeConfig('))
})

test('loadbalancer.ts filters accounts without decrypting credentials and only decrypts the selected account', () => {
  const src = readFileSync(join(process.cwd(), 'src/main/proxy/loadbalancer.ts'), 'utf8')
  assert.match(src, /getAccountsByProviderId\(provider\.id,\s*false\)/)
  assert.match(src, /getAccountById\(selected\.account\.id,\s*true\)/)
})

test('FileStore and NDJSON log managers use randomized atomic tmp writes and max flush interval', () => {
  const fileStoreSrc = readFileSync(join(process.cwd(), 'src/main/store/fileStore.ts'), 'utf8')
  assert.match(fileStoreSrc, /crypto\.randomBytes\(6\)\.toString\('hex'\)/)
  assert.match(fileStoreSrc, /fs\.unlinkSync\(tmpPath\)/)

  for (const rel of ['src/main/appLogs/manager.ts', 'src/main/requestLogs/manager.ts']) {
    const src = readFileSync(join(process.cwd(), rel), 'utf8')
    assert.match(src, /maxPersistDelayMs/)
    assert.match(src, /renameSync\(tmpFile,\s*this\.logFile\)/)
    assert.match(src, /unlinkSync\(tmpFile\)/)
  }

  const appLogSrc = readFileSync(join(process.cwd(), 'src/main/appLogs/manager.ts'), 'utf8')
  assert.ok(!appLogSrc.includes('this.logs.reduce<AppLogStats>'))
})

test('Renderer avoids JSON.stringify polling, decouples checkAllStatus, and parallelizes getEffectiveModels', () => {
  const reqLogSrc = readFileSync(join(process.cwd(), 'src/renderer/src/components/logs/RequestLogList.tsx'), 'utf8')
  assert.ok(!reqLogSrc.includes('JSON.stringify(result) !== JSON.stringify(logsRef.current)'))

  const dashSrc = readFileSync(join(process.cwd(), 'src/renderer/src/stores/dashboardStore.ts'), 'utf8')
  assert.match(dashSrc, /options\?: \{ checkProviderStatus\?: boolean \}/)
  assert.match(dashSrc, /options\?\.checkProviderStatus/)

  const modelListSrc = readFileSync(join(process.cwd(), 'src/renderer/src/components/models/ModelList.tsx'), 'utf8')
  assert.match(modelListSrc, /Promise\.all\(/)
})
