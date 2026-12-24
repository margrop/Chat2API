/**
 * Account x Model Rate-Limit Cooldown Manager
 * Tracks per-(accountId, model) rate-limit cooldowns so a rate-limited model
 * fails over to other accounts without disabling the account for other models.
 */

export interface ModelCooldownEntry {
  accountId: string
  providerId?: string
  model: string
  clearsAt: number
  cooldownSeconds: number
  recordedAt: number
  reason?: string
}

export interface ActiveModelCooldown extends ModelCooldownEntry {
  remainingSeconds: number
}

export interface MarkRateLimitedOptions {
  providerId?: string
  cooldownSeconds?: number
  defaultCooldownSeconds?: number
  retryAfterHeader?: string | number
  errorMessage?: string
  reason?: string
  now?: number
}

const MIN_COOLDOWN_SECONDS = 5
const MAX_COOLDOWN_SECONDS = 24 * 60 * 60 // 24 hours
const FALLBACK_COOLDOWN_SECONDS = 60

function normalizeModelKey(model: string): string {
  return (model || '*').trim().toLowerCase() || '*'
}

function clampCooldown(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return FALLBACK_COOLDOWN_SECONDS
  return Math.max(MIN_COOLDOWN_SECONDS, Math.min(MAX_COOLDOWN_SECONDS, Math.ceil(seconds)))
}

/**
 * Extract cooldown duration (seconds) from Retry-After header or upstream error message
 */
