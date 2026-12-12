/**
 * Auto Check-in Subsystem - Core Types & Utilities
 * Inspired by CreditDaddy's multi-provider check-in architecture
 */

import type { Account, CheckinRecord, CheckinStatus } from '../store/types'

export type FetchLike = (
  input: string | URL,
  init?: RequestInit
) => Promise<Response>

export interface CheckinAdapterContext {
  fetchImpl?: FetchLike
  now?: () => number
  timeoutMs?: number
  retryDelaysMs?: number[]
  onCredentialsUpdated?: (updates: Record<string, string>) => Promise<void> | void
  log?: (message: string) => void
}

export interface CheckinAdapterResult {
  status: CheckinStatus
  claimedAmount?: number
  unit?: string
  streakDays?: number
  balance?: number
  message?: string
  error?: string
  updatedCredentials?: Record<string, string>
}

export interface CheckinAdapter {
  readonly providerId: string
  /** UTC+8 business day reset hour (0 for most providers, 10 for Qoder) */
  readonly refreshHourUtc8: number
  /** Reward unit label (e.g. 'credits', 'points', 'Magicubes') */
  readonly unit: string
  checkin(account: Account, ctx?: CheckinAdapterContext): Promise<CheckinAdapterResult>
}

export interface RunCheckinOptions {
  accountId?: string
  providerId?: string
  /** When true, runs even if the account already succeeded today */
  force?: boolean
}

export interface RunCheckinSummary {
  startedAt: number
  finishedAt: number
  total: number
  checkedIn: number
  already: number
  limited: number
  noActivity: number
  failed: number
  skipped: number
  results: CheckinRecord[]
}

export const DEFAULT_CHECKIN_TIMEOUT_MS = 15_000

/**
 * Computes the UTC+8 business day key (YYYY-MM-DD) for daily deduplication.
 * Matches CreditDaddy's dayKey(nowMs, provider) semantics:
 *   Qoder resets at 10:00 UTC+8; all other providers reset at 00:00 UTC+8.
 */
export function computeDayKey(nowMs: number = Date.now(), refreshHourUtc8: number = 0): string {
  const shiftedMs = nowMs + (8 - refreshHourUtc8) * 3600 * 1000
  return new Date(shiftedMs).toISOString().slice(0, 10)
}

/**
 * Performs a fetch request with an AbortController timeout guard.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  ctx?: CheckinAdapterContext
): Promise<Response> {
  const fetchFn = ctx?.fetchImpl ?? globalThis.fetch
  const timeoutMs = ctx?.timeoutMs ?? DEFAULT_CHECKIN_TIMEOUT_MS
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchFn(url, {
      ...init,
      signal: init.signal ?? controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }
}

export function decodeJwtPayload(rawToken: string): Record<string, unknown> | null {
  try {
    const cleaned = rawToken.replace(/^(Bearer|Cloud-IDE-JWT)\s+/i, '').trim()
    const parts = cleaned.split('.')
    if (parts.length !== 3) return null
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
  } catch {
    return null
  }
}
