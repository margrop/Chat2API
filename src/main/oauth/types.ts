/**
 * OAuth Module Type Definitions
 * Defines types and interfaces for provider authentication
 */

import type { ProviderVendor } from '../../shared/types'

export type ProviderType = Exclude<ProviderVendor, 'custom'>

export type { ProviderVendor }

/**
 * Authentication method
 */
export type AuthMethod = 'oauth' | 'token' | 'cookie' | 'manual'

/**
 * OAuth login status
 */
export type OAuthStatus = 'idle' | 'pending' | 'success' | 'error' | 'cancelled'

/**
 * Token type
 */
export type TokenType = 'token' | 'jwt' | 'refresh' | 'access' | 'cookie'

/**
 * OAuth login result
 */
export interface OAuthResult {
  success: boolean
  providerId?: string
  providerType?: ProviderType
  credentials?: Record<string, string>
  accountInfo?: OAuthAccountInfo
  error?: string
}

/**
 * OAuth account info
 */
export interface OAuthAccountInfo {
  userId?: string
  email?: string
  name?: string
  avatar?: string
  quota?: number
  used?: number
  expiresAt?: number
}

/**
 * OAuth login options
 */
export interface OAuthOptions {
  providerId: string
  providerType: ProviderType
  callbackPort?: number
  timeout?: number
}

/**
 * OAuth callback data
 */
export interface OAuthCallbackData {
  code?: string
  token?: string
  state?: string
  error?: string
  errorDescription?: string
}

/**
 * Token validation result
 */
export interface TokenValidationResult {
  valid: boolean
  tokenType?: TokenType
  expiresAt?: number
  accountInfo?: OAuthAccountInfo
  error?: string
}

/**
 * Credential info
 */
export interface CredentialInfo {
  type: TokenType
  value: string
  expiresAt?: number
  refreshToken?: string
  extra?: Record<string, string>
}

/**
 * Adapter config
 */
export interface AdapterConfig {
  providerId: string
  providerType: ProviderType
  authMethods: AuthMethod[]
  callbackPort: number
  loginUrl?: string
  apiUrl?: string
}

/**
 * OAuth progress event
 */
export interface OAuthProgressEvent {
  status: OAuthStatus
  message: string
  progress?: number
  data?: Record<string, unknown>
}

/**
 * Manual token input config
 */
export interface ManualTokenConfig {
  providerType: ProviderType
  tokenType: TokenType
  label: string
  placeholder: string
  description: string
  helpUrl?: string
}

/**
 * Manual input config for each provider
 */
