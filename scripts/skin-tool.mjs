#!/usr/bin/env node
// Zero-dependency PicFast skin validator & packer for AI agents and CI.
// Mirrors internal/skin (AuditDir + PackDir) rule IDs and constraints.
// Usage:
//   node scripts/skin-tool.mjs validate <dir> [--json]
//   node scripts/skin-tool.mjs pack <dir> [-o output.zip]
import fs from 'node:fs'
import path from 'node:path'

const ROUTES = ['home', 'gallery', 'upload', 'albums', 'tags', 'image']
const CAPABILITIES = ['guest-upload', 'member-upload', 'library-write']
const KNOWN_KEYS = new Set([
  'id', 'name', 'description', 'version', 'author', 'homepage',
  'min_skin_api', 'max_skin_api', 'entry', 'routes', 'capabilities', 'preview', 'settings',
])
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/
const ENTRY_RE = /^[^./][^/]*\.html$/
const PREVIEW_RE = /^[^./][^/]*\.(jpg|jpeg|png|webp|svg)$/i
const MAX_FILES = 500
const MAX_TOTAL = 100 * 1024 * 1024
const MAX_SINGLE = 50 * 1024 * 1024

const RE_SCRIPT = /<script[^>]+src\s*=\s*["']https?:\/\//
const RE_LINK = /<link\b[^>]*>/g
const RE_HREF_HTTP = /href\s*=\s*["']https?:\/\//
const RE_STYLESHEET = /rel\s*=\s*["'][^"']*stylesheet/
const RE_CSS_IMPORT = /@import\s+(?:url\()?["']?https?:\/\//
const RE_CSS_URL = /url\(\s*["']?https?:\/\/[^)]+\)/g
const RE_FONT_EXT = /\.(woff2?|ttf|otf|eot)(\?|#|["']?\s*\)|$)/i
const RE_INLINE_HANDLER = /\son[a-z]+\s*=\s*["']/
const RE_ROOT_ASSETS = /(?:src|href)\s*=\s*["']\/assets\//
const RE_BASE = /<base\b/
const RE_KIT_SCRIPT = /\/_skin-kit\/v1\.js/
const RE_REL_ANCHOR = /<a\b[^>]*href\s*=\s*["']\.\//
const RE_FETCH_HTTP = /fetch\(\s*['"]https?:\/\//
const RE_XHR_HTTP = /open\(\s*['"][A-Za-z]+['"]\s*,\s*['"]https?:\/\//

function stripCommentsPreserveLines(text, re) {
  return text.replace(re, (m) => m.replace(/[^\n]/g, ' '))
}

function parseScalar(raw) {
  let s = raw.trim()
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) return s.slice(1, -1)
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) return s.slice(1, -1).replace(/''/g, "'")
  s = s.replace(/\s+#.*$/, '').trim()
  if (s === 'true') return true
  if (s === 'false') return false
  if (/^-?\d+$/.test(s)) return Number(s)
  return s
}

export function parseManifest(text) {
  const data = {}
  let listKey = null
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const item = raw.match(/^\s*-\s+(.*)$/)
    if (item && listKey) {
      data[listKey].push(parseScalar(item[1]))
      continue
    }
    const kv = raw.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/)
    if (!kv) throw new Error(`invalid skin.yaml line: ${trimmed}`)
    const [, key, rest] = kv
    if (Object.prototype.hasOwnProperty.call(data, key)) throw new Error(`duplicate key "${key}" in skin.yaml`)
    if (rest.trim() === '' || rest.trim().startsWith('#')) {
      data[key] = []
      listKey = key
    } else if (rest.trim().startsWith('[') && rest.trim().endsWith(']')) {
      const inner = rest.trim().slice(1, -1).trim()
      data[key] = inner ? inner.split(',').map((s) => parseScalar(s)) : []
      listKey = null
    } else {
      data[key] = parseScalar(rest)
      listKey = null
    }
  }
  return data
}

function validateManifestShape(m) {
  for (const k of Object.keys(m)) {
    if (!KNOWN_KEYS.has(k)) throw new Error(`unknown field "${k}" in skin.yaml (additionalProperties: false; see skin.schema.json)`)
  }
  if (typeof m.id !== 'string' || !ID_RE.test(m.id)) {
    throw new Error(`invalid id ${JSON.stringify(m.id)}: must match ^[a-z0-9][a-z0-9-]{0,63}$ (e.g. "my-skin")`)
  }
  const entry = m.entry === undefined ? 'index.html' : m.entry
  if (typeof entry !== 'string' || !ENTRY_RE.test(entry)) {
    throw new Error(`invalid entry ${JSON.stringify(entry)}: must be a plain .html filename at skin root`)
  }
  m.entry = entry
  m.min_skin_api = m.min_skin_api === undefined ? 1 : m.min_skin_api
  m.max_skin_api = m.max_skin_api === undefined ? 1 : m.max_skin_api
  if (!Number.isInteger(m.min_skin_api) || m.min_skin_api < 1 || !Number.isInteger(m.max_skin_api) || m.max_skin_api < m.min_skin_api) {
    throw new Error('invalid skin API range: require integers min_skin_api >= 1 and max_skin_api >= min_skin_api')
  }
  if (!Array.isArray(m.routes) || m.routes.length === 0) {
    throw new Error(`routes must be a non-empty array from ${ROUTES.join(', ')}`)
  }
  for (const r of m.routes) {
    if (!ROUTES.includes(r)) throw new Error(`unknown route ${JSON.stringify(r)}: allowed ${ROUTES.join(', ')}`)
  }
  m.routes = [...new Set(m.routes)]
  m.capabilities = Array.isArray(m.capabilities) ? m.capabilities : []
  for (const c of m.capabilities) {
    if (!CAPABILITIES.includes(c)) throw new Error(`unknown capability ${JSON.stringify(c)}: allowed ${CAPABILITIES.join(', ')}`)
  }
  if (m.settings !== undefined && !Array.isArray(m.settings)) throw new Error('settings must be an array')
  if (m.preview !== undefined && (typeof m.preview !== 'string' || !PREVIEW_RE.test(m.preview))) {
    throw new Error(`invalid preview ${JSON.stringify(m.preview)}: plain .jpg/.jpeg/.png/.webp/.svg filename`)
  }
}

export function auditDir(dir) {
  const findings = []
  const add = (severity, rule, file, line, message, hint = '') => {
    findings.push({ severity, rule, file: file || undefined, line: line || undefined, message, hint: hint || undefined })
  }
  const report = { ok: false, skin_id: '', findings }

  let manifestRaw
  try {
    manifestRaw = fs.readFileSync(path.join(dir, 'skin.yaml'), 'utf8')
  } catch {
    add('error', 'manifest', 'skin.yaml', 0, 'skin.yaml not found in directory', 'Create skin.yaml with at least id and routes')
    report.findings = findings
    return report
  }
  let m
  try {
    m = parseManifest(manifestRaw)
    validateManifestShape(m)
  } catch (e) {
    add('error', 'manifest', 'skin.yaml', 0, e.message, 'Fix skin.yaml against skin.schema.json')
    report.findings = findings
    return report
  }
  report.skin_id = m.id
  report.name = m.name || m.id
  report.version = m.version || ''
  report.routes = m.routes

  if (!m.version) add('warning', 'manifest-version', 'skin.yaml', 0, 'version is empty', 'Set a semver string like 1.0.0 for update detection')
  if (!fs.existsSync(path.join(dir, m.entry)) || !fs.statSync(path.join(dir, m.entry)).isFile()) {
    add('error', 'manifest', m.entry, 0, `entry file "${m.entry}" is missing`, 'Create the entry HTML file or fix entry in skin.yaml')
  }
  if (m.preview && (!fs.existsSync(path.join(dir, m.preview)) || !fs.statSync(path.join(dir, m.preview)).isFile())) {
    add('error', 'manifest', m.preview, 0, `preview file "${m.preview}" declared in skin.yaml is missing`, 'Add the preview image or remove the preview field')
  }

  let totalBytes = 0
  let fileCount = 0
  function walk(current) {
    for (const dent of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, dent.name)
      const rel = path.relative(dir, full).split(path.sep).join('/')
      if (dent.isDirectory() && dent.name === '.git') {
        add('warning', 'dotfile', rel, 0, '.git directory is excluded from packs', 'Use skin pack which skips dotfiles automatically')
        continue
      }
      if (dent.isSymbolicLink()) {
        add('error', 'symlink', rel, 0, 'symlinks are not allowed in skins', 'Replace with a regular file or directory')
        continue
      }
      if (dent.name.startsWith('.') || rel.split('/').some((seg) => seg.startsWith('.'))) {
        if (dent.isDirectory()) continue
        add('warning', 'dotfile', rel, 0, 'dotfiles are stripped from packs but rejected in uploaded zips', 'Pack with skin pack / skin-tool.mjs pack instead of a manual zip')
        continue
      }
      if (dent.isDirectory()) {
        walk(full)
        continue
      }
      if (!dent.isFile()) {
        add('error', 'non-regular-file', rel, 0, 'only regular files are allowed', 'Remove special files')
        continue
      }
      const st = fs.statSync(full)
      fileCount++
      totalBytes += st.size
      if (st.size > MAX_SINGLE) add('error', 'file-too-large', rel, 0, 'single file exceeds 50 MB limit')
      if (fileCount > MAX_FILES) add('error', 'too-many-files', rel, 0, `more than ${MAX_FILES} files`)
      if (totalBytes > MAX_TOTAL) add('error', 'zip-too-large', rel, 0, 'total uncompressed size exceeds 100 MB limit')

      const ext = path.extname(rel).toLowerCase()
      if (!['.html', '.css', '.js', '.mjs'].includes(ext) || st.size > 8 * 1024 * 1024) continue
      let text = fs.readFileSync(full, 'utf8')
      if (ext === '.html') text = stripCommentsPreserveLines(text, /<!--[\s\S]*?-->/g)
      if (ext === '.css') text = stripCommentsPreserveLines(text, /\/\*[\s\S]*?\*\//g)

      text.split('\n').forEach((line, idx) => {
        const ln = idx + 1
        if (ext === '.html') {
          if (RE_SCRIPT.test(line)) add('error', 'csp-external-script', rel, ln, 'external <script src="http..."> is blocked by CSP', 'Bundle scripts locally and reference them relatively')
          for (const tag of line.match(RE_LINK) || []) {
            if (RE_HREF_HTTP.test(tag)) {
              if (RE_STYLESHEET.test(tag)) add('error', 'csp-external-stylesheet', rel, ln, 'external stylesheet is blocked by CSP style-src', 'Download CSS into the skin directory')
              else add('warning', 'external-resource-link', rel, ln, 'external <link> resource may fail offline', 'Prefer local assets')
            }
          }
          if (RE_INLINE_HANDLER.test(line)) add('error', 'csp-inline-handler', rel, ln, 'inline event attribute (onclick="...") is blocked by CSP script-src-attr none', 'Bind events with addEventListener or el.onclick = fn in JS')
          if (m.id !== 'default' && RE_ROOT_ASSETS.test(line)) add('error', 'root-assets-path', rel, ln, '/assets/... belongs to the official SPA, not your skin', 'Use relative asset paths like src="assets/app.js" (Vite base: \'./\')')
          if (RE_BASE.test(line)) add('error', 'custom-base-tag', rel, ln, 'do not declare <base>: server injects <base href="/skins/<id>/">', 'Remove <base>; use relative asset paths and root-absolute page links')
          if (RE_KIT_SCRIPT.test(line)) add('warning', 'duplicate-kit-script', rel, ln, 'server already injects /_skin-kit/v1.js', 'Remove the duplicate script tag to avoid resetting PicFastKit state')
          if (RE_REL_ANCHOR.test(line)) add('warning', 'relative-page-link', rel, ln, 'relative link "./..." resolves under <base> to /skins/<id>/...', 'Use root-absolute page links like href="/gallery"')
        } else if (ext === '.css') {
          if (RE_CSS_IMPORT.test(line)) add('error', 'csp-external-css-import', rel, ln, 'external CSS @import is blocked by CSP')
          for (const u of line.match(RE_CSS_URL) || []) {
            if (RE_FONT_EXT.test(u)) add('error', 'csp-external-font', rel, ln, 'external font URL is blocked by CSP font-src self data:', 'Download fonts locally and use @font-face')
            else add('warning', 'external-css-image', rel, ln, 'external CSS image URL may break', 'Bundle background images locally')
          }
        } else {
          if (RE_FETCH_HTTP.test(line) || RE_XHR_HTTP.test(line)) add('warning', 'external-api-call', rel, ln, 'cross-origin fetch/XHR is blocked by CSP connect-src self', 'Call same-origin PicFast APIs via pf.api or pf.* helpers')
        }
      })
    }
  }
  walk(dir)
  report.files = fileCount
  report.ok = !findings.some((f) => f.severity === 'error')
  return report
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[i] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

export function packDir(dir) {
  const files = []
  function walk(cur) {
    for (const dent of fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(cur, dent.name)
      const rel = path.relative(dir, full).split(path.sep).join('/')
      if (rel.split('/').some((s) => s.startsWith('.'))) continue
      if (dent.isDirectory()) walk(full)
      else if (dent.isFile()) files.push({ rel, data: fs.readFileSync(full) })
    }
  }
  walk(dir)
  files.sort((a, b) => a.rel.localeCompare(b.rel))

  const dosTime = 0
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1
  const chunks = []
  const central = []
  let offset = 0
  for (const { rel, data } of files) {
    const nameBuf = Buffer.from(rel, 'utf8')
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(dosTime, 10)
    local.writeUInt16LE(dosDate, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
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
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...chunks, cdBuf, eocd])
}

function printHuman(r) {
  for (const f of r.findings) {
    const loc = f.file ? ` (${f.file}${f.line ? ':' + f.line : ''})` : ''
    console.log(`${f.severity.toUpperCase().padEnd(7)} [${f.rule}]${loc} ${f.message}`)
    if (f.hint) console.log(`        hint: ${f.hint}`)
  }
  const errors = r.findings.filter((f) => f.severity === 'error').length
  const warns = r.findings.length - errors
  console.log(`${r.ok ? 'OK' : 'FAIL'}: ${r.skin_id || ''}, ${r.files || 0} files, ${errors} error(s), ${warns} warning(s)`)
}

function main() {
  const args = process.argv.slice(2)
  const cmd = args[0]
  if (!cmd || !['validate', 'pack'].includes(cmd)) {
    console.error('Usage:\n  node scripts/skin-tool.mjs validate <dir> [--json]\n  node scripts/skin-tool.mjs pack <dir> [-o out.zip]')
    process.exit(2)
  }
  let dir = null
  let out = ''
  let asJson = false
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--json') asJson = true
    else if (args[i] === '-o') out = args[++i] || ''
    else if (!dir) dir = args[i]
  }
  if (!dir) {
    console.error('missing skin directory argument')
    process.exit(2)
  }
  const report = auditDir(dir)
  if (cmd === 'validate') {
    if (asJson) console.log(JSON.stringify(report, null, 2))
    else printHuman(report)
    process.exit(report.ok ? 0 : 1)
  }
  if (!report.ok) {
    printHuman(report)
    console.error('refusing to pack a skin with validation errors')
    process.exit(1)
  }
  const target = path.resolve(out || `${report.skin_id}.zip`)
  fs.writeFileSync(target, packDir(dir))
  console.log(`Packed ${report.skin_id} -> ${target}`)
}

if (import.meta.url === `file://${process.argv[1]}` || (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname)) {
  main()
}
