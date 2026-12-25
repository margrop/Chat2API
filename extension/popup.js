const PROVIDERS = [
  {
    id: 'kimi',
    name: 'Kimi',
    domains: ['kimi.com'],
    cookieNames: ['kimi-auth'],
    localStorageKeys: ['access_token', 'accessToken'],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    domains: ['deepseek.com'],
    cookieNames: ['userToken'],
    localStorageKeys: ['userToken'],
  },
  {
    id: 'glm',
    name: 'GLM (智谱清言)',
    domains: ['chatglm.cn'],
    cookieNames: ['chatglm_refresh_token'],
    localStorageKeys: ['chatglm_refresh_token'],
  },
  {
    id: 'qwen',
    name: 'Qwen (通义千问)',
    domains: ['qianwen.com', 'tongyi.aliyun.com'],
    cookieNames: ['tongyi_sso_ticket', 'login_aliyunid_ticket'],
    localStorageKeys: [],
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    domains: ['minimaxi.com'],
    cookieNames: ['_token', 'token', 'realUserID'],
    localStorageKeys: ['_token', 'user_detail_agent', 'user_detail'],
  },
  {
    id: 'zai',
    name: 'Z.ai',
    domains: ['z.ai'],
    cookieNames: ['token'],
    localStorageKeys: ['token'],
  },
  {
    id: 'mimo',
    name: 'Mimo AI Studio',
    domains: ['xiaomimimo.com'],
    cookieNames: ['serviceToken', 'userId', 'xiaomichatbot_ph'],
    localStorageKeys: [],
  },
  {
    id: 'qwen-ai',
    name: 'Qwen AI',
    domains: ['qwen.ai'],
    cookieNames: ['token', 'ssxmod_itna', 'ssxmod_itna2', 'tfstk', 'bx_umidtoken', 'cna', 'isg', 'acw_tc', 'csrfToken', 'x-xsrf-token'],
    localStorageKeys: ['token'],
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    domains: ['perplexity.ai'],
    cookieNames: ['__Secure-next-auth.session-token', 'next-auth.session-token'],
    localStorageKeys: [],
  },
  {
    id: 'modelscope',
    name: 'ModelScope',
    domains: ['modelscope.cn'],
    cookieNames: ['m_session_id', 'csrf_session', 'csrf_token', 't', 'cna'],
    localStorageKeys: [],
  },
  {
    id: 'longcat',
    name: 'LongCat',
    domains: ['longcat.chat'],
    cookieNames: ['token'],
    localStorageKeys: [],
  },
  {
    id: 'quwork',
    name: 'QuWork',
    domains: ['quwork.cn'],
    cookieNames: [],
    localStorageKeys: ['token'],
  },
  {
    id: 'workbuddy',
    name: 'WorkBuddy',
    domains: ['codebuddy.cn', 'workbuddy.cn'],
    cookieNames: [],
    localStorageKeys: ['accessToken'],
  },
  {
    id: 'trae',
    name: 'Trae CN',
    domains: ['trae.cn'],
    cookieNames: [],
    localStorageKeys: ['token'],
  },
  {
    id: 'qoder',
    name: 'Qoder',
    domains: ['qoder.cn', 'qoder.com'],
    cookieNames: ['token'],
    localStorageKeys: [],
  },
  {
    id: 'doubao',
    name: 'Doubao (豆包)',
    domains: ['doubao.com'],
    cookieNames: ['sessionid', 'sessionid_ss', 'sid_tt', 'uid_tt', 'passport_csrf_token', 'passport_csrf_token_default', 'ttwid'],
    localStorageKeys: [],
  },
]

