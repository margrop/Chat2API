/**
 * Singleton CheckinManager wired to StoreManager for Electron Main Process
 */

import { storeManager } from '../store/store'
import { CheckinManager, CheckinStoreBridge, normalizeCheckinConfig } from './scheduler'

const storeBridge: CheckinStoreBridge = {
  getConfig: () => normalizeCheckinConfig(storeManager.getConfig().checkinConfig),
  updateConfig: (updates) => {
    const current = storeBridge.getConfig()
    const next = normalizeCheckinConfig({ ...current, ...updates })
    storeManager.updateConfig({ checkinConfig: next })
    return next
  },
  getAccounts: () => storeManager.getAccounts(true),
  getAccountById: (id) => storeManager.getAccountById(id, true),
  updateAccount: (id, updates) => storeManager.updateAccount(id, updates),
  addLog: (level, message, data) => {
    storeManager.addLog(level, message, data)
  },
}

export const checkinManager = new CheckinManager({ store: storeBridge })
export { CheckinManager, normalizeCheckinConfig }
export type { CheckinStoreBridge }
