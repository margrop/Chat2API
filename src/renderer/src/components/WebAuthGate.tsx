import React, { useEffect, useState } from 'react'
import { Lock, LogIn } from 'lucide-react'

interface WebAuthGateProps {
  children: React.ReactNode
}

export function WebAuthGate({ children }: WebAuthGateProps) {
  const isWeb = Boolean((window as any).electronAPI?.isWeb)
  const [checking, setChecking] = useState(isWeb)
  const [authRequired, setAuthRequired] = useState(false)
  const [authenticated, setAuthenticated] = useState(!isWeb)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!isWeb) return

    let active = true
    const checkStatus = async () => {
      try {
        const res = await fetch('/api/web/auth/status', { credentials: 'same-origin' })
        if (!res.ok) throw new Error('Failed to check auth status')
        const data = (await res.json()) as { authRequired?: boolean; authenticated?: boolean }
        if (!active) return
        setAuthRequired(Boolean(data.authRequired))
        setAuthenticated(Boolean(data.authenticated || !data.authRequired))
      } catch {
        if (!active) return
        setAuthenticated(true)
      } finally {
        if (active) setChecking(false)
      }
    }

    void checkStatus()

    const handleAuthRequired = () => {
      setAuthRequired(true)
      setAuthenticated(false)
    }
    window.addEventListener('quota2api:web-auth-required', handleAuthRequired)

    return () => {
      active = false
      window.removeEventListener('quota2api:web-auth-required', handleAuthRequired)
    }
  }, [isWeb])

  if (!isWeb || authenticated) {
    return <>{children}</>
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
        <div className="text-sm text-muted-foreground">Loading Quota2API...</div>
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
        setError(data.error || 'Invalid password')
        return
      }
      setPassword('')
      setAuthenticated(true)
    } catch {
      setError('Failed to connect to server')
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
          <h1 className="text-xl font-semibold">Quota2API Web</h1>
          <p className="text-sm text-muted-foreground">
            Enter your management password to continue
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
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
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  )
}
