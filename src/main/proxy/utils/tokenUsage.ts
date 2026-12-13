/**
 * Token Usage Estimation & Normalization Utilities
 *
 * Replaces hardcoded placeholder usage ({ prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 })
 * across built-in web adapters while preserving genuine upstream token counts when available.
 */

import { Transform, type TransformCallback } from 'stream'
import type { ChatCompletionRequest, ChatMessage } from '../types'

export interface TokenUsage {
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
}

export interface CompletionTokenParts {
  content?: string | null
  reasoningContent?: string | null
  toolCalls?: Array<{
    function?: {
      name?: string | null
      arguments?: string | null
    }
  }>
}

const CJK_CHAR_REGEX = /[\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/

/**
 * Estimate token count for plain text using a BPE-aware character heuristic:
 * - CJK / full-width characters: ~0.7 tokens/char (aligns with cl100k/o200k/DeepSeek/Qwen BPE)
 * - ASCII characters: ~0.25 tokens/char (~4 chars/token)
 * - Other non-ASCII Unicode (emoji, symbols, other scripts): ~1.0 token/char
 */
export function estimateTextTokens(text?: string | null): number {
  if (!text || text.length === 0) {
    return 0
  }

  let score = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (code <= 0x7f) {
      score += 0.25
    } else if (CJK_CHAR_REGEX.test(ch)) {
      score += 0.7
    } else {
      score += 1.0
    }
  }

  return Math.max(1, Math.ceil(score))
}

/**
 * Estimate token count for a single chat message (including framing overhead).
 */
export function estimateMessageTokens(message: ChatMessage): number {
  // OpenAI chat framing overhead (~3 tokens per message)
  let total = 3

  if (message.name) {
    total += estimateTextTokens(message.name) + 1
  }

  if (typeof message.content === 'string') {
    total += estimateTextTokens(message.content)
  } else if (Array.isArray(message.content)) {
    for (const part of message.content) {
      if (part?.type === 'text' && part.text) {
        total += estimateTextTokens(part.text)
      } else if (part?.type === 'image_url') {
        total += part.image_url?.detail === 'low' ? 85 : 255
      }
    }
  }

  if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
    for (const tc of message.tool_calls) {
      total += 4
      if (tc?.function?.name) {
        total += estimateTextTokens(tc.function.name)
      }
      if (tc?.function?.arguments) {
        total += estimateTextTokens(tc.function.arguments)
      }
    }
  }

  return total
}

/**
 * Estimate prompt tokens from messages and optional tool definitions.
 */
export function estimatePromptTokens(
  request: Pick<ChatCompletionRequest, 'messages' | 'tools'>
): number {
  const messages = request?.messages
  if (!Array.isArray(messages) || messages.length === 0) {
    return 0
  }

  let total = 3 // Assistant reply priming overhead
  for (const msg of messages) {
    if (msg) {
      total += estimateMessageTokens(msg)
    }
  }

  if (Array.isArray(request.tools) && request.tools.length > 0) {
    try {
      total += estimateTextTokens(JSON.stringify(request.tools))
    } catch {
      // Ignore non-serializable tool payloads
    }
  }

  return Math.max(1, total)
}

/**
 * Estimate completion tokens from assistant content, reasoning_content, and tool_calls.
 */
export function estimateCompletionTokens(parts: CompletionTokenParts): number {
  let total = 0

  if (parts.content) {
    total += estimateTextTokens(parts.content)
  }

  if (parts.reasoningContent) {
    total += estimateTextTokens(parts.reasoningContent)
  }

  if (Array.isArray(parts.toolCalls) && parts.toolCalls.length > 0) {
    for (const tc of parts.toolCalls) {
      if (tc?.function?.name) {
        total += estimateTextTokens(tc.function.name) + 3
      }
      if (tc?.function?.arguments) {
        total += estimateTextTokens(tc.function.arguments)
      }
    }
  }

  return total
}

/**
 * Detect whether a usage object is missing, zeroed, or a hardcoded dummy placeholder
 * (such as { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }).
 */
export function isPlaceholderUsage(
  usage: Partial<TokenUsage> | null | undefined,
  estimatedPromptTokens: number = 0,
  estimatedCompletionTokens: number = 0
): boolean {
  if (!usage || typeof usage !== 'object') {
    return true
  }

  const prompt = typeof usage.prompt_tokens === 'number' && Number.isFinite(usage.prompt_tokens)
    ? usage.prompt_tokens
    : 0
  const completion = typeof usage.completion_tokens === 'number' && Number.isFinite(usage.completion_tokens)
    ? usage.completion_tokens
    : 0
  const total = typeof usage.total_tokens === 'number' && Number.isFinite(usage.total_tokens)
    ? usage.total_tokens
    : 0

  if (prompt <= 0 && completion <= 0) {
    return true
  }

  // Missing either side while estimated text exists
  if ((prompt <= 0 && estimatedPromptTokens > 0) || (completion <= 0 && estimatedCompletionTokens > 0)) {
    return true
  }

  // Classic hardcoded dummy placeholder: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
  // Preserve genuine 1/1/2 only when estimated prompt & completion are genuinely tiny (<= 3).
  if (
    prompt === 1 &&
    completion === 1 &&
    (total === 2 || total === 0) &&
    (estimatedPromptTokens > 3 || estimatedCompletionTokens > 3)
  ) {
    return true
  }

  return false
}

