/**
 * OAuth Flow Manager
 * Manages authentication flows for providers, including local callback server and browser login
 */

import type { BrowserWindow } from 'electron'
import { getElectronModule } from '../runtime/env'
import { openSafeExternalUrl } from '../utils/safeExternalUrl'
import crypto from 'crypto'
import http from 'http'
import { EventEmitter } from 'events'
import {
  ProviderType,
  OAuthResult,
  OAuthOptions,
  OAuthStatus,
  OAuthProgressEvent,
  TokenValidationResult,
  CredentialInfo,
} from './types'
import { createAdapter, BaseOAuthAdapter } from './adapters'
import { storeManager } from '../store/store'
import { decodeJwtPayload, inAppLoginManager, InAppLoginResult } from './inAppLogin'

const DEFAULT_CALLBACK_PORT = 8311
const DEFAULT_TIMEOUT = 300000 // 5 minutes
const FAILED_VALIDATION_COOLDOWN_MS = 5000 // Retry failed validation after cooldown in case of transient errors

/**
 * OAuth Manager class
 */
export class OAuthManager extends EventEmitter {
  private adapters: Map<string, BaseOAuthAdapter> = new Map()
  private mainWindow: BrowserWindow | null = null
  private currentLogin: {
    providerId: string
    adapter: BaseOAuthAdapter
    resolve: (result: OAuthResult) => void
    reject: (error: Error) => void
    timeout: NodeJS.Timeout
  } | null = null

  constructor() {
    super()
  }

  /**
   * Set main window reference
   */
  setMainWindow(window: BrowserWindow): void {
    this.mainWindow = window
  }

  /**
   * Get or create adapter
   */
  private getAdapter(providerId: string, providerType: ProviderType): BaseOAuthAdapter {
    const key = `${providerId}_${providerType}`
    
    if (!this.adapters.has(key)) {
      const adapter = createAdapter(providerType, {
        providerId,
        providerType,
        authMethods: [],
        callbackPort: DEFAULT_CALLBACK_PORT,
      })
      
      if (this.mainWindow) {
        adapter.setMainWindow(this.mainWindow)
      }
      
      adapter.setProgressCallback((event) => {
        this.emit('progress', event)
        this.sendProgressToRenderer(event)
      })
      
      this.adapters.set(key, adapter)
    }
    
    return this.adapters.get(key)!
  }

