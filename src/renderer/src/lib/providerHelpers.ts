import type { CredentialField } from '@/types/electron'
import deepseekIcon from '@/assets/providers/deepseek.svg'
import doubaoIcon from '@/assets/providers/doubao.svg'
import glmIcon from '@/assets/providers/glm.svg'
import kimiIcon from '@/assets/providers/kimi.svg'
import longcatIcon from '@/assets/providers/longcat.svg'
import mimoIcon from '@/assets/providers/mimo.svg'
import minimaxIcon from '@/assets/providers/minimax.svg'
import modelMappingIcon from '@/assets/providers/model-mapping.svg'
import modelscopeIcon from '@/assets/providers/modelscope.svg'
import perplexityIcon from '@/assets/providers/perplexity.svg'
import qoderIcon from '@/assets/providers/qoder.svg'
import quworkIcon from '@/assets/providers/quwork.svg'
import qwenIcon from '@/assets/providers/qwen.svg'
import traeIcon from '@/assets/providers/trae.svg'
import workbuddyIcon from '@/assets/providers/workbuddy.svg'
import zaiIcon from '@/assets/providers/zai.svg'

export const PROVIDER_ICONS: Record<string, string> = {
  deepseek: deepseekIcon,
  glm: glmIcon,
  kimi: kimiIcon,
  mimo: mimoIcon,
  minimax: minimaxIcon,
  perplexity: perplexityIcon,
  qwen: qwenIcon,
  'qwen-ai': qwenIcon,
  zai: zaiIcon,
  modelscope: modelscopeIcon,
  longcat: longcatIcon,
  quwork: quworkIcon,
  workbuddy: workbuddyIcon,
  trae: traeIcon,
  qoder: qoderIcon,
  doubao: doubaoIcon,
  mapping: modelMappingIcon,
}

export const OAUTH_SUPPORTED_PROVIDERS = [
  'deepseek',
  'glm',
  'kimi',
  'mimo',
  'minimax',
  'qwen',
  'qwen-ai',
  'zai',
  'perplexity',
  'modelscope',
  'longcat',
  'quwork',
  'workbuddy',
  'trae',
  'qoder',
  'doubao',
] as const

export function isOAuthSupportedProvider(providerId?: string | null): boolean {
  return Boolean(providerId && (OAUTH_SUPPORTED_PROVIDERS as readonly string[]).includes(providerId))
}

export function mapOAuthCredentials(
  providerId: string | undefined,
  credentials: Record<string, string>,
): Record<string, string> {
  if (!providerId) {
    return credentials
  }

  const credentialKeyMap: Record<string, string> = {
    glm: 'chatglm_refresh_token',
    deepseek: 'userToken',
    qwen: 'tongyi_sso_ticket',
    'qwen-ai': 'token',
    zai: 'token',
    perplexity: '__Secure-next-auth.session-token',
    modelscope: 'm_session_id',
    workbuddy: 'accessToken',
    doubao: 'sessionid',
  }

  const providerFieldNames: Record<string, string> = {
    glm: 'refresh_token',
    deepseek: 'token',
    qwen: 'ticket',
    'qwen-ai': 'token',
    zai: 'token',
    perplexity: 'sessionToken',
    modelscope: 'cookie',
    workbuddy: 'token',
    doubao: 'cookie',
  }

  const oauthKey = credentialKeyMap[providerId]
  if (oauthKey && credentials[oauthKey]) {
    const fieldName = providerFieldNames[providerId]
    if (fieldName) {
      let tokenValue = credentials[oauthKey]
      if (providerId === 'deepseek' && tokenValue && tokenValue.startsWith('{') && tokenValue.endsWith('}')) {
        try {
          const parsed = JSON.parse(tokenValue)
          if (parsed.value) {
            tokenValue = parsed.value
          }
        } catch {
          // Keep raw value if JSON parsing fails
        }
      }
      return { [fieldName]: tokenValue }
    }
  }

  if (providerId === 'perplexity' && credentials['next-auth.session-token']) {
    return { sessionToken: credentials['next-auth.session-token'] }
  }

  if (providerId === 'mimo') {
    const result: Record<string, string> = {}
    if (credentials['service_token']) {
      result['service_token'] = credentials['service_token']
    } else if (credentials['serviceToken']) {
      result['service_token'] = credentials['serviceToken']
    }
    if (credentials['user_id']) {
      result['user_id'] = credentials['user_id']
    } else if (credentials['userId']) {
      result['user_id'] = credentials['userId']
    }
    if (credentials['ph_token']) {
      result['ph_token'] = credentials['ph_token']
    } else if (credentials['xiaomichatbot_ph']) {
      result['ph_token'] = credentials['xiaomichatbot_ph']
    }
    return Object.keys(result).length > 0 ? result : credentials
  }

  return credentials
}

