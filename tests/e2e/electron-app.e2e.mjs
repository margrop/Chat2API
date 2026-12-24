import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '../..')
const MAIN_ENTRY = path.join(ROOT_DIR, 'out/main/index.js')

const EXPECTED_BUILTIN_PROVIDERS = [
  'deepseek',
  'glm',
  'kimi',
  'minimax',
  'mimo',
  'perplexity',
  'qwen',
  'qwen-ai',
  'zai',
  'modelscope',
  'longcat',
  'quwork',
  'workbuddy',
  'trae',
  'qoder',
  'doubao',
]

const EXPECTED_CHECKIN_PROVIDERS = [
  'minimax',
  'workbuddy',
  'trae',
  'qoder',
  'quwork',
  'doubao',
  'modelscope',
  'longcat',
]

test('P1 Electron GUI E2E: launch app, verify preload bridge, 16 providers, 8 check-in providers, and Settings -> Auto Check-in UI', { timeout: 90000 }, async () => {
  assert.equal(
    fs.existsSync(MAIN_ENTRY),
    true,
    `Built Electron main entry not found at ${MAIN_ENTRY}. Run "npm run build" first.`
  )

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quota2api-electron-e2e-'))
  const xdgConfigDir = path.join(userDataDir, 'xdg-config')
  const xdgDataDir = path.join(userDataDir, 'xdg-data')
  fs.mkdirSync(xdgConfigDir, { recursive: true })
  fs.mkdirSync(xdgDataDir, { recursive: true })

  let app = null
  const pageErrors = []

  try {
    app = await electron.launch({
      args: [
        MAIN_ENTRY,
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        `--user-data-dir=${userDataDir}`,
      ],
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        HOME: userDataDir,
        XDG_CONFIG_HOME: xdgConfigDir,
        XDG_DATA_HOME: xdgDataDir,
        ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
      },
      timeout: 45000,
    })

    const window = await app.firstWindow({ timeout: 45000 })
    window.on('pageerror', (err) => {
      pageErrors.push(err.message || String(err))
    })

    await window.waitForLoadState('domcontentloaded')
    await window.waitForSelector('aside nav a', { timeout: 20000 })

    // 1. Verify preload window.electronAPI bridge and built-in catalogs
    const bridgeCheck = await window.evaluate(async () => {
      const api = window.electronAPI
      if (!api) return { hasApi: false }
      const builtin = await api.providers.getBuiltin()
      const checkinStatus = await api.checkin.getStatus()
      const checkinConfig = await api.checkin.getConfig()
      return {
        hasApi: true,
        builtinIds: Array.isArray(builtin) ? builtin.map((p) => p.id) : [],
        supportedCheckinProviders: checkinStatus?.supportedProviders || [],
        checkinConfig,
      }
    })

    assert.equal(bridgeCheck.hasApi, true, 'window.electronAPI should be exposed by preload')
    assert.equal(
      bridgeCheck.builtinIds.length,
      16,
      `Expected 16 built-in providers, got ${bridgeCheck.builtinIds.length}: ${bridgeCheck.builtinIds.join(', ')}`
    )
    for (const id of EXPECTED_BUILTIN_PROVIDERS) {
      assert.equal(
        bridgeCheck.builtinIds.includes(id),
        true,
        `Built-in provider "${id}" missing from window.electronAPI.providers.getBuiltin()`
      )
    }

    assert.equal(
      bridgeCheck.supportedCheckinProviders.length,
      8,
      `Expected 8 supported check-in providers, got ${bridgeCheck.supportedCheckinProviders.length}`
    )
    for (const id of EXPECTED_CHECKIN_PROVIDERS) {
      assert.equal(
        bridgeCheck.supportedCheckinProviders.includes(id),
        true,
        `Check-in provider "${id}" missing from window.electronAPI.checkin.getStatus()`
      )
    }

    // 2. Navigate to Providers page via Sidebar and verify providers render
    await window.locator('aside nav a[href="#/providers"]').click()
    await window.waitForTimeout(400)
    const providersBodyText = await window.locator('main').innerText()
    assert.ok(providersBodyText.length > 20, 'Providers page main content should render')

    // 3. Navigate to Settings page -> Auto Check-in tab
    await window.locator('aside nav a[href="#/settings"]').click()
    await window.waitForSelector('[role="tablist"]', { timeout: 10000 })

    const tabs = window.locator('[role="tablist"] [role="tab"]')
    const tabCount = await tabs.count()
    assert.equal(tabCount, 7, `Expected 7 settings tabs (including Auto Check-in and Health Monitor), got ${tabCount}`)

    // Click the 6th tab (CheckinSettings)
    await tabs.nth(5).click()
    await window.waitForSelector('#checkin-interval', { timeout: 10000 })

    // Verify interval and jitter inputs exist and have valid defaults
    const intervalValue = await window.locator('#checkin-interval').inputValue()
    const jitterValue = await window.locator('#checkin-jitter').inputValue()
    assert.ok(Number(intervalValue) >= 15, `Expected interval >= 15, got ${intervalValue}`)
    assert.ok(Number(jitterValue) >= 0, `Expected jitter >= 0, got ${jitterValue}`)

    // Toggle Auto Check-in switch twice (disable -> re-enable) and verify IPC persistence
    const enabledSwitch = window.locator('[role="switch"]').first()
    const initialChecked = await enabledSwitch.getAttribute('aria-checked')
    await enabledSwitch.click()
    await window.waitForTimeout(300)
    const toggledChecked = await enabledSwitch.getAttribute('aria-checked')
    assert.notEqual(toggledChecked, initialChecked, 'Auto check-in switch should toggle state')

    // Toggle back to enabled
    await enabledSwitch.click()
    await window.waitForTimeout(300)
    const restoredChecked = await enabledSwitch.getAttribute('aria-checked')
    assert.equal(restoredChecked, initialChecked, 'Auto check-in switch should restore state')

    // Click "Run Now" button in CheckinSettings header and ensure it completes cleanly with 0 accounts
    const runNowBtn = window.locator('[role="tabpanel"][data-state="active"] button').first()
    await runNowBtn.click()
    await window.waitForTimeout(500)

    const statusAfterRun = await window.evaluate(async () => {
      return await window.electronAPI.checkin.getStatus()
    })
    assert.equal(statusAfterRun.ticking, false, 'Check-in scheduler should not be stuck ticking after run')

    // 3b. Click the 7th tab (HealthCheckSettings) and verify IPC healthCheck bridge + LAN /api/health endpoint display
    await tabs.nth(6).click()
    await window.waitForTimeout(300)
    const healthCheckText = await window.locator('[role="tabpanel"][data-state="active"]').innerText()
    assert.ok(healthCheckText.includes('/api/health'), 'Health Monitor tab should display /api/health endpoint')
    const healthReport = await window.evaluate(async () => {
      return await window.electronAPI.healthCheck.getReport()
    })
    assert.equal(typeof healthReport?.healthy, 'boolean', 'window.electronAPI.healthCheck.getReport() should return a valid report')

    // 4. Ensure zero uncaught renderer exceptions across the entire session
    assert.deepEqual(
      pageErrors,
      [],
      `Expected zero uncaught renderer page errors, got: ${pageErrors.join(' | ')}`
    )
  } finally {
    if (app) {
      try {
        await Promise.race([
          app.close(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('app.close timeout')), 10000)),
        ])
      } catch {
        const proc = app.process()
        if (proc && !proc.killed) {
          proc.kill('SIGKILL')
        }
      }
    }
    fs.rmSync(userDataDir, { recursive: true, force: true })
  }
})
