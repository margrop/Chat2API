import os from 'os'
import path from 'path'

export type ElectronModule = typeof import('electron')

let cachedElectron: ElectronModule | null | undefined

/**
 * Returns true when running inside the standalone Docker / Node Web server.
 */
export function isWebRuntime(): boolean {
  return process.env.QUOTA2API_RUNTIME === 'web'
}

/**
 * Returns true when running inside an Electron process.
 */
export function isElectronRuntime(): boolean {
  return Boolean(process.versions && (process.versions as Record<string, string | undefined>).electron)
}

/**
 * Safely loads the `electron` module when available (Electron runtime or test mocks).
 * Returns null in standalone Node / Docker Web mode where Electron is not present.
 */
export function getElectronModule(): ElectronModule | null {
  if (isWebRuntime()) {
    return null
  }
  if (cachedElectron !== undefined) {
    return cachedElectron
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('electron')
    if (mod && typeof mod === 'object') {
      cachedElectron = mod as ElectronModule
      return cachedElectron
    }
  } catch {
    // Not running in Electron
  }
  cachedElectron = null
  return null
}

/**
 * Resolves the persistent data directory.
 * Uses QUOTA2API_DATA_DIR when set (e.g. /data in Docker), otherwise ~/.quota2api.
 */
export function getAppDataDir(): string {
  const configured = process.env.QUOTA2API_DATA_DIR?.trim()
  if (configured) {
    return path.resolve(configured)
  }
  return path.join(os.homedir(), '.quota2api')
}
