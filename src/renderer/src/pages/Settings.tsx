import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  AppearanceSettings,
  GeneralSettings,
  DataManagement,
  SecuritySettings,
  ManagementApiSettings,
  CheckinSettings,
  HealthCheckSettings,
} from '@/components/settings'
import { useSettingsStore } from '@/stores/settingsStore'
import { Sun, Settings as SettingsIcon, Database, Shield, Key, CalendarCheck, Activity } from 'lucide-react'

const VALID_SETTINGS_TABS = new Set([
  'appearance',
  'general',
  'data',
  'security',
  'managementApi',
  'checkin',
  'healthCheck',
])

export function Settings() {
  const { t } = useTranslation()
  const { fetchConfig, setConfig } = useSettingsStore()
  const [searchParams, setSearchParams] = useSearchParams()

  const requestedTab = searchParams.get('tab') || 'appearance'
  const activeTab = VALID_SETTINGS_TABS.has(requestedTab) ? requestedTab : 'appearance'

  const handleTabChange = (nextTab: string) => {
    if (!VALID_SETTINGS_TABS.has(nextTab)) return
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('tab', nextTab)
    setSearchParams(nextParams, { replace: true })
  }

  useEffect(() => {
    void fetchConfig()

    const unsubscribe = window.electronAPI?.config?.onConfigChanged?.((config) => {
      setConfig(config)
    })

    return () => {
      unsubscribe?.()
    }
  }, [fetchConfig, setConfig])

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{t('settings.title')}</h2>
        <p className="text-muted-foreground">{t('settings.description')}</p>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-7 h-auto gap-1">
          <TabsTrigger value="appearance" title={t('settings.appearance')} aria-label={t('settings.appearance')} className="flex items-center gap-2 py-2 shrink-0">
            <Sun className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.appearance')}</span>
          </TabsTrigger>
          <TabsTrigger value="general" title={t('settings.generalSettings')} aria-label={t('settings.generalSettings')} className="flex items-center gap-2 py-2 shrink-0">
            <SettingsIcon className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.generalSettings')}</span>
          </TabsTrigger>
          <TabsTrigger value="data" title={t('settings.data')} aria-label={t('settings.data')} className="flex items-center gap-2 py-2 shrink-0">
            <Database className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.data')}</span>
          </TabsTrigger>
          <TabsTrigger value="security" title={t('settings.security')} aria-label={t('settings.security')} className="flex items-center gap-2 py-2 shrink-0">
            <Shield className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.security')}</span>
          </TabsTrigger>
          <TabsTrigger value="managementApi" title={t('settings.managementApi.title')} aria-label={t('settings.managementApi.title')} className="flex items-center gap-2 py-2 shrink-0">
            <Key className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.managementApi.title')}</span>
          </TabsTrigger>
          <TabsTrigger value="checkin" title={t('settings.checkin.tab')} aria-label={t('settings.checkin.tab')} className="flex items-center gap-2 py-2 shrink-0">
            <CalendarCheck className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.checkin.tab')}</span>
          </TabsTrigger>
          <TabsTrigger value="healthCheck" title={t('settings.healthCheck.tab')} aria-label={t('settings.healthCheck.tab')} className="flex items-center gap-2 py-2 shrink-0">
            <Activity className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.healthCheck.tab')}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="appearance" className="mt-6">
          <AppearanceSettings />
        </TabsContent>

        <TabsContent value="general" className="mt-6">
          <GeneralSettings />
        </TabsContent>

        <TabsContent value="data" className="mt-6">
          <DataManagement />
        </TabsContent>

        <TabsContent value="security" className="mt-6">
          <SecuritySettings />
        </TabsContent>

        <TabsContent value="managementApi" className="mt-6">
          <ManagementApiSettings />
        </TabsContent>

        <TabsContent value="checkin" className="mt-6">
          <CheckinSettings />
        </TabsContent>

        <TabsContent value="healthCheck" className="mt-6">
          <HealthCheckSettings />
        </TabsContent>
      </Tabs>
    </div>
  )
}
