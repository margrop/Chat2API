import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Download,
  Terminal,
} from 'lucide-react'
import type { ProviderVendor } from '@/types/electron'

interface CurlImportPanelProps {
  providerId: string
  onCredentialsParsed: (credentials: Record<string, string>) => void
}

export function CurlImportPanel({ providerId, onCredentialsParsed }: CurlImportPanelProps) {
  const { t } = useTranslation()
  const [curlInput, setCurlInput] = useState('')
  const [isParsing, setIsParsing] = useState(false)
  const [parseMessage, setParseMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const handleParse = async () => {
    const trimmed = curlInput.trim()
    if (!trimmed) {
      setParseMessage({ type: 'error', text: t('providers.curlEmptyError') })
      return
    }

    setIsParsing(true)
    setParseMessage(null)

    try {
      const result = await window.electronAPI?.oauth.parseCurl(trimmed, providerId as ProviderVendor)
      if (result?.success && result.credentials && Object.keys(result.credentials).length > 0) {
        onCredentialsParsed(result.credentials)
        setParseMessage({
          type: 'success',
          text: t('providers.curlParseSuccess', { fields: result.detectedFields.join(', ') }),
        })
      } else {
        setParseMessage({
          type: 'error',
          text: result?.error || t('providers.curlParseFailed'),
        })
      }
    } catch (error) {
      setParseMessage({
        type: 'error',
        text: error instanceof Error ? error.message : t('providers.curlParseFailed'),
      })
    } finally {
      setIsParsing(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label className="flex items-center gap-1.5 text-sm font-medium">
          <Terminal className="h-4 w-4" />
          {t('providers.curlImportTitle')}
        </Label>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {t('providers.curlImportDesc')}
        </p>
      </div>

      <textarea
        className="flex min-h-[110px] w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        placeholder={t('providers.curlPlaceholder')}
        value={curlInput}
        onChange={(e) => {
          setCurlInput(e.target.value)
          if (parseMessage) setParseMessage(null)
        }}
      />

      <Button
        type="button"
        variant="secondary"
        className="w-full"
        onClick={handleParse}
        disabled={isParsing}
      >
        {isParsing ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            {t('providers.parsingCurl')}
          </>
        ) : (
          t('providers.parseCurl')
        )}
      </Button>

      {parseMessage && (
        <div
          className={`flex items-center gap-2 text-xs p-2.5 rounded-md ${
            parseMessage.type === 'success'
              ? 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300'
              : 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300'
          }`}
        >
          {parseMessage.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
          )}
          <span>{parseMessage.text}</span>
        </div>
      )}
    </div>
  )
}

interface WebOAuthCallbackPanelProps {
  providerId: string
  onCredentialsReceived: (
    credentials: Record<string, string>,
    accountInfo?: { userId?: string; email?: string; name?: string }
  ) => void
}

interface WebOAuthSessionResponse {
  ok: boolean
  sessionId?: string
  callbackUrl?: string
  loginUrl?: string
  extensionAvailable?: boolean
  error?: string
}

export function WebOAuthCallbackPanel({
  providerId,
  onCredentialsReceived,
}: WebOAuthCallbackPanelProps) {
  const { t } = useTranslation()
  const [sessionId, setSessionId] = useState('')
  const [callbackUrl, setCallbackUrl] = useState('')
  const [loginUrl, setLoginUrl] = useState('')
  const [extensionAvailable, setExtensionAvailable] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [received, setReceived] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const createSession = useCallback(async () => {
    setIsLoading(true)
    setErrorMsg('')
    setReceived(false)

    try {
      const response = await fetch('/api/web/oauth/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId,
          providerType: providerId,
          publicBaseUrl: window.location.origin,
        }),
      })
      const data = (await response.json()) as WebOAuthSessionResponse
      if (!response.ok || !data.ok || !data.callbackUrl || !data.sessionId) {
        throw new Error(data.error || t('providers.webOAuthSessionError'))
      }
      setSessionId(data.sessionId)
      setCallbackUrl(data.callbackUrl)
      setLoginUrl(data.loginUrl || '')
      setExtensionAvailable(Boolean(data.extensionAvailable))
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : t('providers.webOAuthSessionError'))
    } finally {
      setIsLoading(false)
    }
  }, [providerId, t])

  useEffect(() => {
    void createSession()
  }, [createSession])

  useEffect(() => {
    if (!window.electronAPI?.oauth?.onCallback) return
    const unsubscribe = window.electronAPI.oauth.onCallback((result) => {
      if (!result?.success || !result.credentials) return
      const matchesSession = Boolean(sessionId && result.sessionId === sessionId)
      const matchesProvider = !result.sessionId && (result.providerId === providerId || result.providerType === providerId)
      if (matchesSession || matchesProvider) {
        setReceived(true)
        onCredentialsReceived(result.credentials, result.accountInfo)
      }
    })
    return unsubscribe
  }, [sessionId, providerId, onCredentialsReceived])

  const handleCopy = async () => {
    if (!callbackUrl) return
    try {
      await navigator.clipboard.writeText(callbackUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="space-y-3 py-1">
      <div className="space-y-1">
        <p className="text-sm font-medium">{t('providers.webOAuthTitle')}</p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {t('providers.webOAuthDesc')}
        </p>
      </div>

      {loginUrl && (
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">{t('providers.webOAuthStep1')}</Label>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.open(loginUrl, '_blank', 'noopener,noreferrer')}
            >
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
              {t('providers.webOAuthOpenLogin')}
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">{t('providers.webOAuthStep2')}</Label>
        <div className="flex gap-2">
          <Input
            readOnly
            value={isLoading ? '...' : callbackUrl}
            className="font-mono text-xs"
            aria-label={t('providers.webOAuthCallbackUrl')}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={handleCopy}
            disabled={!callbackUrl || isLoading}
            title={t('providers.webOAuthCopyUrl')}
          >
            {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void createSession()}
            disabled={isLoading}
            title={t('providers.webOAuthRefresh')}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">{t('providers.webOAuthCallbackUrl')}</p>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 text-xs text-red-600 bg-red-50 dark:bg-red-950/40 dark:text-red-300 p-2.5 rounded-md">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!errorMsg && (
        <div
          className={`flex items-center gap-2 text-xs p-2.5 rounded-md ${
            received
              ? 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300'
              : 'bg-muted/60 text-muted-foreground'
          }`}
        >
          {received ? (
            <>
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              <span>{t('providers.webOAuthReceived')}</span>
            </>
          ) : (
            <>
              <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin" />
              <span>{t('providers.webOAuthWaiting')}</span>
            </>
          )}
        </div>
      )}

      <div className="pt-1 border-t space-y-1.5">
        {extensionAvailable && (
          <a
            href="/api/web/extension.zip"
            download="Quota2API-Browser-Extension.zip"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <Download className="h-3.5 w-3.5" />
            {t('providers.webOAuthDownloadExt')}
          </a>
        )}
        <p className="text-[11px] text-muted-foreground">{t('providers.webOAuthInstallHint')}</p>
      </div>
    </div>
  )
}
