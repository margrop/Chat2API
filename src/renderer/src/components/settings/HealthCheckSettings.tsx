import { useEffect, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import { useSettingsStore } from '@/stores/settingsStore'
import {
  Activity,
  Bell,
  CheckCircle2,
  Copy,
  RefreshCw,
  Send,
  AlertTriangle,
} from 'lucide-react'
import type {
  AccountHealthCheckConfig,
  AccountHealthReport,
} from '@/types/electron'

const DEFAULT_HEALTH_CONFIG: AccountHealthCheckConfig = {
  enabled: true,
  intervalMinutes: 30,
  webhookEnabled: false,
  webhookUrl: '',
  webhookSecret: '',
  webhookCooldownMinutes: 30,
}

export function HealthCheckSettings() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { config: appConfig } = useSettingsStore()

  const [healthConfig, setHealthConfig] = useState<AccountHealthCheckConfig>(DEFAULT_HEALTH_CONFIG)
  const [report, setReport] = useState<AccountHealthReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [checkingNow, setCheckingNow] = useState(false)
  const [testingWebhook, setTestingWebhook] = useState(false)

  const loadData = useCallback(async () => {
    try {
      const [cfg, rep] = await Promise.all([
        window.electronAPI?.healthCheck?.getConfig?.(),
        window.electronAPI?.healthCheck?.getReport?.(),
      ])
      if (cfg) setHealthConfig(cfg)
      if (rep) setReport(rep)
    } catch (error) {
      console.error('Failed to load health check settings:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleSave = async (overrides?: Partial<AccountHealthCheckConfig>) => {
    const nextConfig = { ...healthConfig, ...(overrides || {}) }
    setHealthConfig(nextConfig)
    setSaving(true)
    try {
      const saved = await window.electronAPI.healthCheck.updateConfig(nextConfig)
      setHealthConfig(saved)
      toast({
        title: t('common.success'),
        description: t('settings.healthCheck.saved'),
      })
    } catch (error) {
      toast({
        title: t('common.error'),
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleRunNow = async () => {
    setCheckingNow(true)
    try {
      const nextReport = await window.electronAPI.healthCheck.runNow()
      setReport(nextReport)
      toast({
        title: nextReport.healthy
          ? t('settings.healthCheck.allHealthyTitle')
          : t('settings.healthCheck.issuesFoundTitle'),
        description: t('settings.healthCheck.checkSummary', {
          healthy: nextReport.summary.healthyAccounts,
          unhealthy: nextReport.summary.unhealthyAccounts,
        }),
        variant: nextReport.healthy ? 'default' : 'destructive',
      })
    } catch (error) {
      toast({
        title: t('common.error'),
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      })
    } finally {
      setCheckingNow(false)
    }
  }

  const handleTestWebhook = async () => {
    if (!healthConfig.webhookUrl.trim()) {
      toast({
        title: t('common.error'),
        description: t('settings.healthCheck.webhookUrlRequired'),
        variant: 'destructive',
      })
      return
    }
    setTestingWebhook(true)
    try {
      const res = await window.electronAPI.healthCheck.testWebhook(
        healthConfig.webhookUrl.trim(),
        healthConfig.webhookSecret?.trim() || undefined
      )
      if (res.success) {
        toast({
          title: t('common.success'),
          description: t('settings.healthCheck.webhookTestSuccess'),
        })
      } else {
        toast({
          title: t('common.error'),
          description: res.error || t('settings.healthCheck.webhookTestFailed'),
          variant: 'destructive',
        })
      }
    } catch (error) {
      toast({
        title: t('common.error'),
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      })
    } finally {
      setTestingWebhook(false)
    }
  }

  const proxyHost = appConfig?.proxyHost === '0.0.0.0' ? '<LAN_IP>' : (appConfig?.proxyHost || '127.0.0.1')
  const proxyPort = appConfig?.proxyPort || 8080
  const healthEndpointUrl = `http://${proxyHost}:${proxyPort}/api/health`

  const handleCopyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(healthEndpointUrl)
      toast({
        title: t('common.copied'),
        description: healthEndpointUrl,
      })
    } catch {
      // Ignore clipboard failures
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
        {t('common.loading')}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Periodic Check & Webhook Config */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4" />
            {t('settings.healthCheck.title')}
          </CardTitle>
          <CardDescription>{t('settings.healthCheck.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>{t('settings.healthCheck.enablePeriodic')}</Label>
              <p className="text-xs text-muted-foreground">
                {t('settings.healthCheck.enablePeriodicDesc')}
              </p>
            </div>
            <Switch
              checked={healthConfig.enabled}
              onCheckedChange={(checked) => void handleSave({ enabled: checked })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="hc-interval">{t('settings.healthCheck.intervalMinutes')}</Label>
              <Input
                id="hc-interval"
                type="number"
                min={5}
                max={1440}
                value={healthConfig.intervalMinutes}
                onChange={(e) =>
                  setHealthConfig((prev) => ({
                    ...prev,
                    intervalMinutes: Math.max(5, Number(e.target.value) || 30),
                  }))
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="hc-cooldown">{t('settings.healthCheck.cooldownMinutes')}</Label>
              <Input
                id="hc-cooldown"
                type="number"
                min={1}
                max={1440}
                value={healthConfig.webhookCooldownMinutes ?? 30}
                onChange={(e) =>
                  setHealthConfig((prev) => ({
                    ...prev,
                    webhookCooldownMinutes: Math.max(1, Number(e.target.value) || 30),
                  }))
                }
              />
            </div>
          </div>

          <div className="border-t pt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label className="flex items-center gap-2">
                  <Bell className="h-4 w-4" />
                  {t('settings.healthCheck.enableWebhook')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('settings.healthCheck.enableWebhookDesc')}
                </p>
              </div>
              <Switch
                checked={healthConfig.webhookEnabled}
                onCheckedChange={(checked) => void handleSave({ webhookEnabled: checked })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="hc-webhook-url">{t('settings.healthCheck.webhookUrl')}</Label>
              <Input
                id="hc-webhook-url"
                type="url"
                placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..."
                value={healthConfig.webhookUrl}
                onChange={(e) =>
                  setHealthConfig((prev) => ({ ...prev, webhookUrl: e.target.value }))
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="hc-webhook-secret">{t('settings.healthCheck.webhookSecret')}</Label>
              <Input
                id="hc-webhook-secret"
                type="password"
                placeholder={t('settings.healthCheck.webhookSecretPlaceholder')}
                value={healthConfig.webhookSecret || ''}
                onChange={(e) =>
                  setHealthConfig((prev) => ({ ...prev, webhookSecret: e.target.value }))
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button onClick={() => void handleSave()} disabled={saving}>
                {saving ? t('common.saving') : t('common.save')}
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleTestWebhook()}
                disabled={testingWebhook || !healthConfig.webhookUrl.trim()}
              >
                <Send className="h-4 w-4 mr-1.5" />
                {t('settings.healthCheck.testWebhook')}
              </Button>
              <Button
                variant="secondary"
                onClick={() => void handleRunNow()}
                disabled={checkingNow}
              >
                <RefreshCw className={`h-4 w-4 mr-1.5 ${checkingNow ? 'animate-spin' : ''}`} />
                {t('settings.healthCheck.runNow')}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* LAN API Health Endpoint & Current Status */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('settings.healthCheck.apiHealthTitle')}</CardTitle>
          <CardDescription>{t('settings.healthCheck.apiHealthDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <Input readOnly value={healthEndpointUrl} className="font-mono text-xs" />
            <Button variant="outline" size="icon" onClick={() => void handleCopyEndpoint()}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('settings.healthCheck.apiHealthHint')}
          </p>

          {report && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {report.healthy ? (
                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-destructive" />
                  )}
                  <span className="text-sm font-medium">
                    {report.healthy
                      ? t('settings.healthCheck.statusOk')
                      : t('settings.healthCheck.statusDegraded')}
                  </span>
                </div>
                <Badge variant={report.healthy ? 'default' : 'destructive'}>
                  {report.summary.healthyAccounts} / {report.summary.totalAccounts}
                </Badge>
              </div>

              {report.providers.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {report.providers.map((p) => (
                    <div
                      key={p.providerId}
                      className="flex items-center justify-between rounded-md border px-3 py-2 text-xs"
                    >
                      <span className="font-medium truncate">{p.providerName}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-green-600 dark:text-green-400">
                          {t('settings.healthCheck.healthyCount', { count: p.healthyAccounts })}
                        </span>
                        {p.unhealthyAccounts > 0 && (
                          <span className="text-destructive font-medium">
                            {t('settings.healthCheck.unhealthyCount', { count: p.unhealthyAccounts })}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default HealthCheckSettings
