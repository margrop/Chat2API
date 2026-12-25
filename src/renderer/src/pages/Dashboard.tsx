import { useEffect, useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Activity, CheckCircle, Clock, Users, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  StatsCard,
  ProviderStatusCard,
  RequestChart,
  QuickActions,
  RecentActivity,
  OnboardingCard,
} from '@/components/dashboard'
import { useDashboardStore } from '@/stores/dashboardStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { cn } from '@/lib/utils'

export function Dashboard() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const {
    proxyStatus,
    stats,
    providers,
    activities,
    chartData,
    isLoading,
    error,
    lastUpdated,
    refreshData,
  } = useDashboardStore()
  const { proxyEnabled, setProxyEnabled } = useSettingsStore()
  const hasLoadedRef = useRef(false)
  const [isTogglingProxy, setIsTogglingProxy] = useState(false)
  const [proxyActionError, setProxyActionError] = useState<string | null>(null)

  useEffect(() => {
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true
      refreshData()
    }
  }, [])

  useEffect(() => {
    const interval = setInterval(() => {
      useDashboardStore.getState().refreshData()
    }, 60000)
    
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    if (proxyStatus) {
      setProxyEnabled(proxyStatus.isRunning)
    }
  }, [proxyStatus, setProxyEnabled])

  useEffect(() => {
    if (!window.electronAPI?.proxy?.onStatusChanged) return
    
    const unsubscribe = window.electronAPI.proxy.onStatusChanged((status) => {
      useDashboardStore.getState().setProxyStatus(status)
      setProxyEnabled(status.isRunning)
    })
    
    return unsubscribe
  }, [setProxyEnabled])

  const handleToggleProxy = useCallback(async () => {
    if (!window.electronAPI?.proxy || isTogglingProxy) return

    setIsTogglingProxy(true)
    setProxyActionError(null)
    try {
      if (proxyStatus?.isRunning) {
        const stopped = await window.electronAPI.proxy.stop()
        if (stopped) {
          setProxyEnabled(false)
        } else {
          setProxyActionError(t('dashboard.proxyStopFailed'))
        }
      } else {
        const started = await window.electronAPI.proxy.start()
        if (started) {
          setProxyEnabled(true)
        } else {
          setProxyEnabled(false)
          setProxyActionError(t('dashboard.proxyStartFailed'))
        }
      }
      await refreshData()
    } catch (err) {
      console.error('Failed to toggle proxy:', err)
      setProxyActionError(
        proxyStatus?.isRunning
          ? t('dashboard.proxyStopFailed')
          : t('dashboard.proxyStartFailed')
      )
    } finally {
      setIsTogglingProxy(false)
    }
  }, [proxyStatus, isTogglingProxy, setProxyEnabled, refreshData, t])

  const handleAddAccount = useCallback(() => {
    navigate('/providers')
  }, [navigate])

  const handleAutoCheckin = useCallback(() => {
    navigate('/settings?tab=checkin')
  }, [navigate])

  const handleToolCalling = useCallback(() => {
    navigate('/models?tab=prompts')
  }, [navigate])

  const handleViewLogs = useCallback(() => {
    navigate('/logs')
  }, [navigate])

  const handleActivityClick = useCallback((item: { id: string; type: string; title: string }) => {
    navigate('/logs?tab=request&highlight=' + item.id)
  }, [navigate])

  const isElectron = !!window.electronAPI

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('dashboard.title')}</h1>
          <p className="text-muted-foreground">
            {t('dashboard.description')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {lastUpdated && (
            <span className="text-xs text-muted-foreground">
              {t('dashboard.lastUpdated')}: {new Date(lastUpdated).toLocaleTimeString(i18n.language)}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => refreshData({ checkProviderStatus: true })}
            disabled={isLoading}
          >
            <RefreshCw className={cn('h-4 w-4 mr-2', isLoading && 'animate-spin')} />
            {t('dashboard.refresh')}
          </Button>
        </div>
      </div>

      {!isElectron && (
        <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4 text-sm text-yellow-800 dark:border-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-400">
          <p className="font-medium">{t('dashboard.browserMode')}</p>
          <p>{t('dashboard.browserModeDesc')}</p>
        </div>
      )}

      {(proxyActionError || error) && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-600 dark:border-red-800 dark:bg-red-950 dark:text-red-400">
          {proxyActionError || error}
        </div>
      )}

      {stats.activeAccounts === 0 && (
        <OnboardingCard
          activeAccounts={stats.activeAccounts}
          proxyRunning={proxyStatus?.isRunning ?? proxyEnabled}
          proxyHost={proxyStatus?.host}
          proxyPort={proxyStatus?.port}
          onAddAccount={handleAddAccount}
          onToggleProxy={handleToggleProxy}
        />
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title={t('dashboard.totalRequests')}
          value={stats.totalRequests.toLocaleString()}
          icon={Activity}
          trend={{
            value: stats.requestsTrend,
            label: t('dashboard.vsYesterday'),
          }}
        />
        <StatsCard
          title={t('dashboard.successRate')}
          value={`${stats.successRate}%`}
          icon={CheckCircle}
          trend={{
            value: stats.successRateTrend,
            label: t('dashboard.vsYesterday'),
          }}
        />
        <StatsCard
          title={t('dashboard.avgResponseTime')}
          value={`${stats.avgLatency}ms`}
          icon={Clock}
          trend={{
            value: stats.latencyTrend,
            label: t('dashboard.vsYesterday'),
          }}
        />
        <StatsCard
          title={t('dashboard.activeAccountCount')}
          value={stats.activeAccounts}
          icon={Users}
          trend={{
            value: stats.accountsTrend,
            label: t('dashboard.vsYesterday'),
          }}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RequestChart data={chartData} />
        </div>
        <div>
          <QuickActions
            proxyRunning={proxyStatus?.isRunning ?? proxyEnabled}
            onToggleProxy={handleToggleProxy}
            onAddAccount={handleAddAccount}
            onAutoCheckin={handleAutoCheckin}
            onToolCalling={handleToolCalling}
            onViewLogs={handleViewLogs}
            isLoading={isLoading || isTogglingProxy}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 items-stretch">
        <ProviderStatusCard providers={providers} />
        <RecentActivity
          activities={activities}
          onItemClick={handleActivityClick}
        />
      </div>
    </div>
  )
}
