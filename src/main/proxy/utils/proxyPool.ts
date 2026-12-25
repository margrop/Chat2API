/**
 * Outbound Multi-Proxy Pool & Native HTTP/HTTPS/SOCKS5 Agent
 * Supports rotating multiple HTTP/HTTPS/SOCKS5 (e.g. Cloudflare WARP) proxies
 * with automatic failure cooldown, per-provider overrides, and zero external dependencies.
 */

import http from 'http'
import https from 'https'
import net from 'net'
import tls from 'tls'
import type { AxiosInstance, InternalAxiosRequestConfig } from 'axios'
import { maskProxyUrl } from '../../utils/configMasking'
import { validateOutboundUrlSync } from '../../utils/outboundUrlValidator'

export type ProxyPoolStrategy = 'round-robin' | 'random'

export interface OutboundProxyPoolConfig {
  enabled: boolean
  urls: string[]
  strategy: ProxyPoolStrategy
  cooldownSeconds: number
  providerOverrides?: Record<string, string[]>
}

export const DEFAULT_OUTBOUND_PROXY_POOL_CONFIG: OutboundProxyPoolConfig = {
  enabled: false,
  urls: [],
  strategy: 'round-robin',
  cooldownSeconds: 60,
}

const ALLOWED_PROXY_PROTOCOLS = new Set(['http:', 'https:', 'socks5:', 'socks5h:'])
const PROXY_HANDSHAKE_TIMEOUT_MS = 15_000
const MAX_AGENT_CACHE_SIZE = 64
const MAX_SOCKS5_FIELD_BYTES = 255

export function parseProxyUrlList(
  raw: string | string[] | undefined,
  options?: { allowPrivateNetwork?: boolean },
): string[] {
  if (!raw) return []
  const items = Array.isArray(raw) ? raw : raw.split(/[\r\n,]+/)
  const seen = new Set<string>()
  const result: string[] = []

  for (const item of items) {
    const trimmed = String(item || '').trim()
    if (!trimmed) continue
    const check = validateOutboundUrlSync(trimmed, {
      allowedProtocols: ALLOWED_PROXY_PROTOCOLS,
      allowPrivateNetwork: options?.allowPrivateNetwork,
    })
    if (!check.valid || !check.parsed) {
      continue
    }
    const normalized = check.parsed.toString().replace(/\/$/, '')
    if (!seen.has(normalized)) {
      seen.add(normalized)
      result.push(normalized)
    }
  }

  return result
}

function isLocalhostTarget(targetUrl: string | undefined): boolean {
  if (!targetUrl) return true
  try {
    const parsed = new URL(targetUrl)
    const host = parsed.hostname.toLowerCase()
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0' ||
      host.endsWith('.local')
    )
  } catch {
    return true
  }
}

function connectViaHttpProxy(
  proxy: URL,
  targetHost: string,
  targetPort: number
): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const proxyPort = Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80)
    const socket =
      proxy.protocol === 'https:'
        ? tls.connect({ host: proxy.hostname, port: proxyPort, servername: proxy.hostname })
        : net.connect({ host: proxy.hostname, port: proxyPort })

    let settled = false
    const timer = setTimeout(() => {
      finish(new Error(`HTTP proxy CONNECT handshake timed out after ${PROXY_HANDSHAKE_TIMEOUT_MS}ms`))
    }, PROXY_HANDSHAKE_TIMEOUT_MS)
    timer.unref?.()

    const finish = (err?: Error, sock?: net.Socket) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (err) {
        socket.destroy()
        reject(err)
      } else if (sock) {
        resolve(sock)
      }
    }

    socket.once('error', (err) => finish(err))

    const onConnect = () => {
      const headers = [
        `CONNECT ${targetHost}:${targetPort} HTTP/1.1`,
        `Host: ${targetHost}:${targetPort}`,
      ]
      if (proxy.username || proxy.password) {
        const auth = Buffer.from(
          `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`
        ).toString('base64')
        headers.push(`Proxy-Authorization: Basic ${auth}`)
      }
      headers.push('', '')
      socket.write(headers.join('\r\n'))
    }

    socket.once(proxy.protocol === 'https:' ? 'secureConnect' : 'connect', onConnect)

    let buffer = Buffer.alloc(0)
    const onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk])
      const headerEnd = buffer.indexOf('\r\n\r\n')
      if (headerEnd === -1) {
        if (buffer.length > 16384) {
          socket.off('data', onData)
          finish(new Error('HTTP proxy CONNECT response header too large'))
        }
        return
      }
      socket.off('data', onData)
      const head = buffer.subarray(0, headerEnd).toString('latin1')
      const statusLine = head.split('\r\n')[0] || ''
      const match = statusLine.match(/^HTTP\/\d\.\d\s+(\d{3})/i)
      const statusCode = match ? Number(match[1]) : 0
      if (statusCode !== 200) {
        finish(new Error(`HTTP proxy CONNECT failed: ${statusLine || 'unknown error'}`))
        return
      }
      const remainder = buffer.subarray(headerEnd + 4)
      if (remainder.length > 0) {
        socket.unshift(remainder)
      }
      finish(undefined, socket)
    }

    socket.on('data', onData)
  })
}

