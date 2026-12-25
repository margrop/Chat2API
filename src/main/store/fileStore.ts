/**
 * Pure-Node persistent JSON store compatible with electron-store's API.
 * Used when running Quota2API in standalone Web / Docker mode without Electron.
 */

import crypto from 'crypto'
import fs from 'fs'
import path from 'path'

export interface FileStoreOptions<T extends Record<string, unknown>> {
  name?: string
  cwd: string
  defaults: T
  encryptionKey?: string
}

const LEGACY_ENCRYPTED_PREFIX_V1 = 'c2a-enc-v1:'
const LEGACY_ENCRYPTED_PREFIX_V2 = 'c2a-enc-v2:'
const ENCRYPTED_PREFIX_V2 = 'q2a-enc-v2:'
const HKDF_INFO = Buffer.from('quota2api-filestore-v2', 'utf8')

function clone<T>(value: T): T {
  if (value === undefined) return value
  return JSON.parse(JSON.stringify(value)) as T
}

function deriveLegacyAesKeyV1(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret, 'utf8').digest()
}

function deriveSaltedAesKeyV2(secret: string, salt: Buffer): Buffer {
  return Buffer.from(
    crypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), salt, HKDF_INFO, 32)
  )
}

function isEncryptedPayload(raw: string): boolean {
  return (
    raw.startsWith(ENCRYPTED_PREFIX_V2) ||
    raw.startsWith(LEGACY_ENCRYPTED_PREFIX_V2) ||
    raw.startsWith(LEGACY_ENCRYPTED_PREFIX_V1)
  )
}

function encryptPayload(plaintext: string, secret: string): string {
  const salt = crypto.randomBytes(16)
  const key = deriveSaltedAesKeyV2(secret, salt)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  const payload = Buffer.concat([salt, iv, authTag, encrypted]).toString('base64')
  return `${ENCRYPTED_PREFIX_V2}${payload}`
}

