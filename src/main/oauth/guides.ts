export interface TokenExtractionGuide {
  loginUrl: string
  steps: string[]
  stepsZh?: string[]
  tokenKey: string
  tokenLabel: string
  storageType: 'localStorage' | 'cookie' | 'other'
  placeholder?: string
  placeholderZh?: string
  helpUrl?: string
}

export const TOKEN_EXTRACTION_GUIDES: Record<string, TokenExtractionGuide> = {
  deepseek: {
    loginUrl: 'https://chat.deepseek.com',
    steps: [
      '1. Click the button below to open DeepSeek website',
      '2. Log in to your account',
      '3. Press F12 to open Developer Tools',
      '4. Switch to the Application tab',
      '5. Find Local Storage → chat.deepseek.com on the left',
      '6. Find the userToken field and copy its value',
    ],
    stepsZh: [
      '1. 点击下方按钮打开 DeepSeek 官网',
      '2. 登录您的账号',
      '3. 按 F12 打开开发者工具',
      '4. 切换到 Application（应用）标签页',
      '5. 在左侧找到 Local Storage → chat.deepseek.com',
      '6. 找到 userToken 字段并复制其值',
    ],
    tokenKey: 'userToken',
    tokenLabel: 'Token',
    storageType: 'localStorage',
    placeholder: 'Paste the userToken obtained from DeepSeek',
    placeholderZh: '粘贴从 DeepSeek 获取的 userToken',
  },
  qwen: {
    loginUrl: 'https://www.qianwen.com',
    steps: [
      '1. Click the button below to open Qwen website',
      '2. Log in to your account',
      '3. Press F12 to open Developer Tools',
      '4. Switch to the Application tab',
      '5. Find Cookies → www.qianwen.com on the left',
      '6. Find tongyi_sso_ticket and copy its value',
    ],
    stepsZh: [
      '1. 点击下方按钮打开通义千问官网',
      '2. 登录您的账号',
      '3. 按 F12 打开开发者工具',
      '4. 切换到 Application（应用）标签页',
      '5. 在左侧找到 Cookies → www.qianwen.com',
      '6. 找到 tongyi_sso_ticket 并复制其值',
    ],
    tokenKey: 'tongyi_sso_ticket',
    tokenLabel: 'Ticket',
    storageType: 'cookie',
    placeholder: 'Paste the tongyi_sso_ticket obtained from Qwen',
    placeholderZh: '粘贴从通义千问获取的 tongyi_sso_ticket',
  },
  glm: {
    loginUrl: 'https://chatglm.cn',
    steps: [
      '1. Click the button below to open GLM (ChatGLM) website',
      '2. Log in to your account',
      '3. Press F12 to open Developer Tools',
      '4. Switch to the Application tab',
      '5. Find Cookies → chatglm.cn on the left',
      '6. Find chatglm_refresh_token and copy its value as refresh_token',
    ],
    stepsZh: [
      '1. 点击下方按钮打开智谱清言官网',
      '2. 登录您的账号',
      '3. 按 F12 打开开发者工具',
      '4. 切换到 Application（应用）标签页',
      '5. 在左侧找到 Cookies → chatglm.cn',
      '6. 找到 chatglm_refresh_token 并复制其值填入 refresh_token',
    ],
    tokenKey: 'chatglm_refresh_token',
    tokenLabel: 'Refresh Token',
    storageType: 'cookie',
    placeholder: 'Paste chatglm_refresh_token obtained from ChatGLM',
    placeholderZh: '粘贴从智谱清言获取的 chatglm_refresh_token',
  },
  kimi: {
    loginUrl: 'https://www.kimi.com',
    steps: [
      '1. Click the button below to open Kimi website',
      '2. Log in to your account',
      '3. Press F12 to open Developer Tools',
      '4. Switch to Application → Cookies → www.kimi.com (or Network → Authorization header)',
      '5. Copy the kimi-auth cookie value (or Bearer JWT token)',
    ],
    stepsZh: [
      '1. 点击下方按钮打开 Kimi 官网',
      '2. 登录您的账号',
      '3. 按 F12 打开开发者工具',
      '4. 切换到 Application → Cookies → www.kimi.com（或在 Network 查看 Authorization 请求头）',
      '5. 复制 kimi-auth Cookie 值（或 Bearer 后的 JWT Token）',
    ],
    tokenKey: 'kimi-auth',
    tokenLabel: 'Token',
    storageType: 'cookie',
    placeholder: 'Paste the kimi-auth JWT token obtained from Kimi',
    placeholderZh: '粘贴从 Kimi 获取的 kimi-auth JWT Token',
  },
  minimax: {
    loginUrl: 'https://agent.minimaxi.com',
    steps: [
      '1. Click the button below to open MiniMax website',
      '2. Log in to your account',
      '3. Press F12 to open Developer Tools',
      '4. Switch to the Application tab',
      '5. Find Local Storage → agent.minimaxi.com on the left',
      '6. Copy _token (and optionally realUserID from user_detail_agent)',
    ],
    stepsZh: [
      '1. 点击下方按钮打开 MiniMax 官网',
      '2. 登录您的账号',
      '3. 按 F12 打开开发者工具',
      '4. 切换到 Application（应用）标签页',
      '5. 在左侧找到 Local Storage → agent.minimaxi.com',
      '6. 复制 _token（以及可选的 user_detail_agent 中的 realUserID）',
    ],
    tokenKey: '_token',
    tokenLabel: 'Token',
    storageType: 'localStorage',
    placeholder: 'Paste _token obtained from MiniMax',
    placeholderZh: '粘贴从 MiniMax 获取的 _token',
  },
  zai: {
    loginUrl: 'https://chat.z.ai',
    steps: [
      '1. Click the button below to open Z.ai website',
      '2. Log in to your account',
      '3. Press F12 → Application → Local Storage → chat.z.ai',
      '4. Find the token field and copy its JWT value',
    ],
    stepsZh: [
      '1. 点击下方按钮打开 Z.ai 官网',
      '2. 登录您的账号',
      '3. 按 F12 → Application → Local Storage → chat.z.ai',
      '4. 找到 token 字段并复制其 JWT 值',
    ],
    tokenKey: 'token',
    tokenLabel: 'Token',
    storageType: 'localStorage',
    placeholder: 'Paste the JWT token obtained from Z.ai',
    placeholderZh: '粘贴从 Z.ai 获取的 JWT Token',
  },
  mimo: {
    loginUrl: 'https://aistudio.xiaomimimo.com',
    steps: [
      '1. Click the button below to open Mimo AI Studio website',
      '2. Log in to your Xiaomi account',
      '3. Press F12 → Application → Cookies → aistudio.xiaomimimo.com',
      '4. Copy serviceToken (required), userId, and xiaomichatbot_ph',
    ],
    stepsZh: [
      '1. 点击下方按钮打开 Mimo AI Studio 官网',
      '2. 登录您的小米账号',
      '3. 按 F12 → Application → Cookies → aistudio.xiaomimimo.com',
      '4. 复制 serviceToken（必填）、userId 和 xiaomichatbot_ph',
    ],
    tokenKey: 'serviceToken',
    tokenLabel: 'Service Token',
    storageType: 'cookie',
    placeholder: 'Paste serviceToken obtained from Mimo AI Studio',
    placeholderZh: '粘贴从 Mimo AI Studio 获取的 serviceToken',
  },
  'qwen-ai': {
    loginUrl: 'https://chat.qwen.ai',
    steps: [
      '1. Click the button below to open Qwen AI website',
      '2. Log in to your account',
      '3. Press F12 → Application → Local Storage → chat.qwen.ai',
      '4. Copy the token field value',
    ],
    stepsZh: [
      '1. 点击下方按钮打开 Qwen AI 国际版官网',
      '2. 登录您的账号',
      '3. 按 F12 → Application → Local Storage → chat.qwen.ai',
      '4. 复制 token 字段的值',
    ],
    tokenKey: 'token',
    tokenLabel: 'Token',
    storageType: 'localStorage',
    placeholder: 'Paste the token obtained from Qwen AI',
    placeholderZh: '粘贴从 Qwen AI 获取的 token',
  },
  perplexity: {
    loginUrl: 'https://www.perplexity.ai',
    steps: [
      '1. Click the button below to open Perplexity website',
      '2. Log in to your account',
      '3. Press F12 → Application → Cookies → www.perplexity.ai',
      '4. Copy __Secure-next-auth.session-token (or next-auth.session-token)',
    ],
    stepsZh: [
      '1. 点击下方按钮打开 Perplexity 官网',
      '2. 登录您的账号',
      '3. 按 F12 → Application → Cookies → www.perplexity.ai',
      '4. 复制 __Secure-next-auth.session-token（或 next-auth.session-token）',
    ],
    tokenKey: '__Secure-next-auth.session-token',
    tokenLabel: 'Session Token',
    storageType: 'cookie',
    placeholder: 'Paste the session token obtained from Perplexity',
    placeholderZh: '粘贴从 Perplexity 获取的 Session Token',
  },
  modelscope: {
    loginUrl: 'https://modelscope.cn',
    steps: [
      '1. Open ModelScope website and log in',
      '2. Obtain your API Token from Account Settings → Access Tokens (or copy Cookie m_session_id for check-in)',
    ],
    stepsZh: [
      '1. 打开魔搭社区（ModelScope）官网并登录',
      '2. 在个人中心 → 访问令牌获取 API Token（或复制 Cookie 中的 m_session_id 用于签到）',
    ],
    tokenKey: 'm_session_id',
    tokenLabel: 'Token / Cookie',
    storageType: 'cookie',
    placeholder: 'Paste ModelScope API Token or Cookie',
    placeholderZh: '粘贴 ModelScope API Token 或 Cookie',
  },
  longcat: {
    loginUrl: 'https://longcat.chat',
    steps: [
      '1. Open LongCat website and log in',
      '2. Obtain your API Key from developer settings (or copy the token cookie via F12)',
    ],
    stepsZh: [
      '1. 打开 LongCat 官网并登录',
      '2. 在开发者设置中获取 API Key（或按 F12 复制 token Cookie）',
    ],
    tokenKey: 'token',
    tokenLabel: 'API Key / Token',
    storageType: 'cookie',
    placeholder: 'Paste LongCat API Key or Token',
    placeholderZh: '粘贴 LongCat API Key 或 Token',
  },
  quwork: {
    loginUrl: 'https://www.quwork.cn',
    steps: [
      '1. Open QuWork website and log in',
      '2. Press F12 → Application → Local Storage → www.quwork.cn',
      '3. Copy the token field value',
    ],
    stepsZh: [
      '1. 打开 QuWork 官网并登录',
      '2. 按 F12 → Application → Local Storage → www.quwork.cn',
      '3. 复制 token 字段的值',
    ],
    tokenKey: 'token',
    tokenLabel: 'Token',
    storageType: 'localStorage',
    placeholder: 'Paste QuWork token',
    placeholderZh: '粘贴 QuWork Token',
  },
  workbuddy: {
    loginUrl: 'https://www.codebuddy.cn',
    steps: [
      '1. Open WorkBuddy / CodeBuddy website and log in',
      '2. Press F12 → Application → Local Storage',
      '3. Copy the accessToken field value',
    ],
    stepsZh: [
      '1. 打开 WorkBuddy / CodeBuddy 官网并登录',
      '2. 按 F12 → Application → Local Storage',
      '3. 复制 accessToken 字段的值',
    ],
    tokenKey: 'accessToken',
    tokenLabel: 'Access Token',
    storageType: 'localStorage',
    placeholder: 'Paste WorkBuddy accessToken',
    placeholderZh: '粘贴 WorkBuddy accessToken',
  },
  trae: {
    loginUrl: 'https://www.trae.cn',
    steps: [
      '1. Open Trae CN website and log in',
      '2. Press F12 → Application → Local Storage → www.trae.cn',
      '3. Copy the token field value',
    ],
    stepsZh: [
      '1. 打开 Trae 国内版官网并登录',
      '2. 按 F12 → Application → Local Storage → www.trae.cn',
      '3. 复制 token 字段的值',
    ],
    tokenKey: 'token',
    tokenLabel: 'Token',
    storageType: 'localStorage',
    placeholder: 'Paste Trae JWT token',
    placeholderZh: '粘贴 Trae JWT Token',
  },
  qoder: {
    loginUrl: 'https://qoder.com',
    steps: [
      '1. Open Qoder website and log in',
      '2. Create a Personal Access Token (PAT) in Account Settings or copy the token cookie',
    ],
    stepsZh: [
      '1. 打开 Qoder 官网并登录',
      '2. 在账号设置中创建 PAT（个人访问令牌）或复制 token Cookie',
    ],
    tokenKey: 'token',
    tokenLabel: 'PAT / Token',
    storageType: 'cookie',
    placeholder: 'Paste Qoder PAT or token',
    placeholderZh: '粘贴 Qoder PAT 或 Token',
  },
  doubao: {
    loginUrl: 'https://www.doubao.com',
    steps: [
      '1. Open Doubao website and log in',
      '2. Press F12 → Application → Cookies → www.doubao.com',
      '3. Copy the Cookie containing sessionid and passport_csrf_token',
    ],
    stepsZh: [
      '1. 打开豆包官网并登录',
      '2. 按 F12 → Application → Cookies → www.doubao.com',
      '3. 复制包含 sessionid 和 passport_csrf_token 的 Cookie',
    ],
    tokenKey: 'sessionid',
    tokenLabel: 'Cookie',
    storageType: 'cookie',
    placeholder: 'Paste Doubao Cookie containing sessionid',
    placeholderZh: '粘贴包含 sessionid 的豆包 Cookie',
  },
}

export function getGuideByProvider(providerType: string, locale?: string): TokenExtractionGuide | undefined {
  const guide = TOKEN_EXTRACTION_GUIDES[providerType]
  if (!guide) return undefined
  if (locale && locale.toLowerCase().startsWith('zh')) {
    return {
      ...guide,
      steps: guide.stepsZh || guide.steps,
      placeholder: guide.placeholderZh || guide.placeholder,
    }
  }
  return guide
}
