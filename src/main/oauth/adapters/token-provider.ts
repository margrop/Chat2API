/**
 * Generic Manual Token / Cookie OAuth Adapter
 * Handles token/JWT/cookie credential validation for providers that authenticate
 * via API tokens, JWTs, or browser session cookies (ModelScope, LongCat, QuWork,
 * WorkBuddy, Trae, Qoder, Doubao).
 */

import { BaseOAuthAdapter } from './base'
import {
  OAuthResult,
  OAuthOptions,
  TokenValidationResult,
  CredentialInfo,
  AdapterConfig,
  OAuthCallbackData,
  ProviderType,
  TokenType,
} from '../types'

interface TokenProviderSpec {
  providerType: ProviderType
  tokenType: TokenType
  credentialKey: 'token' | 'cookie'
  displayName: string
  loginUrl: string
  apiUrl: string
  jwtRequired?: boolean
}

export const TOKEN_PROVIDER_SPECS: Partial<Record<ProviderType, TokenProviderSpec>> = {
  modelscope: {
    providerType: 'modelscope',
    tokenType: 'token',
    credentialKey: 'token',
    displayName: 'ModelScope User',
    loginUrl: 'https://modelscope.cn',
    apiUrl: 'https://api-inference.modelscope.cn/v1',
  },
  longcat: {
    providerType: 'longcat',
    tokenType: 'token',
    credentialKey: 'token',
    displayName: 'LongCat User',
    loginUrl: 'https://longcat.chat',
    apiUrl: 'https://api.longcat.chat/openai/v1',
  },
  quwork: {
    providerType: 'quwork',
    tokenType: 'token',
    credentialKey: 'token',
    displayName: 'QuWork User',
    loginUrl: 'https://quwork.cn',
    apiUrl: 'https://llm.quwork.cn/v1',
  },
  workbuddy: {
    providerType: 'workbuddy',
    tokenType: 'jwt',
    credentialKey: 'token',
    displayName: 'WorkBuddy User',
    loginUrl: 'https://www.codebuddy.cn',
    apiUrl: 'https://www.codebuddy.cn/v2',
    jwtRequired: true,
  },
  trae: {
    providerType: 'trae',
    tokenType: 'jwt',
    credentialKey: 'token',
    displayName: 'Trae User',
    loginUrl: 'https://www.trae.cn',
    apiUrl: 'https://api.trae.cn',
    jwtRequired: true,
  },
  qoder: {
    providerType: 'qoder',
    tokenType: 'token',
    credentialKey: 'token',
    displayName: 'Qoder User',
    loginUrl: 'https://qoder.cn',
    apiUrl: 'https://openapi.qoder.com.cn',
  },
  doubao: {
    providerType: 'doubao',
    tokenType: 'cookie',
    credentialKey: 'cookie',
    displayName: 'Doubao User',
    loginUrl: 'https://www.doubao.com',
    apiUrl: 'https://www.doubao.com',
  },
}

function decodeJwtPayload(rawToken: string): Record<string, unknown> | null {
  try {
    const cleaned = rawToken.replace(/^(Bearer|Cloud-IDE-JWT)\s+/i, '').trim()
    const parts = cleaned.split('.')
    if (parts.length !== 3) return null
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
  } catch {
    return null
  }
}

export class TokenProviderOAuthAdapter extends BaseOAuthAdapter {
  private readonly spec: TokenProviderSpec

  constructor(config: AdapterConfig, spec: TokenProviderSpec) {
    super({
      ...config,
      providerType: spec.providerType,
      authMethods: spec.credentialKey === 'cookie' ? ['manual', 'cookie'] : ['manual'],
      loginUrl: spec.loginUrl,
      apiUrl: spec.apiUrl,
    })
    this.spec = spec
  }

  async startLogin(options: OAuthOptions): Promise<OAuthResult> {
    return {
      success: false,
      providerId: options.providerId,
      providerType: this.spec.providerType,
      error: `Please enter ${this.spec.providerType} credentials manually`,
    }
  }

  protected async processCallback(_data: OAuthCallbackData): Promise<void> {
    // Manual token / cookie flow has no OAuth callback
  }

  async validateToken(credentials: Record<string, string>): Promise<TokenValidationResult> {
    const cookieFallback =
      credentials.sessionid ||
      credentials.m_session_id ||
      (credentials.cookies && typeof credentials.cookies === 'object'
        ? Object.entries(credentials.cookies as unknown as Record<string, string>)
            .map(([k, v]) => `${k}=${v}`)
            .join('; ')
        : '')
    const value = (
      credentials[this.spec.credentialKey] ||
      credentials.token ||
      credentials.accessToken ||
      credentials.cookie ||
      cookieFallback ||
      ''
    ).trim()

    if (!value) {
      return {
        valid: false,
        error: `Missing required credential: ${this.spec.credentialKey}`,
      }
    }

    if (this.spec.jwtRequired) {
      const payload = decodeJwtPayload(value)
      if (!payload) {
        return {
          valid: false,
          error: `Invalid JWT format for ${this.spec.providerType}`,
        }
      }
      const exp = typeof payload.exp === 'number' ? payload.exp * 1000 : undefined
      if (exp && exp < Date.now()) {
        return {
          valid: false,
          tokenType: 'jwt',
          expiresAt: exp,
          error: `${this.spec.providerType} JWT token has expired`,
        }
      }
      const sub =
        typeof payload.sub === 'string'
          ? payload.sub
          : typeof (payload.data as Record<string, unknown> | undefined)?.id === 'string' ||
              typeof (payload.data as Record<string, unknown> | undefined)?.id === 'number'
            ? String((payload.data as Record<string, unknown>).id)
            : undefined
      return {
        valid: true,
        tokenType: 'jwt',
        expiresAt: exp,
        accountInfo: {
          userId: sub,
          name:
            (typeof payload.name === 'string' && payload.name) ||
            (typeof payload.preferred_username === 'string' && payload.preferred_username) ||
            this.spec.displayName,
        },
      }
    }

    return {
      valid: true,
      tokenType: this.spec.tokenType,
      accountInfo: {
        name: this.spec.displayName,
      },
    }
  }

  async refreshToken(credentials: Record<string, string>): Promise<CredentialInfo | null> {
    const value = (
      credentials[this.spec.credentialKey] ||
      credentials.token ||
      credentials.cookie ||
      ''
    ).trim()
    if (!value) return null
    return {
      type: this.spec.tokenType,
      value,
      refreshToken: credentials.refreshToken,
    }
  }
}
