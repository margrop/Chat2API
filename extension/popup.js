const PROVIDERS = [
  { id: 'kimi', name: 'Kimi', domains: ['kimi.com'] },
  { id: 'deepseek', name: 'DeepSeek', domains: ['deepseek.com'] },
  { id: 'glm', name: 'GLM (智谱清言)', domains: ['chatglm.cn'] },
  { id: 'qwen', name: 'Qwen (通义千问)', domains: ['qianwen.com', 'tongyi.aliyun.com', 'aliyun.com'] },
  { id: 'minimax', name: 'MiniMax', domains: ['minimaxi.com'] },
  { id: 'zai', name: 'Z.ai', domains: ['z.ai'] },
  { id: 'mimo', name: 'Mimo AI Studio', domains: ['xiaomimimo.com', 'xiaomi.com'] },
  { id: 'qwen-ai', name: 'Qwen AI', domains: ['qwen.ai'] },
  { id: 'perplexity', name: 'Perplexity', domains: ['perplexity.ai'] },
  { id: 'modelscope', name: 'ModelScope', domains: ['modelscope.cn'] },
  { id: 'longcat', name: 'LongCat', domains: ['longcat.chat'] },
  { id: 'quwork', name: 'QuWork', domains: ['quwork.cn'] },
  { id: 'workbuddy', name: 'WorkBuddy', domains: ['codebuddy.cn', 'workbuddy.cn'] },
  { id: 'trae', name: 'Trae CN', domains: ['trae.cn'] },
  { id: 'qoder', name: 'Qoder', domains: ['qoder.cn', 'qoder.com'] },
  { id: 'doubao', name: 'Doubao (豆包)', domains: ['doubao.com'] },
]

const isZh = (navigator.language || '').toLowerCase().startsWith('zh')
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
      detectedHint: (host) => `已识别站点：${host}（自动读取 HttpOnly Cookie 与 localStorage）`,
      invalidUrl: '请输入有效的 http:// 或 https:// 回调地址或 Quota2API 服务地址',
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
      detectedHint: (host) => `Detected: ${host} (reads HttpOnly cookies & localStorage)`,
      invalidUrl: 'Please enter a valid http:// or https:// Callback URL or Quota2API Server URL',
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
  return { endpointUrl, sessionId, queryToken, origin: parsed.origin }
}

async function collectProviderCookies(provider) {
  const cookieMap = {}
  for (const domain of provider.domains) {
    try {
      const list = await chrome.cookies.getAll({ domain })
      for (const c of list) {
        if (c.name && c.value !== undefined) {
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

async function collectLocalStorage(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const out = {}
        try {
          for (let i = 0; i < window.localStorage.length; i++) {
            const key = window.localStorage.key(i)
            if (key) {
              const val = window.localStorage.getItem(key)
              if (val !== null) out[key] = val
            }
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

async function init() {
  document.getElementById('subtitle').textContent = I18N.subtitle
  document.getElementById('labelCurrentTab').textContent = I18N.currentTab
  document.getElementById('labelTarget').textContent = I18N.targetLabel
  document.getElementById('labelToken').textContent = I18N.tokenLabel
  document.getElementById('labelAutoSave').textContent = I18N.autoSave
  const syncBtn = document.getElementById('syncBtn')
  syncBtn.textContent = I18N.syncBtn

  const saved = await chrome.storage.local.get(['callbackOrServer', 'authToken', 'autoSave'])
  const targetInput = document.getElementById('callbackOrServer')
  const tokenInput = document.getElementById('authToken')
  const autoSaveInput = document.getElementById('autoSave')

  if (saved.callbackOrServer) targetInput.value = saved.callbackOrServer
  if (saved.authToken) tokenInput.value = saved.authToken
  if (typeof saved.autoSave === 'boolean') autoSaveInput.checked = saved.autoSave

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
      const { endpointUrl, sessionId, queryToken, origin } = resolveCallbackEndpoint(rawTarget)

      // Persist base server URL (avoid saving expired one-time session query params)
      await chrome.storage.local.set({
        callbackOrServer: sessionId ? origin : rawTarget,
        authToken,
        autoSave,
      })

      const [{ cookies, rawCookieHeader }, localStorageData] = await Promise.all([
        collectProviderCookies(detectedProvider),
        collectLocalStorage(activeTab.id),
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
          token: effectiveToken,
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

document.addEventListener('DOMContentLoaded', init)