/**
 * Resolve final TokenUsage by preserving genuine upstream counts, splitting total-only
 * counts (e.g. DeepSeek accumulated_token_usage), or falling back to local estimation.
 */
export function resolveTokenUsage(
  upstreamUsage: Partial<TokenUsage> | null | undefined,
  estimatedPromptTokens: number,
  estimatedCompletionTokens: number
): TokenUsage {
  const safeEstPrompt = Math.max(0, Math.round(estimatedPromptTokens))
  const safeEstCompletion = Math.max(0, Math.round(estimatedCompletionTokens))

  const upstreamPrompt =
    typeof upstreamUsage?.prompt_tokens === 'number' && Number.isFinite(upstreamUsage.prompt_tokens)
      ? Math.max(0, Math.round(upstreamUsage.prompt_tokens))
      : 0
  const upstreamCompletion =
    typeof upstreamUsage?.completion_tokens === 'number' && Number.isFinite(upstreamUsage.completion_tokens)
      ? Math.max(0, Math.round(upstreamUsage.completion_tokens))
      : 0
  const upstreamTotal =
    typeof upstreamUsage?.total_tokens === 'number' && Number.isFinite(upstreamUsage.total_tokens)
      ? Math.max(0, Math.round(upstreamUsage.total_tokens))
      : 0

  // Case 1: DeepSeek-style total-only usage (real total_tokens > 2, but prompt/completion are dummy 0 or 1)
  if (upstreamPrompt <= 1 && upstreamCompletion <= 1 && upstreamTotal > 2) {
    const estTotal = safeEstPrompt + safeEstCompletion
    if (estTotal > 0 && safeEstPrompt > 0 && safeEstCompletion > 0) {
      const promptRatio = safeEstPrompt / estTotal
      const promptTokens = Math.min(
        Math.max(1, Math.round(upstreamTotal * promptRatio)),
        upstreamTotal - 1
      )
      const completionTokens = Math.max(1, upstreamTotal - promptTokens)
      return {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      }
    }

    if (safeEstPrompt > 0 && safeEstCompletion === 0) {
      return {
        prompt_tokens: upstreamTotal,
        completion_tokens: 0,
        total_tokens: upstreamTotal,
      }
    }

    return {
      prompt_tokens: 0,
      completion_tokens: upstreamTotal,
      total_tokens: upstreamTotal,
    }
  }

  // Case 2: Genuine upstream prompt & completion counts
  if (!isPlaceholderUsage(upstreamUsage, safeEstPrompt, safeEstCompletion)) {
    const totalTokens = upstreamTotal >= upstreamPrompt + upstreamCompletion
      ? upstreamTotal
      : upstreamPrompt + upstreamCompletion
    return {
      prompt_tokens: upstreamPrompt,
      completion_tokens: upstreamCompletion,
      total_tokens: totalTokens,
    }
  }

  // Case 3: Missing or placeholder usage -> use BPE-aware estimation
  return {
    prompt_tokens: safeEstPrompt,
    completion_tokens: safeEstCompletion,
    total_tokens: safeEstPrompt + safeEstCompletion,
  }
}

/**
 * Populate or normalize `response.usage` on a non-streaming completion response.
 */
export function ensureResponseUsage<T extends Record<string, any>>(
  response: T,
  request: Pick<ChatCompletionRequest, 'messages' | 'tools'>
): T {
  if (!response || typeof response !== 'object') {
    return response
  }

  const estimatedPrompt = estimatePromptTokens(request)
  let estimatedCompletion = 0

  if (Array.isArray(response.choices)) {
    for (const choice of response.choices) {
      if (choice?.message) {
        estimatedCompletion += estimateCompletionTokens({
          content: typeof choice.message.content === 'string' ? choice.message.content : '',
          reasoningContent:
            typeof choice.message.reasoning_content === 'string'
              ? choice.message.reasoning_content
              : '',
          toolCalls: Array.isArray(choice.message.tool_calls) ? choice.message.tool_calls : undefined,
        })
      } else if (typeof choice?.text === 'string') {
        estimatedCompletion += estimateTextTokens(choice.text)
      }
    }
  }

  const resolvedUsage = resolveTokenUsage(response.usage, estimatedPrompt, estimatedCompletion)
  return {
    ...response,
    usage: resolvedUsage,
  }
}

export interface UsageTrackingStreamOptions {
  request: Pick<ChatCompletionRequest, 'messages' | 'tools' | 'stream_options'>
  model: string
  requestId: string
}

