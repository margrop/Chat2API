import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useProxyStore } from '@/stores/proxyStore'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { Settings2, AlertCircle, CheckCircle2 } from 'lucide-react'

interface AdvancedConfigProps {
  onConfigChange?: () => void
}

interface FormErrors {
  timeout?: string
  retryCount?: string
}

export function AdvancedConfig({ onConfigChange }: AdvancedConfigProps) {
  const { t } = useTranslation()
  const { appConfig, proxyConfig, setProxyConfig, saveAppConfig, isLoading } = useProxyStore()
  const { toast } = useToast()
  
  const defaultPool = appConfig?.outboundProxyPool
  const initialFormDataRef = useRef({
    timeout: (proxyConfig.timeout / 1000).toString(),
    retryCount: proxyConfig.retryCount.toString(),
    rateLimitCooldownSeconds: (appConfig?.rateLimitCooldownSeconds ?? 60).toString(),
    proxyPoolEnabled: Boolean(defaultPool?.enabled),
    proxyPoolUrls: (defaultPool?.urls || []).join('\n'),
    proxyPoolStrategy: (defaultPool?.strategy || 'round-robin') as 'round-robin' | 'random',
    proxyPoolCooldownSeconds: (defaultPool?.cooldownSeconds ?? 60).toString(),
  })

  const [formData, setFormData] = useState(initialFormDataRef.current)
  
  const [errors, setErrors] = useState<FormErrors>({})
  const [hasChanges, setHasChanges] = useState(false)

  useEffect(() => {
    const pool = appConfig?.outboundProxyPool
    const newFormData = {
      timeout: (proxyConfig.timeout / 1000).toString(),
      retryCount: proxyConfig.retryCount.toString(),
      rateLimitCooldownSeconds: (appConfig?.rateLimitCooldownSeconds ?? 60).toString(),
      proxyPoolEnabled: Boolean(pool?.enabled),
      proxyPoolUrls: (pool?.urls || []).join('\n'),
      proxyPoolStrategy: (pool?.strategy || 'round-robin') as 'round-robin' | 'random',
      proxyPoolCooldownSeconds: (pool?.cooldownSeconds ?? 60).toString(),
    }
    setFormData(newFormData)
    initialFormDataRef.current = newFormData
  }, [appConfig?.rateLimitCooldownSeconds, appConfig?.outboundProxyPool])

  const validateTimeout = (value: string): string | undefined => {
    const timeout = parseInt(value, 10)
    if (isNaN(timeout)) return t('proxy.timeoutMustBeNumber')
    if (timeout < 1 || timeout > 300) return t('proxy.timeoutRangeError')
    return undefined
  }

  const validateRetryCount = (value: string): string | undefined => {
    const count = parseInt(value, 10)
    if (isNaN(count)) return t('proxy.retryCountMustBeNumber')
    if (count < 0 || count > 10) return t('proxy.retryCountRangeError')
    return undefined
  }

  const handleTimeoutChange = (value: string) => {
    setFormData(prev => ({ ...prev, timeout: value }))
    const error = validateTimeout(value)
    setErrors(prev => ({ ...prev, timeout: error }))
    setHasChanges(true)
    onConfigChange?.()
  }

  const handleRetryCountChange = (value: string) => {
    setFormData(prev => ({ ...prev, retryCount: value }))
    const error = validateRetryCount(value)
    setErrors(prev => ({ ...prev, retryCount: error }))
    setHasChanges(true)
    onConfigChange?.()
  }

  const handleSave = async () => {
    const timeoutError = validateTimeout(formData.timeout)
    const retryError = validateRetryCount(formData.retryCount)

    if (timeoutError || retryError) {
      setErrors({
        timeout: timeoutError,
        retryCount: retryError,
      })
      toast({
        title: t('proxy.validationFailed'),
        description: t('proxy.fixFormErrors'),
        variant: 'destructive',
      })
      return
    }

    const newProxyConfig = {
      timeout: parseInt(formData.timeout, 10) * 1000,
      retryCount: parseInt(formData.retryCount, 10),
    }

    setProxyConfig(newProxyConfig)

    const parsedCooldown = Math.max(5, Math.min(86400, parseInt(formData.rateLimitCooldownSeconds, 10) || 60))
    const parsedProxyCooldown = Math.max(5, Math.min(86400, parseInt(formData.proxyPoolCooldownSeconds, 10) || 60))
    const parsedProxyUrls = formData.proxyPoolUrls
      .split(/[\r\n,]+/)
      .map((u) => u.trim())
      .filter(Boolean)

    const success = await saveAppConfig({
      requestTimeout: newProxyConfig.timeout,
      retryCount: newProxyConfig.retryCount,
      rateLimitCooldownSeconds: parsedCooldown,
      outboundProxyPool: {
        enabled: formData.proxyPoolEnabled && parsedProxyUrls.length > 0,
        urls: parsedProxyUrls,
        strategy: formData.proxyPoolStrategy,
        cooldownSeconds: parsedProxyCooldown,
      },
    })

    if (success) {
      setHasChanges(false)
      toast({
        title: t('common.success'),
        description: t('proxy.advancedConfigUpdated'),
      })
    } else {
      toast({
        title: t('common.error'),
        description: t('proxy.configSaveFailed'),
        variant: 'destructive',
      })
    }
  }

  const handleReset = () => {
    setFormData(initialFormDataRef.current)
    setErrors({})
    setHasChanges(false)
  }

  const isValid = !errors.timeout && !errors.retryCount

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings2 className="h-5 w-5 text-primary" />
            <CardTitle>{t('proxy.advancedConfig')}</CardTitle>
          </div>
          {hasChanges && (
            <Badge variant="secondary" className="text-xs">
              {t('proxy.unsaved')}
            </Badge>
          )}
        </div>
        <CardDescription>{t('proxy.advancedConfigDesc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-4">
          <h4 className="text-sm font-medium">{t('proxy.requestConfig')}</h4>
          
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="timeout" className="flex items-center gap-2">
                {t('proxy.requestTimeout')}
                {errors.timeout && (
                  <span className="text-destructive text-xs flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" />
                    {errors.timeout}
                  </span>
                )}
                {!errors.timeout && formData.timeout && (
                  <CheckCircle2 className="h-3 w-3 text-green-500" />
                )}
              </Label>
              <Input
                id="timeout"
                type="number"
                placeholder="60"
                value={formData.timeout}
                onChange={(e) => handleTimeoutChange(e.target.value)}
                className={errors.timeout ? 'border-destructive' : ''}
              />
              <p className="text-xs text-muted-foreground">
                {t('proxy.timeoutHelp')}
              </p>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="retryCount" className="flex items-center gap-2">
                {t('proxy.retryCount')}
                {errors.retryCount && (
                  <span className="text-destructive text-xs flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" />
                    {errors.retryCount}
                  </span>
                )}
                {!errors.retryCount && formData.retryCount && (
                  <CheckCircle2 className="h-3 w-3 text-green-500" />
                )}
              </Label>
              <Input
                id="retryCount"
                type="number"
                placeholder="3"
                value={formData.retryCount}
                onChange={(e) => handleRetryCountChange(e.target.value)}
                className={errors.retryCount ? 'border-destructive' : ''}
              />
              <p className="text-xs text-muted-foreground">
                {t('proxy.retryCountHelp')}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-medium">{t('proxy.rateLimitCooldownTitle')}</h4>
          <div className="space-y-2 max-w-sm">
            <Label htmlFor="rateLimitCooldownSeconds">{t('proxy.rateLimitCooldownSeconds')}</Label>
            <Input
              id="rateLimitCooldownSeconds"
              type="number"
              min={5}
              max={86400}
              value={formData.rateLimitCooldownSeconds}
              onChange={(e) => {
                setFormData(prev => ({ ...prev, rateLimitCooldownSeconds: e.target.value }))
                setHasChanges(true)
                onConfigChange?.()
              }}
            />
            <p className="text-xs text-muted-foreground">{t('proxy.rateLimitCooldownHelp')}</p>
          </div>
        </div>

        <div className="space-y-4 pt-4 border-t">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-medium">{t('proxy.outboundProxyPoolTitle')}</h4>
              <p className="text-xs text-muted-foreground mt-0.5">{t('proxy.outboundProxyPoolDesc')}</p>
            </div>
            <Switch
              checked={formData.proxyPoolEnabled}
              onCheckedChange={(checked) => {
                setFormData(prev => ({ ...prev, proxyPoolEnabled: checked }))
                setHasChanges(true)
                onConfigChange?.()
              }}
              aria-label={t('proxy.enableOutboundProxyPool')}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="proxyPoolUrls">{t('proxy.proxyUrlsLabel')}</Label>
            <textarea
              id="proxyPoolUrls"
              className="flex min-h-[84px] w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              placeholder={t('proxy.proxyUrlsPlaceholder')}
              value={formData.proxyPoolUrls}
              onChange={(e) => {
                setFormData(prev => ({ ...prev, proxyPoolUrls: e.target.value }))
                setHasChanges(true)
                onConfigChange?.()
              }}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="proxyPoolStrategy">{t('proxy.proxyRotationStrategy')}</Label>
              <select
                id="proxyPoolStrategy"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                value={formData.proxyPoolStrategy}
                onChange={(e) => {
                  setFormData(prev => ({
                    ...prev,
                    proxyPoolStrategy: e.target.value === 'random' ? 'random' : 'round-robin',
                  }))
                  setHasChanges(true)
                  onConfigChange?.()
                }}
              >
                <option value="round-robin">{t('proxy.proxyStrategyRoundRobin')}</option>
                <option value="random">{t('proxy.proxyStrategyRandom')}</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="proxyPoolCooldownSeconds">{t('proxy.proxyCooldownSeconds')}</Label>
              <Input
                id="proxyPoolCooldownSeconds"
                type="number"
                min={5}
                max={86400}
                value={formData.proxyPoolCooldownSeconds}
                onChange={(e) => {
                  setFormData(prev => ({ ...prev, proxyPoolCooldownSeconds: e.target.value }))
                  setHasChanges(true)
                  onConfigChange?.()
                }}
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end space-x-2 pt-4">
          <Button
            variant="outline"
            onClick={handleReset}
            disabled={!hasChanges || isLoading}
          >
            {t('common.reset')}
          </Button>
          <Button
            onClick={handleSave}
            disabled={!hasChanges || !isValid || isLoading}
          >
            {isLoading ? t('proxy.saving') : t('proxy.saveConfig')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export default AdvancedConfig
