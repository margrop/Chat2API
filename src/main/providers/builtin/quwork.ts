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
    'deepseek-v3.2',
    'qwen3-max',
    'glm-4.7',
    'kimi-k2.5',
  ],
  modelMappings: {
    'deepseek-v3.2': 'deepseek-v3.2',
    'qwen3-max': 'qwen3-max',
    'glm-4.7': 'glm-4.7',
    'kimi-k2.5': 'kimi-k2.5',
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
