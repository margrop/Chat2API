import net from 'net'

/**
 * Validate host and port options for binding the proxy server.
 * Returns an error message string if invalid, or null if valid.
 */
export function validateProxyBindOptions(port?: unknown, host?: unknown): string | null {
  if (port !== undefined) {
    if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
      return 'Invalid port: must be an integer between 1 and 65535'
    }
  }
  if (host !== undefined) {
    if (typeof host !== 'string') {
      return 'Invalid host: must be a string'
    }
    const trimmed = host.trim()
    if (!trimmed || trimmed.length > 255 || /[\r\n\s]/.test(trimmed)) {
      return 'Invalid host: must be a valid IP address or localhost'
    }
    const unbracketed = trimmed.replace(/^\[|\]$/g, '')
    if (unbracketed.toLowerCase() !== 'localhost' && net.isIP(unbracketed) === 0) {
      return 'Invalid host: must be localhost or a valid IPv4/IPv6 address'
    }
  }
  return null
}
