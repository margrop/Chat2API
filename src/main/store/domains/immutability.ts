import type {
  DailyStatistics,
  PersistentStatistics,
  SessionRecord,
  SystemPrompt,
  ChatMessage,
} from '../types'

export function appendImmutable<T>(items: readonly T[], item: T): T[] {
  return [...items, item]
}

export function replaceAtImmutable<T>(items: readonly T[], index: number, nextItem: T): T[] {
  return items.map((item, i) => (i === index ? nextItem : item))
}

export function removeWhereImmutable<T>(items: readonly T[], predicate: (item: T) => boolean): T[] {
  return items.filter((item) => !predicate(item))
}

export function mergeStatisticsImmutable(
  current: PersistentStatistics,
  updates: Partial<PersistentStatistics>,
  today: string
): PersistentStatistics {
  const safeNum = (val: unknown, fallback = 0): number =>
    typeof val === 'number' && Number.isFinite(val) ? val : fallback

  const deltaTotal = updates.totalRequests !== undefined ? safeNum(updates.totalRequests) - safeNum(current.totalRequests) : 0
  const deltaSuccess = updates.successRequests !== undefined ? safeNum(updates.successRequests) - safeNum(current.successRequests) : 0
  const deltaFailed = updates.failedRequests !== undefined ? safeNum(updates.failedRequests) - safeNum(current.failedRequests) : 0
  const deltaLatency = updates.totalLatency !== undefined ? safeNum(updates.totalLatency) - safeNum(current.totalLatency) : 0

  const existingDaily = current.dailyStats?.[today]
  const nextToday: DailyStatistics = {
    date: today,
    totalRequests: Math.max(0, safeNum(existingDaily?.totalRequests) + Math.max(0, deltaTotal)),
    successRequests: Math.max(0, safeNum(existingDaily?.successRequests) + Math.max(0, deltaSuccess)),
    failedRequests: Math.max(0, safeNum(existingDaily?.failedRequests) + Math.max(0, deltaFailed)),
    totalLatency: Math.max(0, safeNum(existingDaily?.totalLatency) + Math.max(0, deltaLatency)),
    modelUsage: { ...(existingDaily?.modelUsage ?? {}) },
    providerUsage: { ...(existingDaily?.providerUsage ?? {}) },
  }

  return {
    ...current,
    ...updates,
    modelUsage: {
      ...(current.modelUsage ?? {}),
      ...(updates.modelUsage ?? {}),
    },
    providerUsage: {
      ...(current.providerUsage ?? {}),
      ...(updates.providerUsage ?? {}),
    },
    accountUsage: {
      ...(current.accountUsage ?? {}),
      ...(updates.accountUsage ?? {}),
    },
    dailyStats: {
      ...(current.dailyStats ?? {}),
      ...(updates.dailyStats ?? {}),
      [today]: nextToday,
    },
    lastUpdated: Date.now(),
  }
}

export function appendSessionMessageImmutable(
  sessions: readonly SessionRecord[],
  sessionId: string,
  message: ChatMessage,
  maxMessages: number
): { sessions: SessionRecord[]; updated: SessionRecord | null } {
  const index = sessions.findIndex((s) => s.id === sessionId)
  if (index === -1) {
    return { sessions: [...sessions], updated: null }
  }
  const existing = sessions[index]
  const nextMessages = [...existing.messages, message]
  const trimmedMessages = maxMessages > 0 && nextMessages.length > maxMessages
    ? nextMessages.slice(-maxMessages)
    : nextMessages
  const updated: SessionRecord = {
    ...existing,
    messages: trimmedMessages,
    lastActiveAt: Date.now(),
  }
  return {
    sessions: replaceAtImmutable(sessions, index, updated),
    updated,
  }
}

export function upsertSystemPromptImmutable(
  prompts: readonly SystemPrompt[],
  nextPrompt: SystemPrompt
): SystemPrompt[] {
  const idx = prompts.findIndex((p) => p.id === nextPrompt.id)
  if (idx === -1) {
    return appendImmutable(prompts, nextPrompt)
  }
  return replaceAtImmutable(prompts, idx, nextPrompt)
}
