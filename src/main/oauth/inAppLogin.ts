/**
 * In-App Login Manager
 * Manages in-app browser window for OAuth login and token extraction
 */

import { BrowserWindow, session, Session } from 'electron'
import { EventEmitter } from 'events'
import { ProviderType } from './types'
import { TokenExtractionConfig, getTokenExtractionConfig } from './tokenExtractionConfig'

export interface InAppLoginResult {
  success: boolean
  credentials?: Record<string, string>
  accountInfo?: {
    userId?: string
    email?: string
    name?: string
    avatar?: string
  }
  error?: string
}

export interface TokenFoundEvent {
  key: string
  value: string
  allCookies?: Record<string, string>
}

export interface InAppLoginOptions {
  providerId: string
  providerType: ProviderType
  timeout?: number
  proxyMode?: 'system' | 'none'
}

const DEFAULT_TIMEOUT = 300000 // 5 minutes
const MIN_LOGIN_TIME = 3000 // Minimum time before checking tokens (3 seconds)
const TOKEN_POLL_INTERVAL_MS = 1500 // Periodic fallback polling for SPA logins (DeepSeek, MiniMax, etc.)

/**
 * Match a URL against a simple glob pattern such as "*://chat.deepseek.com/api/*"
 */
export function matchesUrlPattern(url: string, pattern?: string): boolean {
  if (!pattern) return true
  if (!url) return false
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
  return new RegExp(`^${escaped}$`, 'i').test(url)
}

/**
 * Extract a clean token string from a raw localStorage value.
 * Handles plain tokens, JSON-quoted strings ("\"token\""), and JSON objects
 * wrapping { value | token | accessToken | access_token }.
 */
export function extractStoredTokenValue(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null
  let current = raw.trim()
  if (!current) return null

  // Try parsing JSON wrappers (up to 2 levels, e.g. double-encoded JSON strings)
  for (let depth = 0; depth < 2; depth++) {
    if (
      (current.startsWith('{') && current.endsWith('}')) ||
      (current.startsWith('"') && current.endsWith('"'))
    ) {
      try {
        const parsed = JSON.parse(current)
        if (typeof parsed === 'string') {
          current = parsed.trim()
          continue
        }
        if (parsed && typeof parsed === 'object') {
          const candidate =
            parsed.value ??
            parsed.token ??
            parsed.accessToken ??
            parsed.access_token
          if (typeof candidate === 'string' && candidate.trim()) {
            current = candidate.trim()
            continue
          }
        }
      } catch {
        break
      }
    }
    break
  }

  return current || null
}

export class InAppLoginManager extends EventEmitter {
  private loginWindow: BrowserWindow | null = null
  private loginSession: Session | null = null
  private foundTokens: Map<string, string> = new Map()
  private config: TokenExtractionConfig | null = null
  private isCompleted: boolean = false
  private isCheckingTokens: boolean = false
  private timeoutId: NodeJS.Timeout | null = null
  private pollIntervalId: NodeJS.Timeout | null = null
  private resolvePromise: ((result: InAppLoginResult) => void) | null = null
  private loginStartTime: number = 0
  private lastTokenCheckTime: number = 0
  private options: InAppLoginOptions | null = null

  constructor() {
    super()
  }

  async startLogin(options: InAppLoginOptions): Promise<InAppLoginResult> {
    if (this.loginWindow && !this.loginWindow.isDestroyed()) {
      return {
        success: false,
        error: 'A login window is already open',
      }
    }

    this.config = getTokenExtractionConfig(options.providerType)
    if (!this.config) {
      return {
        success: false,
        error: `No token extraction config found for provider: ${options.providerType}`,
      }
    }

    this.foundTokens.clear()
    this.isCompleted = false
    this.isCheckingTokens = false
    this.loginStartTime = Date.now()
    this.lastTokenCheckTime = 0
    this.options = options

    return new Promise((resolve) => {
      this.resolvePromise = resolve

      this.timeoutId = setTimeout(() => {
        this.complete({
          success: false,
          error: 'Login timeout',
        })
      }, options.timeout || DEFAULT_TIMEOUT)

      this.emit('status', { status: 'starting', message: 'Opening login window...' })

      this.createLoginWindow()
      this.setupTokenInterception()
      this.startTokenPolling()
    })
  }

