/**
 * Auto Check-in Scheduler & Orchestration Engine (Electron-free, pure Node/TS)
 * Inspired by CreditDaddy src/checkin.js:
 * - Configurable periodic scan with random jitter
 * - Per-provider UTC+8 business day deduplication (Qoder resets 10:00, others 00:00)
 * - Serialized execution queue to prevent concurrent overlapping ticks
 */

import { EventEmitter } from 'events'
import {
  Account,
  CheckinConfig,
  CheckinRecord,
  CheckinSchedulerStatus,
  DEFAULT_CHECKIN_CONFIG,
} from '../store/types'
import {
  CheckinAdapter,
  CheckinAdapterContext,
  computeDayKey,
  RunCheckinOptions,
  RunCheckinSummary,
} from './types'
import {
  getCheckinAdapter,
  getSupportedCheckinProviders,
} from './adapters'

const MIN_INTERVAL_MIN = 15
const MAX_INTERVAL_MIN = 1440
const MAX_JITTER_MIN = 60
const STARTUP_DELAY_MS = 15_000

export interface CheckinStoreBridge {
  getConfig: () => CheckinConfig
  updateConfig: (updates: Partial<CheckinConfig>) => CheckinConfig
  getAccounts: () => Account[]
  getAccountById: (id: string) => Account | undefined
  updateAccount: (id: string, updates: Partial<Account>) => Account | null
  addLog: (level: 'info' | 'warn' | 'error', message: string, data?: Record<string, unknown>) => void
}

export function normalizeCheckinConfig(raw?: Partial<CheckinConfig>): CheckinConfig {
  const intervalRaw = Number(raw?.intervalMinutes)
  const jitterRaw = Number(raw?.jitterMinutes)
  return {
    enabled: raw?.enabled ?? DEFAULT_CHECKIN_CONFIG.enabled,
    intervalMinutes: Number.isFinite(intervalRaw)
      ? Math.min(MAX_INTERVAL_MIN, Math.max(MIN_INTERVAL_MIN, Math.round(intervalRaw)))
      : DEFAULT_CHECKIN_CONFIG.intervalMinutes,
    jitterMinutes: Number.isFinite(jitterRaw)
      ? Math.min(MAX_JITTER_MIN, Math.max(0, Math.round(jitterRaw)))
      : DEFAULT_CHECKIN_CONFIG.jitterMinutes,
    runOnStartup: raw?.runOnStartup ?? DEFAULT_CHECKIN_CONFIG.runOnStartup,
    providerOverrides: raw?.providerOverrides ? { ...raw.providerOverrides } : undefined,
  }
}

export class CheckinManager extends EventEmitter {
  private readonly store: CheckinStoreBridge
  private readonly adapterLookup: (providerId: string) => CheckinAdapter | undefined
  private readonly supportedProvidersFn: () => string[]
  private readonly nowFn: () => number
  private readonly randomFn: () => number

  private timer: ReturnType<typeof setTimeout> | null = null
  private stopped = false
  private scheduleGeneration = 0
  private nextTickAt: number | null = null
  private lastTickAt: number | null = null
  private ticking = false
  private queue: Promise<unknown> = Promise.resolve()

  constructor(options: {
    store: CheckinStoreBridge
    adapterLookup?: (providerId: string) => CheckinAdapter | undefined
    supportedProvidersFn?: () => string[]
    now?: () => number
    random?: () => number
  }) {
    super()
    this.store = options.store
    this.adapterLookup = options.adapterLookup ?? getCheckinAdapter
    this.supportedProvidersFn = options.supportedProvidersFn ?? getSupportedCheckinProviders
    this.nowFn = options.now ?? (() => Date.now())
    this.randomFn = options.random ?? (() => Math.random())
  }

  getConfig(): CheckinConfig {
    return this.store.getConfig()
  }

  updateConfig(updates: Partial<CheckinConfig>): CheckinConfig {
    const next = this.store.updateConfig(updates)
    this.resync()
    this.emit('statusChanged', this.getStatus())
    return next
  }

  getStatus(): CheckinSchedulerStatus {
    const cfg = this.getConfig()
    return {
      enabled: cfg.enabled,
      running: this.timer !== null,
      ticking: this.ticking,
      intervalMinutes: cfg.intervalMinutes,
      nextTickAt: cfg.enabled ? this.nextTickAt : null,
      lastTickAt: this.lastTickAt,
      supportedProviders: this.supportedProvidersFn(),
    }
  }

  computeNextDelayMs(config: CheckinConfig = this.getConfig()): number {
    const baseMs = config.intervalMinutes * 60_000
    const jitterMs = Math.floor(this.randomFn() * config.jitterMinutes * 60_000)
    return Math.max(1000, baseMs + jitterMs)
  }

  start(): void {
    const cfg = this.getConfig()
    if (!cfg.enabled) {
      this.stop()
      return
    }
    this.stopped = false
    if (this.timer) return

    const initialDelay = cfg.runOnStartup ? STARTUP_DELAY_MS : this.computeNextDelayMs(cfg)
    this.scheduleNext(initialDelay)
    this.emit('statusChanged', this.getStatus())
  }

  stop(): void {
    this.stopped = true
    this.scheduleGeneration += 1
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.nextTickAt = null
    this.emit('statusChanged', this.getStatus())
  }

  resync(): void {
    const cfg = this.getConfig()
    if (!cfg.enabled) {
      this.stop()
      return
    }
    this.stopped = false
    this.scheduleGeneration += 1
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.scheduleNext(this.computeNextDelayMs(cfg))
  }

