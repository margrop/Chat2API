import type { BuiltinProviderConfig } from '../../store/types'

export const longcatConfig: BuiltinProviderConfig = {
  id: 'longcat',
  name: 'LongCat',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://api.longcat.chat/openai/v1',
  chatPath: '/chat/completions',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  enabled: true,
  description: 'Meituan LongCat - High-speed OpenAI-compatible inference API with daily free token quota',
  supportedModels: [
    'LongCat-Flash-Chat',
    'LongCat-Flash-Thinking',
    'LongCat-Flash-Thinking-2601',
    'LongCat-Flash-Lite',
  ],
  modelMappings: {
    'LongCat-Flash-Chat': 'LongCat-Flash-Chat',
    'LongCat-Flash-Thinking': 'LongCat-Flash-Thinking',
    'LongCat-Flash-Thinking-2601': 'LongCat-Flash-Thinking-2601',
    'LongCat-Flash-Lite': 'LongCat-Flash-Lite',
  },
  credentialFields: [
    {
      name: 'token',
      label: 'API Key',
      type: 'password',
      required: true,
      placeholder: 'ak_...',
      helpText: 'LongCat API key from longcat.chat/platform/api_keys',
    },
    {
      name: 'cookie',
      label: 'Web Session Cookie (Optional, for Quota Check)',
      type: 'textarea',
      required: false,
      placeholder: 'Paste Cookie header from longcat.chat',
      helpText: 'Optional browser Cookie from longcat.chat to check daily free token pack quota',
    },
  ],
  modelsApiEndpoint: 'https://api.longcat.chat/openai/v1/models',
}

export default longcatConfig
