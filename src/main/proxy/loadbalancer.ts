/**
 * Proxy Service Module - Load Balancer
 * Implements Round Robin and Fill First strategies
 */

import { Account, Provider, LoadBalanceStrategy } from '../store/types'
import { AccountSelection } from './types'
import { storeManager } from '../store/store'
import { modelCooldownManager, type ActiveModelCooldown, type MarkRateLimitedOptions } from './utils/modelCooldown'
import {
  AUTO_MODEL_ID,
  interleaveCandidatesByProvider,
  isAutoModelName,
  isProviderAutoModelEnabled,
  resolveProviderAutoModel,
} from './utils/autoModel'

/**
 * Load Balancer
 */
export class LoadBalancer {
  private roundRobinIndex: Map<string, number> = new Map()
  private failedAccounts: Map<string, { count: number; lastFailTime: number }> = new Map()
  private static readonly FAIL_THRESHOLD = 3
  private static readonly RECOVERY_TIME = 60000 // 1 minute

  /**
   * Mark account as failed
   * @param accountId Account ID
   * @param immediate When true (e.g. auth failure), immediately enter cooldown
   */
  markAccountFailed(accountId: string, immediate: boolean = false): void {
    const current = this.failedAccounts.get(accountId) || { count: 0, lastFailTime: 0 }
    const nextCount = immediate
      ? Math.max(current.count + 1, LoadBalancer.FAIL_THRESHOLD)
      : current.count + 1
    this.failedAccounts.set(accountId, {
      count: nextCount,
      lastFailTime: Date.now(),
    })
  }

  /**
   * Clear account failure status
   */
  clearAccountFailure(accountId: string): void {
    this.failedAccounts.delete(accountId)
  }

  /**
   * Mark a specific (accountId, model) pair as rate-limited (429 cooldown)
   */
  markAccountModelRateLimited(
    accountId: string,
    model: string,
    options: MarkRateLimitedOptions = {}
  ): void {
    const config = storeManager.getConfig()
    const defaultCooldownSeconds =
      options.defaultCooldownSeconds ??
      (typeof config.rateLimitCooldownSeconds === 'number' && config.rateLimitCooldownSeconds > 0
        ? config.rateLimitCooldownSeconds
        : 60)
    modelCooldownManager.markRateLimited(accountId, model, {
      ...options,
      defaultCooldownSeconds,
    })
  }

  isAccountModelInCooldown(accountId: string, model: string): boolean {
    return modelCooldownManager.isInCooldown(accountId, model)
  }

  clearAccountModelCooldown(accountId: string, model?: string): void {
    modelCooldownManager.clearCooldown(accountId, model)
  }

  getActiveModelCooldowns(accountId?: string): ActiveModelCooldown[] {
    return modelCooldownManager.getActiveCooldowns(accountId)
  }

  /**
   * Check if account is in failure state
   */
  private isAccountInFailure(accountId: string): boolean {
    const failure = this.failedAccounts.get(accountId)
    if (!failure) return false

    if (Date.now() - failure.lastFailTime > LoadBalancer.RECOVERY_TIME) {
      this.failedAccounts.delete(accountId)
      return false
    }

    return failure.count >= LoadBalancer.FAIL_THRESHOLD
  }

  /**
   * Select account
   * @param model Requested model
   * @param strategy Load balance strategy
   * @param preferredProviderId Preferred provider ID
   * @param preferredAccountId Preferred account ID
   */
  selectAccount(
    model: string,
    strategy: LoadBalanceStrategy = 'round-robin',
    preferredProviderId?: string,
    preferredAccountId?: string,
    excludeAccountIds?: ReadonlySet<string>
  ): AccountSelection | null {
    const candidates = this.getAvailableAccounts(
      model,
      preferredProviderId,
      strategy === 'failover',
      excludeAccountIds
    )

    if (candidates.length === 0) {
      return null
    }

    let selected: AccountSelection | null = null
    if (preferredAccountId) {
      const preferred = candidates.find(c => c.account.id === preferredAccountId)
      if (preferred && !this.isAccountInFailure(preferredAccountId)) {
        selected = preferred
      }
    }

    if (!selected) {
      if (strategy === 'failover') {
        selected = this.selectFailover(candidates)
      } else {
        const healthyCandidates = candidates.filter(c => !this.isAccountInFailure(c.account.id))
        const pool = healthyCandidates.length > 0 ? healthyCandidates : candidates
        selected = strategy === 'fill-first'
          ? this.selectFillFirst(pool)
          : this.selectRoundRobin(pool, isAutoModelName(model) ? '__auto__' : undefined)
      }
    }

    if (!selected) return null
    const decrypted = storeManager.getAccountById(selected.account.id, true)
    return decrypted ? { ...selected, account: decrypted } : selected
  }

