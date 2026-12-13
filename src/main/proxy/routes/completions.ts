/**
 * Proxy Service Module - Completions Route (Optional)
 * Implements /v1/completions route (legacy API)
 */

import Router from '@koa/router'
import type { Context } from 'koa'
import { loadBalancer } from '../loadbalancer'
import { streamHandler } from '../stream'
import { proxyStatusManager } from '../status'
import { modelMapper } from '../modelMapper'
import { storeManager } from '../../store/store'
import { executeWithAccountFailover } from '../utils/accountFailover'
import { createUsageTrackingStream, ensureResponseUsage } from '../utils/tokenUsage'

const router = new Router({ prefix: '/v1' })

interface CompletionRequest {
  model: string
  prompt: string | string[]
  max_tokens?: number
  temperature?: number
  top_p?: number
  n?: number
  stream?: boolean
  stop?: string | string[]
  echo?: boolean
}

/**
 * Generate request ID
 */
function generateRequestId(): string {
  return `cmpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Convert prompt to messages format
 */
function promptToMessages(prompt: string | string[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (Array.isArray(prompt)) {
    return prompt.map((p, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: p,
    }))
  }

  return [{ role: 'user', content: prompt }]
}

/**
 * Handle Completions request
 */
router.post('/completions', async (ctx: Context) => {
  const startTime = Date.now()
  const requestId = generateRequestId()

  let request: CompletionRequest
  try {
    request = ctx.request.body as CompletionRequest
  } catch (error) {
    ctx.status = 400
    ctx.body = {
      error: {
        message: 'Invalid request body',
        type: 'invalid_request_error',
      },
    }
    return
  }

  if (!request.model) {
    ctx.status = 400
    ctx.body = {
      error: {
        message: 'Missing required field: model',
        type: 'invalid_request_error',
        param: 'model',
      },
    }
    return
  }

  if (request.prompt === undefined) {
    ctx.status = 400
    ctx.body = {
      error: {
        message: 'Missing required field: prompt',
        type: 'invalid_request_error',
        param: 'prompt',
      },
    }
    return
  }

  const config = storeManager.getConfig()
  const preferredProviderId = modelMapper.getPreferredProvider(request.model)
  const preferredAccountId = modelMapper.getPreferredAccount(request.model)

  const attemptedAccountIds = new Set<string>()
  const selection = loadBalancer.selectAccount(
    request.model,
    config.loadBalanceStrategy,
    preferredProviderId,
    preferredAccountId,
    attemptedAccountIds
  )

  if (!selection) {
    ctx.status = 503
    ctx.body = {
      error: {
        message: `No available account for model: ${request.model}`,
        type: 'service_unavailable_error',
        code: 'no_available_account',
      },
    }
    return
  }

  let { account, provider, actualModel } = selection

  const chatRequest = {
    model: request.model,
    messages: promptToMessages(request.prompt),
    max_tokens: request.max_tokens,
    temperature: request.temperature,
    top_p: request.top_p,
    n: request.n,
    stream: request.stream,
    stop: request.stop,
  }

  const clientIP =
    (ctx.headers['x-real-ip'] as string) ||
    (ctx.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    ctx.ip ||
    '127.0.0.1'

  try {
    const failoverResult = await executeWithAccountFailover({
      request: chatRequest,
      requestId,
      startTime,
      clientIP,
      strategy: config.loadBalanceStrategy,
      preferredProviderId,
      initialSelection: selection,
      attemptedAccountIds,
    })

    account = failoverResult.account
    provider = failoverResult.provider
    actualModel = failoverResult.actualModel
    const result = failoverResult.result

    const latency = Date.now() - startTime

    if (!result || !result.success) {
      const errorStatus = result?.status || 500
      const errorMessage = result?.error || 'Request failed'

      proxyStatusManager.recordRequestFailure(latency)

      ctx.status = errorStatus
      ctx.body = {
        error: {
          message: errorMessage,
          type: errorStatus === 401 || errorStatus === 403 ? 'authentication_error' : 'api_error',
          code: errorStatus === 401 || errorStatus === 403 ? 'invalid_account_credentials' : null,
        },
      }

      storeManager.addLog('error', `Request failed: ${errorMessage}`, {
        requestId,
        providerId: provider.id,
        accountId: account.id,
        model: request.model,
        latency,
      })
      storeManager.addRequestLog({
        timestamp: startTime,
        status: 'error',
        statusCode: errorStatus,
        method: 'POST',
        url: '/v1/completions',
        model: request.model,
        actualModel,
        providerId: provider.id,
        providerName: provider.name,
        accountId: account.id,
        accountName: account.name,
        requestBody: JSON.stringify(request),
        userInput: Array.isArray(request.prompt) ? request.prompt.join('\n') : request.prompt,
        responseStatus: errorStatus,
        latency,
        isStream: request.stream || false,
        errorMessage,
      })
      storeManager.recordRequestInStats(false, latency, request.model, provider.id, account.id)
      return
    }

    loadBalancer.clearAccountFailure(account.id)
    proxyStatusManager.recordRequestSuccess(latency)

    storeManager.updateAccount(account.id, {
      lastUsed: Date.now(),
      requestCount: (account.requestCount || 0) + 1,
      todayUsed: (account.todayUsed || 0) + 1,
    })

    storeManager.addLog('debug', `Request succeeded`, {
      requestId,
      providerId: provider.id,
      accountId: account.id,
      model: request.model,
      actualModel,
      latency,
      isStream: request.stream,
    })
    storeManager.addRequestLog({
      timestamp: startTime,
      status: 'success',
      statusCode: 200,
      method: 'POST',
      url: '/v1/completions',
      model: request.model,
      actualModel,
      providerId: provider.id,
      providerName: provider.name,
      accountId: account.id,
      accountName: account.name,
      requestBody: JSON.stringify(request),
      userInput: Array.isArray(request.prompt) ? request.prompt.join('\n') : request.prompt,
      responseStatus: 200,
      latency,
      isStream: request.stream || false,
    })
    storeManager.recordRequestInStats(true, latency, request.model, provider.id, account.id)

    if (request.stream && result.stream) {
      ctx.set('Content-Type', 'text/event-stream')
      ctx.set('Cache-Control', 'no-cache')
      ctx.set('Connection', 'keep-alive')
      ctx.set('X-Accel-Buffering', 'no')

      ctx.res.once('close', () => {
        if (!ctx.res.writableEnded) {
          const streamWithDestroy = result.stream as { destroy?: () => void }
          streamWithDestroy.destroy?.()
        }
      })

      const usageTrackingStream = createUsageTrackingStream({
        request: chatRequest,
        model: actualModel,
        requestId,
      })
      if (result.skipTransform) {
        result.stream.pipe(usageTrackingStream)
        ctx.body = usageTrackingStream
      } else {
        const transformStream = streamHandler.createTransformStream(actualModel, requestId)
        result.stream.pipe(transformStream).pipe(usageTrackingStream)
        ctx.body = usageTrackingStream
      }
    } else {
      ctx.set('Content-Type', 'application/json')
      ctx.body = result.body ? ensureResponseUsage(result.body, chatRequest) : result.body
    }
  } catch (error) {
    const latency = Date.now() - startTime
    proxyStatusManager.recordRequestFailure(latency)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'

    storeManager.addLog('error', `Request exception: ${errorMessage}`, {
      requestId,
      providerId: provider.id,
      accountId: account.id,
      model: request.model,
      latency,
    })
    storeManager.recordRequestInStats(false, latency, request.model, provider.id, account.id)

    ctx.status = 500
    ctx.body = {
      error: {
        message: errorMessage,
        type: 'internal_error',
      },
    }
  }
})

export default router
