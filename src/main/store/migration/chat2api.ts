/**
 * Isolated legacy Chat2API -> Quota2API migration module.
 *
 * Design principles:
 * - Strictly read-only on legacy Chat2API data directories (~/.chat2api or custom path).
 * - Pure-Node decryption supporting all legacy Chat2API formats (plaintext JSON,
 *   FileStore c2a-enc-v1 / c2a-enc-v2, and electron-store/conf AES-256-CBC).
 * - Reuses StoreManager normalization and persistence so migrated data is always
 *   re-encrypted with Quota2API's current storage scheme.
 * - Self-contained so it can be cleanly deprecated and removed in a future major release.
 */

import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import type {
  LegacyChat2ApiDetectionResult,
  LegacyChat2ApiFormat,
  LegacyChat2ApiMigrationOptions,
  LegacyChat2ApiMigrationResult,
  LegacyChat2ApiSummary,
} from '../../../shared/types'
import type {
  Account,
  AppConfig,
  PersistentStatistics,
  Provider,
  StoreSchema,
  SystemPrompt,
  UserModelOverrides,
} from '../types'
import { sanitizeDeepSeekModelOverrides } from '../types'

const LEGACY_DESKTOP_KEYS = [
  'chat2api-fixed-encryption-key-v1',
  'quota2api-fixed-encryption-key-v1',
]

const LEGACY_PREFIX_V1 = 'c2a-enc-v1:'
const LEGACY_PREFIX_V2 = 'c2a-enc-v2:'
const CURRENT_PREFIX_V2 = 'q2a-enc-v2:'

const HKDF_INFOS = [
  Buffer.from('quota2api-filestore-v2', 'utf8'),
  Buffer.from('chat2api-filestore-v2', 'utf8'),
]

const MAX_RAW_UPLOAD_BYTES = 20 * 1024 * 1024 // 20 MB

export interface MigrationStoreAdapter {
  getAccounts(includeCredentials?: boolean): Account[]
  getProviders(): Provider[]
  getConfig(): AppConfig
  getSystemPrompts(): SystemPrompt[]
  addProvider(provider: Provider): void
  updateProvider(id: string, updates: Partial<Provider>): Provider | null
  addAccount(account: Account): void
  deleteAccount(id: string): boolean
  updateConfig(updates: Partial<AppConfig>): AppConfig
  addSystemPrompt(prompt: Omit<SystemPrompt, 'id' | 'createdAt' | 'updatedAt'>): SystemPrompt
  deleteSystemPrompt(id: string): boolean
  updateStatistics(updates: Partial<PersistentStatistics>): PersistentStatistics
  applyMigratedUserModelOverrides(overrides: UserModelOverrides): void
  tryDecryptSafeStorageValue(value: string): { decrypted: string; wasEncrypted: boolean; failed: boolean }
  flushPendingWrites(): void
}

interface DecodedLegacyPayload {
  format: LegacyChat2ApiFormat
  data: Partial<StoreSchema>
}

export function getDefaultLegacyChat2ApiDir(): string {
  const configured = process.env.CHAT2API_DATA_DIR?.trim()
  if (configured) {
    return path.resolve(configured)
  }
  return path.join(os.homedir(), '.chat2api')
}

function validateSafePath(inputPath: string): string {
  const trimmed = inputPath.trim()
  if (!trimmed || trimmed.includes('\0')) {
    throw new Error('Invalid source path')
  }
  return path.resolve(trimmed)
}

function readSecretFromFile(filePath: string | undefined): string | undefined {
  if (!filePath?.trim()) return undefined
  try {
    const resolved = path.resolve(filePath.trim())
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      const value = fs.readFileSync(resolved, 'utf8').trim()
      if (value) return value
    }
  } catch {
    // ignore unreadable optional secret file
  }
  return undefined
}

