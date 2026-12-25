#!/usr/bin/env node
/**
 * Quota2API 多平台安装包构建脚本（npm、飞牛OS、群晖、威联通）
 *
 *   node scripts/package/build.mjs bundle [--skip-build]
 *       构建共享 Web 服务端与前端产物 dist/bundle（web/server.cjs + renderer/）
 *   node scripts/package/build.mjs npm
 *       生成 npm CLI 包目录 dist/npm 并执行 npm pack 输出 dist/quota2api-<version>.tgz
 *   node scripts/package/build.mjs fnos --arch x86|arm [--key <私钥> --cert <证书> | --nosign]
 *       打包飞牛OS fpk（需要 fnpack；签名也可通过环境变量 FNOS_SIGN_KEY / FNOS_SIGN_CERT 指定）
 *   node scripts/package/build.mjs synology [--arch x86_64|arm64 --image <镜像.tar.gz>]
 *       打包群晖 SPK（Docker 套件；未传 --image 时生成在线拉取镜像的 noarch 套件，传 --image 时内置同版本离线镜像）
 *   node scripts/package/build.mjs qnap [--arch x86_64|arm64 --image <镜像.tar.gz>]
 *       打包威联通 QPKG（Docker 套件，需要 QDK qbuild；同样支持 noarch 在线包或内置镜像包）
 *
 * 版本号依次取 --version、环境变量 PACKAGE_VERSION、package.json。
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { fnosVersion, qnapVersion, synologyVersion } from './nas-version.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const DIST = path.join(ROOT, 'dist')
const BUNDLE = path.join(DIST, 'bundle')
const PACKAGING = path.join(ROOT, 'packaging')
const rootPkg = readJson(path.join(ROOT, 'package.json'))

const [command, ...rest] = process.argv.slice(2)
const flags = parseFlags(rest)
const version = String(flags.version || process.env.PACKAGE_VERSION || rootPkg.version).replace(/^v/, '')

function parseFlags(args) {
  const out = { _: [] }
  for (let i = 0; i < args.length; i++) {
    const m = /^--(version|arch|image|key|cert)(?:=(.*))?$/.exec(args[i])
    if (m) out[m[1]] = m[2] ?? args[++i]
    else if (args[i] === '--skip-build') out.skipBuild = true
    else if (args[i] === '--nosign') out.nosign = true
    else out._.push(args[i])
  }
  return out
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function writeJson(file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
}

function log(message) {
  console.log(`\n[package] ${message}`)
}

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32' && !path.isAbsolute(cmd),
    ...options,
    env: { ...process.env, ...options.env },
  })
  if (result.status !== 0) {
    throw new Error(`命令失败（退出码 ${result.status}）：${cmd} ${args.join(' ')}`)
  }
}

function copy(src, dest) {
  fs.cpSync(src, dest, {
    recursive: true,
    force: true,
    verbatimSymlinks: true,
    filter: (file) => path.basename(file) !== '.bin',
  })
}

function rm(target) {
  fs.rmSync(target, { recursive: true, force: true })
}

function buildBundle() {
  if (!flags.skipBuild) {
    log('构建共享 Web 前端与服务端（npm run build:web）')
    run('npm', ['run', 'build:web'])
  }

  const serverBundle = path.join(ROOT, 'out', 'web', 'server.cjs')
  const rendererDir = path.join(ROOT, 'out', 'renderer')
  if (!fs.existsSync(serverBundle)) {
    throw new Error('未找到 out/web/server.cjs，请先执行 npm run build:web')
  }
  if (!fs.existsSync(path.join(rendererDir, 'index.html'))) {
    throw new Error('未找到 out/renderer/index.html，请先执行 npm run build:web')
  }

  log('组装 dist/bundle')
  rm(BUNDLE)
  fs.mkdirSync(path.join(BUNDLE, 'web'), { recursive: true })
  fs.copyFileSync(serverBundle, path.join(BUNDLE, 'web', 'server.cjs'))
  copy(rendererDir, path.join(BUNDLE, 'renderer'))
  const extensionDir = path.join(ROOT, 'out', 'extension')
  if (fs.existsSync(extensionDir)) {
    copy(extensionDir, path.join(BUNDLE, 'extension'))
  }
  if (fs.existsSync(path.join(ROOT, 'LICENSE'))) {
    fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(BUNDLE, 'LICENSE'))
  }
  writeJson(path.join(BUNDLE, 'package.json'), {
    name: 'quota2api-web-runtime',
    version,
    private: true,
    description: 'Quota2API Web/NAS standalone runtime bundle',
  })
  log(`dist/bundle 已就绪（v${version}）：${fs.readdirSync(BUNDLE).join(', ')}`)
}

function requireBundle() {
  if (
    !fs.existsSync(path.join(BUNDLE, 'web', 'server.cjs')) ||
    !fs.existsSync(path.join(BUNDLE, 'renderer', 'index.html'))
  ) {
    throw new Error('未找到 dist/bundle，请先执行 node scripts/package/build.mjs bundle')
  }
}

function buildNpm() {
  requireBundle()
  const out = path.join(DIST, 'npm')
  rm(out)
  fs.mkdirSync(out, { recursive: true })
  log('组装 npm 包')

  copy(path.join(BUNDLE, 'web'), path.join(out, 'web'))
  copy(path.join(BUNDLE, 'renderer'), path.join(out, 'renderer'))
  if (fs.existsSync(path.join(BUNDLE, 'extension'))) {
    copy(path.join(BUNDLE, 'extension'), path.join(out, 'extension'))
  }
  copy(path.join(PACKAGING, 'npm', 'bin'), path.join(out, 'bin'))
  fs.chmodSync(path.join(out, 'bin', 'quota2api.js'), 0o755)
  fs.copyFileSync(path.join(PACKAGING, 'npm', 'README.md'), path.join(out, 'README.md'))
  if (fs.existsSync(path.join(BUNDLE, 'LICENSE'))) {
    fs.copyFileSync(path.join(BUNDLE, 'LICENSE'), path.join(out, 'LICENSE'))
  }

  writeJson(path.join(out, 'package.json'), {
    name: 'quota2api',
    version,
    description: 'Quota2API Web & OpenAI-compatible API proxy server (shared codebase with Quota2API Desktop)',
    keywords: ['quota2api', 'openai', 'proxy', 'ai', 'llm', 'deepseek', 'kimi', 'qwen', 'glm', 'minimax'],
    homepage: 'https://github.com/margrop/Quota2API',
    repository: { type: 'git', url: 'git+https://github.com/margrop/Quota2API.git' },
    bugs: 'https://github.com/margrop/Quota2API/issues',
    license: 'MIT',
    bin: { quota2api: 'bin/quota2api.js' },
    files: ['bin', 'web', 'renderer', 'extension', 'README.md', 'LICENSE'],
    engines: { node: '>=18.18.0' },
  })

  fs.mkdirSync(DIST, { recursive: true })
  run('npm', ['pack', '--pack-destination', DIST], { cwd: out })
  log(`npm 包已生成：dist/quota2api-${version}.tgz`)
}

function buildFnos() {
  requireBundle()
  const arch = flags.arch || (process.arch === 'arm64' ? 'arm' : 'x86')
  if (!['x86', 'arm'].includes(arch)) throw new Error('--arch 只能是 x86 或 arm')
  const stage = path.join(DIST, 'fnos')
  rm(stage)
  log(`准备飞牛OS 打包目录（${arch}）`)
  copy(path.join(PACKAGING, 'fnos'), stage)
  copy(BUNDLE, path.join(stage, 'app', 'server'))

  const manifestFile = path.join(stage, 'manifest')
  const manifestRaw = fs.readFileSync(manifestFile, 'utf8')
  const appName = manifestRaw.match(/^appname\s*=\s*(\S+)/m)?.[1]
  if (!appName) throw new Error('packaging/fnos/manifest 缺少 appname')
  fs.writeFileSync(
    manifestFile,
    manifestRaw
      .replace(/^version\s*=.*$/m, `version               = ${fnosVersion(version)}`)
      .replace(/^platform\s*=.*$/m, `platform              = ${arch}`)
  )

  // fnpack 不接受符号链接
  const dropLinks = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) rm(full)
      else if (entry.isDirectory()) dropLinks(full)
    }
  }
  dropLinks(stage)
  for (const file of fs.readdirSync(path.join(stage, 'cmd'))) {
    fs.chmodSync(path.join(stage, 'cmd', file), 0o755)
  }

  const probe = spawnSync('fnpack', ['--help'], { stdio: 'ignore' })
  if (probe.error) {
    log('未找到 fnpack，已生成打包目录 dist/fnos；在飞牛OS 或 Linux 上执行 fnpack build -d dist/fnos 即可')
    return
  }

  const signKey = flags.key || process.env.FNOS_SIGN_KEY
  const signCert = flags.cert || process.env.FNOS_SIGN_CERT
  if (Boolean(signKey) !== Boolean(signCert)) {
    throw new Error('飞牛OS 签名必须同时提供私钥（--key / FNOS_SIGN_KEY）和证书（--cert / FNOS_SIGN_CERT）')
  }

  const builtFpk = path.join(stage, `${appName}.fpk`)
  rm(builtFpk)
  const fnpackArgs = ['build', '-d', '.']
  if (signKey && signCert) {
    const absKey = path.resolve(signKey)
    const absCert = path.resolve(signCert)
    if (!fs.existsSync(absKey)) throw new Error(`找不到飞牛签名私钥：${absKey}`)
    if (!fs.existsSync(absCert)) throw new Error(`找不到飞牛签名证书：${absCert}`)
    fnpackArgs.push('--key', absKey, '--cert', absCert)
  } else if (flags.nosign) {
    fnpackArgs.push('--nosign')
  } else {
    const certProbe = spawnSync('fnpack', ['cert', 'status'], { stdio: 'ignore' })
    if (certProbe.status !== 0) {
      log('未提供飞牛签名证书且本机未导入证书，使用 --nosign 生成未签名安装包')
      fnpackArgs.push('--nosign')
    }
  }
  run('fnpack', fnpackArgs, { cwd: stage })
  const out = path.join(DIST, `Quota2API-FnOS-${version}-${arch}.fpk`)
  fs.renameSync(builtFpk, out)
  log(`飞牛OS 安装包已生成：${path.relative(ROOT, out)}`)
}

const NAS_IMAGE_ARCHS = {
  x86_64: {
    synology:
      'x86_64 apollolake avoton braswell broadwell broadwellnk broadwellnkv2 broadwellntb broadwellntbap bromolow cedarview coffeelake denverton epyc7002 geminilake geminilakenk grantley icelaked kvmx64 purley r1000 r1000nk skylaked v1000 v1000nk',
    qnap: 'x86_64',
  },
  arm64: {
    synology: 'armv8 aarch64 rtd1296 rtd1619 rtd1619b armada37xx',
    qnap: 'arm_64',
  },
}

function bundledImage() {
  if (!flags.image) return null
  const arch = flags.arch
  if (!NAS_IMAGE_ARCHS[arch]) {
    throw new Error(`内置镜像时需用 --arch 指定 ${Object.keys(NAS_IMAGE_ARCHS).join(' 或 ')}`)
  }
  const file = path.resolve(flags.image)
  const head = Buffer.alloc(2)
  const fd = fs.openSync(file, 'r')
  fs.readSync(fd, head, 0, 2, 0)
  fs.closeSync(fd)
  if (head[0] !== 0x1f || head[1] !== 0x8b) {
    throw new Error(`${flags.image} 不是 gzip 压缩的镜像归档`)
  }
  return { arch, file, ...NAS_IMAGE_ARCHS[arch] }
}

/** 群晖 SPK 外层必须是未压缩的 tar，gzip 压缩后套件中心会提示「套件文件格式不正确」 */
export function verifySpk(file, required) {
  const head = fs.readFileSync(file).subarray(0, 512)
  if (head[0] === 0x1f && head[1] === 0x8b) {
    throw new Error(`${path.basename(file)} 不能用 gzip 压缩`)
  }
  if (head.subarray(257, 262).toString('latin1') !== 'ustar') {
    throw new Error(`${path.basename(file)} 不是 tar 归档`)
  }
  const listing = spawnSync('tar', ['-tf', file], { encoding: 'utf8' })
  if (listing.status !== 0) throw new Error(`无法读取 ${file}: ${listing.stderr}`)
  const names = new Set(listing.stdout.split('\n').map((line) => line.replace(/^\.\//, '').replace(/\/$/, '')))
  for (const name of required) {
    if (!names.has(name)) throw new Error(`${path.basename(file)} 缺少 ${name}`)
  }
  const stray = [...names].filter((name) => path.basename(name).startsWith('._'))
  if (stray.length > 0) throw new Error(`${path.basename(file)} 混入 macOS 元数据文件：${stray.join(', ')}`)
}

/** qbuild 出错时仍可能返回 0；用尾部标记、体积和文件名确认不是残缺归档 */
export function verifyQpkg(file, expectedName, expectedVersion) {
  if (path.basename(file) !== expectedName) {
    throw new Error(`qbuild 生成的包名不符：${path.basename(file)}`)
  }
  const data = fs.readFileSync(file)
  if (data.length < 16 * 1024) {
    throw new Error(`QPKG 体积过小（${data.length} 字节），可能缺少数据归档`)
  }
  const tail = data.subarray(data.length - 100).toString('latin1')
  if (!tail.includes('QNAPQPKG') || !tail.includes(expectedVersion)) {
    throw new Error(`QPKG 尾部标记或版本不符：${file}`)
  }
}

function buildSynology() {
  const stage = path.join(DIST, 'synology')
  rm(stage)
  log('准备群晖 SPK 打包目录')
  copy(path.join(PACKAGING, 'synology'), stage)

  const composeFile = path.join(stage, 'package', 'compose', 'compose.yaml')
  fs.writeFileSync(composeFile, fs.readFileSync(composeFile, 'utf8').replace('__IMAGE_TAG__', version))
  for (const file of fs.readdirSync(path.join(stage, 'scripts'))) {
    fs.chmodSync(path.join(stage, 'scripts', file), 0o755)
  }

  const image = bundledImage()
  if (image) {
    fs.copyFileSync(image.file, path.join(stage, 'package', 'image.tar.gz'))
    const resourceFile = path.join(stage, 'conf', 'resource')
    const resource = readJson(resourceFile)
    resource['docker-project'] = { 'preload-image': 'image.tar.gz', ...resource['docker-project'] }
    writeJson(resourceFile, resource)
  }

  const tarEnv = { env: { COPYFILE_DISABLE: '1' } }
  run('tar', ['-czf', 'package.tgz', '-C', 'package', '.'], { cwd: stage, ...tarEnv })
  const checksum = crypto
    .createHash('md5')
    .update(fs.readFileSync(path.join(stage, 'package.tgz')))
    .digest('hex')

  const infoFile = path.join(stage, 'INFO')
  fs.writeFileSync(
    infoFile,
    fs
      .readFileSync(infoFile, 'utf8')
      .replace(/^version=.*$/m, `version="${synologyVersion(version)}"`)
      .replace(/^arch=.*$/m, `arch="${image ? image.synology : 'noarch'}"`)
      .replace(/^checksum=.*$/m, `checksum="${checksum}"`)
  )

  fs.mkdirSync(DIST, { recursive: true })
  const out = path.join(DIST, `Quota2API-Synology-${version}${image ? `-${image.arch}` : ''}.spk`)
  const entries = ['INFO', 'package.tgz', 'scripts', 'conf', 'PACKAGE_ICON.PNG', 'PACKAGE_ICON_256.PNG']
  run('tar', ['-cf', out, ...entries], { cwd: stage, ...tarEnv })
  verifySpk(out, [
    'INFO',
    'package.tgz',
    'scripts/start-stop-status',
    'conf/privilege',
    'conf/resource',
    'PACKAGE_ICON.PNG',
    'PACKAGE_ICON_256.PNG',
  ])
  log(`群晖套件已生成：${path.relative(ROOT, out)}`)
}

function buildQnap() {
  const stage = path.join(DIST, 'qnap')
  rm(stage)
  log('准备威联通 QPKG 打包目录')
  copy(path.join(PACKAGING, 'qnap'), stage)
  copy(path.join(PACKAGING, 'docker', 'docker-container.sh'), path.join(stage, 'shared', 'docker-container.sh'))
  fs.writeFileSync(path.join(stage, 'shared', 'image-tag'), `${version}\n`)
  fs.chmodSync(path.join(stage, 'shared', 'docker-container.sh'), 0o755)
  fs.chmodSync(path.join(stage, 'shared', 'quota2api.sh'), 0o755)
  fs.chmodSync(path.join(stage, 'package_routines'), 0o755)

  const image = bundledImage()
  if (image) {
    fs.mkdirSync(path.join(stage, image.qnap), { recursive: true })
    fs.copyFileSync(image.file, path.join(stage, image.qnap, 'image.tar.gz'))
  }

  const qVer = qnapVersion(version)
  const cfgFile = path.join(stage, 'qpkg.cfg')
  fs.writeFileSync(cfgFile, fs.readFileSync(cfgFile, 'utf8').replace(/^QPKG_VER=.*$/m, `QPKG_VER="${qVer}"`))

  const probe = spawnSync('qbuild', ['--help'], { stdio: 'ignore' })
  if (probe.error) {
    log('未找到 qbuild，已生成打包目录 dist/qnap；安装 QDK 后执行 qbuild 即可')
    return
  }

  run('qbuild', [], { cwd: stage })
  const built = fs.readdirSync(path.join(stage, 'build')).filter((file) => file.endsWith('.qpkg'))
  if (built.length !== 1) throw new Error(`qbuild 应生成 1 个 qpkg，实际 ${built.length} 个`)
  const builtFile = path.join(stage, 'build', built[0])
  const expectedName = `quota2api_${qVer}${image ? `_${image.qnap}` : ''}.qpkg`
  verifyQpkg(builtFile, expectedName, qVer)
  if (image && fs.statSync(builtFile).size < fs.statSync(image.file).size * 0.9) {
    throw new Error(`QPKG 远小于内置镜像，镜像归档没有进入安装包：${builtFile}`)
  }

  fs.mkdirSync(DIST, { recursive: true })
  const out = path.join(DIST, `Quota2API-QNAP-${version}${image ? `-${image.arch}` : ''}.qpkg`)
  fs.renameSync(builtFile, out)
  log(`威联通套件已生成：${path.relative(ROOT, out)}`)
}

function buildExtension() {
  fs.mkdirSync(DIST, { recursive: true })
  const outZip = path.join(DIST, `Quota2API-Browser-Extension-${version}.zip`)
  run(process.execPath, [path.join(ROOT, 'scripts', 'build-extension.js'), outZip], {
    env: { QUOTA2API_VERSION: version },
  })
  log(`浏览器扩展包已生成：${path.relative(ROOT, outZip)}`)
}

const commands = { bundle: buildBundle, npm: buildNpm, fnos: buildFnos, synology: buildSynology, qnap: buildQnap, extension: buildExtension }
const isDirectRun = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
if (isDirectRun) {
  if (!commands[command]) {
    console.error('用法：node scripts/package/build.mjs <bundle|npm|fnos|synology|qnap> [参数]')
    process.exit(1)
  }
  try {
    await commands[command]()
  } catch (error) {
    console.error(`\n[package] ${error.message}`)
    process.exit(1)
  }
}
