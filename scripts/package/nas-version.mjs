/**
 * NAS 套件版本号格式化规则（支持 SemVer 与 CalVer）。
 *
 * 输入为发布版本（可带前导 v），例如：
 *   - SemVer: 1.5.3, 1.6.0-1, 1.6.0-beta.2, 1.6.0-rc.1
 *   - CalVer: 2026.12.23, 2026.12.23-1
 *
 * 规则：
 * - 群晖 INFO 的 version 须满足 `[主版本]-[build]`，其中 build 为正整数。
 *   预览版提取末段数字作为 build（默认 1）；正式版补 `-9999`，严格大于同版本任意预览版，
 *   套件中心才会把正式版视为升级。
 * - 威联通 QPKG_VER 最长 10 个字符：
 *   - SemVer 正式版直接使用 `major.minor.patch`（如 `1.5.3`）；预览版压缩为 `major.minor.patch.N` 或 `major.minor.patch-N`（≤10 字符）。
 *   - CalVer 使用 `YYMMDD.NNN` 定长格式（正式版 NNN=999，预览版 NNN=n，总长 10 字符）。
 */

const CALVER_PATTERN = /^(\d{4})\.(\d{1,2})\.(\d{1,2})(?:-([0-9A-Za-z.-]+))?$/
const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/

function parsePrereleaseNumber(prerelease) {
  if (!prerelease) return null
  const numMatch = /(\d+)(?!.*\d)/.exec(prerelease)
  if (!numMatch) return 1
  const n = Number(numMatch[1])
  if (!Number.isFinite(n) || n < 1 || n > 998) {
    throw new Error(`预览版序号超出 NAS 套件允许范围 (1-998)：${prerelease}`)
  }
  return n
}

function parseVersion(value) {
  const raw = String(value || '').trim().replace(/^v/, '')
  const calver = CALVER_PATTERN.exec(raw)
  if (calver) {
    return {
      kind: 'calver',
      year: calver[1],
      month: calver[2].padStart(2, '0'),
      day: calver[3].padStart(2, '0'),
      preview: parsePrereleaseNumber(calver[4]),
    }
  }
  const semver = SEMVER_PATTERN.exec(raw)
  if (semver) {
    return {
      kind: 'semver',
      major: Number(semver[1]),
      minor: Number(semver[2]),
      patch: Number(semver[3]),
      preview: parsePrereleaseNumber(semver[4]),
    }
  }
  throw new Error(`无法识别的版本号：${raw}`)
}

/** 群晖套件 INFO version：预览版使用 -n，正式版补 -9999 */
export function synologyVersion(value) {
  const parsed = parseVersion(value)
  const build = parsed.preview ?? 9999
  if (parsed.kind === 'calver') {
    return `${parsed.year}.${Number(parsed.month)}.${Number(parsed.day)}-${build}`
  }
  return `${parsed.major}.${parsed.minor}.${parsed.patch}-${build}`
}

/** 威联通 QPKG_VER：最长 10 个字符，且正式版与预览版不冲突 */
export function qnapVersion(value) {
  const parsed = parseVersion(value)
  if (parsed.kind === 'calver') {
    const rank = parsed.preview ?? 999
    return `${parsed.year.slice(2)}${parsed.month}${parsed.day}.${String(rank).padStart(3, '0')}`
  }
  const base = `${parsed.major}.${parsed.minor}.${parsed.patch}`
  if (parsed.preview === null) {
    if (base.length <= 10) return base
    throw new Error(`SemVer 版本号超过 QPKG_VER 10 字符限制：${base}`)
  }
  const candidate = `${base}-p${parsed.preview}`
  if (candidate.length <= 10) return candidate
  const compact = `${base}.${parsed.preview}`
  if (compact.length <= 10) return compact
  throw new Error(`预览版版本号超过 QPKG_VER 10 字符限制：${value}`)
}

/** 飞牛OS manifest version：须满足 x.y.z[-r]，其中 x/y/z/r 为整数 */
export function fnosVersion(value) {
  const parsed = parseVersion(value)
  const base = parsed.kind === 'calver'
    ? `${parsed.year}.${Number(parsed.month)}.${Number(parsed.day)}`
    : `${parsed.major}.${parsed.minor}.${parsed.patch}`
  return parsed.preview === null ? base : `${base}-${parsed.preview}`
}
