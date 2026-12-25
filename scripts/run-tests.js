#!/usr/bin/env node
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { spawnSync } = require('node:child_process')

const ROOT_DIR = path.resolve(__dirname, '..')
const TESTS_DIR = path.join(ROOT_DIR, 'tests')
const CACHE_ROOT = path.join(ROOT_DIR, 'node_modules', '.cache', 'quota2api-tests')
const ELECTRON_MOCK_PATH = path.join(TESTS_DIR, 'e2e', 'helpers', 'electron-mock.cjs')
const ELECTRON_STORE_MOCK_PATH = path.join(TESTS_DIR, 'e2e', 'helpers', 'electron-store-mock.cjs')

function walkFiles(dir) {
  const results = []
  if (!fs.existsSync(dir)) return results
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(full))
    } else {
      results.push(full)
    }
  }
  return results
}

function makeTempDir(prefix) {
  fs.mkdirSync(CACHE_ROOT, { recursive: true })
  return fs.mkdtempSync(path.join(CACHE_ROOT, `${prefix}-`))
}

function getEsbuild() {
  try {
    return require('esbuild')
  } catch (err) {
    console.error('[test-runner] Failed to load esbuild from node_modules:', err.message)
    process.exit(1)
  }
}

async function bundleTsTest(esbuild, inputFile, outDir, options = {}) {
  const rel = path.relative(TESTS_DIR, inputFile)
  const safeName = rel.replace(/[/\\]/g, '__').replace(/\.ts$/, '.cjs')
  const outfile = path.join(outDir, safeName)

  const plugins = []
  if (options.mockElectron) {
    plugins.push({
      name: 'mock-electron',
      setup(build) {
        build.onResolve({ filter: /^electron$/ }, () => ({
          path: ELECTRON_MOCK_PATH,
        }))
        build.onResolve({ filter: /^electron-store$/ }, () => ({
          path: ELECTRON_STORE_MOCK_PATH,
        }))
      },
    })
  }

  // Keep node_modules packages external (except electron when mocked) so runtime behavior matches Node directly
  plugins.push({
    name: 'externalize-packages',
    setup(build) {
      build.onResolve({ filter: /^[^./]/ }, (args) => {
        if (options.mockElectron && (args.path === 'electron' || args.path === 'electron-store')) {
          return null
        }
        if (path.isAbsolute(args.path)) {
          return null
        }
        return { path: args.path, external: true }
      })
    },
  })

  await esbuild.build({
    entryPoints: [inputFile],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    sourcemap: 'inline',
    define: {
      'import.meta.url': JSON.stringify(pathToFileURL(inputFile).href),
    },
    plugins,
    logLevel: 'silent',
  })

  return outfile
}

function runCommand(cmd, args, extraEnv = {}) {
  const nodeModulesPath = path.join(ROOT_DIR, 'node_modules')
  const existingNodePath = process.env.NODE_PATH
  const nodePath = existingNodePath
    ? `${nodeModulesPath}${path.delimiter}${existingNodePath}`
    : nodeModulesPath

  const res = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: { ...process.env, NODE_PATH: nodePath, ...extraEnv },
  })
  if (res.error) {
    console.error(`[test-runner] Failed to spawn ${cmd}:`, res.error.message)
    return 1
  }
  return res.status ?? 1
}

function hasXvfbRun() {
  if (process.platform !== 'linux') return false
  const check = spawnSync('which', ['xvfb-run'], { stdio: 'ignore' })
  return check.status === 0
}

async function runUnitTests() {
  const allFiles = walkFiles(TESTS_DIR).filter(
    (f) => !f.startsWith(path.join(TESTS_DIR, 'e2e') + path.sep)
  )
  const jsTests = allFiles.filter((f) => f.endsWith('.test.js') || f.endsWith('.test.mjs')).sort()
  const tsTests = allFiles.filter((f) => f.endsWith('.test.ts')).sort()

  const tmpDir = makeTempDir('unit')
  try {
    const esbuild = getEsbuild()
    const bundledTsTests = await Promise.all(
      tsTests.map((f) => bundleTsTest(esbuild, f, tmpDir, { mockElectron: true }))
    )
    const testFiles = [...jsTests, ...bundledTsTests]
    console.log(
      `[test-runner] Running ${testFiles.length} unit test files (${jsTests.length} JS/MJS, ${tsTests.length} TS)...`
    )
    return runCommand(process.execPath, ['--test', ...testFiles])
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function runHttpE2E() {
  const entry = path.join(TESTS_DIR, 'e2e', 'proxy-and-checkin.e2e.test.ts')
  const tmpDir = makeTempDir('e2e-http')
  try {
    const esbuild = getEsbuild()
    const bundled = await bundleTsTest(esbuild, entry, tmpDir, { mockElectron: true })
    console.log('[test-runner] Running P0 HTTP Proxy & Auto Check-in E2E tests...')
    return runCommand(process.execPath, ['--test', bundled])
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function runWebE2E() {
  const entry = path.join(TESTS_DIR, 'e2e', 'web-server.e2e.test.ts')
  const tmpDir = makeTempDir('e2e-web')
  try {
    const esbuild = getEsbuild()
    const bundled = await bundleTsTest(esbuild, entry, tmpDir, { mockElectron: true })
    console.log('[test-runner] Running P0 Web / Docker Server E2E tests...')
    return runCommand(process.execPath, ['--test', bundled])
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function runElectronE2E() {
  const entry = path.join(TESTS_DIR, 'e2e', 'electron-app.e2e.mjs')
  const mainBuilt = path.join(ROOT_DIR, 'out', 'main', 'index.js')
  if (!fs.existsSync(mainBuilt)) {
    console.error('[test-runner] Built Electron app not found. Run "npm run build" before test:e2e:electron.')
    return 1
  }

  console.log('[test-runner] Running P1 Electron + Playwright Desktop GUI E2E tests...')
  if (process.platform === 'linux' && !process.env.DISPLAY && hasXvfbRun()) {
    return runCommand('xvfb-run', ['-a', process.execPath, '--test', entry])
  }
  return runCommand(process.execPath, ['--test', entry])
}

async function main() {
  const mode = process.argv[2] || 'unit'
  let exitCode = 0

  if (mode === 'unit') {
    exitCode = await runUnitTests()
  } else if (mode === 'e2e:http') {
    exitCode = await runHttpE2E()
  } else if (mode === 'e2e:web') {
    exitCode = await runWebE2E()
  } else if (mode === 'e2e:electron') {
    exitCode = runElectronE2E()
  } else if (mode === 'e2e') {
    exitCode = await runHttpE2E()
    if (exitCode === 0) {
      exitCode = await runWebE2E()
    }
    if (exitCode === 0) {
      exitCode = runElectronE2E()
    }
  } else if (mode === 'all') {
    exitCode = await runUnitTests()
    if (exitCode === 0) exitCode = await runHttpE2E()
    if (exitCode === 0) exitCode = await runWebE2E()
    if (exitCode === 0) exitCode = runElectronE2E()
  } else {
    console.error(`[test-runner] Unknown mode "${mode}". Use: unit | e2e:http | e2e:web | e2e:electron | e2e | all`)
    exitCode = 1
  }

  process.exit(exitCode)
}

main().catch((err) => {
  console.error('[test-runner] Unhandled error:', err)
  process.exit(1)
})