export function getCredentialFieldTranslation(
  providerId: string | undefined,
  field: CredentialField,
  t: { (key: string): string; (key: string, options: { defaultValue: string }): string },
): { label: string; placeholder: string; helpText: string } {
  const translations: Record<string, Record<string, { label: string; placeholder: string; helpText: string }>> = {
    deepseek: {
      token: {
        label: t('deepseek.userToken'),
        placeholder: t('deepseek.userTokenPlaceholder'),
        helpText: t('deepseek.userTokenHelp'),
      },
    },
    glm: {
      refresh_token: {
        label: t('glm.refreshToken'),
        placeholder: t('glm.refreshTokenPlaceholder'),
        helpText: t('glm.refreshTokenHelp'),
      },
    },
    kimi: {
      token: {
        label: t('kimi.accessToken'),
        placeholder: t('kimi.accessTokenPlaceholder'),
        helpText: t('kimi.accessTokenHelp'),
      },
    },
    minimax: {
      token: {
        label: t('minimax.token'),
        placeholder: t('minimax.tokenPlaceholder'),
        helpText: t('minimax.tokenHelp'),
      },
      realUserID: {
        label: t('minimax.realUserID'),
        placeholder: t('minimax.realUserIDPlaceholder'),
        helpText: t('minimax.realUserIDHelp'),
      },
    },
    qwen: {
      ticket: {
        label: t('qwen.ssoTicket'),
        placeholder: t('qwen.ssoTicketPlaceholder'),
        helpText: t('qwen.ssoTicketHelp'),
      },
    },
    'qwen-ai': {
      token: {
        label: t('qwen-ai.token'),
        placeholder: t('qwen-ai.tokenPlaceholder'),
        helpText: t('qwen-ai.tokenHelp'),
      },
      cookies: {
        label: t('qwen-ai.cookies'),
        placeholder: t('qwen-ai.cookiesPlaceholder'),
        helpText: t('qwen-ai.cookiesHelp'),
      },
    },
    zai: {
      token: {
        label: t('zai.token'),
        placeholder: t('zai.tokenPlaceholder'),
        helpText: t('zai.tokenHelp'),
      },
    },
    mimo: {
      service_token: {
        label: t('mimo.serviceToken'),
        placeholder: t('mimo.serviceTokenPlaceholder'),
        helpText: t('mimo.serviceTokenHelp'),
      },
      user_id: {
        label: t('mimo.userId'),
        placeholder: t('mimo.userIdPlaceholder'),
        helpText: t('mimo.userIdHelp'),
      },
      ph_token: {
        label: t('mimo.phToken'),
        placeholder: t('mimo.phTokenPlaceholder'),
        helpText: t('mimo.phTokenHelp'),
      },
    },
    perplexity: {
      sessionToken: {
        label: t('perplexity.sessionToken'),
        placeholder: t('perplexity.sessionTokenPlaceholder'),
        helpText: t('perplexity.sessionTokenHelp'),
      },
    },
  }

  if (providerId && translations[providerId]?.[field.name]) {
    return translations[providerId][field.name]
  }

  if (providerId) {
    const label = t(`${providerId}.${field.name}`, { defaultValue: field.label })
    const placeholder = t(`${providerId}.${field.name}Placeholder`, { defaultValue: field.placeholder || '' })
    const helpText = t(`${providerId}.${field.name}Help`, { defaultValue: field.helpText || '' })
    return { label, placeholder, helpText }
  }

  return {
    label: field.label,
    placeholder: field.placeholder || '',
    helpText: field.helpText || '',
  }
}