const isZh = typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('zh')
const I18N = isZh
  ? {
      subtitle: '一键将已登录的 AI 网页凭据同步到 Quota2API Web',
      currentTab: '当前标签页',
      targetLabel: '回调地址或 Quota2API 服务地址',
      tokenLabel: 'Web 访问密码 / Token（回调地址已含 token 时可留空）',
      autoSave: '直接保存到服务端为新账号',
      syncBtn: '同步凭据到 Quota2API',
      syncing: '正在提取并同步...',
      unsupported: '未识别的站点',
      unsupportedHint: '请先打开并登录受支持的 AI 网站（如 DeepSeek、Kimi、智谱、千问等），再点击扩展。',
      detectedHint: (host) => `已识别站点：${host}（仅读取白名单 Cookie 与 localStorage 字段）`,
      invalidUrl: '请输入有效的 http:// 或 https:// 回调地址或 Quota2API 服务地址',
      insecureHttpWarning: (origin) =>
        `安全警告：目标地址 ${origin} 使用非本机明文 HTTP 协议，Cookie 与访问密码可能在网络中被窃听，强烈建议使用 HTTPS。`,
      confirmInsecureHttp: '我已知晓明文传输风险，确认继续发送到此 HTTP 地址',
      insecureHttpRequired: '请先勾选确认明文 HTTP 风险提示后再同步',
      permissionDenied: (origin) => `未授予访问目标服务 ${origin} 的站点权限，已取消同步。`,
      syncOk: (fields, saved) =>
        saved
          ? `同步成功！已提取字段：${fields.join(', ')}，并已直接保存到服务端。`
          : `同步成功！已提取字段：${fields.join(', ')}，请回到 Quota2API Web 弹窗查看自动填充结果。`,
      syncFail: (msg) => `同步失败：${msg}`,
    }
  : {
      subtitle: 'Sync signed-in AI web credentials to Quota2API Web',
      currentTab: 'Current Tab',
      targetLabel: 'Callback URL or Quota2API Server URL',
      tokenLabel: 'Web Password / Token (optional if in Callback URL)',
      autoSave: 'Directly save as new account on server',
      syncBtn: 'Sync Credentials to Quota2API',
      syncing: 'Extracting & syncing...',
      unsupported: 'Unsupported site',
      unsupportedHint: 'Open and sign in to a supported AI website (DeepSeek, Kimi, GLM, Qwen, etc.) first.',
      detectedHint: (host) => `Detected: ${host} (reads allowlisted cookies & localStorage keys only)`,
      invalidUrl: 'Please enter a valid http:// or https:// Callback URL or Quota2API Server URL',
      insecureHttpWarning: (origin) =>
        `Security warning: ${origin} uses plaintext HTTP on a non-localhost address. Credentials and cookies may be intercepted in transit. Use HTTPS whenever possible.`,
      confirmInsecureHttp: 'I understand the risk and confirm sending credentials over plaintext HTTP',
      insecureHttpRequired: 'Please acknowledge the plaintext HTTP warning before syncing',
      permissionDenied: (origin) => `Host permission for ${origin} was not granted. Sync cancelled.`,
      syncOk: (fields, saved) =>
        saved
          ? `Synced! Extracted: ${fields.join(', ')} and saved to server.`
          : `Synced! Extracted: ${fields.join(', ')}. Return to Quota2API Web dialog to review.`,
      syncFail: (msg) => `Sync failed: ${msg}`,
    }

let activeTab = null
let detectedProvider = null

function matchProvider(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase()
    for (const provider of PROVIDERS) {
      if (provider.domains.some((d) => host === d || host.endsWith('.' + d))) {
        return { provider, host }
      }
    }
  } catch {
    // ignore invalid URL
  }
  return null
}

function isLocalhostHost(hostname) {
  const normalized = String(hostname || '').toLowerCase()
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '[::1]'
  )
}

function isInsecureRemoteHttp(urlStr) {
  try {
    const parsed = new URL(urlStr.trim())
    return parsed.protocol === 'http:' && !isLocalhostHost(parsed.hostname)
  } catch {
    return false
  }
}

function setStatus(type, text) {
  const box = document.getElementById('statusBox')
  box.className = `status ${type}`
  box.textContent = text
}

