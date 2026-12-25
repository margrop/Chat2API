import type { ToolCallingPlan } from './types.ts'
import { getToolProtocol } from './protocols/index.ts'

const MAX_TOOL_BUFFER_CHARS = 128 * 1024

export class ToolStreamParser {
  private readonly plan: ToolCallingPlan
  private buffer = ''
  private isBufferingToolCall = false
  private emittedToolCall = false
  private nextToolCallIndex = 0

  constructor(plan: ToolCallingPlan) {
    this.plan = plan
  }

  push(content: string, baseChunk: any, includeRole: boolean = false): any[] {
    if (!content || !this.plan.shouldParseResponse) return []

    this.buffer += content
    const chunks: any[] = []
    let rolePending = includeRole

    while (this.buffer.length > 0) {
      if (!this.isBufferingToolCall) {
        const markerStart = findMarkerStart(this.buffer, this.plan)
        if (markerStart.matched) {
          if (markerStart.index > 0) {
            chunks.push(createContentChunk(baseChunk, this.buffer.slice(0, markerStart.index), rolePending))
            rolePending = false
          }
          this.buffer = this.buffer.slice(markerStart.index)
          this.isBufferingToolCall = true
        } else if (markerStart.partial) {
          if (markerStart.index > 0) {
            chunks.push(createContentChunk(baseChunk, this.buffer.slice(0, markerStart.index), rolePending))
            rolePending = false
            this.buffer = this.buffer.slice(markerStart.index)
          }
          this.isBufferingToolCall = true
          return chunks
        } else {
          chunks.push(createContentChunk(baseChunk, this.buffer, rolePending))
          this.buffer = ''
          return chunks
        }
      }

      if (this.buffer.length > MAX_TOOL_BUFFER_CHARS) {
        chunks.push(createContentChunk(baseChunk, this.buffer, rolePending))
        this.buffer = ''
        this.isBufferingToolCall = false
        return chunks
      }

      const parsed = parseBufferedToolCall(this.buffer, this.plan)
      if (parsed.toolCalls.length > 0) {
        for (const toolCall of parsed.toolCalls) {
          const indexedToolCall = {
            ...toolCall,
            index: this.nextToolCallIndex,
            id: toolCall.id || `call_${this.nextToolCallIndex}`,
          }
          this.nextToolCallIndex += 1
          chunks.push(createToolCallChunk(baseChunk, indexedToolCall, rolePending && !this.emittedToolCall))
          rolePending = false
        }
        const trailing = extractTrailingAfterMatches(this.buffer, parsed.rawMatches)
        this.emittedToolCall = true
        this.isBufferingToolCall = false
        this.buffer = trailing
        if (!trailing) {
          return chunks
        }
        continue
      }

      if (parsed.invalidToolNames.length > 0 || parsed.rawMatches.length > 0) {
        const trailing = extractTrailingAfterMatches(this.buffer, parsed.rawMatches)
        this.isBufferingToolCall = false
        this.buffer = trailing
        if (!trailing) {
          return chunks
        }
        continue
      }

      return chunks
    }

    return chunks
  }

  flush(baseChunk: any): any[] {
    if (!this.buffer) return []

    const parsed = parseBufferedToolCall(this.buffer, this.plan)
    if (parsed.toolCalls.length > 0) {
      const chunks = parsed.toolCalls.map((toolCall) => {
        const indexedToolCall = {
          ...toolCall,
          index: this.nextToolCallIndex,
          id: toolCall.id || `call_${this.nextToolCallIndex}`,
        }
        this.nextToolCallIndex += 1
        this.emittedToolCall = true
        return createToolCallChunk(baseChunk, indexedToolCall, false)
      })
      this.buffer = ''
      this.isBufferingToolCall = false
      return chunks
    }

    const shouldReleaseText = !this.emittedToolCall
    const text = this.buffer
    this.buffer = ''
    this.isBufferingToolCall = false
    return shouldReleaseText ? [createContentChunk(baseChunk, text, false)] : []
  }

  hasEmittedToolCall(): boolean {
    return this.emittedToolCall
  }

  isBuffering(): boolean {
    return this.isBufferingToolCall
  }
}

function parseBufferedToolCall(buffer: string, plan: ToolCallingPlan) {
  const selected = getToolProtocol(plan.protocol)
  return selected.parse(buffer, { tools: plan.tools, protocol: plan.protocol })
}

function extractTrailingAfterMatches(buffer: string, rawMatches: string[]): string {
  if (!rawMatches || rawMatches.length === 0) return ''
  let endIndex = 0
  for (const match of rawMatches) {
    if (!match) continue
    const idx = buffer.indexOf(match, endIndex)
    if (idx !== -1) {
      endIndex = idx + match.length
    }
  }
  return endIndex > 0 && endIndex < buffer.length ? buffer.slice(endIndex) : ''
}

function maskFencedCodeBlocks(content: string): string {
  if (!content.includes('```')) return content
  return content.replace(/```[\s\S]*?```/g, (match) => ' '.repeat(match.length))
}

function findMarkerStart(buffer: string, plan: ToolCallingPlan): { matched: boolean; partial: boolean; index: number } {
  const protocol = getToolProtocol(plan.protocol)
  const masked = maskFencedCodeBlocks(buffer)
  const detection = protocol.detectStart(masked)
  if (detection.matched && typeof detection.markerStart === 'number') {
    return { matched: true, partial: false, index: detection.markerStart }
  }
  if (detection.partial && typeof detection.markerStart === 'number') {
    return { matched: false, partial: true, index: detection.markerStart }
  }
  return { matched: false, partial: false, index: -1 }
}

function createContentChunk(baseChunk: any, content: string, includeRole: boolean): any {
  return {
    ...baseChunk,
    choices: [{
      index: 0,
      delta: {
        ...(includeRole ? { role: 'assistant' } : {}),
        content,
      },
      finish_reason: null,
    }],
  }
}

function createToolCallChunk(baseChunk: any, toolCall: any, includeRole: boolean): any {
  const { rawText, ...openAiToolCall } = toolCall
  void rawText

  return {
    ...baseChunk,
    choices: [{
      index: 0,
      delta: {
        ...(includeRole ? { role: 'assistant' } : {}),
        tool_calls: [openAiToolCall],
      },
      finish_reason: null,
    }],
  }
}
