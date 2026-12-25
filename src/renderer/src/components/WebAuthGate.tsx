import React, { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Lock, LogIn, RefreshCw } from 'lucide-react'

interface WebAuthGateProps {
  children: React.ReactNode
}

export function WebAuthGate({ children }: WebAuthGateProps) {
  const { t } = useTranslation()
  const isWeb = Boolean((window as any).electronAPI?.isWeb)
  const [checking, setChecking] = useState(isWeb)
  const [authRequired, setAuthRequired] = useState(false)
  const [authenticated, setAuthenticated] = useState(!isWeb)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const checkStatus = useCallback(async () => {
    setChecking(true)
    setStatusError(null)
    try {
      const res = await fetch('/api/web/auth/status', { credentials: 'same-origin' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as { authRequired?: boolean; authenticated?: boolean }
      setAuthRequired(Boolean(data.authRequired))
      setAuthenticated(Boolean(data.authenticated || !data.authRequired))
    } catch {
      // Fail closed on network/server error instead of bypassing authentication
      setAuthenticated(false)
      setStatusError(t('webAuth.statusError'))
    } finally {
      setChecking(false)
    }
  }, [t])

  useEffect(() => {
    if (!isWeb) return

    void checkStatus()

    const handleAuthRequired = () => {
      setAuthRequired(true)
      setAuthenticated(false)
      setStatusError(null)
    }
    window.addEventListener('quota2api:web-auth-required', handleAuthRequired)

    return () => {
      window.removeEventListener('quota2api:web-auth-required', handleAuthRequired)
    }
  }, [isWeb, checkStatus])

  if (!isWeb || authenticated) {
    return <>{children}</>
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
        <div className="text-sm text-muted-foreground">{t('webAuth.loading')}</div>
      </div>
    )
  }

  if (statusError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
        <div className="w-full max-w-sm rounded-xl border bg-card text-card-foreground shadow-sm p-6 space-y-5 text-center">
          <div className="flex flex-col items-center space-y-2">
            <div className="h-11 w-11 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h1 className="text-xl font-semibold">{t('webAuth.connectionError')}</h1>
            <p className="text-sm text-muted-foreground">{statusError}</p>
          </div>
          <button
            type="button"
            onClick={() => void checkStatus()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <RefreshCw className="h-4 w-4" />
            {t('webAuth.retry')}
          </button>
        </div>
      </div>
    )
  }

  if (!authRequired) {
    return <>{children}</>
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password.trim() || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/web/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const data = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok || !data.ok) {
        setError(data.error || t('webAuth.invalidPassword'))
        return
      }
      setPassword('')
      setAuthenticated(true)
    } catch {
      setError(t('webAuth.connectFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
      <div className="w-full max-w-sm rounded-xl border bg-card text-card-foreground shadow-sm p-6 space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="h-11 w-11 rounded-full bg-primary/10 text-primary flex items-center justify-center">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-semibold">{t('webAuth.title')}</h1>
          <p className="text-sm text-muted-foreground">
            {t('webAuth.enterPassword')}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('webAuth.passwordPlaceholder')}
              autoFocus
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={submitting || !password.trim()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            {submitting ? t('webAuth.signingIn') : t('webAuth.signIn')}
          </button>
        </form>
      </div>
    </div>
  )
}
