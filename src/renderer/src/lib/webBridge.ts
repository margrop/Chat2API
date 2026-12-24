/**
 * Web Browser Bridge for Quota2API
 * Installs window.electronAPI backed by HTTP RPC (/api/web/rpc) and SSE (/api/web/events)
 * when running outside Electron (e.g. Docker Web deployment).
 */

import { createBridgeAPI } from '../../../shared/bridgeFactory'
import { IpcChannels } from '../../../shared/ipcChannels'

type EventListener = (...args: any[]) => void

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:'])

function openUrlInBrowser(rawUrl: string): void {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Blocked unsafe external URL protocol')
  }
  const parsed = new URL(rawUrl.trim())
  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new Error('Blocked unsafe external URL protocol')
  }
  window.open(parsed.toString(), '_blank', 'noopener,noreferrer')
}

export function installWebBridge(): void {
  if (typeof window === 'undefined' || window.electronAPI) {
    return
  }

  const listeners = new Map<string, Set<EventListener>>()
  let eventSource: EventSource | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  const dispatchEvent = (channel: string, args: unknown[]) => {
    const set = listeners.get(channel)
    if (!set || set.size === 0) return
    for (const cb of set) {
      try {
        cb(...args)
      } catch (error) {
        console.error(`[WebBridge] Listener error on "${channel}":`, error)
      }
    }
  }

  const ensureEventStream = () => {
    if (eventSource || typeof EventSource === 'undefined') {
      return
    }
    try {
      const es = new EventSource('/api/web/events', { withCredentials: true })
      eventSource = es

      es.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as { channel?: string; args?: unknown[] }
          if (payload?.channel) {
            dispatchEvent(payload.channel, Array.isArray(payload.args) ? payload.args : [])
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      }

      es.onerror = () => {
        es.close()
        eventSource = null
        if (!reconnectTimer && listeners.size > 0) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null
            if (listeners.size > 0) {
              ensureEventStream()
            }
          }, 3000)
        }
      }
    } catch {
      eventSource = null
    }
  }

  const invoke = async (channel: string, ...args: unknown[]): Promise<any> => {
    if (channel === IpcChannels.APP_OPEN_EXTERNAL) {
      const url = typeof args[0] === 'string' ? args[0] : ''
      openUrlInBrowser(url)
      return
    }

    const response = await fetch('/api/web/rpc', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ channel, args }),
    })

    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent('quota2api:web-auth-required'))
      throw new Error('Authentication required')
    }

    const data = (await response.json()) as { ok?: boolean; result?: unknown; error?: string }
    if (!response.ok || !data.ok) {
      throw new Error(data.error || `RPC request failed (${response.status})`)
    }
    return data.result
  }

  const on = (channel: string, callback: EventListener): (() => void) => {
    let set = listeners.get(channel)
    if (!set) {
      set = new Set()
      listeners.set(channel, set)
    }
    set.add(callback)
    ensureEventStream()

    return () => {
      set?.delete(callback)
      if (set && set.size === 0) {
        listeners.delete(channel)
      }
    }
  }

  const send = (_channel: string, ..._args: unknown[]): void => {
    // Desktop-only fire-and-forget channels (e.g. tray:*) are no-ops in Web mode
  }

  const webAPI = createBridgeAPI({
    isWeb: true,
    invoke,
    on,
    send,
    resolveManagementApiBaseUrl: () => `${window.location.origin}/v0/management`,
  })

  ;(window as unknown as { electronAPI: typeof webAPI }).electronAPI = webAPI
}
