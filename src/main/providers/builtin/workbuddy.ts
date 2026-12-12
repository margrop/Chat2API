import type { BuiltinProviderConfig } from '../../store/types'

export const workbuddyConfig: BuiltinProviderConfig = {
  id: 'workbuddy',
  name: 'WorkBuddy',
  type: 'builtin',
  authType: 'jwt',
  apiEndpoint: 'https://www.codebuddy.cn/v2',
  chatPath: '/chat/completions',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Product': 'SaaS',
    'User-Agent': 'CLI/2.108.1 CodeBuddy/2.108.1',
  },
  enabled: true,
  description: 'WorkBuddy (Tencent CodeBuddy) - AI coding assistant with daily credit auto check-in & JWT refresh',
  supportedModels: [
    'deepseek-v3.2',
    'glm-4.7',
    'kimi-k2.5',
    'minimax-m2.7',
    'hunyuan-turbos',
  ],
  modelMappings: {
    'deepseek-v3.2': 'deepseek-v3.2',
    'glm-4.7': 'glm-4.7',
    'kimi-k2.5': 'kimi-k2.5',
    'minimax-m2.7': 'minimax-m2.7',
    'hunyuan-turbos': 'hunyuan-turbos',
  },
  credentialFields: [
    {
      name: 'token',
      label: 'Access Token (Keycloak JWT)',
      type: 'password',
      required: true,
      placeholder: 'eyJ...',
      helpText: 'WorkBuddy / CodeBuddy Keycloak JWT access token',
    },
    {
      name: 'refreshToken',
      label: 'Refresh Token (Optional)',
      type: 'password',
      required: false,
      placeholder: 'Enter refreshToken for automatic renewal',
      helpText: 'Used to automatically renew expired JWT tokens before daily check-in',
    },
    {
      name: 'domain',
      label: 'API Domain (Optional)',
      type: 'text',
      required: false,
      placeholder: 'www.codebuddy.cn (default) or www.codebuddy.ai',
      helpText: 'Leave blank to auto-detect from JWT issuer (CN supports daily check-in)',
    },
  ],
}

export default workbuddyConfig
