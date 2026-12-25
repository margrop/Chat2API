import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AppConfig } from '@/types/electron'
import i18n from '@/i18n'

export type Theme = 'light' | 'dark' | 'system'
export type Language = 'zh-CN' | 'en-US'
export type CloseBehavior = 'minimize' | 'close' | 'ask'
export type LogLevel = 'debug' | 'info' | 'warn' | 'error'
export type OAuthProxyMode = 'system' | 'none'

interface SettingsState {
  theme: Theme
  setTheme: (theme: Theme) => void
  sidebarCollapsed: boolean
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  proxyEnabled: boolean
  setProxyEnabled: (enabled: boolean) => void
  oauthProxyMode: OAuthProxyMode
  setOauthProxyMode: (mode: OAuthProxyMode) => void
  language: Language
  setLanguage: (language: Language) => void
  autoStart: boolean
  setAutoStart: (enabled: boolean) => void
  autoStartProxy: boolean
  setAutoStartProxy: (enabled: boolean) => void
  minimizeToTray: boolean
  setMinimizeToTray: (enabled: boolean) => void
  closeBehavior: CloseBehavior
  setCloseBehavior: (behavior: CloseBehavior) => void
  enableNotifications: boolean
  setEnableNotifications: (enabled: boolean) => void
  logLevel: LogLevel
  setLogLevel: (level: LogLevel) => void
  logRetentionDays: number
  setLogRetentionDays: (days: number) => void
  maxLogs: number
  setMaxLogs: (count: number) => void
  credentialEncryption: boolean
  setCredentialEncryption: (enabled: boolean) => void
  logDesensitization: boolean
  setLogDesensitization: (enabled: boolean) => void
  config: AppConfig | null
  setConfig: (config: AppConfig) => void
  updateConfig: (updates: Partial<AppConfig>) => Promise<void>
  fetchConfig: () => Promise<void>
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),
      sidebarCollapsed: false,
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      proxyEnabled: false,
      setProxyEnabled: (enabled) => set({ proxyEnabled: enabled }),
      oauthProxyMode: 'system',
      setOauthProxyMode: async (mode) => {
        set({ oauthProxyMode: mode })
        try {
          await window.electronAPI.config.update({ oauthProxyMode: mode })
        } catch (error) {
          console.error('Failed to update oauthProxyMode:', error)
        }
      },
      language: (i18n.language && i18n.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US') as Language,
      setLanguage: async (language) => {
        set({ language })
        await i18n.changeLanguage(language)
        try {
          await window.electronAPI.config.update({ language: language })
        } catch (error) {
          console.error('Failed to update language:', error)
        }
      },
      autoStart: false,
      setAutoStart: async (enabled) => {
        set({ autoStart: enabled })
        try {
          await window.electronAPI.config.update({ autoStart: enabled })
        } catch (error) {
          console.error('Failed to update autoStart:', error)
        }
      },
      autoStartProxy: false,
      setAutoStartProxy: async (enabled) => {
        set({ autoStartProxy: enabled })
        try {
          await window.electronAPI.config.update({ autoStartProxy: enabled })
        } catch (error) {
          console.error('Failed to update autoStartProxy:', error)
        }
      },
      minimizeToTray: true,
      setMinimizeToTray: async (enabled) => {
        set({ minimizeToTray: enabled })
        try {
          await window.electronAPI.config.update({ minimizeToTray: enabled })
        } catch (error) {
          console.error('Failed to update minimizeToTray:', error)
        }
      },
      closeBehavior: 'minimize',
      setCloseBehavior: async (behavior) => {
        set({ closeBehavior: behavior })
        try {
          await window.electronAPI.config.update({ closeBehavior: behavior })
        } catch (error) {
          console.error('Failed to update closeBehavior:', error)
        }
      },
      enableNotifications: true,
      setEnableNotifications: async (enabled) => {
        set({ enableNotifications: enabled })
        try {
          await window.electronAPI.config.update({ enableNotifications: enabled })
        } catch (error) {
          console.error('Failed to update enableNotifications:', error)
        }
      },
      logLevel: 'info',
      setLogLevel: async (level) => {
        set({ logLevel: level })
        try {
          await window.electronAPI.config.update({ logLevel: level })
        } catch (error) {
          console.error('Failed to update logLevel:', error)
        }
      },
      logRetentionDays: 30,
      setLogRetentionDays: async (days) => {
        set({ logRetentionDays: days })
        try {
          await window.electronAPI.config.update({ logRetentionDays: days })
        } catch (error) {
          console.error('Failed to update logRetentionDays:', error)
        }
      },
      maxLogs: 10000,
      setMaxLogs: async (count) => {
        set({ maxLogs: count })
        try {
          await window.electronAPI.config.update({ maxLogs: count })
        } catch (error) {
          console.error('Failed to update maxLogs:', error)
        }
      },
      credentialEncryption: true,
      setCredentialEncryption: () => set({ credentialEncryption: true }),
      logDesensitization: true,
      setLogDesensitization: async (enabled) => {
        set({ logDesensitization: enabled })
        const currentReqLog = get().config?.requestLogConfig ?? {
          enabled: true,
          maxEntries: 200,
          includeBodies: false,
          maxBodyChars: 8000,
          redactSensitiveData: true,
        }
        try {
          await get().updateConfig({
            requestLogConfig: {
              ...currentReqLog,
              redactSensitiveData: enabled,
            },
          })
        } catch (error) {
          console.error('Failed to update logDesensitization:', error)
        }
      },
      config: null,
      setConfig: (config) => set({ config }),
      updateConfig: async (updates) => {
        const currentConfig = get().config
        if (!currentConfig) return
        
        const newConfig = {
          ...currentConfig,
          ...updates,
          requestLogConfig: updates.requestLogConfig
            ? {
                ...currentConfig.requestLogConfig,
                ...updates.requestLogConfig,
              }
            : currentConfig.requestLogConfig,
        }
        set({ config: newConfig })
        
        try {
          await window.electronAPI.config.update(updates)
        } catch (error) {
          console.error('Failed to update config:', error)
          set({ config: currentConfig })
        }
      },
      fetchConfig: async () => {
        try {
          const config = await window.electronAPI.config.get()
          set({
            config,
            autoStart: config.autoStart,
            autoStartProxy: config.autoStartProxy,
            minimizeToTray: config.minimizeToTray ?? true,
            closeBehavior: config.closeBehavior || 'minimize',
            enableNotifications: config.enableNotifications ?? true,
            logLevel: config.logLevel || 'info',
            logRetentionDays: config.logRetentionDays ?? 30,
            maxLogs: config.maxLogs ?? 10000,
            credentialEncryption: true,
            logDesensitization: config.requestLogConfig?.redactSensitiveData ?? true,
            oauthProxyMode: config.oauthProxyMode || 'system',
            language: config.language || get().language,
          })
        } catch (error) {
          console.error('Failed to fetch config:', error)
        }
      },
    }),
    {
      name: 'quota2api-settings',
      onRehydrateStorage: () => (state) => {
        try {
          const persistedRaw = window.localStorage.getItem('quota2api-settings')
          if (persistedRaw && state?.language) {
            void i18n.changeLanguage(state.language)
          }
        } catch {
          if (state?.language) {
            void i18n.changeLanguage(state.language)
          }
        }
      },
    }
  )
)
