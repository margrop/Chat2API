/**
 * cURL & Browser Credential Parser
 * Parses Chrome/Edge/Firefox "Copy as cURL" commands (POSIX bash & Windows cmd)
 * and normalizes browser-captured cookies/localStorage/headers into Quota2API provider credentials.
 */

import { TOKEN_EXTRACTION_CONFIGS } from './tokenExtractionConfig'
import type { ProviderType } from './types'

export const MAX_CURL_INPUT_LENGTH = 64 * 1024

export interface ParsedCurl {
  url: string
  host: string
  headers: Record<string, string>
  cookies: Record<string, string>
  rawCookieHeader: string
}

export interface CredentialExtractionInput {
  url?: string
  headers?: Record<string, string>
  cookies?: Record<string, string>
  rawCookieHeader?: string
  localStorage?: Record<string, string>
  credentials?: Record<string, string>
}

export interface CredentialExtractionResult {
  success: boolean
  providerType?: ProviderType
  detectedProviderType?: ProviderType
  credentials: Record<string, string>
  detectedFields: string[]
  missingFields: string[]
  error?: string
}

function normalizeHeaderMap(headers?: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {}
  if (!headers) return result
  for (const [k, v] of Object.entries(headers)) {
    if (typeof k === 'string' && typeof v === 'string') {
      const key = k.trim().toLowerCase()
      if (key) {
        result[key] = v.trim()
      }
    }
  }
  return result
}

export function parseCookieString(raw: string | undefined): Record<string, string> {
  const result: Record<string, string> = {}
  if (!raw || typeof raw !== 'string') return result
  const cleaned = raw.replace(/^cookie:\s*/i, '').trim()
  for (const segment of cleaned.split(';')) {
    const trimmed = segment.trim()
    if (!trimmed) continue
    const eqIndex = trimmed.indexOf('=')
    if (eqIndex <= 0) continue
    const name = trimmed.slice(0, eqIndex).trim()
    const value = trimmed.slice(eqIndex + 1).trim()
    if (name && value !== undefined) {
      result[name] = value
    }
  }
  return result
}

function unescapeWindowsCmd(input: string): string {
  // Handle Windows Copy as cURL (cmd) line continuations and caret escapes
  const joined = input.replace(/\^\r?\n\s*/g, ' ')
  // Replace ^" with ", ^& with &, ^% with %, ^= with =, ^^ with ^, etc.
  return joined.replace(/\^([\^"&|<>%=!])/g, '$1')
}

function tokenizeCommand(command: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: "'" | '"' | null = null
  let i = 0

  while (i < command.length) {
    const ch = command[i]

    if (quote === "'") {
      if (ch === "'") {
        quote = null
      } else {
        current += ch
      }
      i++
      continue
    }

    if (quote === '"') {
      if (ch === '\\' && i + 1 < command.length) {
        const next = command[i + 1]
        if (next === '"' || next === '\\' || next === '$' || next === '`') {
          current += next
          i += 2
          continue
        }
      }
      if (ch === '"') {
        quote = null
      } else {
        current += ch
      }
      i++
      continue
    }

    // Outside quotes
    if (ch === '$' && command[i + 1] === "'") {
      // ANSI-C quoting $'...'
      i += 2
      while (i < command.length && command[i] !== "'") {
        if (command[i] === '\\' && i + 1 < command.length) {
          const next = command[i + 1]
          if (next === 'n') current += '\n'
          else if (next === 'r') current += '\r'
          else if (next === 't') current += '\t'
          else current += next
          i += 2
        } else {
          current += command[i]
          i++
        }
      }
      i++ // skip closing '
      continue
    }

    if (ch === "'" || ch === '"') {
      quote = ch
      i++
      continue
    }

    if (ch === '\\' && i + 1 < command.length) {
      const next = command[i + 1]
      if (next === '\n' || next === '\r') {
        i += next === '\r' && command[i + 2] === '\n' ? 3 : 2
        continue
      }
      current += next
      i += 2
      continue
    }

    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current)
        current = ''
      }
      i++
      continue
    }

    current += ch
    i++
  }

  if (current.length > 0) {
    tokens.push(current)
  }

  return tokens
}

