import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fnosVersion, synologyVersion, qnapVersion } from '../../scripts/package/nas-version.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

test('synologyVersion formats SemVer and CalVer so release build strictly outranks previews', () => {
  assert.equal(synologyVersion('1.5.3'), '1.5.3-9999')
  assert.equal(synologyVersion('v1.6.0'), '1.6.0-9999')
  assert.equal(synologyVersion('v1.6.0-1'), '1.6.0-1')
  assert.equal(synologyVersion('1.6.0-beta.2'), '1.6.0-2')
  assert.equal(synologyVersion('2026.12.23'), '2026.12.23-9999')
  assert.equal(synologyVersion('2026.12.23-3'), '2026.12.23-3')
})

test('qnapVersion stays within QPKG_VER 10-character limit for SemVer and CalVer', () => {
  for (const input of ['1.5.3', 'v1.6.0', '1.6.0-beta.1', '1.6.0-12', '2026.12.23', '2026.12.23-1']) {
    const out = qnapVersion(input)
    assert.ok(out.length <= 10, `expected <= 10 chars for ${input}, got ${out}`)
  }
  assert.equal(qnapVersion('1.5.3'), '1.5.3')
  assert.equal(qnapVersion('1.6.0-beta.2'), '1.6.0-p2')
  assert.equal(qnapVersion('2026.12.23'), '261223.999')
  assert.equal(qnapVersion('2026.12.23-5'), '261223.005')
})

test('fnosVersion formats SemVer and CalVer as x.y.z[-r] with integer revision', () => {
  for (const input of ['1.5.3', 'v1.6.0', '1.7.0-beta.2', 'v1.7.0-rc.1', '2026.12.23', '2026.12.23-3']) {
    assert.match(fnosVersion(input), /^\d+\.\d+\.\d+(?:-\d+)?$/)
  }
  assert.equal(fnosVersion('1.5.3'), '1.5.3')
  assert.equal(fnosVersion('v1.6.0'), '1.6.0')
  assert.equal(fnosVersion('1.7.0-beta.2'), '1.7.0-2')
  assert.equal(fnosVersion('v1.7.0-rc.1'), '1.7.0-1')
  assert.equal(fnosVersion('2026.12.23'), '2026.12.23')
  assert.equal(fnosVersion('2026.12.23-3'), '2026.12.23-3')
})

test('Synology, fnOS, QNAP, and npm packaging templates and icons are consistent', () => {
  const requiredFiles = [
    'packaging/npm/bin/quota2api.js',
    'packaging/npm/README.md',
    'packaging/docker/docker-container.sh',
    'packaging/synology/INFO',
    'packaging/synology/PACKAGE_ICON.PNG',
    'packaging/synology/PACKAGE_ICON_256.PNG',
    'packaging/synology/conf/privilege',
    'packaging/synology/conf/resource',
    'packaging/synology/package/compose/compose.yaml',
    'packaging/synology/package/ui/config',
    'packaging/synology/scripts/start-stop-status',
    'packaging/fnos/manifest',
    'packaging/fnos/ICON.PNG',
    'packaging/fnos/ICON_256.PNG',
    'packaging/fnos/config/privilege',
    'packaging/fnos/config/resource',
    'packaging/fnos/wizard/install',
    'packaging/fnos/app/ui/config',
    'packaging/fnos/cmd/main',
    'packaging/fnos/cmd/install_callback',
    'packaging/qnap/qpkg.cfg',
    'packaging/qnap/package_routines',
    'packaging/qnap/shared/quota2api.sh',
    'packaging/qnap/icons/quota2api.gif',
    'packaging/qnap/icons/quota2api_80.gif',
    'packaging/qnap/icons/quota2api_gray.gif',
  ]
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing packaging template file: ${rel}`)
  }

  const synoInfo = fs.readFileSync(path.join(ROOT, 'packaging/synology/INFO'), 'utf8')
  assert.match(synoInfo, /^package="quota2api"/m)
  assert.match(synoInfo, /^adminport="8080"/m)

  const synoCompose = fs.readFileSync(path.join(ROOT, 'packaging/synology/package/compose/compose.yaml'), 'utf8')
  assert.match(synoCompose, /ghcr\.io\/margrop\/quota2api:__IMAGE_TAG__/)
  assert.match(synoCompose, /8080:8080/)

  const fnosManifest = fs.readFileSync(path.join(ROOT, 'packaging/fnos/manifest'), 'utf8')
  assert.match(fnosManifest, /^appname\s*=\s*com\.margrop\.quota2api/m)
  assert.match(fnosManifest, /^service_port\s*=\s*8080/m)

  const qpkgCfg = fs.readFileSync(path.join(ROOT, 'packaging/qnap/qpkg.cfg'), 'utf8')
  assert.match(qpkgCfg, /^QPKG_NAME="quota2api"/m)
  assert.match(qpkgCfg, /^QPKG_SERVICE_PORT="8080"/m)
  assert.match(qpkgCfg, /^QPKG_SERVICE_PROGRAM="quota2api\.sh"/m)
})
