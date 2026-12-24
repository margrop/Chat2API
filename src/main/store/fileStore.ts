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

const ENCRYPTED_PREFIX = 'c2a-enc-v1:'

function clone<T>(value: T): T {
  if (value === undefined) return value
  return JSON.parse(JSON.stringify(value)) as T
}

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret, 'utf8').digest()
}

function encryptPayload(plaintext: string, secret: string): string {
  const key = deriveAesKey(secret)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  const payload = Buffer.concat([iv, authTag, encrypted]).toString('base64')
  return `${ENCRYPTED_PREFIX}${payload}`
}

function decryptPayload(raw: string, secret: string): string {
  if (!raw.startsWith(ENCRYPTED_PREFIX)) {
    return raw
  }
  const key = deriveAesKey(secret)
  const buf = Buffer.from(raw.slice(ENCRYPTED_PREFIX.length), 'base64')
  const iv = buf.subarray(0, 12)
  const authTag = buf.subarray(12, 28)
  const ciphertext = buf.subarray(28)
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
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

    const decoded = raw.startsWith(ENCRYPTED_PREFIX)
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
    const tmpPath = `${this.path}.${process.pid}.${Date.now()}.tmp`
    fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 })
    fs.renameSync(tmpPath, this.path)
  }

  get store(): T {
    return this.data
  }

  set store(value: T) {
    this.data = clone(value)
    this.writeToDisk(this.data)
  }

  get<K extends keyof T>(key: K): T[K]
  get<R = unknown>(key: string, defaultValue?: R): R
  get(key: string, defaultValue?: unknown): unknown {
    if (!key) {
      return this.data
    }
    const parts = String(key).split('.')
    let current: unknown = this.data
    for (const part of parts) {
      if (current == null || typeof current !== 'object' || !(part in (current as Record<string, unknown>))) {
        return defaultValue
      }
      current = (current as Record<string, unknown>)[part]
    }
    return current === undefined ? defaultValue : current
  }

  set(key: string | Partial<T>, value?: unknown): void {
    if (typeof key === 'object' && key !== null) {
      this.data = {
        ...this.data,
        ...clone(key),
      }
      this.writeToDisk(this.data)
      return
    }

    const parts = String(key).split('.')
    let current: Record<string, unknown> = this.data
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i]
      if (current[part] == null || typeof current[part] !== 'object') {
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
    const parts = String(key).split('.')
    let current: Record<string, unknown> = this.data
    for (let i = 0; i < parts.length - 1; i++) {
      const next = current[parts[i]]
      if (next == null || typeof next !== 'object') {
        return
      }
      current = next as Record<string, unknown>
    }
    delete current[parts[parts.length - 1]]
    this.writeToDisk(this.data)
  }

  clear(): void {
    this.data = {} as T
    this.writeToDisk(this.data)
  }
}