function resolveCallbackEndpoint(rawInput) {
  const trimmed = rawInput.trim()
  if (!trimmed) throw new Error(I18N.invalidUrl)
  const parsed = new URL(trimmed)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(I18N.invalidUrl)
  }
  const hasCallbackPath = parsed.pathname.includes('/api/web/oauth/callback')
  const endpointUrl = hasCallbackPath
    ? parsed.toString()
    : `${parsed.origin}/api/web/oauth/callback`
  const sessionId = parsed.searchParams.get('session') || undefined
  const queryToken = parsed.searchParams.get('token') || undefined
  const isInsecureHttp = parsed.protocol === 'http:' && !isLocalhostHost(parsed.hostname)
  return { endpointUrl, sessionId, queryToken, origin: parsed.origin, isInsecureHttp }
}

async function ensureOriginPermission(origin) {
  if (!chrome?.permissions?.contains || !chrome?.permissions?.request) {
    return true
  }
  const originPattern = `${origin}/*`
  const alreadyGranted = await chrome.permissions.contains({ origins: [originPattern] })
  if (alreadyGranted) return true
  return chrome.permissions.request({ origins: [originPattern] })
}

async function collectProviderCookies(provider) {
  const allowedNames = new Set(provider.cookieNames || [])
  if (allowedNames.size === 0) {
    return { cookies: {}, rawCookieHeader: '' }
  }
  const cookieMap = {}
  for (const domain of provider.domains) {
    try {
      const list = await chrome.cookies.getAll({ domain })
      for (const c of list) {
        if (c.name && c.value !== undefined && allowedNames.has(c.name)) {
          cookieMap[c.name] = c.value
        }
      }
    } catch {
      // ignore domain errors
    }
  }
  const rawCookieHeader = Object.entries(cookieMap)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ')
  return { cookies: cookieMap, rawCookieHeader }
}

async function collectLocalStorage(tabId, provider) {
  const allowedKeys = Array.isArray(provider?.localStorageKeys) ? provider.localStorageKeys : []
  if (allowedKeys.length === 0) {
    return {}
  }
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      args: [allowedKeys],
      func: (keys) => {
        const out = {}
        try {
          for (const key of keys) {
            if (!key) continue
            const val = window.localStorage.getItem(key)
            if (val !== null) out[key] = val
          }
        } catch {
          // ignore storage access errors
        }
        return out
      },
    })
    return (results && results[0] && results[0].result) || {}
  } catch {
    return {}
  }
}

async function loadSavedAuthToken() {
  if (chrome?.storage?.session) {
    const sessionSaved = await chrome.storage.session.get(['authToken'])
    if (sessionSaved?.authToken) return sessionSaved.authToken
  }
  return ''
}

async function persistAuthToken(authToken) {
  // Never persist Web management password in plaintext chrome.storage.local
  if (chrome?.storage?.local?.remove) {
    await chrome.storage.local.remove(['authToken']).catch(() => {})
  }
  if (chrome?.storage?.session) {
    if (authToken) {
      await chrome.storage.session.set({ authToken }).catch(() => {})
    } else if (chrome.storage.session.remove) {
      await chrome.storage.session.remove(['authToken']).catch(() => {})
    }
  }
}

function updateHttpWarningUI(targetInput, warningBox, warningText, confirmCheckbox) {
  const raw = targetInput.value.trim()
  if (isInsecureRemoteHttp(raw)) {
    try {
      const origin = new URL(raw).origin
      warningText.textContent = I18N.insecureHttpWarning(origin)
    } catch {
      warningText.textContent = I18N.insecureHttpWarning(raw)
    }
    warningBox.classList.remove('hidden')
  } else {
    warningBox.classList.add('hidden')
    confirmCheckbox.checked = false
  }
}

