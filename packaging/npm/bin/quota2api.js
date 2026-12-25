#!/usr/bin/env node
/**
 * Quota2API CLI entry point (npm global / npx installation)
 *   quota2api [start] [--port 8080] [--host 127.0.0.1] [--data-dir ~/.quota2api] [--password <pwd>]
 *   quota2api version | help
 */
const path = require('node:path')
const pkg = require('../package.json')

const HELP = `Quota2API v${pkg.version}

用法 / Usage:
  quota2api [start] [选项]       启动 Web 管理界面与 OpenAI 兼容 API 代理（默认 127.0.0.1:8080）
  quota2api version              显示当前版本
  quota2api help                 显示帮助信息

选项 / Options:
  -p, --port <端口>             监听端口，默认 8080（环境变量 QUOTA2API_PORT / PORT）
  -H, --host <地址>             监听地址，默认 127.0.0.1（环境变量 QUOTA2API_HOST / HOST）
  -d, --data-dir <目录>         持久化数据目录，默认 ~/.quota2api（环境变量 QUOTA2API_DATA_DIR）
  --password-file <路径>        从 0600 文件读取 Web 管理密码（环境变量 QUOTA2API_WEB_PASSWORD_FILE）
  --encryption-key-file <路径>  从 0600 文件读取凭据加密密钥（环境变量 QUOTA2API_ENCRYPTION_KEY_FILE）
  --password <密码>             [不推荐] Web 管理面板密码（建议使用环境变量或 --password-file）
  --encryption-key <密钥>       [不推荐] 凭据加密密钥（建议使用环境变量或 --encryption-key-file）
  -v, --version                 显示版本
  -h, --help                    显示帮助`

const raw = process.argv.slice(2)
const has = (...flags) => flags.some((flag) => raw.includes(flag))

if (has('-h', '--help')) {
  console.log(HELP)
  process.exit(0)
}

if (has('-v', '--version')) {
  console.log(pkg.version)
  process.exit(0)
}

const [first, ...rest] = raw
const command = !first || first.startsWith('-') ? 'start' : first
const args = command === 'start' && first !== 'start' ? raw : rest

if (command === 'version') {
  console.log(pkg.version)
  process.exit(0)
}

if (command === 'help') {
  console.log(HELP)
  process.exit(0)
}

if (command !== 'start') {
  console.error(`未知命令 / Unknown command: ${command}\n\n${HELP}`)
  process.exit(1)
}

function readFlagValue(flagName, currentArgs, idx) {
  const token = currentArgs[idx]
  const eq = token.indexOf('=')
  if (eq !== -1) {
    return { value: token.slice(eq + 1), nextIdx: idx }
  }
  const next = currentArgs[idx + 1]
  if (next === undefined || next.startsWith('-')) {
    throw new Error(`选项 ${flagName} 缺少参数值`)
  }
  return { value: next, nextIdx: idx + 1 }
}

try {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '-p' || arg === '--port' || arg.startsWith('--port=')) {
      const { value, nextIdx } = readFlagValue('--port', args, i)
      process.env.QUOTA2API_PORT = value
      i = nextIdx
    } else if (arg === '-H' || arg === '--host' || arg.startsWith('--host=')) {
      const { value, nextIdx } = readFlagValue('--host', args, i)
      process.env.QUOTA2API_HOST = value
      i = nextIdx
    } else if (arg === '-d' || arg === '--data-dir' || arg.startsWith('--data-dir=')) {
      const { value, nextIdx } = readFlagValue('--data-dir', args, i)
      process.env.QUOTA2API_DATA_DIR = path.resolve(value)
      i = nextIdx
    } else if (arg === '--password-file' || arg.startsWith('--password-file=')) {
      const { value, nextIdx } = readFlagValue('--password-file', args, i)
      process.env.QUOTA2API_WEB_PASSWORD_FILE = path.resolve(value)
      i = nextIdx
    } else if (arg === '--encryption-key-file' || arg.startsWith('--encryption-key-file=')) {
      const { value, nextIdx } = readFlagValue('--encryption-key-file', args, i)
      process.env.QUOTA2API_ENCRYPTION_KEY_FILE = path.resolve(value)
      i = nextIdx
    } else if (arg === '--password' || arg.startsWith('--password=')) {
      console.warn('[quota2api][Security] Passing --password via CLI exposes it in process lists; prefer QUOTA2API_WEB_PASSWORD_FILE.')
      const { value, nextIdx } = readFlagValue('--password', args, i)
      process.env.QUOTA2API_WEB_PASSWORD = value
      i = nextIdx
    } else if (arg === '--encryption-key' || arg.startsWith('--encryption-key=')) {
      console.warn('[quota2api][Security] Passing --encryption-key via CLI exposes it in process lists; prefer QUOTA2API_ENCRYPTION_KEY_FILE.')
      const { value, nextIdx } = readFlagValue('--encryption-key', args, i)
      process.env.QUOTA2API_ENCRYPTION_KEY = value
      i = nextIdx
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
} catch (error) {
  console.error(`[quota2api] ${error.message}\n\n${HELP}`)
  process.exit(1)
}

process.env.QUOTA2API_RUNTIME = 'web'
process.env.QUOTA2API_RENDERER_DIR = path.join(__dirname, '..', 'renderer')
require('../web/server.cjs')
