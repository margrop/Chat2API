/**
 * Proxy Error Classification Utilities
 * Pure helpers for extracting HTTP status codes and classifying auth vs retryable errors
 */

const AUTH_ERROR_PATTERNS = [
  /authorization failed/i,
  /token invalid/i,
  /token expired/i,
  /invalid or expired/i,
  /invalid token/i,
  /expired token/i,
  /token not configured/i,
  /\bunauthorized\b/i,
  /\bhttp\s*401\b/i,
]

const FORBIDDEN_ERROR_PATTERNS = [
  /\bhttp\s*403\b/i,
  /\bforbidden\b/i,
]

export interface HttpStatusError extends Error {
  status?: number
  statusCode?: number
  isAuthError?: boolean
}

export function createAuthError(message: string, status: number = 401): HttpStatusError {
  const error: HttpStatusError = new Error(message)
  error.status = status
  error.isAuthError = true
  return error
}

export function extractErrorMessage(error: unknown): string {
  if (typeof error === 'string') {
    return error
  }
  if (error instanceof Error) {
    return error.message
  }
  if (error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message
  }
  return 'Unknown error'
}

export function extractErrorStatus(error: unknown): number | undefined {
  if (error && typeof error === 'object') {
    const errObj = error as {
      status?: unknown
      statusCode?: unknown
      response?: { status?: unknown }
    }

    if (typeof errObj.status === 'number' && Number.isFinite(errObj.status)) {
      return errObj.status
    }
    if (typeof errObj.statusCode === 'number' && Number.isFinite(errObj.statusCode)) {
      return errObj.statusCode
    }
    if (typeof errObj.response?.status === 'number' && Number.isFinite(errObj.response.status)) {
      return errObj.response.status
    }
  }

  const message = extractErrorMessage(error)
  if (AUTH_ERROR_PATTERNS.some((pattern) => pattern.test(message))) {
    return 401
  }
  if (FORBIDDEN_ERROR_PATTERNS.some((pattern) => pattern.test(message))) {
    return 403
  }

  return undefined
}

export function isAuthFailure(status?: number, error?: unknown): boolean {
  if (status === 401 || status === 403) {
    return true
  }

  if (error && typeof error === 'object' && (error as HttpStatusError).isAuthError === true) {
    return true
  }

  const inferredStatus = extractErrorStatus(error)
  return inferredStatus === 401 || inferredStatus === 403
}

export function isRetryableFailure(status?: number, error?: unknown): boolean {
  const effectiveStatus = status ?? extractErrorStatus(error)

  if (effectiveStatus !== undefined) {
    return effectiveStatus === 429 || effectiveStatus >= 500
  }

  return !isAuthFailure(effectiveStatus, error)
}