function connectViaSocks5Proxy(
  proxy: URL,
  targetHost: string,
  targetPort: number
): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const hasAuth = Boolean(proxy.username || proxy.password)
    const usernameBuf = Buffer.from(decodeURIComponent(proxy.username || ''), 'utf8')
    const passwordBuf = Buffer.from(decodeURIComponent(proxy.password || ''), 'utf8')
    const hostBufCheck = Buffer.from(targetHost, 'utf8')
    if (usernameBuf.length > MAX_SOCKS5_FIELD_BYTES || passwordBuf.length > MAX_SOCKS5_FIELD_BYTES) {
      reject(new Error(`SOCKS5 username and password must each be <= ${MAX_SOCKS5_FIELD_BYTES} bytes`))
      return
    }
    if (hostBufCheck.length > MAX_SOCKS5_FIELD_BYTES) {
      reject(new Error(`SOCKS5 target hostname must be <= ${MAX_SOCKS5_FIELD_BYTES} bytes`))
      return
    }

    const proxyPort = Number(proxy.port) || 1080
    const socket = net.connect({ host: proxy.hostname, port: proxyPort })

    let settled = false
    const timer = setTimeout(() => {
      finish(new Error(`SOCKS5 proxy handshake timed out after ${PROXY_HANDSHAKE_TIMEOUT_MS}ms`))
    }, PROXY_HANDSHAKE_TIMEOUT_MS)
    timer.unref?.()

    const finish = (err?: Error, sock?: net.Socket) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (err) {
        socket.destroy()
        reject(err)
      } else if (sock) {
        resolve(sock)
      }
    }

    socket.once('error', (err) => finish(err))

    let stage: 'greeting' | 'auth' | 'connect' = 'greeting'
    let buffer = Buffer.alloc(0)

    const sendConnectRequest = () => {
      stage = 'connect'
      const hostBuf = Buffer.from(targetHost, 'utf8')
      const req = Buffer.alloc(4 + 1 + hostBuf.length + 2)
      req[0] = 0x05 // SOCKS5
      req[1] = 0x01 // CONNECT
      req[2] = 0x00 // RSV
      req[3] = 0x03 // DOMAINNAME (remote DNS resolution, works for socks5 & socks5h)
      req[4] = hostBuf.length
      hostBuf.copy(req, 5)
      req.writeUInt16BE(targetPort, 5 + hostBuf.length)
      socket.write(req)
    }

    socket.once('connect', () => {
      const methods = hasAuth ? [0x00, 0x02] : [0x00]
      socket.write(Buffer.from([0x05, methods.length, ...methods]))
    })

    const onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk])

      if (stage === 'greeting') {
        if (buffer.length < 2) return
        const ver = buffer[0]
        const method = buffer[1]
        buffer = buffer.subarray(2)
        if (ver !== 0x05 || method === 0xff) {
          socket.off('data', onData)
          finish(new Error('SOCKS5 proxy rejected authentication methods'))
          return
        }
        if (method === 0x02) {
          stage = 'auth'
          const authBuf = Buffer.alloc(3 + usernameBuf.length + passwordBuf.length)
          authBuf[0] = 0x01
          authBuf[1] = usernameBuf.length
          usernameBuf.copy(authBuf, 2)
          authBuf[2 + usernameBuf.length] = passwordBuf.length
          passwordBuf.copy(authBuf, 3 + usernameBuf.length)
          socket.write(authBuf)
        } else {
          sendConnectRequest()
        }
      }

      if (stage === 'auth') {
        if (buffer.length < 2) return
        const status = buffer[1]
        buffer = buffer.subarray(2)
        if (status !== 0x00) {
          socket.off('data', onData)
          finish(new Error('SOCKS5 proxy authentication failed'))
          return
        }
        sendConnectRequest()
      }

      if (stage === 'connect') {
        if (buffer.length < 4) return
        const ver = buffer[0]
        const rep = buffer[1]
        const atyp = buffer[3]
        let needed = 4
        if (atyp === 0x01) {
          needed += 4 + 2
        } else if (atyp === 0x03) {
          if (buffer.length < 5) return
          needed += 1 + buffer[4] + 2
        } else if (atyp === 0x04) {
          needed += 16 + 2
        } else {
          socket.off('data', onData)
          finish(new Error(`SOCKS5 unsupported ATYP: ${atyp}`))
          return
        }

        if (buffer.length < needed) return
        if (ver !== 0x05 || rep !== 0x00) {
          socket.off('data', onData)
          finish(new Error(`SOCKS5 CONNECT failed with reply code 0x${rep.toString(16)}`))
          return
        }

        const remainder = buffer.subarray(needed)
        socket.off('data', onData)
        if (remainder.length > 0) {
          socket.unshift(remainder)
        }
        finish(undefined, socket)
      }
    }

    socket.on('data', onData)
  })
}

