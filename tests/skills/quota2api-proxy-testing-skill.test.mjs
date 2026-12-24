import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

const skillPaths = [
  {
    file: 'skills/quota2api-management-api/SKILL.md',
    name: 'quota2api-management-api',
    description:
      "Use when operating Quota2API Manager's management API for testing, including health checks, config snapshots, temporary API keys, model mappings, sessions, logs, and cleanup verification.",
  },
  {
    file: 'skills/quota2api-har-tool-fixture/SKILL.md',
    name: 'quota2api-har-tool-fixture',
    description:
      'Use when converting OpenAI-compatible client HAR files into sanitized replayable Quota2API tool-calling fixtures.',
  },
  {
    file: 'skills/quota2api-tool-client-replay/SKILL.md',
    name: 'quota2api-tool-client-replay',
    description:
      'Use when replaying sanitized client tool-calling fixtures against Quota2API with client-specific pass/fail rules.',
  },
  {
    file: 'skills/quota2api-provider-model-matrix/SKILL.md',
    name: 'quota2api-provider-model-matrix',
    description:
      'Use when running Quota2API provider and model matrix tests using live /v1/models discovery and management API attribution.',
  },
  {
    file: 'skills/quota2api-proxy-testing/SKILL.md',
    name: 'quota2api-proxy-testing',
    description:
      'Use when validating Quota2API Manager proxy behavior across dialogue, tool calling, context, provider routing, request logs, and live client replay workflows.',
  },
]

const focusedSkillFiles = skillPaths.filter(({ name }) => name !== 'quota2api-proxy-testing').map(({ file }) => file)
const implementedScriptPaths = [
  'skills/quota2api-management-api/scripts/management-api.mjs',
  'skills/quota2api-har-tool-fixture/scripts/extract-har-fixtures.mjs',
  'skills/quota2api-tool-client-replay/scripts/replay-client-fixture.mjs',
  'skills/quota2api-provider-model-matrix/scripts/run-model-matrix.mjs',
]

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

test('versioned Quota2API testing skills exist and have trigger-only descriptions', () => {
  for (const { file, name, description } of skillPaths) {
    const text = fs.readFileSync(file, 'utf8')
    // Skill frontmatter is a discovery contract; keep exact names and descriptions stable.
    assert.match(
      text,
      new RegExp(`^---\\nname: ${escapeRegExp(name)}\\ndescription: ${escapeRegExp(description)}\\n---`, 'm'),
      file,
    )
    assert.doesNotMatch(text, /T[B]D|FI[X]ME|deferred work/, file)
  }
})

test('focused skill docs reference implemented script paths only', () => {
  for (const file of focusedSkillFiles) {
    const text = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(text, /Planned Script/, file)
  }

  for (const file of implementedScriptPaths) {
    assert.equal(fs.existsSync(file), true, file)
  }
})

test('proxy testing skill delegates focused responsibilities', () => {
  const text = fs.readFileSync('skills/quota2api-proxy-testing/SKILL.md', 'utf8')
  assert.match(text, /quota2api-management-api/)
  assert.match(text, /quota2api-har-tool-fixture/)
  assert.match(text, /quota2api-tool-client-replay/)
  assert.match(text, /quota2api-provider-model-matrix/)
})

test('versioned proxy testing skill warns against ignored local source of truth', () => {
  const text = fs.readFileSync('skills/quota2api-proxy-testing/SKILL.md', 'utf8')
  assert.match(text, /versioned source of truth/)
  assert.match(text, /ignored \.codex/)
})
