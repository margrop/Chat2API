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
    'Qwen/Qwen3-235B-A22B',
    'Qwen/Qwen3-32B',
    'Qwen/Qwen3-Coder-480B-A35B-Instruct',
    'deepseek-ai/DeepSeek-V3.2',
    'deepseek-ai/DeepSeek-R1-0528',
    'ZhipuAI/GLM-4.7',
  ],
  modelMappings: {
    'Qwen/Qwen3-235B-A22B': 'Qwen/Qwen3-235B-A22B',
    'Qwen/Qwen3-32B': 'Qwen/Qwen3-32B',
    'Qwen/Qwen3-Coder-480B-A35B-Instruct': 'Qwen/Qwen3-Coder-480B-A35B-Instruct',
    'deepseek-ai/DeepSeek-V3.2': 'deepseek-ai/DeepSeek-V3.2',
    'deepseek-ai/DeepSeek-R1-0528': 'deepseek-ai/DeepSeek-R1-0528',
    'ZhipuAI/GLM-4.7': 'ZhipuAI/GLM-4.7',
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
