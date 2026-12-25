import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  detectLegacyChat2Api,
  runLegacyChat2ApiMigration,
  type MigrationStoreAdapter,
} from '../../src/main/store/migration/chat2api.ts'
import {
  DEFAULT_CONFIG,
  DEFAULT_STATISTICS,
  DEFAULT_USER_MODEL_OVERRIDES,
  type Account,
  type AppConfig,
  type PersistentStatistics,
  type Provider,
  type SystemPrompt,
  type UserModelOverrides,
} from '../../src/main/store/types.ts'

function createInMemoryStoreAdapter(initial?: {
  providers?: Provider[]
  accounts?: Account[]
  config?: Partial<AppConfig>
  systemPrompts?: SystemPrompt[]
  statistics?: PersistentStatistics
  userModelOverrides?: UserModelOverrides
  safeStorageDecryptMap?: Record<string, string>
}): MigrationStoreAdapter & {
  state: {
    providers: Provider[]
    accounts: Account[]
    config: AppConfig
    systemPrompts: SystemPrompt[]
    statistics: PersistentStatistics
    userModelOverrides: UserModelOverrides
    flushed: boolean
  }
} {
  const state = {
    providers: [...(initial?.providers || [])],
    accounts: [...(initial?.accounts || [])],
    config: {
      ...DEFAULT_CONFIG,
      ...(initial?.config || {}),
    } as AppConfig,
    systemPrompts: [...(initial?.systemPrompts || [])],
    statistics: initial?.statistics ? { ...initial.statistics } : { ...DEFAULT_STATISTICS },
    userModelOverrides: initial?.userModelOverrides
      ? { ...initial.userModelOverrides }
      : { ...DEFAULT_USER_MODEL_OVERRIDES },
    flushed: false,
  }

  return {
    state,
    getAccounts: () => state.accounts.map((a) => ({ ...a, credentials: { ...a.credentials } })),
    getProviders: () => state.providers.map((p) => ({ ...p })),
    getConfig: () => ({ ...state.config }),
    getSystemPrompts: () => state.systemPrompts.map((p) => ({ ...p })),
    addProvider: (provider) => {
      state.providers = [...state.providers, { ...provider }]
    },
    updateProvider: (id, updates) => {
      const idx = state.providers.findIndex((p) => p.id === id)
      if (idx === -1) return null
      const updated = { ...state.providers[idx], ...updates }
      state.providers = state.providers.map((p, i) => (i === idx ? updated : p))
      return updated
    },
    addAccount: (account) => {
      state.accounts = [...state.accounts, { ...account, credentials: { ...account.credentials } }]
    },
    deleteAccount: (id) => {
      const prevLen = state.accounts.length
      state.accounts = state.accounts.filter((a) => a.id !== id)
      return state.accounts.length < prevLen
    },
    updateConfig: (updates) => {
      state.config = { ...state.config, ...updates }
      return state.config
    },
    addSystemPrompt: (prompt) => {
      const created: SystemPrompt = {
        ...prompt,
        id: `prompt-${state.systemPrompts.length + 1}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }
      state.systemPrompts = [...state.systemPrompts, created]
      return created
    },
    deleteSystemPrompt: (id) => {
      const prevLen = state.systemPrompts.length
      state.systemPrompts = state.systemPrompts.filter((p) => p.id !== id)
      return state.systemPrompts.length < prevLen
    },
    updateStatistics: (updates) => {
      state.statistics = { ...state.statistics, ...updates }
      return state.statistics
    },
    applyMigratedUserModelOverrides: (overrides) => {
      state.userModelOverrides = { ...overrides }
    },
    tryDecryptSafeStorageValue: (value) => {
      if (initial?.safeStorageDecryptMap && value in initial.safeStorageDecryptMap) {
        return { decrypted: initial.safeStorageDecryptMap[value], wasEncrypted: true, failed: false }
      }
      return { decrypted: value, wasEncrypted: false, failed: false }
    },
    flushPendingWrites: () => {
      state.flushed = true
    },
  }
}

function encryptFileStoreV1(plaintext: string, secret: string): string {
  const key = crypto.createHash('sha256').update(secret, 'utf8').digest()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return `c2a-enc-v1:${Buffer.concat([iv, authTag, encrypted]).toString('base64')}`
}

function encryptFileStoreV2(plaintext: string, secret: string, hkdfInfo: string): string {
  const salt = crypto.randomBytes(16)
  const key = Buffer.from(
    crypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), salt, Buffer.from(hkdfInfo, 'utf8'), 32)
  )
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return `c2a-enc-v2:${Buffer.concat([salt, iv, authTag, encrypted]).toString('base64')}`
}

function encryptConfAes256Cbc(plaintext: string, secret: string): Buffer {
  const iv = crypto.randomBytes(16)
  const password = crypto.pbkdf2Sync(secret, iv.toString(), 10_000, 32, 'sha512')
  const cipher = crypto.createCipheriv('aes-256-cbc', password, iv)
  const encrypted = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf8')), cipher.final()])
  return Buffer.concat([iv, Buffer.from(':'), encrypted])
}

const sampleLegacyPayload = {
  providers: [
    {
      id: 'deepseek',
      name: 'DeepSeek',
      type: 'builtin',
      authType: 'userToken',
      apiEndpoint: 'https://chat.deepseek.com/api/v0',
      enabled: true,
      supportedModels: ['DeepSeek-V3'],
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: 'custom-corp',
      name: 'Corp Gateway',
      type: 'custom',
      authType: 'token',
      apiEndpoint: 'https://corp.example.com/v1',
      enabled: true,
      supportedModels: ['corp-llm'],
      createdAt: 1000,
      updatedAt: 1000,
    },
  ],
  accounts: [
    {
      id: 'acc-1',
      providerId: 'deepseek',
      name: 'Primary DeepSeek',
      credentials: { token: 'ds-secret-token-1' },
      status: 'active',
      createdAt: 1000,
      updatedAt: 1000,
      requestCount: 12,
      todayUsed: 3,
    },
  ],
  config: {
    proxyPort: 9090,
    apiKeys: [
      { id: 'key-1', name: 'Legacy Client', key: 'sk-legacy-123', enabled: true, createdAt: 1000 },
    ],
    modelMappings: {
      'gpt-4o': { requestModel: 'gpt-4o', actualModel: 'DeepSeek-V3' },
    },
  },
  systemPrompts: [
    {
      id: 'builtin-1',
      name: 'Builtin Prompt',
      description: 'Should be skipped',
      prompt: 'builtin',
      type: 'general',
      isBuiltin: true,
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: 'custom-p1',
      name: 'My Code Reviewer',
      description: 'Reviews PRs',
      prompt: 'You are a strict reviewer.',
      type: 'general',
      isBuiltin: false,
      createdAt: 1000,
      updatedAt: 1000,
    },
  ],
  statistics: {
    ...DEFAULT_STATISTICS,
    totalRequests: 42,
    successRequests: 40,
    failedRequests: 2,
  },
  userModelOverrides: {
    deepseek: {
      customModels: [{ displayName: 'DeepSeek-Custom', actualModelId: 'deepseek-chat', isCustom: true }],
      hiddenModels: [],
    },
  },
}

test('detects and migrates plaintext legacy Chat2API data without modifying source file', (t) => {
  const legacyDir = mkdtempSync(join(tmpdir(), 'legacy-c2a-plain-'))
  t.after(() => rmSync(legacyDir, { recursive: true, force: true }))

  const dataPath = join(legacyDir, 'data.json')
  const rawJson = JSON.stringify(sampleLegacyPayload, null, 2)
  writeFileSync(dataPath, rawJson, 'utf8')

  const store = createInMemoryStoreAdapter()
  const detection = detectLegacyChat2Api(store, { sourceDir: legacyDir })

  assert.equal(detection.detected, true)
  assert.equal(detection.format, 'plaintext')
  assert.equal(detection.canAutoDecrypt, true)
  assert.equal(detection.requiresEncryptionKey, false)
  assert.equal(detection.hasCurrentData, false)
  assert.equal(detection.summary?.accountsCount, 1)
  assert.equal(detection.summary?.customProvidersCount, 1)
  assert.equal(detection.summary?.apiKeysCount, 1)
  assert.equal(detection.summary?.systemPromptsCount, 1)

  const result = runLegacyChat2ApiMigration(store, { sourceDir: legacyDir, mode: 'merge' })
  assert.equal(result.success, true)
  assert.equal(result.imported.accountsAdded, 1)
  assert.equal(result.imported.accountsSkipped, 0)
  assert.equal(result.imported.customProvidersAdded, 1)
  assert.equal(result.imported.systemPromptsAdded, 1)
  assert.equal(result.imported.configApplied, true)
  assert.equal(result.imported.statisticsApplied, true)
  assert.equal(result.imported.userModelOverridesApplied, true)
  assert.equal(store.state.flushed, true)

  assert.equal(store.state.accounts[0].credentials.token, 'ds-secret-token-1')
  assert.equal(store.state.config.proxyPort, 9090)
  assert.equal(store.state.config.apiKeys?.length, 1)
  assert.equal(store.state.systemPrompts.length, 1)
  assert.equal(store.state.statistics.totalRequests, 42)

  // Source data.json must remain byte-for-byte untouched
  assert.equal(readFileSync(dataPath, 'utf8'), rawJson)
})

test('decrypts c2a-enc-v1 and c2a-enc-v2 (both legacy and current HKDF info) and reports missing key', (t) => {
  const legacyDir = mkdtempSync(join(tmpdir(), 'legacy-c2a-enc-'))
  t.after(() => rmSync(legacyDir, { recursive: true, force: true }))

  const secret = 'my-super-secret-legacy-key'
  const rawJson = JSON.stringify(sampleLegacyPayload)
  const store = createInMemoryStoreAdapter()

  // 1. c2a-enc-v2 with legacy chat2api-filestore-v2 HKDF info (no key provided -> requiresEncryptionKey)
  writeFileSync(join(legacyDir, 'data.json'), encryptFileStoreV2(rawJson, secret, 'chat2api-filestore-v2'), 'utf8')
  const locked = detectLegacyChat2Api(store, { sourceDir: legacyDir })
  assert.equal(locked.detected, true)
  assert.equal(locked.format, 'c2a-enc-v2')
  assert.equal(locked.requiresEncryptionKey, true)
  assert.equal(locked.canAutoDecrypt, false)

  // With explicit key -> succeeds
  const unlocked = detectLegacyChat2Api(store, { sourceDir: legacyDir, encryptionKey: secret })
  assert.equal(unlocked.canAutoDecrypt, true)
  assert.equal(unlocked.summary?.accountsCount, 1)

  // 2. c2a-enc-v1 with .encryption-key file in legacyDir -> auto-decrypts
  writeFileSync(join(legacyDir, 'data.json'), encryptFileStoreV1(rawJson, secret), 'utf8')
  writeFileSync(join(legacyDir, '.encryption-key'), `${secret}\n`, 'utf8')
  const autoV1 = detectLegacyChat2Api(store, { sourceDir: legacyDir })
  assert.equal(autoV1.detected, true)
  assert.equal(autoV1.format, 'c2a-enc-v1')
  assert.equal(autoV1.canAutoDecrypt, true)
})

test('auto-decrypts legacy desktop electron-store AES-256-CBC data.json (including base64 upload)', () => {
  const encryptedBuffer = encryptConfAes256Cbc(
    JSON.stringify(sampleLegacyPayload),
    'chat2api-fixed-encryption-key-v1'
  )
  const rawDataBase64 = encryptedBuffer.toString('base64')
  const store = createInMemoryStoreAdapter()

  const detection = detectLegacyChat2Api(store, { rawDataBase64 })
  assert.equal(detection.detected, true)
  assert.equal(detection.format, 'electron-store')
  assert.equal(detection.canAutoDecrypt, true)
  assert.equal(detection.summary?.accountsCount, 1)

  const result = runLegacyChat2ApiMigration(store, { rawDataBase64, mode: 'merge' })
  assert.equal(result.success, true)
  assert.equal(result.imported.accountsAdded, 1)
  assert.equal(store.state.accounts[0].credentials.token, 'ds-secret-token-1')
})

test('merge mode deduplicates accounts and API keys, while overwrite mode replaces them', (t) => {
  const legacyDir = mkdtempSync(join(tmpdir(), 'legacy-c2a-merge-'))
  t.after(() => rmSync(legacyDir, { recursive: true, force: true }))
  writeFileSync(join(legacyDir, 'data.json'), JSON.stringify(sampleLegacyPayload), 'utf8')

  const store = createInMemoryStoreAdapter({
    accounts: [
      {
        id: 'existing-different-id',
        providerId: 'deepseek',
        name: 'Already Added',
        credentials: { token: 'ds-secret-token-1' }, // same credential fingerprint
        status: 'active',
        createdAt: 2000,
        updatedAt: 2000,
      },
    ],
    config: {
      apiKeys: [
        { id: 'k-existing', name: 'Existing', key: 'sk-legacy-123', enabled: true, createdAt: 2000 },
        { id: 'k-new', name: 'New', key: 'sk-new-456', enabled: true, createdAt: 2000 },
      ],
    },
  })

  // Merge should skip duplicate account fingerprint and keep both API keys without duplicating sk-legacy-123
  const mergeRes = runLegacyChat2ApiMigration(store, { sourceDir: legacyDir, mode: 'merge' })
  assert.equal(mergeRes.success, true)
  assert.equal(mergeRes.imported.accountsAdded, 0)
  assert.equal(mergeRes.imported.accountsSkipped, 1)
  assert.equal(store.state.accounts.length, 1)
  assert.equal(store.state.config.apiKeys?.length, 2)

  // Overwrite should replace existing accounts with legacy account
  const overwriteRes = runLegacyChat2ApiMigration(store, { sourceDir: legacyDir, mode: 'overwrite' })
  assert.equal(overwriteRes.success, true)
  assert.equal(overwriteRes.imported.accountsAdded, 1)
  assert.equal(store.state.accounts.length, 1)
  assert.equal(store.state.accounts[0].id, 'acc-1')
})

test('handles undecryptable OS keychain safeStorage credential blobs gracefully with warning', () => {
  // Chromium/Electron safeStorage prefix 'v10' followed by opaque ciphertext
  const v10Blob = Buffer.concat([Buffer.from('v10'), crypto.randomBytes(24)]).toString('base64')
  const payload = {
    accounts: [
      {
        id: 'acc-keychain',
        providerId: 'deepseek',
        name: 'Keychain Account',
        credentials: { token: v10Blob },
        status: 'active',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ],
  }
  const rawDataBase64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
  const store = createInMemoryStoreAdapter()

  const result = runLegacyChat2ApiMigration(store, { rawDataBase64, mode: 'merge' })
  assert.equal(result.success, true)
  assert.equal(result.imported.accountsAdded, 1)
  assert.equal(result.warnings.length, 1)
  assert.equal(store.state.accounts[0].status, 'expired')
  assert.equal(store.state.accounts[0].credentials.token, '')
})
