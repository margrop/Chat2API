#!/usr/bin/env node

const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')

const ROOT_DIR = path.resolve(__dirname, '..')
const ENTRY_FILE = path.join(ROOT_DIR, 'src', 'web', 'cli.ts')
const OUT_DIR = path.join(ROOT_DIR, 'out', 'web')
const OUT_FILE = path.join(OUT_DIR, 'server.cjs')

const ELECTRON_STUB_PLUGIN = {
  name: 'stub-electron-for-web',
  setup(build) {
    // Stub desktop-only packages so the standalone Docker/Web bundle never requires Electron
    build.onResolve({ filter: /^(electron|electron-store|electron-updater)$/ }, (args) => ({
      path: args.path,
      namespace: 'electron-web-stub',
    }))
    build.onLoad({ filter: /.*/, namespace: 'electron-web-stub' }, () => ({
      contents: 'module.exports = {};',
      loader: 'js',
    }))
  },
}

async function buildWebServer() {
  fs.mkdirSync(OUT_DIR, { recursive: true })

  await esbuild.build({
    entryPoints: [ENTRY_FILE],
    outfile: OUT_FILE,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    sourcemap: true,
    minify: false,
    plugins: [ELECTRON_STUB_PLUGIN],
    logLevel: 'info',
  })

  console.log(`[build-web] Built standalone Web server bundle: ${path.relative(ROOT_DIR, OUT_FILE)}`)
}

buildWebServer().catch((err) => {
  console.error('[build-web] Failed to build Web server:', err)
  process.exit(1)
})
