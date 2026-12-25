import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FileStore } from '../../src/main/store/fileStore.ts'
import {
  appendImmutable,
  appendSessionMessageImmutable,
  mergeStatisticsImmutable,
  removeWhereImmutable,
  replaceAtImmutable,
  upsertSystemPromptImmutable,
} from '../../src/main/store/domains/immutability.ts'

const read = (relPath: string): string => readFileSync(join(process.cwd(), relPath), 'utf8')

test('dead legacy files and deprecated tool parsers are removed', () => {
  const removedPaths = [
    'src/main/tray.ts',
    'src/main/proxy/utils/cacheManager.ts',
    'src/main/proxy/utils/asyncStore.ts',
    'src/main/proxy/utils/unifiedToolParser.ts',
    'src/main/proxy/services/promptInjectionService.ts',
    'src/main/proxy/services/promptGenerator.ts',
    'src/main/proxy/adapters/prompt',
    'src/main/proxy/prompt',
    'src/main/proxy/utils/streamToolHandler.ts',
    'src/main/proxy/utils/toolParser.ts',
    'src/main/proxy/promptToolUse.ts',
    'src/main/types/ali-oss.d.ts',
    'src/renderer/src/hooks/usePerformance.ts',
    'src/renderer/src/components/providers/LoginGuideDialog.tsx',
    'src/renderer/src/components/logs/LogList.tsx',
    'src/renderer/src/components/logs/LogDetail.tsx',
    'src/renderer/src/components/logs/LogDetailModal.tsx',
    'src/renderer/src/components/logs/LogFilter.tsx',
    'src/renderer/src/components/logs/LogRow.tsx',
    'src/renderer/src/components/logs/LogStats.tsx',
    'src/renderer/src/components/ui/progress.tsx',
  ]

  for (const relPath of removedPaths) {
    assert.equal(existsSync(join(process.cwd(), relPath)), false, `${relPath} should be deleted`)
  }
})

test('FileStore.get and store getter return defensive clones instead of mutable internal references', () => {
  const dir = mkdtempSync(join(tmpdir(), 'q2a-immut-'))
  try {
    const store = new FileStore<{ nested: { items: string[] } }>({
      cwd: dir,
      name: 'test-immut',
      defaults: { nested: { items: ['a'] } },
    })

    const nested = store.get('nested')
    nested.items.push('mutated')
    assert.deepEqual(store.get('nested').items, ['a'])

    const full = store.store
    full.nested.items.push('mutated-full')
    assert.deepEqual(store.get('nested').items, ['a'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('store domain immutability helpers never mutate input arrays or objects', () => {
  const original = [1, 2, 3]
  assert.deepEqual(appendImmutable(original, 4), [1, 2, 3, 4])
  assert.deepEqual(replaceAtImmutable(original, 1, 20), [1, 20, 3])
  assert.deepEqual(removeWhereImmutable(original, (n) => n === 2), [1, 3])
  assert.deepEqual(original, [1, 2, 3])

  const stats = {
    totalRequests: 10,
    successRequests: 9,
    failedRequests: 1,
    totalLatency: 1000,
    modelUsage: { 'gpt-4': 10 },
    providerUsage: { deepseek: 10 },
    accountUsage: { acc1: 10 },
    dailyStats: {
      '2026-12-25': {
        date: '2026-12-25',
        totalRequests: 2,
        successRequests: 2,
        failedRequests: 0,
        totalLatency: 200,
        modelUsage: {},
        providerUsage: {},
      },
    },
    lastUpdated: 1,
  }
  const nextStats = mergeStatisticsImmutable(
    stats,
    { totalRequests: 11, successRequests: 10, totalLatency: 1150 },
    '2026-12-25'
  )
  assert.equal(stats.dailyStats['2026-12-25'].totalRequests, 2)
  assert.equal(nextStats.dailyStats['2026-12-25'].totalRequests, 3)

  const sessions = [
    {
      id: 's1',
      providerId: 'deepseek',
      accountId: 'a1',
      messages: [{ role: 'user' as const, content: 'hi' }],
      createdAt: 1,
      lastActiveAt: 1,
      status: 'active' as const,
    },
  ]
  const res = appendSessionMessageImmutable(
    sessions,
    's1',
    { role: 'assistant', content: 'hello' },
    2
  )
  assert.equal(sessions[0].messages.length, 1)
  assert.equal(res.updated?.messages.length, 2)

  const prompts = [
    {
      id: 'p1',
      name: 'Default',
      description: 'desc',
      prompt: 'body',
      type: 'general' as const,
      isBuiltin: false,
      createdAt: 1,
      updatedAt: 1,
    },
  ]
  const nextPrompts = upsertSystemPromptImmutable(prompts, { ...prompts[0], name: 'Updated' })
  assert.equal(prompts[0].name, 'Default')
  assert.equal(nextPrompts[0].name, 'Updated')
})

test('forwarder, package.json, electron.vite.config, run-tests, and ci.yml reflect chore cleanup', () => {
  const forwarder = read('src/main/proxy/forwarder.ts')
  assert.doesNotMatch(forwarder, /import http2 from 'http2'/)
  assert.doesNotMatch(forwarder, /transformedStream\.end\s*=/)
  assert.match(forwarder, /attachStreamCleanup\(/)

  const pkg = JSON.parse(read('package.json'))
  for (const dep of ['koa-router', 'ali-oss', 'recharts', 'js-sha3']) {
    assert.equal(dep in pkg.dependencies, false, `${dep} should be removed from dependencies`)
  }
  assert.ok(pkg.dependencies['form-data'], 'form-data should be explicitly declared')
  for (const devDep of ['@types/koa-router', '@types/react-window', 'canvas']) {
    assert.equal(devDep in pkg.devDependencies, false, `${devDep} should be removed from devDependencies`)
  }

  const electronVite = read('electron.vite.config.ts')
  assert.doesNotMatch(electronVite, /'koa-router'/)
  assert.match(electronVite, /'@shared':\s*resolve\(__dirname,\s*'src\/shared'\)/)

  const runTests = read('scripts/run-tests.js')
  assert.match(runTests, /mode === 'all'[\s\S]*runWebE2E\(\)/)
  assert.match(runTests, /e2e:web/)

  const ci = read('.github/workflows/ci.yml')
  assert.match(ci, /npm run build:extension/)
})
