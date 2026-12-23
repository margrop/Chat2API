import type { BuiltinProviderConfig } from '../../store/types'

export const modelscopeConfig: BuiltinProviderConfig = {
  id: 'modelscope',
  name: 'ModelScope',
  type: 'builtin',
  authType: 'token',
  apiEndpoint: 'https://api-inference.modelscope.cn/v1',
  chatPath: '/chat/completions',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  enabled: true,
  description: 'ModelScope (魔搭社区) - Free daily OpenAI-compatible inference API & Magicubes balance tracking',
  supportedModels: [
    'deepseek-ai/DeepSeek-V4.1-Flash',
    'deepseek-ai/DeepSeek-V4-Pro',
    'Qwen/Qwen3.8-Flash-Next',
    'Qwen/Qwen3.8-27B',
    'Qwen/Qwen3.5-397B-A17B',
    'ZhipuAI/GLM-5.2',
    'MiniMax/MiniMax-M3',
  ],
  modelMappings: {
    'deepseek-ai/DeepSeek-V4.1-Flash': 'deepseek-ai/DeepSeek-V4.1-Flash',
    'deepseek-ai/DeepSeek-V4-Pro': 'deepseek-ai/DeepSeek-V4-Pro',
    'Qwen/Qwen3.8-Flash-Next': 'Qwen/Qwen3.8-Flash-Next',
    'Qwen/Qwen3.8-27B': 'Qwen/Qwen3.8-27B',
    'Qwen/Qwen3.5-397B-A17B': 'Qwen/Qwen3.5-397B-A17B',
    'ZhipuAI/GLM-5.2': 'ZhipuAI/GLM-5.2',
    'MiniMax/MiniMax-M3': 'MiniMax/MiniMax-M3',
  },
  credentialFields: [
    {
      name: 'token',
      label: 'API Token (SDK Token)',
      type: 'password',
      required: true,
      placeholder: 'ms-...',
      helpText: 'ModelScope API-Inference Bearer token from modelscope.cn/my/myaccesstoken',
    },
    {
      name: 'cookie',
      label: 'Web Session Cookie (Optional, for Daily Magicubes)',
      type: 'textarea',
      required: false,
      placeholder: 'Paste Cookie header from modelscope.cn',
      helpText: 'Optional browser Cookie from modelscope.cn to refresh daily Magicubes balance',
    },
  ],
  modelsApiEndpoint: 'https://api-inference.modelscope.cn/v1/models',
}

export default modelscopeConfig