export function createProxyAgent(proxyUrl: string, isHttpsTarget: boolean): http.Agent {
  const parsed = new URL(proxyUrl)
  const isSocks = parsed.protocol === 'socks5:' || parsed.protocol === 'socks5h:'

  const BaseAgent = isHttpsTarget ? https.Agent : http.Agent
  const agent = new BaseAgent({ keepAlive: false })

  ;(agent as any).createConnection = (
    options: { host?: string; hostname?: string; port?: number | string; servername?: string },
    callback: (err: Error | null, socket?: net.Socket) => void
  ) => {
    const targetHost = options.host || options.hostname || ''
    const targetPort = Number(options.port) || (isHttpsTarget ? 443 : 80)

    const tunnelPromise = isSocks
      ? connectViaSocks5Proxy(parsed, targetHost, targetPort)
      : connectViaHttpProxy(parsed, targetHost, targetPort)

    tunnelPromise
      .then((tunnelSocket) => {
        if (!isHttpsTarget) {
          callback(null, tunnelSocket)
          return
        }
        const tlsSocket = tls.connect({
          socket: tunnelSocket,
          servername: options.servername || targetHost,
          rejectUnauthorized: (options as any).rejectUnauthorized !== false,
        })
        callback(null, tlsSocket)
      })
      .catch((err) => {
        callback(err instanceof Error ? err : new Error(String(err)))
      })
  }

  return agent
}

export class OutboundProxyPool {
  private config: OutboundProxyPoolConfig = { ...DEFAULT_OUTBOUND_PROXY_POOL_CONFIG }
  private roundRobinIndex = 0
  private cooldowns = new Map<string, number>() // proxyUrl -> clearsAt
  private agentCache = new Map<string, http.Agent>()

  configure(config?: Partial<OutboundProxyPoolConfig>): void {
    const urls = parseProxyUrlList(config?.urls)
    this.config = {
      enabled: Boolean(config?.enabled && urls.length > 0),
      urls,
      strategy: config?.strategy === 'random' ? 'random' : 'round-robin',
      cooldownSeconds:
        typeof config?.cooldownSeconds === 'number' && config.cooldownSeconds > 0
          ? config.cooldownSeconds
          : 60,
      providerOverrides: config?.providerOverrides,
    }
  }

  /**
   * Resolve active proxy list: configured UI pool takes precedence, otherwise falls back to
   * QUOTA2API_PROXY_URLS or PROXY_URL environment variables (comma/newline separated).
   */
  getEffectiveUrls(providerId?: string): string[] {
    if (providerId && this.config.providerOverrides?.[providerId]?.length) {
      const overrideUrls = parseProxyUrlList(this.config.providerOverrides[providerId])
      if (overrideUrls.length > 0) return overrideUrls
    }

    if (this.config.enabled && this.config.urls.length > 0) {
      return this.config.urls
    }

    const envRaw = process.env.QUOTA2API_PROXY_URLS || process.env.PROXY_URL || ''
    if (envRaw.trim()) {
      return parseProxyUrlList(envRaw)
    }

    return []
  }

  selectProxy(providerId?: string, now: number = Date.now()): string | null {
    const urls = this.getEffectiveUrls(providerId)
    if (urls.length === 0) return null

    // Filter out proxies currently in cooldown
    const healthy: string[] = []
    for (const url of urls) {
      const clearsAt = this.cooldowns.get(url)
      if (!clearsAt || clearsAt <= now) {
        if (clearsAt) this.cooldowns.delete(url)
        healthy.push(url)
      }
    }

    const pool = healthy.length > 0 ? healthy : urls
    if (this.config.strategy === 'random') {
      const idx = Math.floor(Math.random() * pool.length)
      return pool[idx]
    }

    const selected = pool[this.roundRobinIndex % pool.length]
    this.roundRobinIndex = (this.roundRobinIndex + 1) % pool.length
    return selected
  }

  markProxyFailed(proxyUrl: string, cooldownSeconds?: number, now: number = Date.now()): void {
    if (!proxyUrl) return
    const sec = cooldownSeconds && cooldownSeconds > 0 ? cooldownSeconds : this.config.cooldownSeconds || 60
    this.cooldowns.set(proxyUrl, now + sec * 1000)
  }

