import { getElectronModule } from '../runtime/env'

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:'])

/**
 * Validate whether a URL is safe to hand off to the OS default browser.
 * Only http: and https: URLs are permitted to prevent file://, smb://, or custom scheme execution.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return false
  }
  try {
    const parsed = new URL(rawUrl.trim())
    return ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)
  } catch {
    return false
  }
}

/**
 * Open an external URL only if it passes protocol validation.
 */
export async function openSafeExternalUrl(rawUrl: string): Promise<boolean> {
  if (!isSafeExternalUrl(rawUrl)) {
    console.warn('[Security] Blocked unsafe external URL:', rawUrl)
    return false
  }
  const electron = getElectronModule()
  if (electron?.shell) {
    await electron.shell.openExternal(rawUrl.trim())
  }
  return true
}