export const MANUAL_TOKEN_CONFIGS: Record<ProviderType, ManualTokenConfig[]> = {
  deepseek: [
    {
      providerType: 'deepseek',
      tokenType: 'token',
      label: 'User Token',
      placeholder: 'Enter the userToken obtained from browser LocalStorage',
      description: 'Open Developer Tools on chat.deepseek.com, find userToken in Application > Local Storage',
      helpUrl: 'https://chat.deepseek.com',
    },
  ],
  glm: [
    {
      providerType: 'glm',
      tokenType: 'refresh',
      label: 'Refresh Token',
      placeholder: 'Enter refresh_token',
      description: 'After logging in to chatglm.cn, get refresh_token from Cookie or API response',
      helpUrl: 'https://chatglm.cn',
    },
  ],
  kimi: [
    {
      providerType: 'kimi',
      tokenType: 'jwt',
      label: 'Access Token (JWT)',
      placeholder: 'Enter JWT format access_token',
      description: 'JWT Token starting with eyJ, obtained from browser Developer Tools',
      helpUrl: 'https://www.kimi.com',
    },
    {
      providerType: 'kimi',
      tokenType: 'jwt',
      label: 'JWT Token (kimi-auth)',
      placeholder: 'Enter JWT token from kimi-auth cookie',
      description: 'Get JWT token from kimi-auth cookie in browser DevTools',
      helpUrl: 'https://www.kimi.com',
    },
  ],
  minimax: [
    {
      providerType: 'minimax',
      tokenType: 'token',
      label: 'Token (realUserID_token)',
      placeholder: 'Format: realUserID_token',
      description: 'Obtain after logging in to agent.minimaxi.com, format is realUserID + "_" + token',
      helpUrl: 'https://agent.minimaxi.com',
    },
  ],
  qwen: [
    {
      providerType: 'qwen',
      tokenType: 'cookie',
      label: 'tongyi_sso_ticket',
      placeholder: 'Enter tongyi_sso_ticket',
      description: 'After logging in to www.qianwen.com, get tongyi_sso_ticket from Cookie',
      helpUrl: 'https://www.qianwen.com',
    },
  ],
  'qwen-ai': [
    {
      providerType: 'qwen-ai',
      tokenType: 'jwt',
      label: 'Auth Token',
      placeholder: 'Enter JWT token from chat.qwen.ai',
      description: 'JWT token obtained from chat.qwen.ai Local Storage (key: "token")',
      helpUrl: 'https://chat.qwen.ai',
    },
  ],
  perplexity: [
    {
      providerType: 'perplexity',
      tokenType: 'cookie',
      label: 'Cookies',
      placeholder: 'Paste Perplexity cookies or import HAR file',
      description: 'Get cookies from perplexity.ai browser DevTools or import HAR file',
      helpUrl: 'https://www.perplexity.ai',
    },
  ],
  mimo: [
    {
      providerType: 'mimo',
      tokenType: 'cookie',
      label: 'Service Token & User ID',
      placeholder: 'Enter serviceToken from aistudio.xiaomimimo.com cookies',
      description: 'Log in to aistudio.xiaomimimo.com and copy serviceToken / userId from browser cookies',
      helpUrl: 'https://aistudio.xiaomimimo.com',
    },
  ],
  zai: [
    {
      providerType: 'zai',
      tokenType: 'token',
      label: 'Auth Token',
      placeholder: 'Enter token from chat.z.ai',
      description: 'Log in to chat.z.ai and copy the auth token from Local Storage or Cookies',
      helpUrl: 'https://chat.z.ai',
    },
  ],
  modelscope: [
    {
      providerType: 'modelscope',
      tokenType: 'token',
      label: 'ModelScope API Token',
      placeholder: 'ms-...',
      description: 'Generate an API-Inference token from modelscope.cn/my/myaccesstoken',
      helpUrl: 'https://modelscope.cn/my/myaccesstoken',
    },
  ],
  longcat: [
    {
      providerType: 'longcat',
      tokenType: 'token',
      label: 'LongCat API Key',
      placeholder: 'ak_...',
      description: 'Obtain an API key from longcat.chat/platform/api_keys',
      helpUrl: 'https://longcat.chat',
    },
  ],
  quwork: [
    {
      providerType: 'quwork',
      tokenType: 'token',
      label: 'QuWork LLM Token',
      placeholder: 'sk-...',
      description: 'Enter QuWork inference token (sk-...) and optional account token for daily check-in',
      helpUrl: 'https://quwork.cn',
    },
  ],
  workbuddy: [
    {
      providerType: 'workbuddy',
      tokenType: 'jwt',
      label: 'WorkBuddy JWT Token',
      placeholder: 'eyJ...',
      description: 'Keycloak JWT access token from WorkBuddy / Tencent CodeBuddy',
      helpUrl: 'https://www.codebuddy.cn',
    },
  ],
  trae: [
    {
      providerType: 'trae',
      tokenType: 'jwt',
      label: 'Trae Cloud-IDE-JWT',
      placeholder: 'eyJ...',
      description: 'Cloud-IDE-JWT token from Trae CN client storage.json',
      helpUrl: 'https://www.trae.cn',
    },
  ],
  qoder: [
    {
      providerType: 'qoder',
      tokenType: 'token',
      label: 'Qoder PAT / Job Token',
      placeholder: 'pt-... or jt-...',
      description: 'Personal Access Token (pt-...) or short-lived job token from Qoder',
      helpUrl: 'https://qoder.cn',
    },
  ],
  doubao: [
    {
      providerType: 'doubao',
      tokenType: 'cookie',
      label: 'Doubao Session Cookie',
      placeholder: 'Paste Cookie header from www.doubao.com',
      description: 'Copy Cookie header from www.doubao.com browser DevTools for daily check-in',
      helpUrl: 'https://www.doubao.com',
    },
  ],
}
