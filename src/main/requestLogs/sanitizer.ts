import type { RequestLogEntry } from '../store/types.ts'
import type { RequestLogConfig } from './types.ts'

const SENSITIVE_KEY_PATTERN =
  '(?:authorization|x[_-]?api[_-]?key|x[_-]?management[_-]?secret|management[_-]?api[_-]?secret|api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?token|session[_-]?id|service[_-]?token|ph[_-]?token|tongyi[_-]?sso[_-]?ticket|ticket|set-cookie|cookie|password|secret|token)'

const QUOTED_DOUBLE_RE = new RegExp(
  `("?${SENSITIVE_KEY_PATTERN}"?\\s*[:=]\\s*)"(?:\\\\.|[^"\\\\])*"`,
  'gi',
)
const QUOTED_SINGLE_RE = new RegExp(
  `('?${SENSITIVE_KEY_PATTERN}'?\\s*[:=]\\s*)'(?:\\\\.|[^'\\\\])*'`,
  'gi',
)
const AUTH_HEADER_RE =
  /(\bauthorization\s*[:=]\s*)(?:(?:bearer|basic|token|digest)\s+)?[^\r\n",}\]]+/gi
const COOKIE_HEADER_RE = /(\b(?:set-cookie|cookie)\s*[:=]\s*)[^\r\n",}\]]+/gi
const UNQUOTED_KEY_VALUE_RE = new RegExp(
  `(\\b${SENSITIVE_KEY_PATTERN}\\s*[:=]\\s*)[^\\s",}\\];&]+`,
  'gi',
)
const STANDALONE_BEARER_RE = /(\bBearer\s+)[^\s"',;}\]]+/gi

export function sanitizeRequestLogEntry(
  entry: Omit<RequestLogEntry, 'id'>,
  config: RequestLogConfig,
): Omit<RequestLogEntry, 'id'> {
  const sanitized: Omit<RequestLogEntry, 'id'> = {
    ...entry,
    userInput: sanitizeTextField(entry.userInput, 500, config),
    responsePreview: sanitizeTextField(entry.responsePreview, 1000, config),
    errorMessage: sanitizeTextField(entry.errorMessage, 1000, config),
    errorStack: undefined,
  }

  if (!config.includeBodies) {
    sanitized.requestBody = undefined
    sanitized.responseBody = undefined
    return sanitized
  }

  sanitized.requestBody = sanitizeRequestLogBody(entry.requestBody, config)
  sanitized.responseBody = sanitizeRequestLogBody(entry.responseBody, config)

  return sanitized
}

export function sanitizeRequestLogUpdates(
  updates: Partial<RequestLogEntry>,
  config: RequestLogConfig,
): Partial<RequestLogEntry> {
  const sanitized: Partial<RequestLogEntry> = {
    ...updates,
    userInput: sanitizeTextField(updates.userInput, 500, config),
    responsePreview: sanitizeTextField(updates.responsePreview, 1000, config),
    errorMessage: sanitizeTextField(updates.errorMessage, 1000, config),
    errorStack: undefined,
  }

  if (!config.includeBodies) {
    sanitized.requestBody = undefined
    sanitized.responseBody = undefined
    return sanitized
  }

  sanitized.requestBody = sanitizeRequestLogBody(updates.requestBody, config)
  sanitized.responseBody = sanitizeRequestLogBody(updates.responseBody, config)

  return sanitized
}

export function trimRequestLogsToMaxEntries(
  entries: RequestLogEntry[],
  config: RequestLogConfig,
): RequestLogEntry[] {
  const maxEntries = Math.max(0, config.maxEntries)
  if (maxEntries === 0) {
    return []
  }

  if (entries.length <= maxEntries) {
    return entries
  }

  return entries.slice(entries.length - maxEntries)
}

function sanitizeTextField(
  value: string | undefined,
  maxChars: number,
  config: RequestLogConfig,
): string | undefined {
  if (!value) return value

  const redacted = config.redactSensitiveData ? redactSensitiveText(value) : value
  return truncateText(redacted, maxChars)
}

function sanitizeRequestLogBody(value: string | undefined, config: RequestLogConfig): string | undefined {
  return sanitizeTextField(value, config.maxBodyChars, config)
}

function truncateText(value: string | undefined, maxChars: number): string | undefined {
  if (!value) return value
  if (maxChars <= 0) return undefined
  if (value.length <= maxChars) return value
  return `${value.slice(0, maxChars)}...[truncated ${value.length - maxChars} chars]`
}

export function redactSensitiveText(value: string): string {
  return value
    .replace(QUOTED_DOUBLE_RE, '$1"[REDACTED]"')
    .replace(QUOTED_SINGLE_RE, '$1"[REDACTED]"')
    .replace(AUTH_HEADER_RE, '$1"[REDACTED]"')
    .replace(COOKIE_HEADER_RE, '$1"[REDACTED]"')
    .replace(UNQUOTED_KEY_VALUE_RE, '$1"[REDACTED]"')
    .replace(STANDALONE_BEARER_RE, '$1[REDACTED]')
}