function collectCandidateKeys(sourceDir: string | undefined, explicitKey?: string): string[] {
  const candidates: string[] = []
  const add = (val?: string) => {
    const trimmed = val?.trim()
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed)
    }
  }

  add(explicitKey)
  add(readSecretFromFile(process.env.CHAT2API_ENCRYPTION_KEY_FILE))
  add(process.env.CHAT2API_ENCRYPTION_KEY)
  if (sourceDir) {
    add(readSecretFromFile(path.join(sourceDir, '.encryption-key')))
  }
  add(readSecretFromFile(process.env.QUOTA2API_ENCRYPTION_KEY_FILE))
  add(process.env.QUOTA2API_ENCRYPTION_KEY)
  for (const fixedKey of LEGACY_DESKTOP_KEYS) {
    add(fixedKey)
  }
  return candidates
}

function detectFormatFromBuffer(rawBuffer: Buffer): LegacyChat2ApiFormat {
  if (rawBuffer.length === 0) return 'unknown'

  const utf8Trimmed = rawBuffer.toString('utf8').trim()
  if (utf8Trimmed.startsWith(LEGACY_PREFIX_V2) || utf8Trimmed.startsWith(CURRENT_PREFIX_V2)) {
    return 'c2a-enc-v2'
  }
  if (utf8Trimmed.startsWith(LEGACY_PREFIX_V1)) {
    return 'c2a-enc-v1'
  }
  if (utf8Trimmed.startsWith('{') && utf8Trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(utf8Trimmed)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return 'plaintext'
      }
    } catch {
      // fall through
    }
  }
  // electron-store / conf format: [16-byte IV][':' (0x3a)][AES-256-CBC ciphertext]
  if (rawBuffer.length > 32 && rawBuffer[16] === 0x3a) {
    return 'electron-store'
  }
  return 'unknown'
}

function decryptFileStoreV2(rawText: string, secret: string): string {
  const prefix = rawText.startsWith(CURRENT_PREFIX_V2)
    ? CURRENT_PREFIX_V2
    : LEGACY_PREFIX_V2
  const buf = Buffer.from(rawText.slice(prefix.length), 'base64')
  if (buf.length < 45) {
    throw new Error('Invalid FileStore v2 payload')
  }
  const salt = buf.subarray(0, 16)
  const iv = buf.subarray(16, 28)
  const authTag = buf.subarray(28, 44)
  const ciphertext = buf.subarray(44)

  let lastError: unknown
  for (const info of HKDF_INFOS) {
    try {
      const key = Buffer.from(
        crypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), salt, info, 32)
      )
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
      decipher.setAuthTag(authTag)
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
    } catch (err) {
      lastError = err
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to decrypt FileStore v2 payload')
}