  private scheduleNext(delayMs: number): void {
    const cfg = this.getConfig()
    if (this.stopped || !cfg.enabled) {
      this.nextTickAt = null
      return
    }
    const gen = this.scheduleGeneration
    this.nextTickAt = this.nowFn() + delayMs
    this.timer = setTimeout(() => {
      this.timer = null
      this.nextTickAt = null
      if (this.stopped || gen !== this.scheduleGeneration) {
        return
      }
      this.runCheckin({ force: false })
        .catch((err) => {
          this.store.addLog('error', `Scheduled auto check-in failed: ${err instanceof Error ? err.message : String(err)}`)
        })
        .finally(() => {
          if (!this.stopped && gen === this.scheduleGeneration && this.getConfig().enabled) {
            this.scheduleNext(this.computeNextDelayMs())
            this.emit('statusChanged', this.getStatus())
          }
        })
    }, delayMs)
    this.timer.unref?.()
  }

  runCheckin(
    options: RunCheckinOptions = {},
    adapterCtx?: CheckinAdapterContext
  ): Promise<RunCheckinSummary> {
    const task = this.queue.then(() => this.executeRun(options, adapterCtx))
    this.queue = task.catch(() => undefined)
    return task
  }

  private async executeRun(
    options: RunCheckinOptions,
    adapterCtx?: CheckinAdapterContext
  ): Promise<RunCheckinSummary> {
    const startedAt = this.nowFn()
    this.ticking = true
    this.emit('statusChanged', this.getStatus())

    const summary: RunCheckinSummary = {
      startedAt,
      finishedAt: startedAt,
      total: 0,
      checkedIn: 0,
      already: 0,
      limited: 0,
      noActivity: 0,
      failed: 0,
      skipped: 0,
      results: [],
    }

    try {
      const cfg = this.getConfig()
      const candidates = this.resolveCandidates(options, cfg)
      summary.total = candidates.length

      for (const account of candidates) {
        const adapter = this.adapterLookup(account.providerId)
        if (!adapter) {
          summary.skipped += 1
          continue
        }

        const nowMs = this.nowFn()
        const dayKey = computeDayKey(nowMs, adapter.refreshHourUtc8)

        if (
          !options.force &&
          account.lastCheckin &&
          account.lastCheckin.dayKey === dayKey &&
          (account.lastCheckin.status === 'checked-in' || account.lastCheckin.status === 'already')
        ) {
          summary.skipped += 1
          continue
        }

        const mergedCtx: CheckinAdapterContext = {
          ...adapterCtx,
          now: adapterCtx?.now ?? this.nowFn,
          onCredentialsUpdated: async (updates) => {
            const latest = this.store.getAccountById(account.id)
            if (latest) {
              this.store.updateAccount(account.id, {
                credentials: {
                  ...latest.credentials,
                  ...updates,
                },
              })
            }
            await adapterCtx?.onCredentialsUpdated?.(updates)
          },
        }

        let res: Awaited<ReturnType<typeof adapter.checkin>>
        try {
          res = await adapter.checkin(account, mergedCtx)
        } catch (err) {
          const errMessage = err instanceof Error ? err.message : String(err)
          res = {
            status: 'failed',
            message: 'Check-in adapter threw an unexpected error',
            error: errMessage,
          }
        }
        const record: CheckinRecord = {
          accountId: account.id,
          providerId: account.providerId,
          status: res.status,
          dayKey,
          checkedAt: this.nowFn(),
          claimedAmount: res.claimedAmount,
          unit: res.unit ?? adapter.unit,
          streakDays: res.streakDays,
          balance: res.balance,
          message: res.message,
          error: res.error,
        }

        this.store.updateAccount(account.id, { lastCheckin: record })
        summary.results.push(record)

        switch (record.status) {
          case 'checked-in':
            summary.checkedIn += 1
            this.store.addLog('info', `[Check-in] ${account.providerId}/${account.name}: ${record.message || 'Checked in'}`, {
              accountId: account.id,
              providerId: account.providerId,
            })
            break
          case 'already':
            summary.already += 1
            break
          case 'limited':
            summary.limited += 1
            this.store.addLog('warn', `[Check-in] ${account.providerId}/${account.name}: ${record.message || 'Limited'}`, {
              accountId: account.id,
              providerId: account.providerId,
            })
            break
          case 'no-activity':
            summary.noActivity += 1
            break
          case 'failed':
          default:
            summary.failed += 1
            this.store.addLog('warn', `[Check-in] ${account.providerId}/${account.name} failed: ${record.error || record.message || 'Unknown error'}`, {
              accountId: account.id,
              providerId: account.providerId,
            })
            break
        }
      }
    } finally {
      this.lastTickAt = this.nowFn()
      summary.finishedAt = this.lastTickAt
      this.ticking = false
      this.emit('completed', summary)
      this.emit('statusChanged', this.getStatus())
    }

    return summary
  }

  private resolveCandidates(options: RunCheckinOptions, cfg: CheckinConfig): Account[] {
    if (options.accountId) {
      const account = this.store.getAccountById(options.accountId)
      return account ? [account] : []
    }

    const accounts = this.store.getAccounts()
    return accounts.filter((acc) => {
      if (acc.status === 'inactive') return false
      if (options.providerId && acc.providerId !== options.providerId) return false
      if (!this.adapterLookup(acc.providerId)) return false
      if (!options.force && cfg.providerOverrides && cfg.providerOverrides[acc.providerId] === false) {
        return false
      }
      return true
    })
  }
}
