import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { TOKEN_EXTRACTION_GUIDES, getGuideByProvider } from '../../src/main/oauth/guides'
import { builtinProviders } from '../../src/main/providers/builtin'

const ROOT = process.cwd()

test('README, README_CN, extension/README, and AGENTS.md are accurate and free of typos or stale data-file claims', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8')
  const readmeCn = fs.readFileSync(path.join(ROOT, 'README_CN.md'), 'utf8')
  const extReadme = fs.readFileSync(path.join(ROOT, 'extension/README.md'), 'utf8')
  const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8')

  for (const doc of [readme, readmeCn]) {
    assert.ok(!doc.includes('openlcaw'))
    assert.ok(doc.includes('openclaw'))
    assert.ok(!doc.includes('model="deepseek-v4-flash"'))
    assert.ok(doc.includes('model="deepseek-v4.1-flash"'))
    assert.ok(!doc.includes('Quota2API-x.x.x-x64.dmg'))
    assert.ok(!doc.includes('`config.json`'))
    assert.ok(doc.includes('`data.json`'))
    assert.ok(doc.includes('QUOTA2API_HOST'))
    assert.ok(doc.includes('Failover'))
  }

  assert.ok(!extReadme.includes('OAuth / Browser Sync'))
  assert.ok(extReadme.includes('OAuth Login'))
  assert.ok(!agents.includes('Must also update `src/main/store/types.ts` `BUILTIN_PROVIDERS`'))
  assert.ok(agents.includes('re-exports `BUILTIN_PROVIDERS`'))
})

test('TOKEN_EXTRACTION_GUIDES covers all 16 built-in providers with zh/en support and accurate GLM guide', () => {
  assert.equal(builtinProviders.length, 16)
  for (const provider of builtinProviders) {
    const enGuide = getGuideByProvider(provider.id, 'en-US')
    const zhGuide = getGuideByProvider(provider.id, 'zh-CN')
    assert.ok(enGuide, `Missing guide for ${provider.id}`)
    assert.ok(zhGuide, `Missing zh guide for ${provider.id}`)
    assert.ok(enGuide.steps.length > 0)
    assert.ok(zhGuide.steps.length > 0)
    assert.notEqual(zhGuide.steps[0], enGuide.steps[0], `Expected Chinese steps for ${provider.id}`)
  }

  assert.equal(TOKEN_EXTRACTION_GUIDES.glm.tokenKey, 'chatglm_refresh_token')
  assert.equal(TOKEN_EXTRACTION_GUIDES.glm.storageType, 'cookie')
})

test('package.json removes c2a file association and web server drops stale 1.5.3 fallback', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  const exts = (pkg.build?.fileAssociations || []).map((a: { ext: string }) => a.ext)
  assert.ok(!exts.includes('c2a'))
  assert.ok(exts.includes('q2a'))

  const serverSource = fs.readFileSync(path.join(ROOT, 'src/web/server.ts'), 'utf8')
  assert.ok(!serverSource.includes("'1.5.3'"))
})
