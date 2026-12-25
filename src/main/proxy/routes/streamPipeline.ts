/**
 * Shared SSE Streaming Pipeline Helper
 * Centralizes error boundaries, client-disconnect cascade teardown,
 * optional transform & token-usage tracking for /v1/chat/completions and /v1/completions.
 */

import { PassThrough } from 'stream'
import type { Context } from 'koa'
import { streamHandler } from '../stream'
import { createUsageTrackingStream } from '../utils/tokenUsage'
import type { ChatCompletionRequest } from '../types'

export interface AttachSSEStreamPipelineOptions {
  ctx: Context
  upstreamStream: NodeJS.ReadableStream
  request: ChatCompletionRequest
  actualModel: string
  requestId: string
  skipTransform?: boolean
  shouldCollectBody?: boolean
  maxBodyChars?: number
  onTransformEnd?: () => void
  onComplete?: (collectedContent: string) => void
  onError?: (err: Error) => void
}

function safeDestroy(stream: unknown): void {
  if (!stream || typeof stream !== 'object') return
  const candidate = stream as { destroyed?: boolean; destroy?: () => void }
  if (candidate.destroyed) return
  try {
    candidate.destroy?.()
  } catch {
    // Ignore destroy errors on already closed streams
  }
}

export function attachSSEStreamPipeline(options: AttachSSEStreamPipelineOptions): PassThrough {
  const {
    ctx,
    upstreamStream,
    request,
    actualModel,
    requestId,
    skipTransform = false,
    shouldCollectBody = false,
    maxBodyChars = 8000,
    onTransformEnd,
    onComplete,
    onError,
  } = options

  ctx.set('Content-Type', 'text/event-stream')
  ctx.set('Cache-Control', 'no-cache')
  ctx.set('Connection', 'keep-alive')
  ctx.set('X-Accel-Buffering', 'no')

  const wrapperStream = new PassThrough()
  const usageTrackingStream = createUsageTrackingStream({
    request,
    model: actualModel,
    requestId,
  })
  const transformStream = skipTransform
    ? null
    : streamHandler.createTransformStream(actualModel, requestId, onTransformEnd)

  let collectedContent = ''
  let streamFinished = false

  const appendCollectedContent = (chunk: Buffer) => {
    if (!shouldCollectBody || collectedContent.length >= maxBodyChars) {
      return
    }
    const remaining = maxBodyChars - collectedContent.length
    collectedContent += chunk.toString('utf8').slice(0, remaining)
  }

  const teardownAll = () => {
    safeDestroy(upstreamStream)
    if (transformStream) {
      safeDestroy(transformStream)
    }
    safeDestroy(usageTrackingStream)
  }

  const handlePipelineError = (err: Error) => {
    if (streamFinished) return
    streamFinished = true

    teardownAll()

    if (!wrapperStream.writableEnded && !wrapperStream.destroyed) {
      const errorEvent = {
        id: requestId,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: actualModel,
        choices: [
          {
            index: 0,
            delta: {
              content: `\n\n[Error: ${err.message}]`,
            },
            finish_reason: 'stop',
          },
        ],
      }
      try {
        wrapperStream.write(`data: ${JSON.stringify(errorEvent)}\n\n`)
        wrapperStream.write('data: [DONE]\n\n')
        wrapperStream.end()
      } catch {
        safeDestroy(wrapperStream)
      }
    }

    onError?.(err)
  }

  ctx.res.once('close', () => {
    if (!streamFinished && !ctx.res.writableEnded) {
      streamFinished = true
      teardownAll()
      if (!wrapperStream.writableEnded && !wrapperStream.destroyed) {
        wrapperStream.end()
      }
    }
  })

  upstreamStream.once('error', handlePipelineError)
  if (transformStream) {
    transformStream.once('error', handlePipelineError)
  }
  usageTrackingStream.once('error', handlePipelineError)
  wrapperStream.once('error', (err) => {
    if (streamFinished) return
    streamFinished = true
    teardownAll()
    onError?.(err)
  })

  if (transformStream) {
    upstreamStream.pipe(transformStream).pipe(usageTrackingStream)
  } else {
    upstreamStream.pipe(usageTrackingStream)
  }

  usageTrackingStream.on('data', appendCollectedContent)
  usageTrackingStream.pipe(wrapperStream, { end: false })

  usageTrackingStream.once('end', () => {
    if (streamFinished) return
    streamFinished = true
    onComplete?.(collectedContent)
    if (!wrapperStream.writableEnded && !wrapperStream.destroyed) {
      wrapperStream.end()
    }
  })

  ctx.body = wrapperStream
  return wrapperStream
}