export function parseCurlCommand(rawInput: string): ParsedCurl {
  if (typeof rawInput === 'string' && rawInput.length > MAX_CURL_INPUT_LENGTH) {
    throw new Error(`cURL input exceeds maximum length of ${MAX_CURL_INPUT_LENGTH} bytes`)
  }
  const trimmed = (rawInput || '').trim()
  if (!trimmed) {
    return { url: '', host: '', headers: {}, cookies: {}, rawCookieHeader: '' }
  }

  // Detect Windows cmd cURL (uses ^ continuations or ^" escapes)
  const isWindowsCmd = /\^\r?\n/.test(trimmed) || /\^"/.test(trimmed)
  const normalized = isWindowsCmd
    ? unescapeWindowsCmd(trimmed)
    : trimmed.replace(/\\\r?\n\s*/g, ' ')

  const headers: Record<string, string> = {}
  const cookieParts: string[] = []
  let url = ''

  if (/^curl(?:\.exe)?\b/i.test(normalized)) {
    const tokens = tokenizeCommand(normalized)

    for (let i = 1; i < tokens.length; i++) {
      const token = tokens[i]

      if (token === '-H' || token === '--header') {
        const headerVal = tokens[++i]
        if (headerVal) {
          const colonIdx = headerVal.indexOf(':')
          if (colonIdx > 0) {
            const key = headerVal.slice(0, colonIdx).trim().toLowerCase()
            const val = headerVal.slice(colonIdx + 1).trim()
            if (key === 'cookie') {
              cookieParts.push(val)
            } else if (key) {
              headers[key] = val
            }
          }
        }
        continue
      }

      if (token.startsWith('--header=')) {
        const headerVal = token.slice('--header='.length)
        const colonIdx = headerVal.indexOf(':')
        if (colonIdx > 0) {
          const key = headerVal.slice(0, colonIdx).trim().toLowerCase()
          const val = headerVal.slice(colonIdx + 1).trim()
          if (key === 'cookie') {
            cookieParts.push(val)
          } else if (key) {
            headers[key] = val
          }
        }
        continue
      }

      if (token === '-b' || token === '--cookie') {
        const cookieVal = tokens[++i]
        if (cookieVal) {
          cookieParts.push(cookieVal.trim())
        }
        continue
      }

      if (token.startsWith('--cookie=')) {
        const cookieVal = token.slice('--cookie='.length).trim()
        if (cookieVal) {
          cookieParts.push(cookieVal)
        }
        continue
      }

      if (token === '--url') {
        const nextUrl = tokens[++i]
        if (nextUrl && /^https?:\/\//i.test(nextUrl)) {
          url = nextUrl
        }
        continue
      }

      if (
        token === '-X' ||
        token === '--request' ||
        token === '-d' ||
        token === '--data' ||
        token === '--data-raw' ||
        token === '--data-binary' ||
        token === '--data-urlencode' ||
        token === '-u' ||
        token === '--user' ||
        token === '-A' ||
        token === '--user-agent' ||
        token === '-e' ||
        token === '--referer'
      ) {
        i++ // skip flag argument
        continue
      }

      if (!token.startsWith('-') && /^https?:\/\//i.test(token) && !url) {
        url = token
      }
    }
  } else {
    // Fallback: allow pasting raw HTTP headers or Cookie string directly
    for (const line of trimmed.split(/\r?\n/)) {
      const cleanLine = line.trim()
      if (!cleanLine) continue
      const colonIdx = cleanLine.indexOf(':')
      if (colonIdx > 0) {
        const key = cleanLine.slice(0, colonIdx).trim().toLowerCase()
        const val = cleanLine.slice(colonIdx + 1).trim()
        if (key === 'cookie') {
          cookieParts.push(val)
        } else if (key && !key.includes(' ')) {
          headers[key] = val
        }
      } else if (cleanLine.includes('=') && cleanLine.includes(';')) {
        cookieParts.push(cleanLine)
      }
    }
  }

  const rawCookieHeader = cookieParts.filter(Boolean).join('; ')
  const cookies = parseCookieString(rawCookieHeader)
  if (rawCookieHeader) {
    headers['cookie'] = rawCookieHeader
  }

  let host = ''
  if (url) {
    try {
      host = new URL(url).hostname.toLowerCase()
    } catch {
      host = ''
    }
  } else if (headers['host']) {
    host = headers['host'].split(':')[0].toLowerCase()
  } else if (headers['origin']) {
    try {
      host = new URL(headers['origin']).hostname.toLowerCase()
    } catch {
      host = ''
    }
  } else if (headers['referer']) {
    try {
      host = new URL(headers['referer']).hostname.toLowerCase()
    } catch {
      host = ''
    }
  }

  return {
    url,
    host,
    headers,
    cookies,
    rawCookieHeader,
  }
}

