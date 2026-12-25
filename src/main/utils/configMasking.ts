/**
 * Configuration & proxy URL masking utilities
 * Shared across Management API routes, proxy pool status, and Web RPC sanitization.
 */

import type { AppConfig } from '../../shared/types'

export const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export function isForbiddenObjectKey(key: string): boolean {
  return FORBIDDEN_OBJECT_KEYS.has(key)
}

const SENSITIVE_KEY_PATTERNS = [
  'secret',
  'token',
  'password',
  'credential',
  'apikey',
  'webhooksecret',
  'webhookurl',
]

function isSensitiveKeyName(key: string | undefined): boolean {
  if (!key) return false
  const lower = key.toLowerCase()
  if (lower === 'key') return true
  return SENSITIVE_KEY_PATTERNS.some((pattern) => lower.includes(pattern))
}

/**
 * Mask username/password userinfo in a proxy URL while keeping protocol, host, and port readable.
 */
export function maskProxyUrl(rawUrl: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl) return rawUrl
  try {
    const parsed = new URL(rawUrl)
    if (parsed.username || parsed.password) {
      const hadPassword = Boolean(parsed.password)
      parsed.username = '***'
      parsed.password = hadPassword ? '***' : ''
      // URL.toString encodes '*' as '%2A' in some environments; normalize back to '***'
      return parsed
        .toString()
        .replace(/\/$/, '')
        .replace(/%2A/gi, '*')
    }
    return rawUrl
  } catch {
    return rawUrl.replace(/(:\/\/)([^/@\s]+)@/g, '$1***@')
  }
}

function maskProxyPoolObject(pool: Record<string, unknown>): Record<string, unknown> {
  const masked: Record<string, unknown> = { ...pool }
  if (Array.isArray(pool.urls)) {
    masked.urls = pool.urls.map((u) => (typeof u === 'string' ? maskProxyUrl(u) : u))
  }
  if (pool.providerOverrides && typeof pool.providerOverrides === 'object' && !Array.isArray(pool.providerOverrides)) {
    const maskedOverrides: Record<string, unknown> = {}
    for (const [providerId, list] of Object.entries(pool.providerOverrides as Record<string, unknown>)) {
      if (isForbiddenObjectKey(providerId)) continue
      maskedOverrides[providerId] = Array.isArray(list)
        ? list.map((u) => (typeof u === 'string' ? maskProxyUrl(u) : u))
        : list
    }
    masked.providerOverrides = maskedOverrides
  }
  return masked
}

export function maskSensitiveValue(value: unknown, key?: string): unknown {
  if (key === 'outboundProxyPool' && value && typeof value === 'object' && !Array.isArray(value)) {
    return maskProxyPoolObject(value as Record<string, unknown>)
  }

  if (key === 'apiKeys' && Array.isArray(value)) {
    return value.map((apiKey) => {
      if (apiKey && typeof apiKey === 'object') {
        return {
          ...(apiKey as Record<string, unknown>),
          key: '***',
        }
      }
      return '***'
    })
  }

  if (typeof value === 'string') {
    if (isSensitiveKeyName(key)) {
      return value ? '***' : ''
    }
    if (key === 'urls' || key === 'url' || key === 'proxyUrl') {
      return maskProxyUrl(value)
    }
    return value
  }

  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === 'object' && item !== null) {
        return maskSensitiveObject(item as Record<string, unknown>)
      }
      if (typeof item === 'string' && (key === 'urls' || key === 'proxyUrls')) {
        return maskProxyUrl(item)
      }
      return maskSensitiveValue(item, key)
    })
  }

  if (typeof value === 'object' && value !== null) {
    if (key && key.toLowerCase() === 'credentials') {
      const maskedCreds: Record<string, unknown> = {}
      for (const [credKey, credVal] of Object.entries(value as Record<string, unknown>)) {
        if (isForbiddenObjectKey(credKey)) continue
        maskedCreds[credKey] = credVal ? '***' : ''
      }
      return maskedCreds
    }
    return maskSensitiveObject(value as Record<string, unknown>)
  }

  return value
}

export function maskSensitiveObject(obj: Record<string, unknown>): Record<string, unknown> {
  const masked: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(obj)) {
    if (isForbiddenObjectKey(key)) continue
    if (key === 'outboundProxyPool' && value && typeof value === 'object' && !Array.isArray(value)) {
      masked[key] = maskProxyPoolObject(value as Record<string, unknown>)
    } else if (key === 'apiKeys' && Array.isArray(value)) {
      masked[key] = maskSensitiveValue(value, key)
    } else if (isSensitiveKeyName(key)) {
      if (typeof value === 'string') {
        masked[key] = value ? '***' : ''
      } else if (value && typeof value === 'object') {
        masked[key] = maskSensitiveValue(value, key)
      } else {
        masked[key] = value ? '***' : value
      }
    } else if (typeof value === 'object' && value !== null) {
      masked[key] = maskSensitiveValue(value, key)
    } else {
      masked[key] = value
    }
  }

  return masked
}

export function maskConfig(config: AppConfig): Record<string, unknown> {
  return maskSensitiveObject(config as unknown as Record<string, unknown>)
}
