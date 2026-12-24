#!/usr/bin/env node
/**
 * Packages the companion Chrome/Edge Manifest V3 extension (extension/)
 * into a standard ZIP archive using pure Node.js (works on Linux/macOS/Windows/Alpine).
 */

const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const ROOT = path.resolve(__dirname, '..')
const EXT_DIR = path.join(ROOT, 'extension')
const OUT_DIR = path.join(ROOT, 'out', 'extension')
const OUT_ZIP = path.join(OUT_DIR, 'quota2api-browser-extension.zip')

// CRC-32 table
const crcTable = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  crcTable[i] = c >>> 0
}

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function collectFiles(dir, baseDir = dir) {
  const entries = []
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (item.name.startsWith('.')) continue
    const full = path.join(dir, item.name)
    if (item.isDirectory()) {
      entries.push(...collectFiles(full, baseDir))
    } else if (item.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/')
      entries.push({ rel, full })
    }
  }
  return entries.sort((a, b) => a.rel.localeCompare(b.rel))
}

function createZipBuffer(files, version) {
  const localParts = []
  const centralParts = []
  let offset = 0

  for (const file of files) {
    let data = fs.readFileSync(file.full)
    if (file.rel === 'manifest.json' && version) {
      try {
        const manifest = JSON.parse(data.toString('utf8'))
        // Chrome MV3 version must be 1-4 dot-separated integers
        const cleanVersion = version.replace(/^v/, '').split('-')[0]
        if (/^\d+(\.\d+){0,3}$/.test(cleanVersion)) {
          manifest.version = cleanVersion
          data = Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8')
        }
      } catch {
        // keep original manifest bytes
      }
    }

    const nameBuf = Buffer.from(file.rel, 'utf8')
    const compressed = zlib.deflateRawSync(data)
    const checksum = crc32(data)

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4) // version needed
    localHeader.writeUInt16LE(0x0800, 6) // UTF-8 flag
    localHeader.writeUInt16LE(8, 8) // deflate
    localHeader.writeUInt16LE(0, 10) // mod time
    localHeader.writeUInt16LE(0, 12) // mod date
    localHeader.writeUInt32LE(checksum, 14)
    localHeader.writeUInt32LE(compressed.length, 18)
    localHeader.writeUInt32LE(data.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localParts.push(localHeader, nameBuf, compressed)

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4) // version made by
    centralHeader.writeUInt16LE(20, 6) // version needed
    centralHeader.writeUInt16LE(0x0800, 8) // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10) // deflate
    centralHeader.writeUInt16LE(0, 12) // mod time
    centralHeader.writeUInt16LE(0, 14) // mod date
    centralHeader.writeUInt32LE(checksum, 16)
    centralHeader.writeUInt32LE(compressed.length, 20)
    centralHeader.writeUInt32LE(data.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt16LE(0, 30) // extra len
    centralHeader.writeUInt16LE(0, 32) // comment len
    centralHeader.writeUInt16LE(0, 34) // disk start
    centralHeader.writeUInt16LE(0, 36) // internal attr
    centralHeader.writeUInt32LE(0, 38) // external attr
    centralHeader.writeUInt32LE(offset, 42)

    centralParts.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + compressed.length
  }

  const centralDirSize = centralParts.reduce((sum, b) => sum + b.length, 0)
  const endRecord = Buffer.alloc(22)
  endRecord.writeUInt32LE(0x06054b50, 0)
  endRecord.writeUInt16LE(0, 4)
  endRecord.writeUInt16LE(0, 6)
  endRecord.writeUInt16LE(files.length, 8)
  endRecord.writeUInt16LE(files.length, 10)
  endRecord.writeUInt32LE(centralDirSize, 12)
  endRecord.writeUInt32LE(offset, 16)
  endRecord.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, ...centralParts, endRecord])
}

function main() {
  if (!fs.existsSync(EXT_DIR)) {
    throw new Error(`Extension directory not found: ${EXT_DIR}`)
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  const version = (process.env.QUOTA2API_VERSION || pkg.version || '1.6.0').replace(/^v/, '')
  const files = collectFiles(EXT_DIR)
  const zipBuf = createZipBuffer(files, version)

  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(OUT_ZIP, zipBuf)
  console.log(`[build-extension] Built ${path.relative(ROOT, OUT_ZIP)} (${zipBuf.length} bytes, ${files.length} files)`)

  const extraOut = process.argv[2]
  if (extraOut) {
    fs.mkdirSync(path.dirname(extraOut), { recursive: true })
    fs.writeFileSync(extraOut, zipBuf)
    console.log(`[build-extension] Copied to ${path.relative(ROOT, extraOut)}`)
  }
}

main()
