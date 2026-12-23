import type { BuiltinProviderConfig } from '../../store/types'

export const quworkConfig: BuiltinProviderConfig = {
  id: 'quwork',
  name: 'QuWork',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://llm.quwork.cn/v1',
  chatPath: '/chat/completions',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  enabled: true,
  description: 'QuWork (QurWork) - OpenAI-compatible multi-model inference gateway with daily auto check-in',
  supportedModels: [
    'deepseek-v4.1-flash',
    'deepseek-v4-pro',
    'qwen4-max',
    'glm-5.4',
    'kimi-k3.1-pro',
    'minimax-m4',
  ],
  modelMappings: {
    'deepseek-v4.1-flash': 'deepseek-v4.1-flash',
    'deepseek-v4-pro': 'deepseek-v4-pro',
    'qwen4-max': 'qwen4-max',
    'glm-5.4': 'glm-5.4',
    'kimi-k3.1-pro': 'kimi-k3.1-pro',
    'minimax-m4': 'minimax-m4',
  },
  credentialFields: [
    {
      name: 'token',
      label: 'Inference LLM Token (sk-...)',
      type: 'password',
      required: true,
      placeholder: 'sk-...',
      helpText: 'QuWork OpenAI-compatible inference token (llmToken) for /v1/chat/completions',
    },
    {
      name: 'accessToken',
      label: 'Account Access Token (Optional, for Auto Check-in)',
      type: 'password',
      required: false,
      placeholder: 'Enter QuWork account Bearer token',
      helpText: 'Account token from QuWork desktop client (used for daily reward check-in & auto-refresh on llm.rrzu.com)',
    },
  ],
  modelsApiEndpoint: 'https://llm.quwork.cn/v1/models',
}

export default quworkConfig