export function detectProviderTypeFromHost(hostOrUrl: string | undefined): ProviderType | undefined {
  if (!hostOrUrl) return undefined
  let host = hostOrUrl.trim().toLowerCase()
  if (host.startsWith('http://') || host.startsWith('https://')) {
    try {
      host = new URL(host).hostname.toLowerCase()
    } catch {
      return undefined
    }
  }
  if (!host) return undefined

  for (const [providerType, config] of Object.entries(TOKEN_EXTRACTION_CONFIGS) as [
    ProviderType,
    (typeof TOKEN_EXTRACTION_CONFIGS)[ProviderType],
  ][]) {
    for (const domain of config.targetDomains) {
      const cleanDomain = domain.replace(/^\./, '').toLowerCase()
      if (host === cleanDomain || host.endsWith(`.${cleanDomain}`)) {
        return providerType
      }
    }
  }

  return undefined
}

function extractBearerToken(authHeader: string | undefined): string | undefined {
  if (!authHeader) return undefined
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : undefined
}

function unwrapJsonToken(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed)
      if (typeof parsed?.value === 'string' && parsed.value.trim()) {
        return parsed.value.trim()
      }
      if (typeof parsed?.token === 'string' && parsed.token.trim()) {
        return parsed.token.trim()
      }
      if (typeof parsed?.access_token === 'string' && parsed.access_token.trim()) {
        return parsed.access_token.trim()
      }
    } catch {
      // keep raw value
    }
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length > 2) {
    try {
      const unquoted = JSON.parse(trimmed)
      if (typeof unquoted === 'string') return unquoted.trim()
    } catch {
      // keep raw value
    }
  }
  return trimmed
}