export function parseRetryAfterSeconds(
  retryAfterHeader?: string | number,
  errorMessage?: string,
  now: number = Date.now()
): number | null {
  if (typeof retryAfterHeader === 'number' && Number.isFinite(retryAfterHeader) && retryAfterHeader > 0) {
    return clampCooldown(retryAfterHeader)
  }

  if (typeof retryAfterHeader === 'string' && retryAfterHeader.trim()) {
    const trimmed = retryAfterHeader.trim()
    const numeric = Number(trimmed)
    if (Number.isFinite(numeric) && numeric > 0) {
      return clampCooldown(numeric)
    }
    const parsedDate = Date.parse(trimmed)
    if (Number.isFinite(parsedDate) && parsedDate > now) {
      return clampCooldown((parsedDate - now) / 1000)
    }
  }

  if (typeof errorMessage === 'string' && errorMessage.trim()) {
    const msg = errorMessage

    // JSON-like "clears_in": 120 or retry_after: 45
    const jsonSecondsMatch = msg.match(/(?:clears_in|retry[_-]?after|reset[_-]?in)["']?\s*[:=]\s*(\d+(?:\.\d+)?)/i)
    if (jsonSecondsMatch) {
      return clampCooldown(Number(jsonSecondsMatch[1]))
    }

    // "try again in 5 minutes" / "retry after 30 seconds" / "wait 2 hours"
    const enUnitMatch = msg.match(
      /(?:try again|retry|wait|reset|available)\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\b/i
    )
    if (enUnitMatch) {
      const val = Number(enUnitMatch[1])
      const unit = enUnitMatch[2].toLowerCase()
      if (unit.startsWith('h')) return clampCooldown(val * 3600)
      if (unit.startsWith('m')) return clampCooldown(val * 60)
      return clampCooldown(val)
    }

    // Chinese duration hints: "30秒后重试" / "5分钟后再试" / "1小时后恢复"
    const zhUnitMatch = msg.match(/(\d+(?:\.\d+)?)\s*(秒|分钟|小时)(?:钟)?(?:后|之后)/)
    if (zhUnitMatch) {
      const val = Number(zhUnitMatch[1])
      const unit = zhUnitMatch[2]
      if (unit === '小时') return clampCooldown(val * 3600)
      if (unit === '分钟') return clampCooldown(val * 60)
      return clampCooldown(val)
    }
  }

  return null
}

/**
 * Determine whether an upstream failure is a rate-limit (429 / quota / too many requests)
 */
export function isRateLimitError(status?: number, errorMessage?: string): boolean {
  if (status === 429) return true
  if (!errorMessage) return false
  const lower = errorMessage.toLowerCase()
  return (
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('too many requests') ||
    lower.includes('clears_in') ||
    lower.includes('请求过于频繁') ||
    lower.includes('频率限制') ||
    lower.includes('限流')
  )
}

export class ModelCooldownManager {
  // accountId -> (normalizedModel -> entry)
  private cooldowns = new Map<string, Map<string, ModelCooldownEntry>>()

  markRateLimited(
    accountId: string,
    model: string,
    options: MarkRateLimitedOptions = {}
  ): ModelCooldownEntry {
    const now = options.now ?? Date.now()
    const normalizedModel = normalizeModelKey(model)

    const parsedSeconds =
      options.cooldownSeconds && options.cooldownSeconds > 0
        ? clampCooldown(options.cooldownSeconds)
        : parseRetryAfterSeconds(options.retryAfterHeader, options.errorMessage, now) ??
          clampCooldown(options.defaultCooldownSeconds ?? FALLBACK_COOLDOWN_SECONDS)

    const entry: ModelCooldownEntry = {
      accountId,
      providerId: options.providerId,
      model: normalizedModel,
      clearsAt: now + parsedSeconds * 1000,
      cooldownSeconds: parsedSeconds,
      recordedAt: now,
      reason: options.reason || options.errorMessage || 'Rate limited (429)',
    }

    let accountMap = this.cooldowns.get(accountId)
    if (!accountMap) {
      accountMap = new Map()
      this.cooldowns.set(accountId, accountMap)
    }
    accountMap.set(normalizedModel, entry)

    return entry
  }

  isInCooldown(accountId: string, model: string, now: number = Date.now()): boolean {
    const accountMap = this.cooldowns.get(accountId)
    if (!accountMap || accountMap.size === 0) return false

    const normalizedModel = normalizeModelKey(model)
    for (const key of [normalizedModel, '*']) {
      const entry = accountMap.get(key)
      if (!entry) continue
      if (entry.clearsAt > now) {
        return true
      }
      accountMap.delete(key)
    }

    if (accountMap.size === 0) {
      this.cooldowns.delete(accountId)
    }
    return false
  }

  getCooldown(accountId: string, model: string, now: number = Date.now()): ActiveModelCooldown | null {
    const accountMap = this.cooldowns.get(accountId)
    if (!accountMap) return null
    const normalizedModel = normalizeModelKey(model)
    const entry = accountMap.get(normalizedModel) || accountMap.get('*')
    if (!entry) return null
    if (entry.clearsAt <= now) {
      accountMap.delete(entry.model)
      if (accountMap.size === 0) this.cooldowns.delete(accountId)
      return null
    }
    return {
      ...entry,
      remainingSeconds: Math.max(1, Math.ceil((entry.clearsAt - now) / 1000)),
    }
  }

  getActiveCooldowns(accountId?: string, now: number = Date.now()): ActiveModelCooldown[] {
    const result: ActiveModelCooldown[] = []
    const targets = accountId
      ? [[accountId, this.cooldowns.get(accountId)] as const]
      : Array.from(this.cooldowns.entries())

    for (const [id, accountMap] of targets) {
      if (!accountMap) continue
      for (const [modelKey, entry] of accountMap.entries()) {
        if (entry.clearsAt <= now) {
          accountMap.delete(modelKey)
          continue
        }
        result.push({
          ...entry,
          remainingSeconds: Math.max(1, Math.ceil((entry.clearsAt - now) / 1000)),
        })
      }
      if (accountMap.size === 0) {
        this.cooldowns.delete(id)
      }
    }

    return result.sort((a, b) => a.clearsAt - b.clearsAt)
  }

  clearCooldown(accountId: string, model?: string): void {
    if (!model) {
      this.cooldowns.delete(accountId)
      return
    }
    const accountMap = this.cooldowns.get(accountId)
    if (!accountMap) return
    accountMap.delete(normalizeModelKey(model))
    if (accountMap.size === 0) {
      this.cooldowns.delete(accountId)
    }
  }

  clearAll(): void {
    this.cooldowns.clear()
  }
}

export const modelCooldownManager = new ModelCooldownManager()
