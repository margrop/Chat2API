/**
 * Batch Account Import Parser
 * Supports importing multiple provider accounts from:
 * - Multi-line tokens (one per line, or "Name|Token" / "Name,Token" / "Name\tToken")
 * - Provider multi-field rows (e.g. Mimo "service_token|user_id|ph_token", MiniMax "token|realUserID")
 * - JSON arrays (strings or { name?, email?, credentials? / token? } objects)
 * - Multiple cURL blocks separated by blank lines
 */

import { parseCurlForProvider } from './curlParser'
import type { ProviderType } from './types'

export interface ParsedBatchAccount {
  line: number
  name: string
  email?: string
  credentials: Record<string, string>
  dailyLimit?: number
}

export interface BatchParseFailure {
  line: number
  reason: string
}

export interface BatchParseResult {
  items: ParsedBatchAccount[]
  failedLines: BatchParseFailure[]
}

const PRIMARY_CREDENTIAL_FIELD: Record<string, string> = {
  deepseek: 'token',
  kimi: 'token',
  glm: 'refresh_token',
  qwen: 'ticket',
  minimax: 'token',
  zai: 'token',
  mimo: 'service_token',
  'qwen-ai': 'token',
  perplexity: 'sessionToken',
  modelscope: 'cookie',
  longcat: 'token',
  quwork: 'token',
  workbuddy: 'token',
  trae: 'token',
  qoder: 'token',
  doubao: 'cookie',
}

export function getPrimaryCredentialField(providerId: string): string {
  return PRIMARY_CREDENTIAL_FIELD[providerId] || 'token'
}

export function computeCredentialFingerprint(credentials: Record<string, string>): string {
  const entries = Object.entries(credentials || {})
    .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
    .map(([k, v]) => [k.trim(), v.trim()] as const)
    .sort(([a], [b]) => a.localeCompare(b))
  return JSON.stringify(entries)
}

function normalizeJsonCredentials(
  providerId: string,
  obj: Record<string, any>
): Record<string, string> {
  if (obj.credentials && typeof obj.credentials === 'object') {
    const creds: Record<string, string> = {}
    for (const [k, v] of Object.entries(obj.credentials)) {
      if (v !== undefined && v !== null && String(v).trim()) {
        creds[k] = String(v).trim()
      }
    }
    return creds
  }

  const primary = getPrimaryCredentialField(providerId)
  const creds: Record<string, string> = {}
  const knownKeys = [
    primary,
    'token',
    'refresh_token',
    'ticket',
    'realUserID',
    'service_token',
    'user_id',
    'ph_token',
    'sessionToken',
    'cookie',
    'cookies',
  ]
  for (const key of knownKeys) {
    if (obj[key] !== undefined && obj[key] !== null && String(obj[key]).trim()) {
      creds[key] = String(obj[key]).trim()
    }
  }
  if (!creds[primary] && creds.token && primary !== 'token') {
    creds[primary] = creds.token
    delete creds.token
  }
  return creds
}

