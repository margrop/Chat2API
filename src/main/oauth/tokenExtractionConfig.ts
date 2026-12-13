/**
 * Token Extraction Configuration
 * Defines how to extract tokens from different providers
 */

import { ProviderType } from './types'

export type TokenSourceType = 'networkHeader' | 'localStorage' | 'cookie'

export interface TokenSource {
  type: TokenSourceType
  key: string
  headerName?: string
  urlPattern?: string
  extractPattern?: string
}

export interface TokenExtractionConfig {
  loginUrl: string
  tokenSources: TokenSource[]
  targetDomains: string[]
  successUrlPatterns?: RegExp[]
  windowTitle?: string
}

export const TOKEN_EXTRACTION_CONFIGS: Record<ProviderType, TokenExtractionConfig> = {
  kimi: {
    loginUrl: 'https://www.kimi.com',
    tokenSources: [
      {
        type: 'networkHeader',
        key: 'token',
        urlPattern: '*://*.kimi.com/*',
        extractPattern: '^Bearer\\s+(.+)$',
      },
      {
        type: 'cookie',
        key: 'kimi-auth',
      },
      {
        type: 'localStorage',
        key: 'access_token',
      },
    ],
    targetDomains: ['.kimi.com', 'kimi.com'],
    successUrlPatterns: [/kimi\.com/i],
    windowTitle: 'Kimi Login',
  },

  deepseek: {
    loginUrl: 'https://chat.deepseek.com',
    tokenSources: [
      {
        type: 'localStorage',
        key: 'userToken',
      },
      {
        type: 'networkHeader',
        key: 'userToken',
        urlPattern: '*://chat.deepseek.com/api/*',
        extractPattern: '^Bearer\\s+(.+)$',
      },
    ],
    targetDomains: ['.deepseek.com', 'deepseek.com'],
    successUrlPatterns: [/chat\.deepseek\.com/i],
    windowTitle: 'DeepSeek Login',
  },

  glm: {
    loginUrl: 'https://chatglm.cn',
    tokenSources: [
      {
        type: 'cookie',
        key: 'chatglm_refresh_token',
      },
    ],
    targetDomains: ['.chatglm.cn', 'chatglm.cn'],
    successUrlPatterns: [/chatglm\.cn/i],
    windowTitle: 'GLM Login',
  },

  qwen: {
    loginUrl: 'https://www.qianwen.com',
    tokenSources: [
      {
        type: 'cookie',
        key: 'tongyi_sso_ticket',
      },
    ],
    targetDomains: ['.qianwen.com', 'qianwen.com', '.tongyi.aliyun.com', 'tongyi.aliyun.com', '.aliyun.com'],
    successUrlPatterns: [/qianwen\.com/i],
    windowTitle: 'Qwen Login',
  },

  minimax: {
    loginUrl: 'https://agent.minimaxi.com',
    tokenSources: [
      {
        type: 'localStorage',
        key: '_token',
      },
      {
        type: 'localStorage',
        key: 'user_detail_agent',
      },
      {
        type: 'networkHeader',
        key: 'token',
        headerName: 'token',
        urlPattern: '*://agent.minimaxi.com/v1/api/*',
      },
    ],
    targetDomains: ['.minimaxi.com', 'minimaxi.com'],
    successUrlPatterns: [/agent\.minimaxi\.com/i],
    windowTitle: 'MiniMax Login',
  },

  zai: {
    loginUrl: 'https://chat.z.ai',
    tokenSources: [
      {
        type: 'localStorage',
        key: 'token',
      },
      {
        type: 'cookie',
        key: 'token',
      },
    ],
    targetDomains: ['.z.ai', 'z.ai', 'chat.z.ai'],
    successUrlPatterns: [/chat\.z\.ai/i, /z\.ai/i],
    windowTitle: 'Z.ai Login',
  },
  mimo: {
    loginUrl: 'https://aistudio.xiaomimimo.com',
    tokenSources: [
      {
        type: 'cookie',
        key: 'serviceToken',
      },
      {
        type: 'cookie',
        key: 'userId',
      },
      {
        type: 'cookie',
        key: 'xiaomichatbot_ph',
      },
    ],
    targetDomains: ['.xiaomimimo.com', 'xiaomimimo.com', '.xiaomi.com', 'account.xiaomi.com'],
    successUrlPatterns: [/aistudio\.xiaomimimo\.com/i],
    windowTitle: 'Mimo AI Studio Login',
  },
  'qwen-ai': {
    loginUrl: 'https://chat.qwen.ai',
    tokenSources: [
      {
        type: 'localStorage',
        key: 'token',
      },
      {
        type: 'cookie',
        key: 'token',
      },
    ],
    targetDomains: ['.qwen.ai', 'qwen.ai', 'chat.qwen.ai'],
    successUrlPatterns: [/chat\.qwen\.ai/i, /qwen\.ai/i],
    windowTitle: 'Qwen AI Login',
  },
  perplexity: {
    loginUrl: 'https://www.perplexity.ai',
    tokenSources: [
      {
        type: 'cookie',
        key: '__Secure-next-auth.session-token',
      },
      {
        type: 'cookie',
        key: 'next-auth.session-token',
      },
    ],
    targetDomains: ['.perplexity.ai', 'perplexity.ai'],
    successUrlPatterns: [/perplexity\.ai/i],
    windowTitle: 'Perplexity Login - Please click Sign In to login',
  },
  modelscope: {
    loginUrl: 'https://modelscope.cn/my/myaccesstoken',
    tokenSources: [{ type: 'cookie', key: 'm_session_id' }],
    targetDomains: ['.modelscope.cn', 'modelscope.cn'],
    successUrlPatterns: [/modelscope\.cn/i],
    windowTitle: 'ModelScope Login',
  },
  longcat: {
    loginUrl: 'https://longcat.chat',
    tokenSources: [{ type: 'cookie', key: 'token' }],
    targetDomains: ['.longcat.chat', 'longcat.chat'],
    successUrlPatterns: [/longcat\.chat/i],
    windowTitle: 'LongCat Login',
  },
  quwork: {
    loginUrl: 'https://quwork.cn',
    tokenSources: [{ type: 'localStorage', key: 'token' }],
    targetDomains: ['.quwork.cn', 'quwork.cn'],
    successUrlPatterns: [/quwork\.cn/i],
    windowTitle: 'QuWork Login',
  },
  workbuddy: {
    loginUrl: 'https://www.codebuddy.cn',
    tokenSources: [{ type: 'localStorage', key: 'accessToken' }],
    targetDomains: ['.codebuddy.cn', 'codebuddy.cn', '.workbuddy.cn'],
    successUrlPatterns: [/codebuddy\.cn|workbuddy\.cn/i],
    windowTitle: 'WorkBuddy Login',
  },
  trae: {
    loginUrl: 'https://www.trae.cn',
    tokenSources: [{ type: 'localStorage', key: 'token' }],
    targetDomains: ['.trae.cn', 'trae.cn'],
    successUrlPatterns: [/trae\.cn/i],
    windowTitle: 'Trae CN Login',
  },
  qoder: {
    loginUrl: 'https://qoder.cn',
    tokenSources: [{ type: 'cookie', key: 'token' }],
    targetDomains: ['.qoder.cn', 'qoder.cn', '.qoder.com'],
    successUrlPatterns: [/qoder\.cn|qoder\.com/i],
    windowTitle: 'Qoder Login',
  },
  doubao: {
    loginUrl: 'https://www.doubao.com',
    tokenSources: [
      { type: 'cookie', key: 'sessionid' },
      { type: 'cookie', key: 'passport_csrf_token' },
    ],
    targetDomains: ['.doubao.com', 'doubao.com'],
    successUrlPatterns: [/doubao\.com/i],
    windowTitle: 'Doubao Login',
  },
}

export function getTokenExtractionConfig(providerType: ProviderType): TokenExtractionConfig | null {
  return TOKEN_EXTRACTION_CONFIGS[providerType] || null
}