/**
 * Create a Transform stream that monitors OpenAI-format SSE chunks, replaces hardcoded
 * placeholder usage values, and ensures a final accurate usage chunk is emitted before [DONE]
 * (unless explicitly disabled via `stream_options.include_usage === false`).
 */
export function createUsageTrackingStream(options: UsageTrackingStreamOptions): Transform {
  const estimatedPrompt = estimatePromptTokens(options.request)
  const disableUsage = options.request.stream_options?.include_usage === false

  let buffer = ''
  let accumulatedContent = ''
  let accumulatedReasoning = ''
  let accumulatedToolArgs = ''
  let accumulatedToolNames = ''
  let lastId = options.requestId
  let lastModel = options.model
  let lastCreated = Math.floor(Date.now() / 1000)
  let sawValidChunk = false
  let usageEmitted = false
  let capturedUpstreamUsage: Partial<TokenUsage> | null = null

  const computeCurrentCompletionTokens = (): number => {
    let total = 0
    if (accumulatedContent) total += estimateTextTokens(accumulatedContent)
    if (accumulatedReasoning) total += estimateTextTokens(accumulatedReasoning)
    if (accumulatedToolNames) total += estimateTextTokens(accumulatedToolNames)
    if (accumulatedToolArgs) total += estimateTextTokens(accumulatedToolArgs)
    return total
  }

  const formatFinalUsageChunk = (): string => {
    const usage = resolveTokenUsage(
      capturedUpstreamUsage,
      estimatedPrompt,
      computeCurrentCompletionTokens()
    )
    const payload = {
      id: lastId,
      object: 'chat.completion.chunk',
      created: lastCreated,
      model: lastModel,
      choices: [],
      usage,
    }
    return `data: ${JSON.stringify(payload)}\n\n`
  }

  const processLine = (line: string, push: (chunk: string) => void): void => {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) {
      push(`${line}\n`)
      return
    }

    const dataStr = trimmed.slice(5).trim()
    if (dataStr === '[DONE]') {
      if (!disableUsage && !usageEmitted && sawValidChunk) {
        push(formatFinalUsageChunk())
        usageEmitted = true
      }
      push(`${line}\n`)
      return
    }

    let parsed: any
    try {
      parsed = JSON.parse(dataStr)
    } catch {
      push(`${line}\n`)
      return
    }

    if (!parsed || typeof parsed !== 'object') {
      push(`${line}\n`)
      return
    }

    sawValidChunk = true
    if (typeof parsed.id === 'string' && parsed.id) lastId = parsed.id
    if (typeof parsed.model === 'string' && parsed.model) lastModel = parsed.model
    if (typeof parsed.created === 'number' && Number.isFinite(parsed.created)) {
      lastCreated = parsed.created
    }

    if (Array.isArray(parsed.choices)) {
      for (const choice of parsed.choices) {
        const delta = choice?.delta
        if (delta && typeof delta === 'object') {
          if (typeof delta.content === 'string') {
            accumulatedContent += delta.content
          }
          if (typeof delta.reasoning_content === 'string') {
            accumulatedReasoning += delta.reasoning_content
          }
          if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
              if (typeof tc?.function?.name === 'string') {
                accumulatedToolNames += tc.function.name
              }
              if (typeof tc?.function?.arguments === 'string') {
                accumulatedToolArgs += tc.function.arguments
              }
            }
          }
        } else if (typeof choice?.text === 'string') {
          accumulatedContent += choice.text
        }
      }
    }

    if (parsed.usage && typeof parsed.usage === 'object') {
      const currentCompletion = computeCurrentCompletionTokens()
      const resolved = resolveTokenUsage(parsed.usage, estimatedPrompt, currentCompletion)

      if (disableUsage) {
        // Strip placeholder or usage field when caller explicitly sets include_usage: false
        const { usage: _ignored, ...rest } = parsed
        if (Array.isArray(rest.choices) && rest.choices.length === 0) {
          // Drop standalone usage-only chunk
          return
        }
        push(`data: ${JSON.stringify(rest)}\n`)
        return
      }

      capturedUpstreamUsage = parsed.usage
      parsed.usage = resolved
      usageEmitted = true
      push(`data: ${JSON.stringify(parsed)}\n`)
      return
    }

    push(`${line}\n`)
  }

  return new Transform({
    decodeStrings: true,
    transform(chunk: Buffer | string, _encoding: BufferEncoding, callback: TransformCallback) {
      buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        processLine(line, (out) => this.push(out))
      }

      callback()
    },
    flush(callback: TransformCallback) {
      if (buffer.length > 0) {
        processLine(buffer, (out) => this.push(out))
        buffer = ''
      }

      if (!disableUsage && !usageEmitted && sawValidChunk) {
        this.push(formatFinalUsageChunk())
        usageEmitted = true
      }

      callback()
    },
  })
}