function decryptFileStoreV1(rawText: string, secret: string): string {
  const buf = Buffer.from(rawText.slice(LEGACY_PREFIX_V1.length), 'base64')
  if (buf.length < 29) {
    throw new Error('Invalid FileStore v1 payload')
  }
  const key = crypto.createHash('sha256').update(secret, 'utf8').digest()
  const iv = buf.subarray(0, 12)
  const authTag = buf.subarray(12, 28)
  const ciphertext = buf.subarray(28)
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

function decryptConfPayload(rawBuffer: Buffer, secret: string): string {
  if (rawBuffer.length <= 17 || rawBuffer[16] !== 0x3a) {
    throw new Error('Invalid electron-store payload')
  }
  const iv = rawBuffer.subarray(0, 16)
  const ciphertext = rawBuffer.subarray(17)
  // Matches conf's exact key derivation: pbkdf2Sync(encryptionKey, iv.toString(), 10_000, 32, 'sha512')
  const password = crypto.pbkdf2Sync(secret, iv.toString(), 10_000, 32, 'sha512')
  const decipher = crypto.createDecipheriv('aes-256-cbc', password, iv)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

function parseJsonObject(text: string): Partial<StoreSchema> {
  const parsed = JSON.parse(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Legacy data file does not contain a valid JSON object')
  }
  return parsed as Partial<StoreSchema>
}

export function decodeLegacyChat2ApiBuffer(
  rawBuffer: Buffer,
  candidateKeys: string[]
): { ok: true; payload: DecodedLegacyPayload } | { ok: false; format: LegacyChat2ApiFormat; requiresEncryptionKey: boolean; error: string } {
  const format = detectFormatFromBuffer(rawBuffer)
  const utf8Trimmed = rawBuffer.toString('utf8').trim()

  if (format === 'plaintext') {
    try {
      return {
        ok: true,
        payload: {
          format,
          data: parseJsonObject(utf8Trimmed),
        },
      }
    } catch (error) {
      return {
        ok: false,
        format,
        requiresEncryptionKey: false,
        error: error instanceof Error ? error.message : 'Failed to parse JSON',
      }
    }
  }

  if (format === 'c2a-enc-v2') {
    for (const key of candidateKeys) {
      try {
        const plain = decryptFileStoreV2(utf8Trimmed, key)
        return {
          ok: true,
          payload: { format, data: parseJsonObject(plain) },
        }
      } catch {
        // try next key
      }
    }
    return {
      ok: false,
      format,
      requiresEncryptionKey: true,
      error: 'Unable to decrypt legacy FileStore v2 data; please provide the legacy encryption key',
    }
  }

  if (format === 'c2a-enc-v1') {
    for (const key of candidateKeys) {
      try {
        const plain = decryptFileStoreV1(utf8Trimmed, key)
        return {
          ok: true,
          payload: { format, data: parseJsonObject(plain) },
        }
      } catch {
        // try next key
      }
    }
    return {
      ok: false,
      format,
      requiresEncryptionKey: true,
      error: 'Unable to decrypt legacy FileStore v1 data; please provide the legacy encryption key',
    }
  }

  if (format === 'electron-store') {
    for (const key of candidateKeys) {
      try {
        const plain = decryptConfPayload(rawBuffer, key)
        return {
          ok: true,
          payload: { format, data: parseJsonObject(plain) },
        }
      } catch {
        // try next key
      }
    }
    return {
      ok: false,
      format,
      requiresEncryptionKey: true,
      error: 'Unable to decrypt legacy desktop data; please provide the legacy encryption key',
    }
  }

  return {
    ok: false,
    format: 'unknown',
    requiresEncryptionKey: false,
    error: 'Unrecognized Chat2API data file format',
  }
}

function summarizeLegacyData(data: Partial<StoreSchema>): LegacyChat2ApiSummary {
  const providers = Array.isArray(data.providers) ? data.providers : []
  const customProviders = providers.filter((p) => p && p.type === 'custom')
  const accounts = Array.isArray(data.accounts) ? data.accounts : []
  const apiKeys = Array.isArray(data.config?.apiKeys) ? data.config.apiKeys : []
  const systemPrompts = Array.isArray(data.systemPrompts)
    ? data.systemPrompts.filter((p) => p && !p.isBuiltin)
    : []

  return {
    providersCount: providers.length,
    customProvidersCount: customProviders.length,
    accountsCount: accounts.length,
    apiKeysCount: apiKeys.length,
    systemPromptsCount: systemPrompts.length,
    hasConfig: Boolean(data.config && typeof data.config === 'object'),
    hasStatistics: Boolean(data.statistics && typeof data.statistics === 'object' && (data.statistics.totalRequests || 0) > 0),
    hasUserModelOverrides: Boolean(
      data.userModelOverrides &&
        typeof data.userModelOverrides === 'object' &&
        Object.keys(data.userModelOverrides).length > 0
    ),
  }
}

function resolveRawBuffer(options?: { sourceDir?: string; rawDataBase64?: string }): {
  sourceDir: string
  dataFilePath: string
  rawBuffer: Buffer | null
  error?: string
} {
  if (options?.rawDataBase64) {
    const trimmed = options.rawDataBase64.trim()
    const rawBuffer = Buffer.from(trimmed, 'base64')
    if (rawBuffer.length === 0) {
      return {
        sourceDir: '',
        dataFilePath: 'uploaded:data.json',
        rawBuffer: null,
        error: 'Uploaded file is empty',
      }
    }
    if (rawBuffer.length > MAX_RAW_UPLOAD_BYTES) {
      return {
        sourceDir: '',
        dataFilePath: 'uploaded:data.json',
        rawBuffer: null,
        error: 'Uploaded file exceeds the 20 MB limit',
      }
    }
    return {
      sourceDir: '',
      dataFilePath: 'uploaded:data.json',
      rawBuffer,
    }
  }

  let sourceDir: string
  try {
    sourceDir = options?.sourceDir?.trim()
      ? validateSafePath(options.sourceDir)
      : getDefaultLegacyChat2ApiDir()
  } catch (error) {
    return {
      sourceDir: options?.sourceDir || '',
      dataFilePath: '',
      rawBuffer: null,
      error: error instanceof Error ? error.message : 'Invalid source directory',
    }
  }

  // Allow user to pass either directory (~/.chat2api) or direct data.json file path
  let dataFilePath = path.join(sourceDir, 'data.json')
  if (fs.existsSync(sourceDir)) {
    try {
      const stat = fs.statSync(sourceDir)
      if (stat.isFile()) {
        dataFilePath = sourceDir
        sourceDir = path.dirname(sourceDir)
      }
    } catch {
      // ignore
    }
  }

  if (!fs.existsSync(dataFilePath)) {
    return {
      sourceDir,
      dataFilePath,
      rawBuffer: null,
    }
  }

  try {
    const stat = fs.statSync(dataFilePath)
    if (!stat.isFile()) {
      return {
        sourceDir,
        dataFilePath,
        rawBuffer: null,
        error: 'Legacy data.json path is not a file',
      }
    }
    if (stat.size > MAX_RAW_UPLOAD_BYTES) {
      return {
        sourceDir,
        dataFilePath,
        rawBuffer: null,
        error: 'Legacy data.json exceeds the 20 MB limit',
      }
    }
    return {
      sourceDir,
      dataFilePath,
      rawBuffer: fs.readFileSync(dataFilePath),
    }
  } catch (error) {
    return {
      sourceDir,
      dataFilePath,
      rawBuffer: null,
      error: error instanceof Error ? error.message : 'Failed to read legacy data.json',
    }
  }
}

function hasCurrentQuota2ApiData(store: MigrationStoreAdapter): boolean {
  const accounts = store.getAccounts(false)
  if (accounts.length > 0) return true
  const customProviders = store.getProviders().filter((p) => p.type === 'custom')
  if (customProviders.length > 0) return true
  const config = store.getConfig()
  if (Array.isArray(config.apiKeys) && config.apiKeys.length > 0) return true
  return false
}

export function detectLegacyChat2Api(
  store: MigrationStoreAdapter,
  options?: { sourceDir?: string; rawDataBase64?: string; encryptionKey?: string }
): LegacyChat2ApiDetectionResult {
  const resolved = resolveRawBuffer(options)
  const hasCurrentData = hasCurrentQuota2ApiData(store)

  if (!resolved.rawBuffer) {
    return {
      detected: false,
      sourceDir: resolved.sourceDir,
      dataFilePath: resolved.dataFilePath,
      format: 'unknown',
      requiresEncryptionKey: false,
      canAutoDecrypt: false,
      hasCurrentData,
      error: resolved.error,
    }
  }

  const candidateKeys = collectCandidateKeys(resolved.sourceDir || undefined, options?.encryptionKey)
  const decoded = decodeLegacyChat2ApiBuffer(resolved.rawBuffer, candidateKeys)

  if (!decoded.ok) {
    return {
      detected: true,
      sourceDir: resolved.sourceDir,
      dataFilePath: resolved.dataFilePath,
      format: decoded.format,
      requiresEncryptionKey: decoded.requiresEncryptionKey,
      canAutoDecrypt: false,
      hasCurrentData,
      error: decoded.error,
    }
  }

  return {
    detected: true,
    sourceDir: resolved.sourceDir,
    dataFilePath: resolved.dataFilePath,
    format: decoded.payload.format,
    requiresEncryptionKey: false,
    canAutoDecrypt: true,
    hasCurrentData,
    summary: summarizeLegacyData(decoded.payload.data),
  }
}

function looksLikeOsKeychainBlob(value: string): boolean {
  if (!value || value.length < 16 || !/^[A-Za-z0-9+/=]+$/.test(value)) {
    return false
  }
  try {
    const buf = Buffer.from(value, 'base64')
    if (buf.length < 12) return false
    // Chromium / Electron safeStorage prefixes on macOS/Linux: 'v10' or 'v11'
    if (buf[0] === 0x76 && buf[1] === 0x31 && (buf[2] === 0x30 || buf[2] === 0x31)) {
      return true
    }
    // Windows DPAPI header: 01 00 00 00 d0 8c 9d df
    if (
      buf.length >= 8 &&
      buf[0] === 0x01 &&
      buf[1] === 0x00 &&
      buf[2] === 0x00 &&
      buf[3] === 0x00 &&
      buf[4] === 0xd0 &&
      buf[5] === 0x8c &&
      buf[6] === 0x9d &&
      buf[7] === 0xdf
    ) {
      return true
    }
  } catch {
    return false
  }
  return false
}

function buildAccountFingerprint(providerId: string, credentials: Record<string, string>): string {
  const entries = Object.entries(credentials)
    .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v.trim()}`)
    .join('&')
  if (!entries) return ''
  return crypto.createHash('sha256').update(`${providerId}:${entries}`).digest('hex')
}

function isValidAccount(candidate: unknown): candidate is Account {
  if (!candidate || typeof candidate !== 'object') return false
  const acc = candidate as Record<string, unknown>
  return (
    typeof acc.id === 'string' &&
    acc.id.trim().length > 0 &&
    typeof acc.providerId === 'string' &&
    acc.providerId.trim().length > 0 &&
    typeof acc.name === 'string' &&
    typeof acc.credentials === 'object' &&
    acc.credentials !== null &&
    !Array.isArray(acc.credentials)
  )
}

function isValidCustomProvider(candidate: unknown): candidate is Provider {
  if (!candidate || typeof candidate !== 'object') return false
  const p = candidate as Record<string, unknown>
  return (
    p.type === 'custom' &&
    typeof p.id === 'string' &&
    p.id.trim().length > 0 &&
    typeof p.name === 'string' &&
    typeof p.apiEndpoint === 'string'
  )
}

export function runLegacyChat2ApiMigration(
  store: MigrationStoreAdapter,
  options: LegacyChat2ApiMigrationOptions = {}
): LegacyChat2ApiMigrationResult {
  const mode = options.mode === 'overwrite' ? 'overwrite' : 'merge'
  const includeAccounts = options.includeAccounts !== false
  const includeProviders = options.includeProviders !== false
  const includeConfig = options.includeConfig !== false
  const includeSystemPrompts = options.includeSystemPrompts !== false
  const includeStatistics = options.includeStatistics !== false
  const includeUserModelOverrides = options.includeUserModelOverrides !== false

  const emptyResult: LegacyChat2ApiMigrationResult = {
    success: false,
    mode,
    imported: {
      accountsAdded: 0,
      accountsSkipped: 0,
      customProvidersAdded: 0,
      customProvidersUpdated: 0,
      systemPromptsAdded: 0,
      configApplied: false,
      statisticsApplied: false,
      userModelOverridesApplied: false,
    },
    warnings: [],
  }

  const resolved = resolveRawBuffer(options)
  if (!resolved.rawBuffer) {
    return {
      ...emptyResult,
      sourceDir: resolved.sourceDir,
      error: resolved.error || 'Legacy Chat2API data.json not found',
    }
  }

  const candidateKeys = collectCandidateKeys(resolved.sourceDir || undefined, options.encryptionKey)
  const decoded = decodeLegacyChat2ApiBuffer(resolved.rawBuffer, candidateKeys)

  if (!decoded.ok) {
    return {
      ...emptyResult,
      sourceDir: resolved.sourceDir,
      error: decoded.error,
    }
  }

  const legacy = decoded.payload.data
  const warnings: string[] = []
  let customProvidersAdded = 0
  let customProvidersUpdated = 0
  let accountsAdded = 0
  let accountsSkipped = 0
  let systemPromptsAdded = 0
  let configApplied = false
  let statisticsApplied = false
  let userModelOverridesApplied = false

  // 1. Migrate custom providers (keep Quota2API's latest built-in provider definitions)
  if (includeProviders && Array.isArray(legacy.providers)) {
    const existingProviders = store.getProviders()
    const existingProviderMap = new Map(existingProviders.map((p) => [p.id, p]))

    for (const rawProvider of legacy.providers) {
      if (!isValidCustomProvider(rawProvider)) {
        // For built-in providers, optionally preserve disabled state
        const candidate = rawProvider as Partial<Provider> | null | undefined
        if (
          candidate &&
          typeof candidate === 'object' &&
          candidate.type === 'builtin' &&
          typeof candidate.id === 'string' &&
          candidate.enabled === false
        ) {
          const existing = existingProviderMap.get(candidate.id)
          if (existing && existing.enabled !== false) {
            store.updateProvider(candidate.id, { enabled: false })
          }
        }
        continue
      }

      const existing = existingProviderMap.get(rawProvider.id)
      if (!existing) {
        store.addProvider({
          ...rawProvider,
          updatedAt: Date.now(),
        })
        customProvidersAdded += 1
      } else if (mode === 'overwrite') {
        store.updateProvider(rawProvider.id, {
          ...rawProvider,
          updatedAt: Date.now(),
        })
        customProvidersUpdated += 1
      }
    }
  }

  // 2. Migrate accounts (including credentials, handling safeStorage blobs cleanly)
  if (includeAccounts && Array.isArray(legacy.accounts)) {
    const validLegacyAccounts = legacy.accounts.filter(isValidAccount)
    let undecryptableCount = 0

    if (mode === 'overwrite') {
      const existingAccounts = store.getAccounts(false)
      for (const acc of existingAccounts) {
        store.deleteAccount(acc.id)
      }
    }

    const currentAccounts = store.getAccounts(true)
    const existingIds = new Set(currentAccounts.map((a) => a.id))
    const existingFingerprints = new Set(
      currentAccounts
        .map((a) => buildAccountFingerprint(a.providerId, a.credentials || {}))
        .filter(Boolean)
    )

    for (const rawAccount of validLegacyAccounts) {
      const normalizedCredentials: Record<string, string> = {}
      let hasUndecryptableSecret = false

      for (const [k, v] of Object.entries(rawAccount.credentials)) {
        if (typeof v !== 'string') continue
        const attempt = store.tryDecryptSafeStorageValue(v)
        if (attempt.wasEncrypted && !attempt.failed) {
          normalizedCredentials[k] = attempt.decrypted
        } else if (looksLikeOsKeychainBlob(v)) {
          hasUndecryptableSecret = true
          normalizedCredentials[k] = ''
        } else {
          normalizedCredentials[k] = v
        }
      }

      if (hasUndecryptableSecret) {
        undecryptableCount += 1
      }

      if (mode === 'merge') {
        const fingerprint = buildAccountFingerprint(rawAccount.providerId, normalizedCredentials)
        if (existingIds.has(rawAccount.id) || (fingerprint && existingFingerprints.has(fingerprint))) {
          accountsSkipped += 1
          continue
        }
        if (fingerprint) {
          existingFingerprints.add(fingerprint)
        }
      }

      existingIds.add(rawAccount.id)

      const migratedAccount: Account = {
        ...rawAccount,
        credentials: normalizedCredentials,
        status: hasUndecryptableSecret ? 'expired' : (rawAccount.status || 'active'),
        errorMessage: hasUndecryptableSecret
          ? 'Credentials were encrypted by legacy OS keychain and need re-authentication'
          : rawAccount.errorMessage,
        updatedAt: Date.now(),
      }

      store.addAccount(migratedAccount)
      accountsAdded += 1
    }

    if (undecryptableCount > 0) {
      warnings.push(
        `${undecryptableCount} account(s) had credentials locked to the legacy Chat2API OS keychain and could not be auto-decrypted. They were imported as expired so you can re-authenticate them.`
      )
    }
  }

  // 3. Migrate configuration
  if (includeConfig && legacy.config && typeof legacy.config === 'object') {
    const currentConfig = store.getConfig()
    const legacyConfig = legacy.config as Partial<AppConfig>

    if (mode === 'overwrite') {
      store.updateConfig({
        ...legacyConfig,
      })
      configApplied = true
    } else {
      // Merge API keys (deduplicated by key string)
      const currentApiKeys = Array.isArray(currentConfig.apiKeys) ? currentConfig.apiKeys : []
      const legacyApiKeys = Array.isArray(legacyConfig.apiKeys) ? legacyConfig.apiKeys : []
      const existingKeyValues = new Set(currentApiKeys.map((k) => k.key))
      const mergedApiKeys = [
        ...currentApiKeys,
        ...legacyApiKeys.filter((k) => k && typeof k.key === 'string' && !existingKeyValues.has(k.key)),
      ]

      // Merge model mappings (preserve existing Quota2API mappings, add missing legacy ones)
      const mergedModelMappings = {
        ...(legacyConfig.modelMappings || {}),
        ...(currentConfig.modelMappings || {}),
      }

      const updates: Partial<AppConfig> = {
        ...legacyConfig,
        apiKeys: mergedApiKeys,
        modelMappings: mergedModelMappings,
      }

      store.updateConfig(updates)
      configApplied = true
    }
  }

  // 4. Migrate custom system prompts
  if (includeSystemPrompts && Array.isArray(legacy.systemPrompts)) {
    const customLegacyPrompts = legacy.systemPrompts.filter(
      (p): p is SystemPrompt => Boolean(p && typeof p === 'object' && !p.isBuiltin && typeof p.name === 'string' && typeof p.prompt === 'string')
    )

    if (mode === 'overwrite') {
      const existingCustom = store.getSystemPrompts().filter((p) => !p.isBuiltin)
      for (const p of existingCustom) {
        store.deleteSystemPrompt(p.id)
      }
    }

    const currentPrompts = store.getSystemPrompts()
    const existingNames = new Set(currentPrompts.map((p) => p.name.trim().toLowerCase()))

    for (const prompt of customLegacyPrompts) {
      const normalizedName = prompt.name.trim().toLowerCase()
      if (mode === 'merge' && existingNames.has(normalizedName)) {
        continue
      }
      store.addSystemPrompt({
        name: prompt.name,
        description: prompt.description || '',
        prompt: prompt.prompt,
        type: prompt.type || 'general',
        isBuiltin: false,
        emoji: prompt.emoji,
        groups: prompt.groups,
      })
      existingNames.add(normalizedName)
      systemPromptsAdded += 1
    }
  }

  // 5. Migrate statistics
  if (includeStatistics && legacy.statistics && typeof legacy.statistics === 'object') {
    if ((legacy.statistics.totalRequests || 0) > 0) {
      store.updateStatistics({
        ...legacy.statistics,
      })
      statisticsApplied = true
    }
  }

  // 6. Migrate user model overrides
  if (
    includeUserModelOverrides &&
    legacy.userModelOverrides &&
    typeof legacy.userModelOverrides === 'object' &&
    Object.keys(legacy.userModelOverrides).length > 0
  ) {
    const rawOverrides = legacy.userModelOverrides as UserModelOverrides
    const sanitized: UserModelOverrides = { ...rawOverrides }
    if (sanitized.deepseek) {
      sanitized.deepseek = sanitizeDeepSeekModelOverrides(sanitized.deepseek)
    }
    store.applyMigratedUserModelOverrides(sanitized)
    userModelOverridesApplied = true
  }

  store.flushPendingWrites()

  return {
    success: true,
    sourceDir: resolved.sourceDir || undefined,
    mode,
    imported: {
      accountsAdded,
      accountsSkipped,
      customProvidersAdded,
      customProvidersUpdated,
      systemPromptsAdded,
      configApplied,
      statisticsApplied,
      userModelOverridesApplied,
    },
    warnings,
  }
}
