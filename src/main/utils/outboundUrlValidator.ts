import { promises as dns } from 'node:dns'
import { isIP } from 'node:net'

export const DEFAULT_ALLOWED_OUTBOUND_PROTOCOLS = new Set(['http:', 'https:'])

export interface OutboundUrlValidationOptions {
  allowedProtocols?: Set<string>
  allowPrivateNetwork?: boolean
  dnsLookup?: (hostname: string) => Promise<Array<{ address: string; family: number }>>
}

export interface OutboundUrlValidationResult {
  valid: boolean
  error?: string
  parsed?: URL
}

export function isPrivateNetworkAllowed(): boolean {
  const raw = (process.env.QUOTA2API_ALLOW_PRIVATE_NETWORK || '').trim().toLowerCase()
  return raw === '1' || raw === 'true' || raw === 'yes'
}

function normalizeHostname(rawHost: string): string {
  return rawHost.trim().toLowerCase().replace(/^\[/, '').replace(/\]$/, '').replace(/\.$/, '')
}

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  let value = 0
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null
    const octet = Number(part)
    if (octet < 0 || octet > 255) return null
    value = ((value << 8) | octet) >>> 0
  }
  return value
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const num = parseIpv4ToInt(ip)
  if (num === null) return true

  const a = (num >>> 24) & 0xff
  const b = (num >>> 16) & 0xff

  // 0.0.0.0/8 (unspecified / current network)
  if (a === 0) return true
  // 10.0.0.0/8 (RFC1918)
  if (a === 10) return true
  // 100.64.0.0/10 (CGNAT)
  if (a === 100 && b >= 64 && b <= 127) return true
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true
  // 169.254.0.0/16 (link-local & cloud metadata 169.254.169.254)
  if (a === 169 && b === 254) return true
  // 172.16.0.0/12 (RFC1918)
  if (a === 172 && b >= 16 && b <= 31) return true
  // 192.168.0.0/16 (RFC1918)
  if (a === 192 && b === 168) return true
  // 192.0.0.0/24, 192.0.2.0/24, 198.18.0.0/15, 224.0.0.0/4 (multicast), 240.0.0.0/4 (reserved)
  if (a === 192 && b === 0) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a >= 224) return true

  return false
}

function extractMappedIpv4FromIpv6(normalizedIpv6: string): string | null {
  const lower = normalizedIpv6.toLowerCase()
  // Dotted form: ::ffff:127.0.0.1
  const dottedMatch = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(lower)
  if (dottedMatch) {
    return dottedMatch[1]
  }
  // Hex form: ::ffff:7f00:1 or 0:0:0:0:0:ffff:7f00:0001
  const hexMatch = /^(?:::ffff:|(?:0+:){5}ffff:)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lower)
  if (hexMatch) {
    const hi = parseInt(hexMatch[1], 16)
    const lo = parseInt(hexMatch[2], 16)
    return `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`
  }
  return null
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = normalizeHostname(rawIp).split('%')[0]
  const version = isIP(cleaned)
  if (version === 4) {
    return isPrivateOrReservedIpv4(cleaned)
  }
  if (version === 6) {
    const lower = cleaned.toLowerCase()
    if (lower === '::' || lower === '::1' || lower === '0:0:0:0:0:0:0:0' || lower === '0:0:0:0:0:0:0:1') {
      return true
    }
    const mappedIpv4 = extractMappedIpv4FromIpv6(lower)
    if (mappedIpv4) {
      return isPrivateOrReservedIpv4(mappedIpv4)
    }
    const firstHextet = lower.split(':')[0]
    if (firstHextet) {
      const value = parseInt(firstHextet, 16)
      if (!Number.isNaN(value)) {
        // fc00::/7 (Unique Local Address)
        if ((value & 0xfe00) === 0xfc00) return true
        // fe80::/10 (Link-Local)
        if ((value & 0xffc0) === 0xfe80) return true
        // ff00::/8 (Multicast)
        if ((value & 0xff00) === 0xff00) return true
      }
    }
    return false
  }
  return false
}

export function isBlockedHostname(rawHost: string): boolean {
  const host = normalizeHostname(rawHost)
  if (!host) return true
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host === 'instance-data' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true
  }
  return false
}

/**
 * Synchronous outbound URL validation (protocol + hostname + literal IP checks).
 * Blocks loopback, link-local (169.254.0.0/16), RFC1918, and IPv6 ULA unless
 * allowPrivateNetwork is true or QUOTA2API_ALLOW_PRIVATE_NETWORK=true.
 */
export function validateOutboundUrlSync(
  rawUrl: string,
  options: OutboundUrlValidationOptions = {},
): OutboundUrlValidationResult {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return { valid: false, error: 'URL cannot be empty' }
  }

  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    return { valid: false, error: 'Invalid URL format' }
  }

  const allowedProtocols = options.allowedProtocols ?? DEFAULT_ALLOWED_OUTBOUND_PROTOCOLS
  if (!allowedProtocols.has(parsed.protocol)) {
    const list = Array.from(allowedProtocols).map((p) => `${p}//`).join(' or ')
    return { valid: false, error: `URL must use ${list}` }
  }

  if (!parsed.hostname) {
    return { valid: false, error: 'URL hostname cannot be empty' }
  }

  const allowPrivate = options.allowPrivateNetwork ?? isPrivateNetworkAllowed()
  if (!allowPrivate) {
    const host = normalizeHostname(parsed.hostname)
    if (isBlockedHostname(host)) {
      return {
        valid: false,
        error: `Outbound requests to private or local host "${host}" are blocked (set QUOTA2API_ALLOW_PRIVATE_NETWORK=true to allow)`,
      }
    }
    if (isIP(host) !== 0 && isPrivateOrReservedIp(host)) {
      return {
        valid: false,
        error: `Outbound requests to private, loopback, or link-local IP "${host}" are blocked (set QUOTA2API_ALLOW_PRIVATE_NETWORK=true to allow)`,
      }
    }
  }

  return { valid: true, parsed }
}

/**
 * Asynchronous outbound URL validation with DNS resolution check to prevent
 * DNS rebinding / hostname-to-private-IP SSRF bypasses.
 */
export async function validateOutboundUrl(
  rawUrl: string,
  options: OutboundUrlValidationOptions = {},
): Promise<OutboundUrlValidationResult> {
  const syncResult = validateOutboundUrlSync(rawUrl, options)
  if (!syncResult.valid || !syncResult.parsed) {
    return syncResult
  }

  const allowPrivate = options.allowPrivateNetwork ?? isPrivateNetworkAllowed()
  if (allowPrivate) {
    return syncResult
  }

  const host = normalizeHostname(syncResult.parsed.hostname)
  if (isIP(host) !== 0) {
    return syncResult
  }

  const lookupFn =
    options.dnsLookup ??
    ((h: string) => dns.lookup(h, { all: true }))

  try {
    const addresses = await lookupFn(host)
    if (!addresses || addresses.length === 0) {
      return { valid: false, error: `Unable to resolve host "${host}"` }
    }
    for (const entry of addresses) {
      if (isPrivateOrReservedIp(entry.address)) {
        return {
          valid: false,
          error: `Host "${host}" resolved to blocked private/local IP "${entry.address}" (set QUOTA2API_ALLOW_PRIVATE_NETWORK=true to allow)`,
        }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      valid: false,
      error: `DNS resolution failed for "${host}": ${message}`,
    }
  }

  return syncResult
}
