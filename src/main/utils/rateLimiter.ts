/**
 * Lightweight per-IP sliding-window rate limiter for authentication endpoints.
 * Prevents brute-force attacks without adding external dependencies or holding open timers.
 */

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

interface BucketEntry {
  timestamps: number[]
  lastSeen: number
}

export class SlidingWindowRateLimiter {
  private readonly maxAttempts: number
  private readonly windowMs: number
  private readonly maxKeys: number
  private readonly buckets = new Map<string, BucketEntry>()

  constructor(options: { maxAttempts?: number; windowMs?: number; maxKeys?: number } = {}) {
    this.maxAttempts = options.maxAttempts ?? 10
    this.windowMs = options.windowMs ?? 15 * 60 * 1000
    this.maxKeys = options.maxKeys ?? 5000
  }

  private prune(now: number): void {
    if (this.buckets.size < this.maxKeys) return
    const cutoff = now - this.windowMs
    for (const [key, entry] of this.buckets.entries()) {
      if (entry.lastSeen <= cutoff) {
        this.buckets.delete(key)
      }
    }
    // If still above maxKeys, evict oldest entries
    while (this.buckets.size >= this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value
      if (oldestKey === undefined) break
      this.buckets.delete(oldestKey)
    }
  }

  /**
   * Check whether a key is currently rate-limited without recording a new failure.
   */
  check(key: string, now: number = Date.now()): RateLimitResult {
    const entry = this.buckets.get(key)
    if (!entry) {
      return { allowed: true, remaining: this.maxAttempts, retryAfterSeconds: 0 }
    }
    const cutoff = now - this.windowMs
    entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff)
    if (entry.timestamps.length === 0) {
      this.buckets.delete(key)
      return { allowed: true, remaining: this.maxAttempts, retryAfterSeconds: 0 }
    }
    if (entry.timestamps.length >= this.maxAttempts) {
      const oldest = entry.timestamps[0]
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - now)
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      }
    }
    return {
      allowed: true,
      remaining: Math.max(0, this.maxAttempts - entry.timestamps.length),
      retryAfterSeconds: 0,
    }
  }

  /**
   * Record a failed authentication attempt for the given key.
   */
  recordFailure(key: string, now: number = Date.now()): RateLimitResult {
    this.prune(now)
    const cutoff = now - this.windowMs
    const existing = this.buckets.get(key)
    const timestamps = existing ? existing.timestamps.filter((ts) => ts > cutoff) : []
    timestamps.push(now)
    this.buckets.set(key, { timestamps, lastSeen: now })
    return this.check(key, now)
  }

  /**
   * Reset rate limit state for a key (e.g. after successful authentication).
   */
  reset(key: string): void {
    this.buckets.delete(key)
  }

  /**
   * Clear all tracked buckets (useful for tests).
   */
  clear(): void {
    this.buckets.clear()
  }
}