  private createLoginWindow(): void {
    if (!this.config) return

    const partition = `persist:oauth-${Date.now()}`
    this.loginSession = session.fromPartition(partition)

    if (this.options?.proxyMode === 'none') {
      this.loginSession.setProxy({ mode: 'direct' }).catch((error) => {
        console.error('[InAppLogin] Failed to set direct proxy:', error)
      })
    }

    this.loginWindow = new BrowserWindow({
      width: 500,
      height: 700,
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        partition,
        webSecurity: true,
        javascript: true,
      },
      title: this.config.windowTitle || 'Login',
      autoHideMenuBar: true,
    })

    // Ensure beforeunload handlers on login pages can never block automatic closing
    this.loginWindow.webContents.on('will-prevent-unload', (event) => {
      event.preventDefault()
    })

    this.loginWindow.once('ready-to-show', () => {
      this.loginWindow?.show()
      this.loginWindow?.focus()
      this.emit('status', { status: 'ready', message: 'Login window ready - please log in' })
    })

    this.loginWindow.on('closed', () => {
      if (!this.isCompleted) {
        this.complete({
          success: false,
          error: 'Login window was closed',
        })
      }
    })

    this.loginWindow.loadURL(this.config.loginUrl).catch((error) => {
      this.complete({
        success: false,
        error: `Failed to load login page: ${error.message}`,
      })
    })
  }

  private startTokenPolling(): void {
    if (this.pollIntervalId) {
      clearInterval(this.pollIntervalId)
    }
    this.pollIntervalId = setInterval(() => {
      if (this.isCompleted) {
        if (this.pollIntervalId) {
          clearInterval(this.pollIntervalId)
          this.pollIntervalId = null
        }
        return
      }
      if (!this.loginWindow || this.loginWindow.isDestroyed()) return
      if (!this.hasMinTimePassed()) return
      void this.checkForTokens()
    }, TOKEN_POLL_INTERVAL_MS)
  }

  private setupTokenInterception(): void {
    if (!this.loginSession || !this.config) return

    // Intercept response headers to capture Set-Cookie headers
    // This is needed for HttpOnly + Secure cookies that may not be accessible via cookies.get()
    this.loginSession.webRequest.onHeadersReceived((details, callback) => {
      if (this.isCompleted || !this.config) {
        callback({})
        return
      }

      const setCookieHeaders = details.responseHeaders?.['set-cookie'] || details.responseHeaders?.['Set-Cookie']
      if (setCookieHeaders && Array.isArray(setCookieHeaders)) {
        for (const cookieHeader of setCookieHeaders) {
          const cookieParts = cookieHeader.split(';')
          const nameValue = cookieParts[0]?.trim()
          if (nameValue) {
            const equalIndex = nameValue.indexOf('=')
            if (equalIndex > 0) {
              const name = nameValue.substring(0, equalIndex)
              let value = nameValue.substring(equalIndex + 1)

              // Remove surrounding quotes from the value (RFC 6265 allows quoted cookie values)
              if (value.startsWith('"') && value.endsWith('"')) {
                value = value.slice(1, -1)
              }

              for (const source of this.config.tokenSources) {
                if (source.type === 'cookie' && name === source.key) {
                  if (this.isValidToken(value)) {
                    this.emit('tokenFound', { key: source.key, value })
                  }
                }
              }
            }
          }
        }
      }

      callback({})
    })

    this.loginSession.webRequest.onBeforeSendHeaders((details, callback) => {
      if (this.isCompleted || !this.config) {
        callback({ requestHeaders: details.requestHeaders })
        return
      }

      if (!this.hasMinTimePassed()) {
        callback({ requestHeaders: details.requestHeaders })
        return
      }

      const authHeader = details.requestHeaders['Authorization'] || details.requestHeaders['authorization']
      if (authHeader) {
        for (const source of this.config.tokenSources) {
          if (source.type === 'networkHeader') {
            if (!matchesUrlPattern(details.url, source.urlPattern)) {
              continue
            }
            let token = authHeader
            if (source.extractPattern) {
              const match = authHeader.match(new RegExp(source.extractPattern))
              if (match && match[1]) {
                token = match[1]
              } else {
                continue
              }
            } else if (authHeader.startsWith('Bearer ')) {
              token = authHeader.substring(7)
            }
            if (this.isValidToken(token)) {
              this.emit('tokenFound', { key: source.key, value: token })
            }
          }
        }
      }

      callback({ requestHeaders: details.requestHeaders })
    })

    this.loginSession.cookies.on('changed', async (_event, cookie, _cause, removed) => {
      if (this.isCompleted || removed || !this.config) return
      if (!this.hasMinTimePassed()) return

      for (const source of this.config.tokenSources) {
        if (source.type === 'cookie' && cookie.name === source.key) {
          if (this.isValidToken(cookie.value)) {
            this.emit('tokenFound', { key: source.key, value: cookie.value })
          }
        }
      }

      await this.checkForTokens()
    })

    this.loginWindow?.webContents.on('did-finish-load', () => {
      this.delayedTokenCheck()
    })

    this.loginWindow?.webContents.on('did-navigate', () => {
      this.delayedTokenCheck()
    })

    this.loginWindow?.webContents.on('did-navigate-in-page', () => {
      this.delayedTokenCheck()
    })
  }

  private hasMinTimePassed(): boolean {
    return Date.now() - this.loginStartTime >= MIN_LOGIN_TIME
  }

  private delayedTokenCheck(): void {
    const now = Date.now()
    if (now - this.lastTokenCheckTime < 1000) return
    this.lastTokenCheckTime = now

    setTimeout(() => {
      if (this.isCompleted) return
      if (!this.loginWindow || this.loginWindow.isDestroyed()) return
      if (this.loginWindow.webContents.isDestroyed()) return
      if (this.hasMinTimePassed()) {
        void this.checkForTokens()
      }
    }, 800)
  }

  private isValidToken(value: string): boolean {
    if (!value || value.length < 5) {
      return false
    }

    // Check for JWT format (3 parts) or JWE format (5 parts)
    if (value.startsWith('eyJ')) {
      const parts = value.split('.')

      // JWE format (5 parts) - used by Perplexity and some other providers
      if (parts.length === 5) {
        return value.length >= 100
      }

      // JWT format (3 parts)
      if (parts.length === 3) {
        try {
          const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString())

          // Reject guest accounts
          if (payload.email && payload.email.includes('@guest.com')) {
            return false
          }

          if (payload && (payload.app_id || payload.sub || payload.exp || payload.id || payload.user_id || payload.uid || payload.email)) {
            return true
          }
        } catch {
          return false
        }
      }
    }

    // Accept long tokens (>= 64 chars) - includes base64 chars like / + and *
    if (value.length >= 64 && /^[a-zA-Z0-9_\-+/*=]+$/.test(value)) {
      return true
    }

    // Accept medium tokens (32-63 chars) - includes base64 chars and *
    if (value.length >= 32 && value.length < 64 && /^[a-zA-Z0-9_\-+/*=]+$/.test(value)) {
      return true
    }

    // Accept Base64-encoded tokens (may contain = padding and /)
    if (value.length >= 20 && /^[a-zA-Z0-9_\-+/]+=*$/.test(value)) {
      return true
    }

    // Accept any token that looks like a valid string (at least 5 chars, no spaces)
    if (value.length >= 5 && !/\s/.test(value)) {
      return true
    }

    return false
  }

  private async checkForTokens(): Promise<void> {
    if (!this.loginWindow || this.isCompleted || !this.config || this.isCheckingTokens) return

    if (this.loginWindow.isDestroyed()) return

    const webContents = this.loginWindow.webContents
    if (webContents.isDestroyed()) return

    const localStorageSources = this.config.tokenSources.filter((s) => s.type === 'localStorage')
    const cookieSources = this.config.tokenSources.filter((s) => s.type === 'cookie')

    if (localStorageSources.length === 0 && cookieSources.length === 0) return

    this.isCheckingTokens = true
    try {
      for (const source of localStorageSources) {
        if (webContents.isDestroyed() || this.isCompleted) return
        const escapedKey = JSON.stringify(source.key)
        const script = `
          (function() {
            try {
              return localStorage.getItem(${escapedKey}) || null;
            } catch (e) {
              return null;
            }
          })()
        `
        const value = await webContents.executeJavaScript(script)

        if (source.key === 'user_detail_agent' && value) {
          try {
            const parsed = JSON.parse(value)
            const realUserID = parsed.realUserID || parsed.id
            if (realUserID) {
              this.emit('tokenFound', { key: 'realUserID', value: String(realUserID) })
            }
          } catch {
            // ignore invalid JSON
          }
          continue
        }

        const tokenValue = extractStoredTokenValue(value)
        if (tokenValue && this.isValidToken(tokenValue)) {
          const emitKey = source.key === '_token' ? 'token' : source.key
          this.emit('tokenFound', { key: emitKey, value: tokenValue })
        }
      }

      if (cookieSources.length > 0 && this.loginSession && !this.isCompleted) {
        const allCookies = await this.loginSession.cookies.get({})
        const targetDomains = this.config?.targetDomains || []
        const cookiesToSearch = [...allCookies]

        for (const domain of targetDomains) {
          try {
            const domainCookies = await this.loginSession.cookies.get({ domain })
            for (const dc of domainCookies) {
              if (!cookiesToSearch.find((c) => c.name === dc.name)) {
                cookiesToSearch.push(dc)
              }
            }
          } catch {
            // ignore domain query errors
          }
        }

        const allCookiesObj: Record<string, string> = {}
        for (const c of cookiesToSearch) {
          if (c.value) {
            allCookiesObj[c.name] = c.value
          }
        }

        for (const source of cookieSources) {
          if (this.isCompleted) return
          const cookie = cookiesToSearch.find((c) => c.name === source.key)
          if (cookie && cookie.value && this.isValidToken(cookie.value)) {
            this.emit('tokenFound', { key: source.key, value: cookie.value, allCookies: allCookiesObj })
          }
        }
      }
    } catch (error) {
      if (!this.isCompleted) {
        console.error('[InAppLogin] Error in checkForTokens:', error)
      }
    } finally {
      this.isCheckingTokens = false
    }
  }

  completeWithSuccess(
    credentials: Record<string, string>,
    accountInfo?: InAppLoginResult['accountInfo']
  ): void {
    this.complete({
      success: true,
      credentials,
      accountInfo,
    })
  }

  private complete(result: InAppLoginResult): void {
    if (this.isCompleted) return
    this.isCompleted = true

    if (this.timeoutId) {
      clearTimeout(this.timeoutId)
      this.timeoutId = null
    }

    if (this.pollIntervalId) {
      clearInterval(this.pollIntervalId)
      this.pollIntervalId = null
    }

    const win = this.loginWindow
    this.loginWindow = null

    this.cleanup()

    if (win && !win.isDestroyed()) {
      win.removeAllListeners('closed')
      try {
        win.close()
      } catch {
        // fallback to destroy below
      }
      if (!win.isDestroyed()) {
        try {
          win.destroy()
        } catch {
          // ignore already destroyed
        }
      }
    }

    if (this.resolvePromise) {
      this.resolvePromise(result)
      this.resolvePromise = null
    }

    this.emit('complete', result)
  }

  private cleanup(): void {
    if (this.pollIntervalId) {
      clearInterval(this.pollIntervalId)
      this.pollIntervalId = null
    }

    if (this.loginSession) {
      try {
        this.loginSession.webRequest.onBeforeSendHeaders(null)
        this.loginSession.webRequest.onHeadersReceived(null)
        this.loginSession.cookies.removeAllListeners()
      } catch (error) {
        console.error('[InAppLogin] Error cleaning up session:', error)
      }
      this.loginSession = null
    }

    this.loginWindow = null
    this.config = null
    this.isCheckingTokens = false
  }

  cancel(): void {
    if (!this.isCompleted) {
      this.complete({
        success: false,
        error: 'Login cancelled by user',
      })
    }
  }

  isWindowOpen(): boolean {
    return this.loginWindow !== null && !this.loginWindow.isDestroyed()
  }

  destroy(): void {
    this.cancel()
    this.removeAllListeners()
  }
}

export const inAppLoginManager = new InAppLoginManager()

export default InAppLoginManager