export function parseBatchAccountsInput(
  providerId: string,
  rawInput: string,
  namePrefix?: string
): BatchParseResult {
  const trimmed = (rawInput || '').trim()
  if (!trimmed) {
    return { items: [], failedLines: [] }
  }

  const prefix = (namePrefix || providerId || 'Account').trim()
  const primaryField = getPrimaryCredentialField(providerId)
  const items: ParsedBatchAccount[] = []
  const failedLines: BatchParseFailure[] = []

  // 1. JSON array input
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed)
      if (!Array.isArray(parsed)) {
        return { items: [], failedLines: [{ line: 1, reason: 'JSON root must be an array' }] }
      }
      parsed.forEach((entry, idx) => {
        const line = idx + 1
        if (typeof entry === 'string') {
          const val = entry.trim()
          if (!val) {
            failedLines.push({ line, reason: 'Empty token string' })
            return
          }
          items.push({
            line,
            name: `${prefix}-${items.length + 1}`,
            credentials: { [primaryField]: val },
          })
          return
        }
        if (entry && typeof entry === 'object') {
          const creds = normalizeJsonCredentials(providerId, entry)
          if (Object.keys(creds).length === 0) {
            failedLines.push({ line, reason: `Missing credential field (${primaryField})` })
            return
          }
          items.push({
            line,
            name:
              (typeof entry.name === 'string' && entry.name.trim()) ||
              `${prefix}-${items.length + 1}`,
            email: typeof entry.email === 'string' ? entry.email.trim() : undefined,
            credentials: creds,
            dailyLimit:
              typeof entry.dailyLimit === 'number' && Number.isFinite(entry.dailyLimit)
                ? entry.dailyLimit
                : undefined,
          })
          return
        }
        failedLines.push({ line, reason: 'Unsupported JSON entry type' })
      })
      return { items, failedLines }
    } catch (err) {
      return {
        items: [],
        failedLines: [
          {
            line: 1,
            reason: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
      }
    }
  }

  // 2. Multi-block cURL commands
  if (/^curl(?:\.exe)?\b/im.test(trimmed)) {
    const blocks = trimmed
      .split(/(?=^curl(?:\.exe)?\b)/im)
      .map((b) => b.trim())
      .filter(Boolean)

    blocks.forEach((block, idx) => {
      const res = parseCurlForProvider(block, providerId as ProviderType)
      if (res.success && Object.keys(res.credentials).length > 0) {
        items.push({
          line: idx + 1,
          name: `${prefix}-${items.length + 1}`,
          credentials: res.credentials,
        })
      } else {
        failedLines.push({
          line: idx + 1,
          reason: res.error || 'Failed to extract credentials from cURL block',
        })
      }
    })
    return { items, failedLines }
  }

  // 3. Line-by-line tokens (supports Name|Token, Name\tToken, Name,Token, or multi-field provider rows)
  const lines = trimmed.split(/\r?\n/)
  lines.forEach((rawLine, idx) => {
    const lineNo = idx + 1
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || line.startsWith('//')) {
      return
    }

    // Choose delimiter: prefer | or tab; use comma only when not a cookie header with ;
    let parts: string[] = [line]
    if (line.includes('|')) {
      parts = line.split('|').map((p) => p.trim())
    } else if (line.includes('\t')) {
      parts = line.split('\t').map((p) => p.trim())
    } else if (line.includes(',') && !line.includes(';')) {
      parts = line.split(',').map((p) => p.trim())
    }

    if (providerId === 'mimo') {
      if (parts.length >= 4) {
        items.push({
          line: lineNo,
          name: parts[0] || `${prefix}-${items.length + 1}`,
          credentials: {
            service_token: parts[1],
            ...(parts[2] ? { user_id: parts[2] } : {}),
            ...(parts[3] ? { ph_token: parts[3] } : {}),
          },
        })
        return
      }
      if (parts.length === 3) {
        items.push({
          line: lineNo,
          name: `${prefix}-${items.length + 1}`,
          credentials: {
            service_token: parts[0],
            ...(parts[1] ? { user_id: parts[1] } : {}),
            ...(parts[2] ? { ph_token: parts[2] } : {}),
          },
        })
        return
      }
    }

    if (providerId === 'minimax' && parts.length === 3) {
      items.push({
        line: lineNo,
        name: parts[0] || `${prefix}-${items.length + 1}`,
        credentials: {
          token: parts[1],
          ...(parts[2] ? { realUserID: parts[2] } : {}),
        },
      })
      return
    }

    if (parts.length >= 2) {
      const [first, second] = parts
      if (!second) {
        failedLines.push({ line: lineNo, reason: 'Empty credential value' })
        return
      }
      items.push({
        line: lineNo,
        name: first || `${prefix}-${items.length + 1}`,
        credentials: { [primaryField]: second },
      })
      return
    }

    items.push({
      line: lineNo,
      name: `${prefix}-${items.length + 1}`,
      credentials: { [primaryField]: line },
    })
  })

  return { items, failedLines }
}