function extractMinimaxRealUserId(
  localStorage: Record<string, string>,
  headers: Record<string, string>,
  cookies: Record<string, string>
): string | undefined {
  if (headers['realuserid']) return headers['realuserid']
  if (headers['x-real-user-id']) return headers['x-real-user-id']
  if (cookies['realUserID']) return cookies['realUserID']
  const detailRaw = localStorage['user_detail_agent'] || localStorage['user_detail']
  if (detailRaw) {
    try {
      const parsed = JSON.parse(detailRaw)
      const id =
        parsed?.realUserID ||
        parsed?.real_user_id ||
        parsed?.userId ||
        parsed?.user_id ||
        parsed?.id ||
        parsed?.data?.realUserID ||
        parsed?.data?.userId
      if (id !== undefined && id !== null && String(id).trim()) {
        return String(id).trim()
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return undefined
}

function serializeCookieMap(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([k, v]) => Boolean(k) && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('; ')
}

export function extractCredentialsForProvider(
  providerType: ProviderType,
  input: CredentialExtractionInput
): CredentialExtractionResult {
  const headers = normalizeHeaderMap(input.headers)
  const rawCookieHeader =
    (input.rawCookieHeader || headers['cookie'] || '').trim() ||
    (input.cookies ? serializeCookieMap(input.cookies) : '')
  const cookies: Record<string, string> = {
    ...parseCookieString(rawCookieHeader),
    ...(input.cookies || {}),
  }
  const localStorage = input.localStorage || {}
  const direct = input.credentials || {}
  const bearer = extractBearerToken(headers['authorization'])

  const credentials: Record<string, string> = {}
  const requiredFields: string[] = []

  switch (providerType) {
    case 'deepseek': {
      requiredFields.push('token')
      const token =
        unwrapJsonToken(direct.token) ||
        unwrapJsonToken(direct.userToken) ||
        unwrapJsonToken(localStorage.userToken) ||
        bearer ||
        unwrapJsonToken(cookies.userToken)
      if (token) credentials.token = token
      break
    }

    case 'kimi': {
      requiredFields.push('token')
      const token =
        unwrapJsonToken(direct.token) ||
        unwrapJsonToken(direct['kimi-auth']) ||
        bearer ||
        cookies['kimi-auth'] ||
        unwrapJsonToken(localStorage.access_token) ||
        unwrapJsonToken(localStorage.accessToken)
      if (token) credentials.token = token
      break
    }

    case 'glm': {
      requiredFields.push('refresh_token')
      const refreshToken =
        unwrapJsonToken(direct.refresh_token) ||
        unwrapJsonToken(direct.chatglm_refresh_token) ||
        cookies.chatglm_refresh_token ||
        unwrapJsonToken(localStorage.chatglm_refresh_token) ||
        bearer
      if (refreshToken) credentials.refresh_token = refreshToken
      break
    }

    case 'qwen': {
      requiredFields.push('ticket')
      const ticket =
        unwrapJsonToken(direct.ticket) ||
        unwrapJsonToken(direct.tongyi_sso_ticket) ||
        cookies.tongyi_sso_ticket ||
        cookies.login_aliyunid_ticket
      if (ticket) credentials.ticket = ticket
      break
    }

    case 'minimax': {
      requiredFields.push('token')
      const token =
        unwrapJsonToken(direct.token) ||
        unwrapJsonToken(direct._token) ||
        unwrapJsonToken(localStorage._token) ||
        headers['token'] ||
        bearer ||
        cookies._token ||
        cookies.token
      if (token) credentials.token = token
      const realUserID =
        direct.realUserID || extractMinimaxRealUserId(localStorage, headers, cookies)
      if (realUserID) credentials.realUserID = realUserID
      break
    }

    case 'zai': {
      requiredFields.push('token')
      const token =
        unwrapJsonToken(direct.token) ||
        unwrapJsonToken(localStorage.token) ||
        cookies.token ||
        bearer
      if (token) credentials.token = token
      break
    }

    case 'mimo': {
      requiredFields.push('service_token')
      const serviceToken = direct.service_token || direct.serviceToken || cookies.serviceToken
      const userId = direct.user_id || direct.userId || cookies.userId
      const phToken = direct.ph_token || direct.xiaomichatbot_ph || cookies.xiaomichatbot_ph
      if (serviceToken) credentials.service_token = serviceToken
      if (userId) credentials.user_id = userId
      if (phToken) credentials.ph_token = phToken
      break
    }

    case 'qwen-ai': {
      requiredFields.push('token')
      const token =
        unwrapJsonToken(direct.token) ||
        unwrapJsonToken(localStorage.token) ||
        cookies.token ||
        bearer
      if (token) credentials.token = token
      if (direct.cookies) {
        credentials.cookies = direct.cookies
      } else if (rawCookieHeader) {
        credentials.cookies = rawCookieHeader
      }
      break
    }

    case 'perplexity': {
      requiredFields.push('sessionToken')
      const sessionToken =
        direct.sessionToken ||
        direct['__Secure-next-auth.session-token'] ||
        direct['next-auth.session-token'] ||
        cookies['__Secure-next-auth.session-token'] ||
        cookies['next-auth.session-token']
      if (sessionToken) credentials.sessionToken = sessionToken
      break
    }

    case 'modelscope': {
      requiredFields.push('cookie')
      const cookie =
        direct.cookie ||
        (cookies.m_session_id ? rawCookieHeader || `m_session_id=${cookies.m_session_id}` : '')
      if (cookie) credentials.cookie = cookie
      break
    }

    case 'longcat': {
      requiredFields.push('token')
      const token = unwrapJsonToken(direct.token) || cookies.token || bearer
      if (token) credentials.token = token
      break
    }

    case 'quwork': {
      requiredFields.push('token')
      const token = unwrapJsonToken(direct.token) || unwrapJsonToken(localStorage.token) || bearer
      if (token) credentials.token = token
      break
    }

    case 'workbuddy': {
      requiredFields.push('token')
      const token =
        unwrapJsonToken(direct.token) ||
        unwrapJsonToken(direct.accessToken) ||
        unwrapJsonToken(localStorage.accessToken) ||
        bearer
      if (token) credentials.token = token
      break
    }

    case 'trae': {
      requiredFields.push('token')
      const token = unwrapJsonToken(direct.token) || unwrapJsonToken(localStorage.token) || bearer
      if (token) credentials.token = token
      break
    }

    case 'qoder': {
      requiredFields.push('token')
      const token = unwrapJsonToken(direct.token) || cookies.token || bearer
      if (token) credentials.token = token
      break
    }

    case 'doubao': {
      requiredFields.push('cookie')
      const cookie =
        direct.cookie ||
        (cookies.sessionid
          ? rawCookieHeader ||
            [
              `sessionid=${cookies.sessionid}`,
              cookies.passport_csrf_token ? `passport_csrf_token=${cookies.passport_csrf_token}` : '',
            ]
              .filter(Boolean)
              .join('; ')
          : '')
      if (cookie) credentials.cookie = cookie
      break
    }

    default: {
      // Fallback for custom or unknown providers
      if (Object.keys(direct).length > 0) {
        Object.assign(credentials, direct)
      } else if (bearer) {
        credentials.token = bearer
      } else if (rawCookieHeader) {
        credentials.cookie = rawCookieHeader
      }
      break
    }
  }

  const detectedFields = Object.keys(credentials)
  const missingFields = requiredFields.filter((f) => !credentials[f])
  const success = detectedFields.length > 0 && missingFields.length === 0

  return {
    success,
    providerType,
    detectedProviderType: detectProviderTypeFromHost(input.url),
    credentials,
    detectedFields,
    missingFields,
    error: success
      ? undefined
      : `Could not extract required credentials (${missingFields.join(', ') || 'token'}) for ${providerType}.`,
  }
}

export function parseCurlForProvider(
  rawCurl: string,
  expectedProviderType?: ProviderType
): CredentialExtractionResult {
  if (typeof rawCurl === 'string' && rawCurl.length > MAX_CURL_INPUT_LENGTH) {
    return {
      success: false,
      credentials: {},
      detectedFields: [],
      missingFields: [],
      error: `cURL input exceeds maximum allowed length (${MAX_CURL_INPUT_LENGTH} bytes).`,
    }
  }
  const parsed = parseCurlCommand(rawCurl)
  const detectedProviderType = detectProviderTypeFromHost(parsed.host || parsed.url)
  const targetProvider = expectedProviderType || detectedProviderType

  if (!targetProvider) {
    return {
      success: false,
      credentials: {},
      detectedFields: [],
      missingFields: [],
      error: 'Could not detect provider from cURL command. Please select a provider first.',
    }
  }

  const result = extractCredentialsForProvider(targetProvider, {
    url: parsed.url,
    headers: parsed.headers,
    cookies: parsed.cookies,
    rawCookieHeader: parsed.rawCookieHeader,
  })

  return {
    ...result,
    detectedProviderType,
  }
}
