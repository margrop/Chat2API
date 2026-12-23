import type { BuiltinProviderConfig } from '../../store/types'

export const traeConfig: BuiltinProviderConfig = {
  id: 'trae',
  name: 'Trae',
  type: 'builtin',
  authType: 'jwt',
  apiEndpoint: 'https://api.trae.cn',
  chatPath: '/v1/chat/completions',
  headers: {
    'Content-Type': 'application/json',
    'Accept': '*/*',
    'User-Agent': 'VSCode 1.107.1 (TRAE SOLO CN)',
  },
  enabled: true,
  description: 'ByteDance Trae CN - AI IDE platform with daily credit check-in (100-150 credits/day)',
  supportedModels: [
    'Doubao-Seed-Evolving',
    'Doubao-Seed-2.1-Pro',
    'Doubao-Seed-2.1-Turbo',
    'DeepSeek-V4.1-Flash',
    'DeepSeek-V4-Pro',
    'Qwen-4-Max',
    'GLM-5.3',
    'GLM-5.3-Flash',
    'Kimi-K3.1-Pro-highspeed',
    'Kimi-K3',
    'MiniMax-M3',
  ],
  modelMappings: {
    'Doubao-Seed-Evolving': 'Doubao-Seed-Evolving',
    'Doubao-Seed-2.1-Pro': 'Doubao-Seed-2.1-Pro',
    'Doubao-Seed-2.1-Turbo': 'Doubao-Seed-2.1-Turbo',
    'DeepSeek-V4.1-Flash': 'DeepSeek-V4.1-Flash',
    'DeepSeek-V4-Pro': 'DeepSeek-V4-Pro',
    'Qwen-4-Max': 'Qwen-4-Max',
    'GLM-5.3': 'GLM-5.3',
    'GLM-5.3-Flash': 'GLM-5.3-Flash',
    'Kimi-K3.1-Pro-highspeed': 'Kimi-K3.1-Pro-highspeed',
    'Kimi-K3': 'Kimi-K3',
    'MiniMax-M3': 'MiniMax-M3',
  },
  credentialFields: [
    {
      name: 'token',
      label: 'Cloud-IDE-JWT Token',
      type: 'password',
      required: true,
      placeholder: 'eyJ... (or Cloud-IDE-JWT eyJ...)',
      helpText: 'JWT token from Trae CN client storage.json',
    },
    {
      name: 'deviceId',
      label: 'Device ID (Optional)',
      type: 'text',
      required: false,
      placeholder: 'Numeric device ID from Trae client (optional)',
      helpText: 'Optional numeric x-device-id registered at login; deterministic device ID is derived if omitted',
    },
  ],
}

export default traeConfig
