import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { Settings2 } from 'lucide-react'

interface SessionFormState {
  mode: 'single' | 'multi'
  sessionTimeout: number
  maxMessagesPerSession: number
  deleteAfterTimeout: boolean
  maxSessionsPerAccount: number
}

export function SessionManagement() {
  const { t } = useTranslation()
  const { toast } = useToast()

  const [config, setConfig] = useState<SessionFormState>({
    mode: 'single',
    sessionTimeout: 30,
    maxMessagesPerSession: 50,
    deleteAfterTimeout: false,
    maxSessionsPerAccount: 3,
  })

  const [hasChanges, setHasChanges] = useState(false)

  useEffect(() => {
    loadConfig()
  }, [])

  const loadConfig = async () => {
    try {
      const sessionConfig = await window.electronAPI.session.getConfig()
      setConfig({
        mode: sessionConfig.mode === 'multi' ? 'multi' : 'single',
        sessionTimeout: sessionConfig.sessionTimeout ?? 30,
        maxMessagesPerSession: sessionConfig.maxMessagesPerSession ?? 50,
        deleteAfterTimeout: Boolean(sessionConfig.deleteAfterTimeout),
        maxSessionsPerAccount: sessionConfig.maxSessionsPerAccount ?? 3,
      })
    } catch (error) {
      console.error('Failed to load session config:', error)
    }
  }

  const handleConfigChange = (updates: Partial<SessionFormState>) => {
    setConfig(prev => ({ ...prev, ...updates }))
    setHasChanges(true)
  }

  const saveConfig = async () => {
    try {
      await window.electronAPI.session.updateConfig(config)
      setHasChanges(false)
      toast({
        title: t('common.success'),
        description: t('session.configSaved'),
      })
    } catch {
      toast({
        title: t('common.error'),
        description: t('session.configSaveFailed'),
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings2 className="h-5 w-5" />
            {t('session.sessionSettings')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="session-mode">{t('session.sessionMode')}</Label>
              <Select
                value={config.mode}
                onValueChange={(value) => handleConfigChange({ mode: value as 'single' | 'multi' })}
              >
                <SelectTrigger id="session-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="single">{t('session.modeSingle')}</SelectItem>
                  <SelectItem value="multi">{t('session.modeMulti')}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('session.sessionModeDesc')}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="session-timeout">{t('session.sessionTimeout')}</Label>
              <Input
                id="session-timeout"
                type="number"
                min={1}
                max={1440}
                value={config.sessionTimeout}
                onChange={(e) => handleConfigChange({ sessionTimeout: Math.max(1, Number(e.target.value) || 30) })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="max-messages">{t('session.maxMessagesPerSession')}</Label>
              <Input
                id="max-messages"
                type="number"
                min={1}
                max={500}
                value={config.maxMessagesPerSession}
                onChange={(e) => handleConfigChange({ maxMessagesPerSession: Math.max(1, Number(e.target.value) || 50) })}
              />
            </div>

            {config.mode === 'multi' && (
              <div className="space-y-2">
                <Label htmlFor="max-sessions">{t('session.maxSessionsPerAccount')}</Label>
                <Input
                  id="max-sessions"
                  type="number"
                  min={1}
                  max={50}
                  value={config.maxSessionsPerAccount}
                  onChange={(e) => handleConfigChange({ maxSessionsPerAccount: Math.max(1, Number(e.target.value) || 3) })}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg">
            <div className="space-y-0.5">
              <Label htmlFor="delete-after-chat">{t('session.deleteAfterChat')}</Label>
              <p className="text-sm text-muted-foreground">
                {t('session.deleteAfterChatHint')}
              </p>
            </div>
            <Switch
              id="delete-after-chat"
              checked={config.deleteAfterTimeout}
              onCheckedChange={(checked) => handleConfigChange({ deleteAfterTimeout: checked })}
            />
          </div>

          {hasChanges && (
            <div className="flex justify-end pt-4 border-t">
              <Button onClick={saveConfig}>
                {t('common.save')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
