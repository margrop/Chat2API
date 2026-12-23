import type { BuiltinProviderConfig } from '../../store/types'

export const doubaoConfig: BuiltinProviderConfig = {
  id: 'doubao',
  name: 'Doubao',
  type: 'builtin',
  authType: 'cookie',
  apiEndpoint: 'https://www.doubao.com',
  chatPath: '/samantha/chat/completion',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json, text/plain, */*',
    'Origin': 'https://www.doubao.com',
    'Referer': 'https://www.doubao.com/pc/agent-explore',
  },
  enabled: true,
  description: 'Doubao (豆包) - ByteDance AI assistant with daily campaign check-in (+200 credits/day)',
  supportedModels: [
    'doubao-seed-2.2-turbo',
    'doubao-seed-evolving',
    'doubao-seed-2.1-pro',
    'doubao-seed-2.1-turbo',
    'doubao-seed-2.1-lite',
  ],
  modelMappings: {
    'doubao-seed-2.2-turbo': 'doubao-seed-2.2-turbo',
    'doubao-seed-evolving': 'doubao-seed-evolving',
    'doubao-seed-2.1-pro': 'doubao-seed-2.1-pro',
    'doubao-seed-2.1-turbo': 'doubao-seed-2.1-turbo',
    'doubao-seed-2.1-lite': 'doubao-seed-2.1-lite',
  },
  credentialFields: [
    {
      name: 'cookie',
      label: 'Doubao Session Cookie',
      type: 'textarea',
      required: true,
      placeholder: 'Paste Cookie header from www.doubao.com',
      helpText: 'Personal Doubao account session Cookie from browser DevTools (includes sessionid / passport_csrf_token)',
    },
    {
      name: 'deviceId',
      label: 'Desktop Device ID (Optional)',
      type: 'text',
      required: false,
      placeholder: 'Optional Doubao desktop device_id',
      helpText: 'Optional device_id from Doubao desktop client for enhanced fingerprint matching',
    },
  ],
}

export default doubaoConfig
