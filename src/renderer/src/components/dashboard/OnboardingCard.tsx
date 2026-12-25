import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Copy, Check, Play, Plus, Rocket, Terminal } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'

interface OnboardingCardProps {
  activeAccounts: number
  proxyRunning: boolean
  proxyHost?: string
  proxyPort?: number
  onAddAccount: () => void
  onToggleProxy: () => void
}

export function OnboardingCard({
  activeAccounts,
  proxyRunning,
  proxyHost = '127.0.0.1',
  proxyPort = 8080,
  onAddAccount,
  onToggleProxy,
}: OnboardingCardProps) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [apiKeyPreview, setApiKeyPreview] = useState<string>('sk-quota2api')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [selectedClient, setSelectedClient] = useState<'cherry' | 'cursor' | 'openai' | 'curl'>('cherry')

  useEffect(() => {
    window.electronAPI?.config?.get?.().then((cfg) => {
      const enabledKey = cfg?.apiKeys?.find((k) => k.enabled)?.key
      if (enabledKey) {
        setApiKeyPreview(enabledKey)
      }
    }).catch(() => undefined)
  }, [])

  const displayHost = proxyHost === '0.0.0.0' || proxyHost === '::' ? '127.0.0.1' : proxyHost
  const baseUrl = `http://${displayHost}:${proxyPort}/v1`

  const snippets: Record<'cherry' | 'cursor' | 'openai' | 'curl', string> = {
    cherry: `Base URL: ${baseUrl}\nAPI Key: ${apiKeyPreview}\nModel: auto`,
    cursor: `OpenAI Base URL: ${baseUrl}\nOpenAI API Key: ${apiKeyPreview}\nCustom Model: auto`,
    openai: `from openai import OpenAI\n\nclient = OpenAI(base_url="${baseUrl}", api_key="${apiKeyPreview}")\nresp = client.chat.completions.create(\n    model="auto",\n    messages=[{"role": "user", "content": "Hello!"}],\n)\nprint(resp.choices[0].message.content)`,
    curl: `curl ${baseUrl}/chat/completions \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer ${apiKeyPreview}" \\\n  -d '{"model":"auto","messages":[{"role":"user","content":"Hello!"}]}'`,
  }

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      toast({
        title: t('common.copied'),
        description: id === 'baseUrl' ? baseUrl : t('dashboard.onboarding.copiedSnippet'),
      })
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000)
    } catch {
      toast({
        title: t('common.error'),
        description: t('common.error'),
        variant: 'destructive',
      })
    }
  }

  const step1Done = activeAccounts > 0
  const step2Done = proxyRunning

  return (
    <Card className="border-primary/20 bg-gradient-to-br from-primary/5 via-background to-background">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Rocket className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">{t('dashboard.onboarding.title')}</CardTitle>
          </div>
          <Badge variant="outline">
            {step1Done && step2Done ? t('dashboard.onboarding.ready') : t('dashboard.onboarding.quickStart')}
          </Badge>
        </div>
        <CardDescription>{t('dashboard.onboarding.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border bg-card/80 p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-primary">1. {t('dashboard.onboarding.step1Title')}</span>
              {step1Done && <CheckCircle2 className="h-4 w-4 text-green-500" />}
            </div>
            <p className="text-xs text-muted-foreground">{t('dashboard.onboarding.step1Desc')}</p>
            <Button size="sm" variant={step1Done ? 'outline' : 'default'} onClick={onAddAccount}>
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              {t('providers.addAccount')}
            </Button>
          </div>

          <div className="rounded-lg border bg-card/80 p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-primary">2. {t('dashboard.onboarding.step2Title')}</span>
              {step2Done && <CheckCircle2 className="h-4 w-4 text-green-500" />}
            </div>
            <p className="text-xs text-muted-foreground">{t('dashboard.onboarding.step2Desc')}</p>
            <Button size="sm" variant={step2Done ? 'outline' : 'default'} onClick={onToggleProxy}>
              <Play className="h-3.5 w-3.5 mr-1.5" />
              {proxyRunning ? t('dashboard.running') : t('dashboard.startProxy')}
            </Button>
          </div>

          <div className="rounded-lg border bg-card/80 p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-primary">3. {t('dashboard.onboarding.step3Title')}</span>
            </div>
            <code className="text-xs bg-muted px-2 py-1 rounded truncate" title={baseUrl}>
              {baseUrl}
            </code>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" className="flex-1" onClick={() => handleCopy('baseUrl', baseUrl)}>
                {copiedId === 'baseUrl' ? <Check className="h-3.5 w-3.5 mr-1" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
                Base URL
              </Button>
              <Button size="sm" variant="outline" className="flex-1" onClick={() => handleCopy('apiKey', apiKeyPreview)}>
                {copiedId === 'apiKey' ? <Check className="h-3.5 w-3.5 mr-1" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
                API Key
              </Button>
            </div>
          </div>
        </div>

        <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Terminal className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs font-medium">{t('dashboard.onboarding.clientSnippets')}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {([
                ['cherry', 'Cherry Studio'],
                ['cursor', 'Cursor / Kilo Code'],
                ['openai', 'OpenAI SDK'],
                ['curl', 'cURL'],
              ] as const).map(([id, label]) => (
                <Button
                  key={id}
                  size="sm"
                  variant={selectedClient === id ? 'secondary' : 'ghost'}
                  className="h-7 px-2 text-xs"
                  onClick={() => setSelectedClient(id)}
                >
                  {label}
                </Button>
              ))}
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => handleCopy(`snippet-${selectedClient}`, snippets[selectedClient])}
              >
                {copiedId === `snippet-${selectedClient}` ? (
                  <Check className="h-3.5 w-3.5 mr-1" />
                ) : (
                  <Copy className="h-3.5 w-3.5 mr-1" />
                )}
                {t('common.copy')}
              </Button>
            </div>
          </div>
          <pre className="text-xs font-mono bg-background rounded p-2.5 overflow-x-auto whitespace-pre-wrap break-all border">
            {snippets[selectedClient]}
          </pre>
        </div>
      </CardContent>
    </Card>
  )
}