async function init() {
  document.getElementById('subtitle').textContent = I18N.subtitle
  document.getElementById('labelCurrentTab').textContent = I18N.currentTab
  document.getElementById('labelTarget').textContent = I18N.targetLabel
  document.getElementById('labelToken').textContent = I18N.tokenLabel
  document.getElementById('labelAutoSave').textContent = I18N.autoSave
  document.getElementById('labelConfirmInsecureHttp').textContent = I18N.confirmInsecureHttp
  const syncBtn = document.getElementById('syncBtn')
  syncBtn.textContent = I18N.syncBtn

  const saved = await chrome.storage.local.get(['callbackOrServer', 'autoSave'])
  const savedSessionToken = await loadSavedAuthToken()
  // Clean up any legacy plaintext authToken from chrome.storage.local
  if (chrome?.storage?.local?.remove) {
    chrome.storage.local.remove(['authToken']).catch(() => {})
  }

  const targetInput = document.getElementById('callbackOrServer')
  const tokenInput = document.getElementById('authToken')
  const autoSaveInput = document.getElementById('autoSave')
  const warningBox = document.getElementById('httpWarningBox')
  const warningText = document.getElementById('httpWarningText')
  const confirmInsecureHttp = document.getElementById('confirmInsecureHttp')

  if (saved.callbackOrServer) targetInput.value = saved.callbackOrServer
  if (savedSessionToken) tokenInput.value = savedSessionToken
  if (typeof saved.autoSave === 'boolean') autoSaveInput.checked = saved.autoSave

  updateHttpWarningUI(targetInput, warningBox, warningText, confirmInsecureHttp)
  targetInput.addEventListener('input', () => {
    confirmInsecureHttp.checked = false
    updateHttpWarningUI(targetInput, warningBox, warningText, confirmInsecureHttp)
  })

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  activeTab = tab || null

  const badge = document.getElementById('providerBadge')
  const hint = document.getElementById('providerHint')
  const match = activeTab && activeTab.url ? matchProvider(activeTab.url) : null

  if (match) {
    detectedProvider = match.provider
    badge.textContent = match.provider.name
    badge.className = 'badge badge-ok'
    hint.textContent = I18N.detectedHint(match.host)
    syncBtn.disabled = false
  } else {
    badge.textContent = I18N.unsupported
    badge.className = 'badge badge-warn'
    hint.textContent = I18N.unsupportedHint
    syncBtn.disabled = true
  }

  syncBtn.addEventListener('click', async () => {
    if (!detectedProvider || !activeTab) return
    syncBtn.disabled = true
    syncBtn.textContent = I18N.syncing
    setStatus('info', I18N.syncing)

    try {
      const rawTarget = targetInput.value.trim()
      const authToken = tokenInput.value.trim()
      const autoSave = autoSaveInput.checked
      const { endpointUrl, sessionId, queryToken, origin, isInsecureHttp } = resolveCallbackEndpoint(rawTarget)

      if (isInsecureHttp) {
        updateHttpWarningUI(targetInput, warningBox, warningText, confirmInsecureHttp)
        if (!confirmInsecureHttp.checked) {
          throw new Error(I18N.insecureHttpRequired)
        }
      }

      const permissionGranted = await ensureOriginPermission(origin)
      if (!permissionGranted) {
        throw new Error(I18N.permissionDenied(origin))
      }

      // Persist base server URL (avoid saving expired one-time session query params or plaintext password to local storage)
      await chrome.storage.local.set({
        callbackOrServer: sessionId ? origin : rawTarget,
        autoSave,
      })
      await persistAuthToken(authToken)

      const [{ cookies, rawCookieHeader }, localStorageData] = await Promise.all([
        collectProviderCookies(detectedProvider),
        collectLocalStorage(activeTab.id, detectedProvider),
      ])

      const headers = { 'Content-Type': 'application/json' }
      const effectiveToken = queryToken || authToken
      if (effectiveToken) {
        headers['Authorization'] = `Bearer ${effectiveToken}`
      }

      const response = await fetch(endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sessionId,
          providerId: detectedProvider.id,
          providerType: detectedProvider.id,
          url: activeTab.url,
          cookies,
          rawCookieHeader,
          localStorage: localStorageData,
          autoSave,
        }),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${response.status}`)
      }

      setStatus('success', I18N.syncOk(data.detectedFields || Object.keys(data.credentials || {}), Boolean(data.savedAccountId)))
    } catch (error) {
      setStatus('error', I18N.syncFail(error instanceof Error ? error.message : String(error)))
    } finally {
      syncBtn.disabled = false
      syncBtn.textContent = I18N.syncBtn
    }
  })
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', init)
}
