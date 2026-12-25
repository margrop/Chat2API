/**
 * Shared Account Failover Helper
 * Executes proxy forwarding with automatic account cooldown, expiration marking, and failover
 */

import { Account, LoadBalanceStrategy, Provider } from '../../store/types'
import { storeManager } from '../../store/store'
import { requestForwarder } from '../forwarder'
import { loadBalancer } from '../loadbalancer'
import { proxyStatusManager } from '../status'
import { AccountSelection, ChatCompletionRequest, ForwardResult, ProxyContext } from '../types'
import { isAuthFailure } from './errorClassification'
import { isRateLimitError } from './modelCooldown'

export const MAX_ACCOUNT_FAILOVER_ATTEMPTS = 5

export interface FailoverExecutionParams {
  request: ChatCompletionRequest
  requestId: string
  startTime: number
  clientIP?: string
  strategy: LoadBalanceStrategy
  preferredProviderId?: string
  initialSelection: AccountSelection
  attemptedAccountIds: Set<string>
}

export interface FailoverExecutionResult {
  result: ForwardResult | null
  account: Account
  provider: Provider
  actualModel: string
}

export async function executeWithAccountFailover(
  params: FailoverExecutionParams
): Promise<FailoverExecutionResult> {
  let selection = params.initialSelection
  let account = selection.account
  let provider = selection.provider
  let actualModel = selection.actualModel
  let result: ForwardResult | null = null

  for (let attempt = 0; attempt < MAX_ACCOUNT_FAILOVER_ATTEMPTS; attempt++) {
    account = selection.account
    provider = selection.provider
    actualModel = selection.actualModel
    params.attemptedAccountIds.add(account.id)

    const context: ProxyContext = {
      requestId: params.requestId,
      providerId: provider.id,
      accountId: account.id,
      model: params.request.model,
      actualModel,
      startTime: params.startTime,
      isStream: params.request.stream || false,
      clientIP: params.clientIP,
    }

    if (attempt === 0) {
      proxyStatusManager.recordRequestStart(params.request.model, provider.id, account.id)
    }

    result = await requestForwarder.forwardChatCompletion(
      params.request,
      account,
      provider,
      actualModel,
      context
    )

    if (result.success) {
      loadBalancer.clearAccountModelCooldown(account.id, actualModel)
      return { result, account, provider, actualModel }
    }

    const authFailed = isAuthFailure(result.status, result.error)
    const rateLimited = !authFailed && isRateLimitError(result.status, result.error)
    if (authFailed) {
      loadBalancer.markAccountFailed(account.id, true)
      storeManager.updateAccount(account.id, {
        status: 'expired',
        errorMessage: result.error || 'Authorization Failed',
      })
    } else if (rateLimited) {
      loadBalancer.markAccountModelRateLimited(account.id, actualModel, {
        providerId: provider.id,
        errorMessage: result.error,
      })
      if (params.request.model && params.request.model !== actualModel) {
        loadBalancer.markAccountModelRateLimited(account.id, params.request.model, {
          providerId: provider.id,
          errorMessage: result.error,
        })
      }
    } else if (result.status && result.status >= 400 && result.status !== 429) {
      loadBalancer.markAccountFailed(account.id)
    }

    const canFailover =
      attempt < MAX_ACCOUNT_FAILOVER_ATTEMPTS - 1 &&
      (authFailed || rateLimited || !result.status || result.status === 403 || result.status === 429 || result.status >= 500)

    if (!canFailover) {
      break
    }

    const nextSelection = loadBalancer.selectAccount(
      params.request.model,
      params.strategy,
      params.preferredProviderId,
      undefined,
      params.attemptedAccountIds
    )

    if (!nextSelection) {
      break
    }

    storeManager.addLog('warn', `Account failed (${result.error}), failing over to next account`, {
      requestId: params.requestId,
      providerId: provider.id,
      accountId: account.id,
      model: params.request.model,
      latency: Date.now() - params.startTime,
    })

    selection = nextSelection
  }

  return { result, account, provider, actualModel }
}
