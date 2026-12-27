// Packages official optional skins (web/official-skins/<id>) into standard zip archives
// under dist/official-skins/. Only `default` is bundled as a live skin; official
// optional skins are distributed as downloadable/installable packages just like
// third-party skins. Uses only Node built-ins (ZIP store method, deterministic).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const srcRoot = path.resolve(__dirname, '../official-skins')
const outDir = path.resolve(__dirname, '../dist/official-skins')

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function buildZip(entries) {
  // Fixed DOS timestamp: 2026-01-01 00:00:00 (UTC-like, deterministic)
  const dosTime = 0
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1

  const chunks = []
  const central = []
  let offset = 0

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8')
    const crc = crc32(data)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(0, 8) // store
    local.writeUInt16LE(dosTime, 10)
    local.writeUInt16LE(dosDate, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, nameBuf, data)

    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(0x0800, 8)
    cd.writeUInt16LE(0, 10)
    cd.writeUInt16LE(dosTime, 12)
    cd.writeUInt16LE(dosDate, 14)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(data.length, 20)
    cd.writeUInt32LE(data.length, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    cd.writeUInt16LE(0, 30)
    cd.writeUInt16LE(0, 32)
    cd.writeUInt16LE(0, 34)
    cd.writeUInt16LE(0, 36)
    cd.writeUInt32LE(0o100644 << 16 >>> 0, 38)
    cd.writeUInt32LE(offset, 42)
    central.push(cd, nameBuf)

    offset += local.length + nameBuf.length + data.length
  }

  const cdBuf = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...chunks, cdBuf, eocd])
}

function listFiles(dir, base = dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...listFiles(full, base))
    } else if (entry.isFile()) {
      out.push({ rel: path.relative(base, full).split(path.sep).join('/'), full })
    }
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel))
}

fs.rmSync(outDir, { recursive: true, force: true })
fs.mkdirSync(outDir, { recursive: true })

const packed = []
for (const dirent of fs.readdirSync(srcRoot, { withFileTypes: true })) {
  if (!dirent.isDirectory() || dirent.name.startsWith('.')) continue
  const skinDir = path.join(srcRoot, dirent.name)
  const yamlPath = path.join(skinDir, 'skin.yaml')
  if (!fs.existsSync(yamlPath)) continue

  const yaml = fs.readFileSync(yamlPath, 'utf8')
  const idMatch = yaml.match(/^id:\s*([a-z0-9][a-z0-9-]*)\s*$/m)
  if (!idMatch) {
    throw new Error(`Missing or invalid id in ${yamlPath}`)
  }
  const id = idMatch[1]
  if (id === 'default') {
    throw new Error('default must not be packaged as an official optional skin')
  }

  const files = listFiles(skinDir)
  const entries = files.map((f) => ({ name: f.rel, data: fs.readFileSync(f.full) }))
  const zipBuf = buildZip(entries)
  fs.writeFileSync(path.join(outDir, `${id}.zip`), zipBuf)

  const previewMatch = yaml.match(/^preview:\s*(.+?)\s*$/m)
  const previewRel = previewMatch ? previewMatch[1] : ''
  if (previewRel && files.some((f) => f.rel === previewRel)) {
    const ext = path.extname(previewRel).toLowerCase()
    fs.copyFileSync(path.join(skinDir, previewRel), path.join(outDir, `${id}${ext}`))
  }

  packed.push(`${id}.zip (${(zipBuf.length / 1024).toFixed(1)} KB, ${entries.length} files)`)
}

console.log('[official-skins] packed:', packed.join(', '))
