import type { BuiltinProviderConfig } from '../../store/types'

export const qoderConfig: BuiltinProviderConfig = {
  id: 'qoder',
  name: 'Qoder',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://openapi.qoder.com.cn',
  chatPath: '/v1/chat/completions',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'User-Agent': 'Qoder',
  },
  enabled: true,
  description: 'Qoder (CN / Intl) - AI coding platform with PAT-to-JobToken exchange & daily campaign auto check-in',
  supportedModels: [
    'qoder-auto',
    'Qwen4-Max',
    'Qwen3.8-Max',
    'Qwen3.8-Flash',
    'DeepSeek-V4-Pro',
    'DeepSeek-Flash',
    'GLM-5.3',
    'GLM-5.3-Flash',
    'Kimi-K3.1-Pro',
    'MiniMax-M3.1-Flash',
  ],
  modelMappings: {
    'qoder-auto': 'qoder-auto',
    'Qwen4-Max': 'Qwen4-Max',
    'Qwen3.8-Max': 'Qwen3.8-Max',
    'Qwen3.8-Flash': 'Qwen3.8-Flash',
    'DeepSeek-V4-Pro': 'DeepSeek-V4-Pro',
    'DeepSeek-Flash': 'DeepSeek-Flash',
    'GLM-5.3': 'GLM-5.3',
    'GLM-5.3-Flash': 'GLM-5.3-Flash',
    'Kimi-K3.1-Pro': 'Kimi-K3.1-Pro',
    'MiniMax-M3.1-Flash': 'MiniMax-M3.1-Flash',
  },
  credentialFields: [
    {
      name: 'token',
      label: 'Personal Access Token (pt-...) or Job Token',
      type: 'password',
      required: true,
      placeholder: 'pt-... or jt-...',
      helpText: 'Qoder PAT (pt-...) is automatically exchanged for a short-lived job token during check-in',
    },
    {
      name: 'region',
      label: 'Region (Optional)',
      type: 'text',
      required: false,
      placeholder: 'cn (default) or intl',
      helpText: 'Use "cn" for openapi.qoder.com.cn or "intl" for openapi.qoder.sh',
    },
  ],
}

export default qoderConfig