  /**
   * Get available accounts list
   */
  private getAvailableAccounts(
    model: string,
    preferredProviderId?: string,
    excludeFailed: boolean = false,
    excludeAccountIds?: ReadonlySet<string>
  ): AccountSelection[] {
    const providers = storeManager.getProviders().filter(p => p.enabled)
    const candidates: AccountSelection[] = []
    const isAuto = isAutoModelName(model)

    for (const provider of providers) {
      if (preferredProviderId && provider.id !== preferredProviderId) {
        continue
      }

      let resolvedActualModel: string | null = null
      if (isAuto) {
        if (!isProviderAutoModelEnabled(provider)) {
          continue
        }
        const effectiveModels = storeManager.getEffectiveModels(provider.id)
        const autoTarget = resolveProviderAutoModel(provider, effectiveModels)
        if (!autoTarget) {
          continue
        }
        resolvedActualModel = autoTarget.actualModelId
      } else {
        if (!this.providerSupportsModel(provider, model)) {
          continue
        }
        resolvedActualModel = this.mapModel(model, provider)
      }

      const accounts = storeManager.getAccountsByProviderId(provider.id, false)
        .filter(account => this.isAccountAvailable(account))
        .filter(account => !excludeAccountIds || !excludeAccountIds.has(account.id))
        .filter(account => !excludeFailed || !this.isAccountInFailure(account.id))
        .filter(account =>
          !modelCooldownManager.isInCooldown(account.id, resolvedActualModel!) &&
          !modelCooldownManager.isInCooldown(account.id, model)
        )

      console.log(`[LoadBalancer] Provider ${provider.name} (${provider.id}) has ${accounts.length} available accounts`)

      for (const account of accounts) {
        candidates.push({
          account,
          provider,
          actualModel: resolvedActualModel,
        })
      }
    }

    return isAuto ? interleaveCandidatesByProvider(candidates) : candidates
  }

  /**
   * Check if provider supports model
   */
  private providerSupportsModel(provider: Provider, model: string): boolean {
    const effectiveModels = storeManager.getEffectiveModels(provider.id)
    if (effectiveModels.length === 0) {
      return true
    }

    const normalizedModel = model.toLowerCase()
    const supported = effectiveModels.some(m => {
      const normalizedSupported = m.displayName.toLowerCase()
      if (normalizedSupported.endsWith('*')) {
        return normalizedModel.startsWith(normalizedSupported.slice(0, -1))
      }
      return normalizedSupported === normalizedModel
    })
    
    if (supported) {
      return true
    }

    const config = storeManager.getConfig()
    const globalMapping = config.modelMappings[model]
    if (globalMapping) {
      if (globalMapping.preferredProviderId) {
        if (globalMapping.preferredProviderId === provider.id) {
          console.log(`[LoadBalancer] Model "${model}" matched preferred provider ${provider.name}`)
          return true
        }
        return false
      }
      
      const actualModel = globalMapping.actualModel
      const normalizedActualModel = actualModel.toLowerCase()
      const actualSupported = effectiveModels.some(m => {
        const normalizedSupported = m.displayName.toLowerCase()
        if (normalizedSupported.endsWith('*')) {
          return normalizedActualModel.startsWith(normalizedSupported.slice(0, -1))
        }
        return normalizedSupported === normalizedActualModel
      })
      
      if (actualSupported) {
        console.log(`[LoadBalancer] Model "${model}" (actualModel: "${actualModel}") supported by ${provider.name}`)
        return true
      }
    }
    
    console.log(`[LoadBalancer] Provider ${provider.name} does not support model ${model}`)
    return false
  }

  /**
   * Check if account is available
   */
  private isAccountAvailable(account: Account): boolean {
    if (account.status !== 'active') {
      return false
    }

    if (account.dailyLimit && account.todayUsed && account.todayUsed >= account.dailyLimit) {
      return false
    }

    return true
  }