  clearProxyCooldown(proxyUrl?: string): void {
    if (!proxyUrl) {
      this.cooldowns.clear()
    } else {
      this.cooldowns.delete(proxyUrl)
    }
  }

  isProxyInCooldown(proxyUrl: string, now: number = Date.now()): boolean {
    const clearsAt = this.cooldowns.get(proxyUrl)
    if (!clearsAt) return false
    if (clearsAt <= now) {
      this.cooldowns.delete(proxyUrl)
      return false
    }
    return true
  }

  getAgent(proxyUrl: string, isHttpsTarget: boolean): http.Agent {
    const cacheKey = `${isHttpsTarget ? 'https' : 'http'}|${proxyUrl}`
    let agent = this.agentCache.get(cacheKey)
    if (agent) {
      // Refresh LRU order
      this.agentCache.delete(cacheKey)
      this.agentCache.set(cacheKey, agent)
      return agent
    }
    if (this.agentCache.size >= MAX_AGENT_CACHE_SIZE) {
      const oldestKey = this.agentCache.keys().next().value
      if (oldestKey !== undefined) {
        const oldestAgent = this.agentCache.get(oldestKey)
        oldestAgent?.destroy()
        this.agentCache.delete(oldestKey)
      }
    }
    agent = createProxyAgent(proxyUrl, isHttpsTarget)
    this.agentCache.set(cacheKey, agent)
    return agent
  }

  getStatus(now: number = Date.now()): {
    enabled: boolean
    urls: string[]
    strategy: ProxyPoolStrategy
    cooldowns: Record<string, number>
  } {
    const urls = this.getEffectiveUrls().map((url) => maskProxyUrl(url))
    const cooldowns: Record<string, number> = {}
    for (const [url, clearsAt] of this.cooldowns.entries()) {
      if (clearsAt > now) {
        cooldowns[maskProxyUrl(url)] = Math.ceil((clearsAt - now) / 1000)
      } else {
        this.cooldowns.delete(url)
      }
    }
    return {
      enabled: urls.length > 0,
      urls,
      strategy: this.config.strategy,
      cooldowns,
    }
  }
}

export const outboundProxyPool = new OutboundProxyPool()

const INSTALLED_SYMBOL = Symbol('quota2api_outbound_proxy_installed')

export function installOutboundProxyInterceptors(axiosClient: AxiosInstance): void {
  if ((axiosClient as any)[INSTALLED_SYMBOL]) return
  ;(axiosClient as any)[INSTALLED_SYMBOL] = true

  axiosClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    // Do not override explicit caller-provided agents or proxy settings
    if (config.httpAgent || config.httpsAgent || config.proxy === false) {
      return config
    }

    let fullUrl = config.url || ''
    if (config.baseURL) {
      try {
        fullUrl = new URL(config.url || '', config.baseURL).toString()
      } catch {
        fullUrl = config.url || ''
      }
    }

    if (!fullUrl || isLocalhostTarget(fullUrl)) {
      return config
    }

    const providerId: string | undefined =
      (config as any).__quota2apiProviderId ||
      (config.headers as any)?.['x-quota2api-provider-id']
    if (config.headers && 'x-quota2api-provider-id' in (config.headers as any)) {
      delete (config.headers as any)['x-quota2api-provider-id']
    }

    const proxyUrl = outboundProxyPool.selectProxy(providerId)
    if (!proxyUrl) {
      return config
    }

    const isHttps = fullUrl.startsWith('https://')
    config.proxy = false
    if (isHttps) {
      config.httpsAgent = outboundProxyPool.getAgent(proxyUrl, true)
    } else {
      config.httpAgent = outboundProxyPool.getAgent(proxyUrl, false)
    }
    ;(config as any).__quota2apiProxyUrl = proxyUrl
    return config
  })

  axiosClient.interceptors.response.use(
    (response) => response,
    (error) => {
      const proxyUrl: string | undefined = error?.config?.__quota2apiProxyUrl
      if (proxyUrl) {
        const status: number | undefined = error?.response?.status
        const code: string | undefined = error?.code
        const errMsg = typeof error?.message === 'string' ? error.message : ''
        const isProxyHandshakeFailure =
          /HTTP proxy CONNECT|SOCKS5/i.test(errMsg)
        const isProxyOrNetworkFailure =
          status === 407 ||
          status === 502 ||
          status === 503 ||
          isProxyHandshakeFailure ||
          code === 'ECONNREFUSED' ||
          code === 'ECONNRESET' ||
          code === 'ETIMEDOUT' ||
          code === 'ENOTFOUND' ||
          code === 'EHOSTUNREACH' ||
          code === 'EAI_AGAIN' ||
          code === 'EPIPE'

        if (isProxyOrNetworkFailure) {
          outboundProxyPool.markProxyFailed(proxyUrl)
        }
      }
      return Promise.reject(error)
    }
  )
}