  /**
   * Send progress to renderer process
   */
  private sendProgressToRenderer(event: OAuthProgressEvent): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('oauth:progress', event)
    }
  }

  /**
   * Start OAuth login flow
   */
  async startLogin(options: OAuthOptions): Promise<OAuthResult> {
    if (this.currentLogin) {
      return {
        success: false,
        providerId: options.providerId,
        providerType: options.providerType,
        error: 'A login process is already in progress',
      }
    }

    return new Promise((resolve, reject) => {
      const adapter = this.getAdapter(options.providerId, options.providerType)
      
      const timeout = setTimeout(() => {
        this.cancelLogin()
        const result: OAuthResult = {
          success: false,
          providerId: options.providerId,
          providerType: options.providerType,
          error: 'Login timeout',
        }
        resolve(result)
      }, options.timeout || DEFAULT_TIMEOUT)

      this.currentLogin = {
        providerId: options.providerId,
        adapter,
        resolve,
        reject,
        timeout,
      }

      this.emit('statusChange', 'pending')

      adapter.startLogin(options)
        .then((result) => {
          this.cleanup()
          resolve(result)
        })
        .catch((error) => {
          this.cleanup()
          reject(error)
        })
    })
  }

  /**
   * Complete authentication with manually entered token
   */
  async loginWithToken(
    providerId: string,
    providerType: ProviderType,
    token: string,
    realUserID?: string,
    mimoUserId?: string,
    mimoPhToken?: string
  ): Promise<OAuthResult> {
    const adapter = this.getAdapter(providerId, providerType)
    
    if ('loginWithToken' in adapter && typeof (adapter as any).loginWithToken === 'function') {
      return await (adapter as any).loginWithToken(providerId, token, realUserID, mimoUserId, mimoPhToken)
    }
    
    // For Mimo, validate with all three tokens
    if (providerType === 'mimo') {
      if (!mimoUserId || !mimoPhToken) {
        return {
          success: false,
          providerId,
          providerType,
          error: 'Mimo requires userId and phToken in addition to serviceToken',
        }
      }
      const validation = await adapter.validateToken({
        service_token: token,
        user_id: mimoUserId,
        ph_token: mimoPhToken,
      })
      
      if (!validation.valid) {
        return {
          success: false,
          providerId,
          providerType,
          error: validation.error || 'Token validation failed',
        }
      }
      
      return {
        success: true,
        providerId,
        providerType,
        credentials: {
          service_token: token,
          user_id: mimoUserId,
          ph_token: mimoPhToken,
        },
        accountInfo: validation.accountInfo,
      }
    }
    
    const validation = await adapter.validateToken({ token })
    
    if (!validation.valid) {
      return {
        success: false,
        providerId,
        providerType,
        error: validation.error || 'Token validation failed',
      }
    }
    
    return {
      success: true,
      providerId,
      providerType,
      credentials: { token },
      accountInfo: validation.accountInfo,
    }
  }

  /**
   * Cancel current login flow
   */
  async cancelLogin(): Promise<void> {
    if (this.currentLogin) {
      await this.currentLogin.adapter.cancelLogin()
      this.cleanup()
      this.emit('statusChange', 'cancelled')
    }
  }

  /**
   * Clean up current login state
   */
  private cleanup(): void {
    if (this.currentLogin) {
      clearTimeout(this.currentLogin.timeout)
      this.currentLogin = null
    }
  }

  /**
   * Validate Token
   */
  async validateToken(
    providerId: string,
    providerType: ProviderType,
    credentials: Record<string, string>
  ): Promise<TokenValidationResult> {
    const adapter = this.getAdapter(providerId, providerType)
    return adapter.validateToken(credentials)
  }

  /**
   * Refresh Token
   */
  async refreshToken(
    providerId: string,
    providerType: ProviderType,
    credentials: Record<string, string>
  ): Promise<CredentialInfo | null> {
    const adapter = this.getAdapter(providerId, providerType)
    return adapter.refreshToken(credentials)
  }

  /**
   * Open browser
   */
  async openBrowser(url: string): Promise<void> {
    const opened = await openSafeExternalUrl(url)
    if (!opened) {
      throw new Error('Blocked unsafe external URL protocol')
    }
  }

  private focusMainWindow(): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      if (this.mainWindow.isMinimized()) {
        this.mainWindow.restore()
      }
      this.mainWindow.show()
      if (typeof this.mainWindow.moveTop === 'function') {
        this.mainWindow.moveTop()
      }
      this.mainWindow.focus()
      const app = getElectronModule()?.app
      if (process.platform === 'darwin' && typeof app?.focus === 'function') {
        app.focus({ steal: true })
      }
    }
  }

  /**
   * Fallback token validation using the active login window's Electron session.
   * Handles cases where Node.js axios cannot reach the provider (e.g. macOS system proxy,
   * TLS fingerprinting, or session cookies required by the endpoint) even though the user
   * has already logged in inside the BrowserWindow.
   */
  private async validateViaLoginSession(
    providerType: ProviderType,
    credentials: Record<string, string>
  ): Promise<TokenValidationResult | null> {
    if (providerType === 'deepseek') {
      const token = credentials.token || credentials.userToken
      if (!token) return null
      const res = await inAppLoginManager.fetchWithSession(
        'https://chat.deepseek.com/api/v0/users/current',
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: '*/*',
          },
        }
      )
      if (!res || res.status !== 200 || !res.data) return null
      const bizData = res.data?.data?.biz_data || res.data?.biz_data
      if (!bizData) return null
      return {
        valid: true,
        tokenType: 'access',
        accountInfo: {
          userId: bizData.id,
          email: bizData.email,
          name: bizData.id_profile?.name || bizData.name || bizData.mobile_number || bizData.email,
        },
      }
    }

    if (providerType === 'kimi') {
      const token = credentials.accessToken || credentials.token || credentials['kimi-auth'] || credentials.access_token
      if (!token) return null
      const res = await inAppLoginManager.fetchWithSession(
        'https://www.kimi.com/apiv2/kimi.gateway.order.v1.SubscriptionService/GetSubscription',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Connect-Protocol-Version': '1',
          },
          body: '{}',
        }
      )
      if (!res || res.status !== 200 || !res.data?.subscription) return null
      return {
        valid: true,
        tokenType: 'jwt',
        accountInfo: {
          userId: res.data.subscription?.userId || '',
          name: res.data.subscription?.userName || '',
        },
      }
    }

    if (providerType === 'minimax') {
      const rawToken = credentials.token || ''
      const jwtToken = rawToken.includes('+') ? rawToken.split('+')[1] : rawToken
      let realUserID = rawToken.includes('+') ? rawToken.split('+')[0] : ''
      if (!jwtToken) return null

      if (!realUserID) {
        const payload = decodeJwtPayload(jwtToken)
        const userObj = payload?.user as { id?: string | number } | undefined
        const extracted = userObj?.id ?? payload?.id ?? payload?.sub
        if (extracted !== undefined && extracted !== null) {
          realUserID = String(extracted)
        }
      }
      if (!realUserID) return null

      const uuid = realUserID
      const unix = String(Date.now())
      const timestamp = Math.floor(Date.now() / 1000)
      const dataJson = JSON.stringify({ uuid })
      const queryParams = new URLSearchParams({
        device_platform: 'web',
        biz_id: '3',
        app_id: '3001',
        version_code: '22201',
        uuid,
        user_id: realUserID,
      }).toString()
      const fullUri = `/v1/api/user/device/register?${queryParams}`
      const md5 = (input: string) => crypto.createHash('md5').update(input).digest('hex')
      const yy = md5(`${encodeURIComponent(fullUri)}_${dataJson}${md5(unix)}ooui`)
      const signature = md5(`${timestamp}${jwtToken}${dataJson}`)

      const res = await inAppLoginManager.fetchWithSession(
        `https://agent.minimaxi.com${fullUri}`,
        {
          method: 'POST',
          headers: {
            token: jwtToken,
            'Content-Type': 'application/json',
            Accept: 'application/json, text/plain, */*',
            'x-timestamp': String(timestamp),
            'x-signature': signature,
            yy,
          },
          body: dataJson,
        }
      )
      if (!res || res.status !== 200 || (res.data?.statusInfo?.code !== 0 && !res.data?.data?.deviceIDStr)) {
        return null
      }
      const userInfo = res.data?.data?.userInfo || res.data?.data
      return {
        valid: true,
        tokenType: 'jwt',
        accountInfo: {
          userId: realUserID,
          name: userInfo?.name || userInfo?.nickname,
          email: userInfo?.email,
        },
      }
    }

    return null
  }

  /**
   * Get current login status
   */
  getStatus(): OAuthStatus {
    return this.currentLogin ? 'pending' : 'idle'
  }

  /**
   * Start in-app login flow
   * Opens a new browser window within the app for login
   * Automatically extracts token after successful login
   */
  async startInAppLogin(
    providerId: string,
    providerType: ProviderType,
    timeout?: number,
    proxyMode?: 'system' | 'none'
  ): Promise<OAuthResult> {
    this.emit('statusChange', 'pending')
    this.sendProgressToRenderer({
      status: 'pending',
      message: 'Opening login window...',
    })

    return new Promise((resolve) => {
      const adapter = this.getAdapter(providerId, providerType)
      const collectedTokens: Record<string, string> = {}
      let isValidating = false
      let pendingRevalidate = false
      let settled = false
      let lastFailedFingerprint = ''
      let lastFailedAt = 0
      let validationTimeout: NodeJS.Timeout | null = null

      const statusHandler = (event: { status: string; message: string }) => {
        this.sendProgressToRenderer({
          status: event.status as OAuthStatus,
          message: event.message,
        })
      }

      const completeHandler = (result: InAppLoginResult) => {
        if (settled) return
        settled = true

        if (validationTimeout) {
          clearTimeout(validationTimeout)
          validationTimeout = null
        }

        inAppLoginManager.off('status', statusHandler)
        inAppLoginManager.off('tokenFound', tokenFoundHandler)
        inAppLoginManager.off('complete', completeHandler)

        // Return focus to main window so user immediately returns to the previous page
        this.focusMainWindow()

        if (result.success && result.credentials) {
          this.emit('statusChange', 'success')
          this.sendProgressToRenderer({
            status: 'success',
            message: 'Login successful',
          })
          resolve({
            success: true,
            providerId,
            providerType,
            credentials: result.credentials,
            accountInfo: result.accountInfo,
          })
        } else {
          this.emit('statusChange', 'error')
          resolve({
            success: false,
            providerId,
            providerType,
            error: result.error || 'Login failed',
          })
        }
      }

      const buildFingerprint = (): string => {
        const keys = Object.keys(collectedTokens).filter((k) => k !== 'cookies').sort()
        return keys.map((k) => `${k}=${collectedTokens[k]}`).join('|')
      }

      const tokenFoundHandler = async (event: { key: string; value: string; allCookies?: Record<string, string> }) => {
        if (settled) return

        const prevValue = collectedTokens[event.key]
        collectedTokens[event.key] = event.value

        if (event.allCookies) {
          collectedTokens['cookies'] = event.allCookies as any
        }

        const fingerprint = buildFingerprint()
        // Avoid spamming validateToken with identical credentials during cooldown,
        // but allow retries after FAILED_VALIDATION_COOLDOWN_MS in case of transient errors
        if (
          prevValue === event.value &&
          fingerprint === lastFailedFingerprint &&
          Date.now() - lastFailedAt < FAILED_VALIDATION_COOLDOWN_MS
        ) {
          return
        }

        // For MiniMax, we need both token and realUserID before validating
        if (providerType === 'minimax') {
          if (!collectedTokens.token) {
            return
          }

          if (event.key === 'token' && !collectedTokens.realUserID) {
            if (validationTimeout) {
              clearTimeout(validationTimeout)
            }
            validationTimeout = setTimeout(() => {
              void validateAndComplete()
            }, 500)
            return
          }

          if (event.key === 'realUserID' && collectedTokens.token) {
            if (validationTimeout) {
              clearTimeout(validationTimeout)
            }
            if (isValidating) {
              pendingRevalidate = true
              return
            }
            void validateAndComplete()
            return
          }
        }

        // For Mimo, we need all three tokens before validating
        if (providerType === 'mimo') {
          const hasServiceToken = collectedTokens.serviceToken || collectedTokens.service_token
          const hasUserId = collectedTokens.userId || collectedTokens.user_id
          const hasPhToken = collectedTokens.xiaomichatbot_ph || collectedTokens.ph_token

          if (!hasServiceToken || !hasUserId || !hasPhToken) {
            if (validationTimeout) {
              clearTimeout(validationTimeout)
            }
            validationTimeout = setTimeout(() => {
              void validateAndComplete()
            }, 500)
            return
          }

          if (validationTimeout) {
            clearTimeout(validationTimeout)
          }
          if (isValidating) {
            pendingRevalidate = true
            return
          }
          void validateAndComplete()
          return
        }

        // For all other providers, validate immediately; queue revalidation if already validating
        if (isValidating) {
          pendingRevalidate = true
          return
        }
        void validateAndComplete()
      }

      const validateAndComplete = async () => {
        if (settled) return
        if (isValidating) {
          pendingRevalidate = true
          return
        }

        isValidating = true
        pendingRevalidate = false
        const currentFingerprint = buildFingerprint()

        this.sendProgressToRenderer({
          status: 'pending',
          message: 'Validating token...',
        })

        try {
          let validationCredentials: Record<string, string>
          let finalCredentials: Record<string, string>

          if (providerType === 'minimax') {
            const token = collectedTokens.token
            const realUserID = collectedTokens.realUserID

            if (realUserID) {
              validationCredentials = { token: `${realUserID}+${token}` }
              finalCredentials = { token, realUserID }
            } else {
              validationCredentials = { token }
              finalCredentials = { token }
            }
          } else if (providerType === 'mimo') {
            const serviceToken = collectedTokens.serviceToken || collectedTokens.service_token
            const userId = collectedTokens.userId || collectedTokens.user_id
            const phToken = collectedTokens.xiaomichatbot_ph || collectedTokens.ph_token

            if (!serviceToken || !userId || !phToken) {
              this.sendProgressToRenderer({
                status: 'pending',
                message: 'Missing required tokens, waiting for valid login...',
              })
              isValidating = false
              return
            }

            validationCredentials = {
              service_token: serviceToken,
              user_id: userId,
              ph_token: phToken,
            }
            finalCredentials = { ...validationCredentials }
          } else {
            validationCredentials = { ...collectedTokens }
            finalCredentials = { ...collectedTokens }
          }

          let validation = await adapter.validateToken(validationCredentials)

          if (settled) return

          // If Node.js axios validation failed (and not explicitly a guest rejection),
          // fall back to validating through the login window's Electron session
          if (
            !validation.valid &&
            !(validation.error && validation.error.toLowerCase().includes('guest'))
          ) {
            const sessionValidation = await this.validateViaLoginSession(providerType, validationCredentials)
            if (settled) return
            if (sessionValidation?.valid) {
              validation = sessionValidation
            }
          }

          if (validation.valid) {
            inAppLoginManager.completeWithSuccess(finalCredentials, validation.accountInfo)
            return
          }

          lastFailedFingerprint = currentFingerprint
          lastFailedAt = Date.now()
          this.sendProgressToRenderer({
            status: 'pending',
            message: `Token invalid: ${validation.error}, waiting for valid login...`,
          })
        } catch (error) {
          console.error('[OAuthManager] Validation error:', error)
          lastFailedFingerprint = currentFingerprint
          lastFailedAt = Date.now()
          this.sendProgressToRenderer({
            status: 'pending',
            message: 'Validation error, waiting for valid login...',
          })
        } finally {
          isValidating = false
          if (
            !settled &&
            pendingRevalidate &&
            (buildFingerprint() !== lastFailedFingerprint ||
              Date.now() - lastFailedAt >= FAILED_VALIDATION_COOLDOWN_MS)
          ) {
            pendingRevalidate = false
            void validateAndComplete()
          }
        }
      }

      inAppLoginManager.on('status', statusHandler)
      inAppLoginManager.on('tokenFound', tokenFoundHandler)
      inAppLoginManager.on('complete', completeHandler)

      inAppLoginManager.startLogin({
        providerId,
        providerType,
        timeout: timeout || DEFAULT_TIMEOUT,
        proxyMode,
      }).then((result) => {
        if (!result.success) {
          completeHandler(result)
        }
      })
    })
  }

  /**
   * Cancel in-app login
   */
  cancelInAppLogin(): void {
    inAppLoginManager.cancel()
  }

  /**
   * Check if in-app login window is open
   */
  isInAppLoginOpen(): boolean {
    return inAppLoginManager.isWindowOpen()
  }

  /**
   * Destroy manager
   */
  destroy(): void {
    this.cancelLogin()
    inAppLoginManager.destroy()
    this.adapters.forEach((adapter) => adapter.destroy())
    this.adapters.clear()
    this.removeAllListeners()
  }
}

/**
 * Singleton instance
 */
export const oauthManager = new OAuthManager()

export default OAuthManager
