const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { builtinModules } = require('node:module')

const ROOT = path.resolve(__dirname, '../..')

function collectMainDeps() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  const deps = new Set(Object.keys(pkg.dependencies || {}))
  const used = new Set()

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (/\.(ts|js|mjs|cjs)$/.test(entry.name)) {
        const code = fs.readFileSync(full, 'utf8')
        for (const m of code.matchAll(/(?:from\s+|import\s*\(|require\s*\()['"]([^'"./][^'"]*)['"]/g)) {
          const spec = m[1]
          const name = spec.startsWith('@')
            ? spec.split('/').slice(0, 2).join('/')
            : spec.split('/')[0]
          if (deps.has(name) && !builtinModules.includes(name)) {
            used.add(name)
          }
        }
      }
    }
  }

  walk(path.join(ROOT, 'src/main'))
  return [...used].sort()
}

function collectExcludedDeps() {
  const config = fs.readFileSync(path.join(ROOT, 'electron.vite.config.ts'), 'utf8')
  const match = config.match(/externalizeDepsPlugin\(\{\s*exclude:\s*\[([\s\S]*?)\]\s*\}\)/)
  assert.ok(match, 'Expected externalizeDepsPlugin({ exclude: [...] }) in electron.vite.config.ts')
  return new Set([...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]))
}

test('all main-process runtime dependencies are excluded from externalizeDepsPlugin', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  const files = pkg.build?.files || []
  if (!files.includes('!node_modules/**/*')) {
    return
  }

  const used = collectMainDeps()
  const excluded = collectExcludedDeps()
  const missing = used.filter((dep) => !excluded.has(dep))

  assert.deepEqual(
    missing,
    [],
    `Packaged app excludes node_modules/**/*, so these src/main dependencies must be listed in electron.vite.config.ts exclude: ${missing.join(', ')}`
  )
})