  /**
   * Map model name
   */
  private mapModel(model: string, provider: Provider): string {
    console.log(`[LoadBalancer] mapModel called with model="${model}", provider="${provider.name}"`)
    
    const effectiveModels = storeManager.getEffectiveModels(provider.id)
    const effectiveModel = effectiveModels.find(m => 
      m.displayName.toLowerCase() === model.toLowerCase()
    )
    
    if (effectiveModel) {
      console.log(`[LoadBalancer] Model mapped from "${model}" to "${effectiveModel.actualModelId}" via effective models`)
      return effectiveModel.actualModelId
    }

    const config = storeManager.getConfig()
    const mapping = config.modelMappings[model]

    if (mapping && (!mapping.preferredProviderId || mapping.preferredProviderId === provider.id)) {
      const actualModel = mapping.actualModel
      console.log(`[LoadBalancer] Model mapped from "${model}" to "${actualModel}" via global mapping`)
      
      const actualEffectiveModel = effectiveModels.find(m => 
        m.displayName.toLowerCase() === actualModel.toLowerCase()
      )
      if (actualEffectiveModel) {
        console.log(`[LoadBalancer] Model further mapped from "${actualModel}" to "${actualEffectiveModel.actualModelId}" via effective models`)
        return actualEffectiveModel.actualModelId
      }
      
      return actualModel
    }

    console.log(`[LoadBalancer] No mapping found, returning original model "${model}"`)
    return model
  }

  /**
   * Round Robin strategy
   */
  private selectRoundRobin(candidates: AccountSelection[], customKey?: string): AccountSelection {
    const providerIds = [...new Set(candidates.map(c => c.provider.id))]
    const key = customKey ? `${customKey}:${providerIds.join(',')}` : providerIds.join(',')

    const currentIndex = this.roundRobinIndex.get(key) || 0
    const selected = candidates[currentIndex % candidates.length]

    this.roundRobinIndex.set(key, (currentIndex + 1) % candidates.length)

    return selected
  }

  /**
   * Fill First strategy
   * Use current account preferentially until limit is reached
   */
  private selectFillFirst(candidates: AccountSelection[]): AccountSelection {
    return candidates.reduce((best, current) => {
      const bestUsed = best.account.todayUsed || 0
      const currentUsed = current.account.todayUsed || 0

      if (currentUsed < bestUsed) {
        return current
      }

      if (currentUsed === bestUsed) {
        const bestLastUsed = best.account.lastUsed || 0
        const currentLastUsed = current.account.lastUsed || 0

        if (currentLastUsed < bestLastUsed) {
          return current
        }
      }

      return best
    })
  }

  /**
   * Failover strategy
   * Select account with least failures, preferring healthy accounts
   */
  private selectFailover(candidates: AccountSelection[]): AccountSelection {
    const healthyCandidates = candidates.filter(c => !this.isAccountInFailure(c.account.id))
    
    if (healthyCandidates.length > 0) {
      return this.selectRoundRobin(healthyCandidates)
    }

    const sortedCandidates = [...candidates].sort((a, b) => {
      const failureA = this.failedAccounts.get(a.account.id)
      const failureB = this.failedAccounts.get(b.account.id)

      const countA = failureA ? failureA.count : 0
      const countB = failureB ? failureB.count : 0

      if (countA !== countB) {
        return countA - countB
      }

      const timeA = failureA ? failureA.lastFailTime : 0
      const timeB = failureB ? failureB.lastFailTime : 0

      return timeA - timeB
    })

    return sortedCandidates[0]
  }

  /**
   * Reset Round Robin index
   */
  resetRoundRobinIndex(): void {
    this.roundRobinIndex.clear()
  }

  /**
   * Get available account count
   */
  getAvailableAccountCount(model: string, providerId?: string): number {
    return this.getAvailableAccounts(model, providerId).length
  }

  /**
   * Get all available models
   */
  getAvailableModels(): string[] {
    const providers = storeManager.getProviders().filter(p => p.enabled)
    const models = new Set<string>()

    let autoAvailable = false
    for (const provider of providers) {
      const accounts = storeManager.getAccountsByProviderId(provider.id)
        .filter(account => this.isAccountAvailable(account))

      if (accounts.length > 0) {
        const effectiveModels = storeManager.getEffectiveModels(provider.id)
        if (isProviderAutoModelEnabled(provider) && effectiveModels.length > 0) {
          autoAvailable = true
        }
        effectiveModels.forEach(m => models.add(m.displayName))
      }
    }

    return autoAvailable ? [AUTO_MODEL_ID, ...models] : [...models]
  }
}

export const loadBalancer = new LoadBalancer()
export default loadBalancer