function decryptPayload(raw: string, secret: string): string {
  const v2Prefix = raw.startsWith(ENCRYPTED_PREFIX_V2)
    ? ENCRYPTED_PREFIX_V2
    : raw.startsWith(LEGACY_ENCRYPTED_PREFIX_V2)
      ? LEGACY_ENCRYPTED_PREFIX_V2
      : ''
  if (v2Prefix) {
    const buf = Buffer.from(raw.slice(v2Prefix.length), 'base64')
    const salt = buf.subarray(0, 16)
    const iv = buf.subarray(16, 28)
    const authTag = buf.subarray(28, 44)
    const ciphertext = buf.subarray(44)
    const key = deriveSaltedAesKeyV2(secret, salt)
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(authTag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  }
  if (raw.startsWith(LEGACY_ENCRYPTED_PREFIX_V1)) {
    const key = deriveLegacyAesKeyV1(secret)
    const buf = Buffer.from(raw.slice(LEGACY_ENCRYPTED_PREFIX_V1.length), 'base64')
    const iv = buf.subarray(0, 12)
    const authTag = buf.subarray(12, 28)
    const ciphertext = buf.subarray(28)
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(authTag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  }
  return raw
}

export class FileStore<T extends Record<string, unknown> = Record<string, unknown>> {
  public readonly path: string
  private readonly encryptionKey?: string
  private data: T

  constructor(options: FileStoreOptions<T>) {
    const fileName = `${options.name || 'data'}.json`
    this.path = path.join(options.cwd, fileName)
    this.encryptionKey = options.encryptionKey

    fs.mkdirSync(options.cwd, { recursive: true })
    this.data = this.loadInitialData(options.defaults)
  }

  private loadInitialData(defaults: T): T {
    if (!fs.existsSync(this.path)) {
      const initial = clone(defaults)
      this.writeToDisk(initial)
      return initial
    }

    const raw = fs.readFileSync(this.path, 'utf8').trim()
    if (!raw) {
      const initial = clone(defaults)
      this.writeToDisk(initial)
      return initial
    }

    const decoded = isEncryptedPayload(raw)
      ? (() => {
          if (!this.encryptionKey) {
            throw new Error(
              'Data file is encrypted but QUOTA2API_ENCRYPTION_KEY is not configured'
            )
          }
          return decryptPayload(raw, this.encryptionKey)
        })()
      : raw

    const parsed = JSON.parse(decoded) as Partial<T>
    return {
      ...clone(defaults),
      ...parsed,
    }
  }

  private writeToDisk(data: T): void {
    const dir = path.dirname(this.path)
    fs.mkdirSync(dir, { recursive: true })
    const serialized = JSON.stringify(data, null, 2)
    const content = this.encryptionKey
      ? encryptPayload(serialized, this.encryptionKey)
      : serialized
    const tmpPath = `${this.path}.${process.pid}.${Date.now()}.${crypto.randomBytes(6).toString('hex')}.tmp`
    try {
      fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 })
      fs.renameSync(tmpPath, this.path)
    } catch (error) {
      try {
        fs.unlinkSync(tmpPath)
      } catch {
        // ignore cleanup error
      }
      throw error
    }
  }

  get store(): T {
    return clone(this.data)
  }

  set store(value: T) {
    this.data = clone(value)
    this.writeToDisk(this.data)
  }

  private static readonly FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

  private parseSafePath(key: string): string[] {
    const parts = String(key).split('.')
    for (const part of parts) {
      if (FileStore.FORBIDDEN_SEGMENTS.has(part)) {
        throw new Error(`Forbidden store key segment: ${part}`)
      }
    }
    return parts
  }

  private assertSafeObjectKeys(obj: Record<string, unknown>): void {
    for (const key of Object.keys(obj)) {
      if (FileStore.FORBIDDEN_SEGMENTS.has(key)) {
        throw new Error(`Forbidden store key: ${key}`)
      }
    }
  }

  get<K extends keyof T>(key: K): T[K]
  get<R = unknown>(key: string, defaultValue?: R): R
  get(key: string, defaultValue?: unknown): unknown {
    if (!key) {
      return clone(this.data)
    }
    const parts = this.parseSafePath(key)
    let current: unknown = this.data
    for (const part of parts) {
      if (
        current == null ||
        typeof current !== 'object' ||
        !Object.prototype.hasOwnProperty.call(current, part)
      ) {
        return defaultValue
      }
      current = (current as Record<string, unknown>)[part]
    }
    return current === undefined ? defaultValue : clone(current)
  }

  set(key: string | Partial<T>, value?: unknown): void {
    if (typeof key === 'object' && key !== null) {
      this.assertSafeObjectKeys(key as Record<string, unknown>)
      this.data = {
        ...this.data,
        ...clone(key),
      }
      this.writeToDisk(this.data)
      return
    }

    const parts = this.parseSafePath(key)
    let current: Record<string, unknown> = this.data
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i]
      if (
        !Object.prototype.hasOwnProperty.call(current, part) ||
        current[part] == null ||
        typeof current[part] !== 'object'
      ) {
        current[part] = {}
      }
      current = current[part] as Record<string, unknown>
    }
    current[parts[parts.length - 1]] = value === undefined ? undefined : clone(value)
    this.writeToDisk(this.data)
  }

  has(key: string): boolean {
    return this.get(key) !== undefined
  }

  delete(key: string): void {
    const parts = this.parseSafePath(key)
    let current: Record<string, unknown> = this.data
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i]
      if (!Object.prototype.hasOwnProperty.call(current, part)) {
        return
      }
      const next = current[part]
      if (next == null || typeof next !== 'object') {
        return
      }
      current = next as Record<string, unknown>
    }
    const lastPart = parts[parts.length - 1]
    if (!Object.prototype.hasOwnProperty.call(current, lastPart)) {
      return
    }
    delete current[lastPart]
    this.writeToDisk(this.data)
  }

  clear(): void {
    this.data = {} as T
    this.writeToDisk(this.data)
  }
}
