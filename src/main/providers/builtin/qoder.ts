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
    'qwen3-coder-plus',
    'deepseek-v3.2',
  ],
  modelMappings: {
    'qoder-auto': 'qoder-auto',
    'qwen3-coder-plus': 'qwen3-coder-plus',
    'deepseek-v3.2': 'deepseek-v3.2',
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
