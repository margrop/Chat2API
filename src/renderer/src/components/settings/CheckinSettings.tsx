import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/hooks/use-toast'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { CalendarCheck, Play, RefreshCw, Clock, CheckCircle2, AlertTriangle } from 'lucide-react'
import type { CheckinConfig, CheckinSchedulerStatus } from '@/types/electron'

interface CheckinSummary {
  total: number
  checkedIn: number
  already: number
  limited: number
  noActivity: number
  failed: number
  skipped: number
}

export function CheckinSettings() {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [config, setConfig] = useState<CheckinConfig>({
    enabled: true,
    intervalMinutes: 120,
    jitterMinutes: 10,
    runOnStartup: true,
  })
  const [status, setStatus] = useState<CheckinSchedulerStatus | null>(null)
  const [running, setRunning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [lastSummary, setLastSummary] = useState<CheckinSummary | null>(null)

  const loadState = useCallback(async () => {
    try {
      const [cfg, st] = await Promise.all([
        window.electronAPI?.checkin?.getConfig(),
        window.electronAPI?.checkin?.getStatus(),
      ])
      if (cfg) setConfig(cfg)
      if (st) setStatus(st)
    } catch (error) {
      console.error('Failed to load check-in state:', error)
    }
  }, [])

  useEffect(() => {
    void loadState()
    const unsubscribe = window.electronAPI?.checkin?.onStatusChanged?.((nextStatus) => {
      setStatus(nextStatus)
    })
    return () => {
      unsubscribe?.()
    }
  }, [loadState])

  const handleUpdate = async (updates: Partial<CheckinConfig>) => {
    setSaving(true)
    try {
      const updated = await window.electronAPI?.checkin?.updateConfig(updates)
      if (updated) setConfig(updated)
      const st = await window.electronAPI?.checkin?.getStatus()
      if (st) setStatus(st)
    } catch (error) {
      toast({
        title: t('common.error'),
        description: error instanceof Error ? error.message : t('settings.checkin.saveFailed'),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleRunNow = async () => {
    setRunning(true)
    try {
      const summary = await window.electronAPI?.checkin?.runNow({ force: true })
      if (summary) setLastSummary(summary)
      const st = await window.electronAPI?.checkin?.getStatus()
      if (st) setStatus(st)
    } catch (error) {
      toast({
        title: t('common.error'),
        description: error instanceof Error ? error.message : t('settings.checkin.runFailed'),
        variant: 'destructive',
      })
    } finally {
      setRunning(false)
    }
  }

  const formatTime = (ts?: number | null) => {
    if (!ts) return '-'
    return new Date(ts).toLocaleString(i18n.language)
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarCheck className="h-5 w-5 text-primary" />
              <div>
                <CardTitle>{t('settings.checkin.title')}</CardTitle>
                <CardDescription>{t('settings.checkin.description')}</CardDescription>
              </div>
            </div>
            <Button onClick={handleRunNow} disabled={running || status?.ticking}>
              {running || status?.ticking ? (
                <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Play className="mr-2 h-4 w-4" />
              )}
              {running || status?.ticking ? t('settings.checkin.running') : t('settings.checkin.runNow')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>{t('settings.checkin.enabled')}</Label>
              <p className="text-xs text-muted-foreground">{t('settings.checkin.enabledDesc')}</p>
            </div>
            <Switch
              checked={config.enabled}
              disabled={saving}
              onCheckedChange={(checked) => handleUpdate({ enabled: checked })}
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>{t('settings.checkin.runOnStartup')}</Label>
              <p className="text-xs text-muted-foreground">{t('settings.checkin.runOnStartupDesc')}</p>
            </div>
            <Switch
              checked={config.runOnStartup}
              disabled={saving || !config.enabled}
              onCheckedChange={(checked) => handleUpdate({ runOnStartup: checked })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="checkin-interval">{t('settings.checkin.intervalMinutes')}</Label>
              <Input
                id="checkin-interval"
                type="number"
                min={15}
                max={1440}
                value={config.intervalMinutes}
                disabled={saving || !config.enabled}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  if (Number.isFinite(val)) setConfig((prev) => ({ ...prev, intervalMinutes: val }))
                }}
                onBlur={() => handleUpdate({ intervalMinutes: config.intervalMinutes })}
              />
              <p className="text-xs text-muted-foreground">{t('settings.checkin.intervalDesc')}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="checkin-jitter">{t('settings.checkin.jitterMinutes')}</Label>
              <Input
                id="checkin-jitter"
                type="number"
                min={0}
                max={60}
                value={config.jitterMinutes}
                disabled={saving || !config.enabled}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  if (Number.isFinite(val)) setConfig((prev) => ({ ...prev, jitterMinutes: val }))
                }}
                onBlur={() => handleUpdate({ jitterMinutes: config.jitterMinutes })}
              />
              <p className="text-xs text-muted-foreground">{t('settings.checkin.jitterDesc')}</p>
            </div>
          </div>

          <div className="rounded-lg border p-4 space-y-3 bg-muted/30">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Clock className="h-4 w-4" />
                {t('settings.checkin.nextRun')}
              </span>
              <span className="font-mono text-xs">{formatTime(status?.nextTickAt)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{t('settings.checkin.lastRun')}</span>
              <span className="font-mono text-xs">{formatTime(status?.lastTickAt)}</span>
            </div>
            <div className="space-y-1.5 pt-1">
              <span className="text-xs text-muted-foreground">{t('settings.checkin.supportedProviders')}</span>
              <div className="flex flex-wrap gap-1.5">
                {(status?.supportedProviders || []).map((pid) => (
                  <Badge key={pid} variant="secondary" className="text-xs">
                    {t(`${pid}.name`, { defaultValue: pid })}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          {lastSummary && (
            <div className="rounded-lg border p-4 flex flex-wrap items-center gap-3 text-sm">
              {lastSummary.failed > 0 ? (
                <AlertTriangle className="h-4 w-4 text-amber-500" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-green-500" />
              )}
              <span>
                {t('settings.checkin.summary', {
                  total: lastSummary.total,
                  checkedIn: lastSummary.checkedIn,
                  already: lastSummary.already,
                  failed: lastSummary.failed,
                })}
              </span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
