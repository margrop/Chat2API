const path = require('node:path')
const os = require('node:os')

function clone(val) {
  if (val === undefined) return undefined
  return JSON.parse(JSON.stringify(val))
}

class ElectronStoreMock {
  constructor(options = {}) {
    this._data = clone(options.defaults || {})
    this.path = path.join(os.tmpdir(), `${options.name || 'quota2api-test-store'}.json`)
  }

  get store() {
    return this._data
  }

  set store(value) {
    this._data = clone(value || {})
  }

  get(key, defaultValue) {
    if (!key) return this._data
    const parts = String(key).split('.')
    let cur = this._data
    for (const part of parts) {
      if (cur == null || typeof cur !== 'object' || !(part in cur)) {
        return defaultValue
      }
      cur = cur[part]
    }
    return cur === undefined ? defaultValue : cur
  }

  set(key, value) {
    if (typeof key === 'object' && key !== null) {
      this._data = { ...this._data, ...clone(key) }
      return
    }
    const parts = String(key).split('.')
    let cur = this._data
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i]
      if (cur[part] == null || typeof cur[part] !== 'object') {
        cur[part] = {}
      }
      cur = cur[part]
    }
    cur[parts[parts.length - 1]] = value === undefined ? undefined : clone(value)
  }

  has(key) {
    return this.get(key) !== undefined
  }

  delete(key) {
    const parts = String(key).split('.')
    let cur = this._data
    for (let i = 0; i < parts.length - 1; i++) {
      if (cur == null || typeof cur !== 'object') return
      cur = cur[parts[i]]
    }
    if (cur && typeof cur === 'object') {
      delete cur[parts[parts.length - 1]]
    }
  }

  clear() {
    this._data = {}
  }
}

module.exports = ElectronStoreMock
module.exports.default = ElectronStoreMock
