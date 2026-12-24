if (!Array.prototype.toReversed) {
  Object.defineProperty(Array.prototype, "toReversed", {
    value() { return [...this].reverse() },
    configurable: true,
    writable: true,
  })
}

const fs = require('fs')
const os = require('os')
const path = require('path')

const userDataDir =
  process.env.QUOTA2API_E2E_USER_DATA ||
  fs.mkdtempSync(path.join(os.tmpdir(), 'quota2api-e2e-store-'))

module.exports = {
  app: {
    getPath(name) {
      if (name === 'userData' || name === 'appData') return userDataDir
      return os.tmpdir()
    },
    getVersion() {
      return '1.4.1-e2e'
    },
    isPackaged: false,
    on() {},
  },
  safeStorage: {
    isEncryptionAvailable() {
      return false
    },
    encryptString(str) {
      return Buffer.from(str, 'utf8')
    },
    decryptString(buf) {
      return Buffer.from(buf).toString('utf8')
    },
  },
  shell: {
    openExternal: async () => {},
  },
  BrowserWindow: class MockBrowserWindow {
    static getAllWindows() {
      return []
    }
  },
  ipcMain: {
    handle() {},
    on() {},
  },
  net: {},
}
