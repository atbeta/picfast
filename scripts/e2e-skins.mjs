#!/usr/bin/env node
// Browser end-to-end smoke test for PicFast skins (Playwright + Chromium).
//
// Prerequisites:
//   1. A running PicFast server with built frontend (`cd web && pnpm build`).
//      Fresh DB: script tests `/setup` via UI. Existing DB with matching admin
//      credentials: script skips setup and logs in (idempotent).
//      Guest upload (`allow_guest_upload`) should be enabled to test guest upload.
//   2. Playwright `playwright-core` (or `playwright`) module available to import,
//      and a Chromium binary (`CHROME_PATH` env, or default Playwright browser cache).
//
// Env vars:
//   BASE_URL               default http://127.0.0.1:18080
//   CHROME_PATH            optional Chromium executable path
//   PLAYWRIGHT_CORE_DIR    optional path to node_modules/playwright-core
//   E2E_ADMIN_EMAIL        default admin@e2e.local
//   E2E_ADMIN_PASSWORD     default E2eAdminPass123!
//   E2E_SHOTS_DIR          default <os tmpdir>/picfast-e2e-shots
//
// Exit codes: 0 = all checks pass, 1 = one or more checks failed, 2 = fatal script error.
import zlib from 'node:zlib'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkGalleryPagination } from './gallery-pagination.mjs'
import { packDir } from './skin-tool.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function loadPlaywright() {
  const candidates = []
  if (process.env.PLAYWRIGHT_CORE_DIR) {
    const p = process.env.PLAYWRIGHT_CORE_DIR
    candidates.push(fs.existsSync(path.join(p, 'package.json')) ? pathToFileURL(path.join(p, 'index.js')).href : pathToFileURL(p).href)
  }
  candidates.push('playwright-core', 'playwright')
  for (const c of candidates) {
    try {
      const m = await import(c)
      return m.default && m.default.chromium ? m.default : m
    } catch { /* try next */ }
  }
  throw new Error('Cannot import playwright-core. Install it with `npm i playwright-core` or set PLAYWRIGHT_CORE_DIR=/abs/path/to/node_modules/playwright-core')
}

const pw = await loadPlaywright()
const { chromium, request: pwRequest } = pw

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:18080').replace(/\/+$/, '')
const OUT = process.env.E2E_SHOTS_DIR || path.join(os.tmpdir(), 'picfast-e2e-shots')
const CHROME_PATH = process.env.CHROME_PATH || undefined
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@e2e.local'
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'E2eAdminPass123!'
fs.mkdirSync(OUT, { recursive: true })

// --- PNG generator (gradient truecolor PNG, valid CRCs) ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0 }
  return t
})()
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function makePng(w, h, rgb) {
  const raw = Buffer.alloc(h * (1 + w * 3))
  for (let y = 0; y < h; y++) {
    const rowStart = y * (1 + w * 3)
    raw[rowStart] = 0
    for (let x = 0; x < w; x++) {
      const p = rowStart + 1 + x * 3
      raw[p] = (rgb[0] + x * 0.15) % 256
      raw[p + 1] = (rgb[1] + y * 0.2) % 256
      raw[p + 2] = rgb[2]
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}

const results = []
const failures = []
function check(cond, label, detail = '') {
  if (cond) {
    results.push({ ok: true, label })
    console.log('PASS  ' + label)
  } else {
    results.push({ ok: false, label, detail })
    failures.push({ label, detail })
    console.log('FAIL  ' + label + (detail ? ' :: ' + detail : ''))
  }
}

const ADMIN = { name: 'E2E Admin', email: ADMIN_EMAIL, password: ADMIN_PASSWORD }

function attachPageWatch(page, label) {
  const errors = []
  const assetFails = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('response', (res) => {
    const url = res.url()
    if (res.status() >= 400 && (url.includes('/skins/') || url.includes('/_skin-kit/') || /\.(js|css|woff2?)(\?|$)/.test(url))) {
      assetFails.push(`${res.status()} ${url}`)
    }
  })
  return {
    assertClean: async (name) => {
      check(errors.length === 0, `${name}: 0 uncaught page errors`, errors.join(' | ').slice(0, 400))
      check(assetFails.length === 0, `${name}: 0 failed JS/CSS/font/skin-kit asset loads`, assetFails.join(' | ').slice(0, 400))
    },
    errors, assetFails, label,
  }
}

async function contrastRatio(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return null
    const rgb = (css) => {
      const c = document.createElement('canvas'); c.width = c.height = 1
      const x = c.getContext('2d'); x.fillStyle = css; x.fillRect(0, 0, 1, 1)
      return Array.from(x.getImageData(0, 0, 1, 1).data)
    }
    const lum = (v) => {
      const f = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }
      return 0.2126 * f(v[0]) + 0.7152 * f(v[1]) + 0.0722 * f(v[2])
    }
    const flatten = (fg, bg) => fg[3] === 255 ? fg : fg.slice(0, 3).map((v, i) => Math.round(v * fg[3] / 255 + bg[i] * (1 - fg[3] / 255))).concat(255)
    const bodyBg = rgb(getComputedStyle(document.body).backgroundColor)
    let bg = bodyBg
    let node = el
    while (node) {
      const b = rgb(getComputedStyle(node).backgroundColor)
      if (b[3] > 0) { bg = flatten(b, bodyBg); break }
      node = node.parentElement
    }
    const fg = flatten(rgb(getComputedStyle(el).color), bg)
    const a = lum(fg), b = lum(bg)
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  }, selector)
}

async function main() {
  // Build custom starter skin zip from internal/skin/starter via skin-tool packDir
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-e2e-skins-'))
  const auroraSrc = path.join(tmpRoot, 'aurora-src')
  fs.cpSync(path.resolve(__dirname, '../internal/skin/starter'), auroraSrc, { recursive: true })
  fs.writeFileSync(path.join(auroraSrc, 'skin.yaml'), fs.readFileSync(path.join(auroraSrc, 'skin.yaml'), 'utf8').replace(/^id: .*/m, 'id: aurora'))
  const htmlPath = path.join(auroraSrc, 'index.html')
  fs.writeFileSync(htmlPath, fs.readFileSync(htmlPath, 'utf8').replace('<title>PicFast Skin</title>', '<title>Aurora Custom Skin</title>'))
  const auroraZip = path.join(tmpRoot, 'aurora.zip')
  fs.writeFileSync(auroraZip, packDir(auroraSrc))

  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true })

  // --- Phase 1: Setup through browser UI ---
  const guestCtx = await browser.newContext({ viewport: { width: 1360, height: 900 } })
  const guest = await guestCtx.newPage()
  attachPageWatch(guest, 'setup-guest')
  await guest.goto(BASE + '/', { waitUntil: 'networkidle' })
  if (new URL(guest.url()).pathname === '/setup') {
    check(true, 'First visit to / redirects to /setup', guest.url())
    await guest.fill('#setup-name', ADMIN.name)
    await guest.fill('#setup-email', ADMIN.email)
    await guest.fill('#setup-password', ADMIN.password)
    await Promise.all([
      guest.waitForURL((u) => u.pathname !== '/setup', { timeout: 15000 }),
      guest.click('button[type="submit"]'),
    ])
    await guest.waitForLoadState('networkidle')
    check(true, 'Setup form submitted and left /setup -> ' + guest.url())
  } else {
    console.log('Setup already completed; continuing with login. Landed at', guest.url())
  }

  // Login via real UI if not already authenticated
  const alreadyAuthed = await guest.evaluate(() => !!localStorage.getItem('token'))
  if (!alreadyAuthed) {
    await guest.goto(BASE + '/login', { waitUntil: 'networkidle' })
    await guest.waitForSelector('#email', { timeout: 10000 })
    await guest.fill('#email', ADMIN.email)
    await guest.fill('#password', ADMIN.password)
    await guest.click('button[type="submit"]')
    await guest.waitForFunction(() => !!localStorage.getItem('token'), null, { timeout: 15000 })
    await guest.waitForURL((u) => u.pathname !== '/login', { timeout: 15000 })
    await guest.waitForLoadState('networkidle')
  }
  const cookiesAfterSetup = await guestCtx.cookies(BASE)
  const hasTokenCookie = cookiesAfterSetup.some((c) => c.name === 'picfast_token')
  check(hasTokenCookie, 'Session has picfast_token cookie after setup/login')
  const adminToken = await guest.evaluate(() => localStorage.getItem('token'))
  check(!!adminToken, 'localStorage token present after auth')

  const authHeaders = { Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json' }
  const adminApi = async (method, pathStr, body) => {
    const res = await fetch(BASE + '/api/v1' + pathStr, { method, headers: authHeaders, body: body ? JSON.stringify(body) : undefined })
    const j = await res.json()
    return { status: res.status, data: j.data, message: j.message }
  }
  async function setActiveSkin(id) {
    const r = await adminApi('PUT', '/admin/skins/active', { skin: id })
    if (r.status !== 200) throw new Error('activate ' + id + ' failed: ' + r.status + ' ' + r.message)
  }

  // Seed member images via API (3 images)
  const memberKeys = []
  for (const [i, rgb] of [[0, [40, 90, 200]], [1, [200, 70, 60]], [2, [40, 150, 100]]]) {
    const res = await fetch(BASE + '/api/v1/images', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + adminToken },
      body: (() => { const fd = new FormData(); fd.append('file', new Blob([makePng(640, 480, rgb)], { type: 'image/png' }), `sample-${i}.png`); fd.append('permission', '1'); return fd })(),
    })
    const j = await res.json()
    if (j.status) memberKeys.push(j.data.key)
  }
  check(memberKeys.length === 3, 'Seeded 3 member images via API', memberKeys.join(','))
  // Pre-create a non-empty album so every skin's /albums is tested with real data
  const seedAlb = await adminApi('POST', '/albums', { name: 'Matrix Seed Album' })
  if (seedAlb.data && seedAlb.data.id && memberKeys[0]) {
    await adminApi('PATCH', '/images/' + memberKeys[0], { album_id: seedAlb.data.id })
  }
  const firstKey = memberKeys[0]
  const darkLogoKey = memberKeys[1]
  const brandSettings = await adminApi('PUT', '/admin/settings', {
    app_name: 'E2E Brand',
    site_description: 'E2E branded site description',
    favicon_url: `/i/${firstKey}.png`,
    logo_url: `/i/${firstKey}.png`,
    logo_dark_url: `/i/${darkLogoKey}.png`,
    logo_alt: 'E2E Brand Logo',
    show_site_name: true,
    interface_config: {
      header_links: [{ label: 'E2E Docs', url: '/docs' }],
      footer_links: [{ label: 'E2E Terms', url: '/terms' }, { label: 'E2E Plain Note' }],
      copyright_text: '© E2E Brand Copyright',
    },
    theme_config: {
      mode: 'light',
      accent_color: '#123abc',
      font_family: 'serif',
      border_radius: '1rem',
      content_width: 'wide',
      density: 'compact',
      motion: 'reduced',
      custom_css: '.pf-e2e-brand-marker { color: rgb(12, 34, 56); }',
    },
    experience_config: {
      home: {
        eyebrow: { 'en-US': 'E2E Eyebrow', 'zh-CN': 'E2E 眉题' },
        title: { 'en-US': 'E2E Home', 'zh-CN': 'E2E 首页' },
        subtitle: { 'en-US': 'E2E Subtitle', 'zh-CN': 'E2E 副标题' },
        announcement: { 'en-US': 'E2E Announcement', 'zh-CN': 'E2E 公告' },
        announcement_url: '/announcement',
        blocks: [{ title: 'E2E Block', body: 'E2E Block Body', link_label: 'Read', link_url: '/docs' }],
      },
    },
  })
  check(brandSettings.status === 200 && brandSettings.data.logo_url === `/i/${firstKey}.png`, 'Site branding and global theme settings persist through admin API', JSON.stringify(brandSettings))
  await guest.goto(BASE + '/admin/site', { waitUntil: 'networkidle' })
  check(await guest.locator('input[name="logo_url"]').inputValue() === `/i/${firstKey}.png`, 'Admin site form exposes the independent light logo field')
  check(await guest.locator('input[name="logo_dark_url"]').inputValue() === `/i/${darkLogoKey}.png`, 'Admin site form exposes the independent dark logo field')
  check(await guest.locator('input[name="header_links.0.label"]').inputValue() === 'E2E Docs', 'Admin site form exposes structured header links')
  check(await guest.locator('input[name="footer_links.0.label"]').inputValue() === 'E2E Terms', 'Admin site form exposes structured footer links')
  check(await guest.locator('input[name="home_title_en"]').inputValue() === 'E2E Home', 'Admin site form exposes localized home content')
  const downloadPromise = guest.waitForEvent('download')
  await guest.getByRole('button', { name: /导出预设|Export Preset/ }).click()
  const presetDownload = await downloadPromise
  const presetPath = await presetDownload.path()
  const preset = JSON.parse(fs.readFileSync(presetPath, 'utf8'))
  check(preset.format === 'picfast-brand-preset' && preset.version === 1 && !('app_url' in preset.settings) && !('skin' in preset.settings.theme_config), 'Brand preset downloads portable versioned JSON without domain or active skin')
  check(preset.settings.experience_config.home.title['en-US'] === 'E2E Home' && preset.settings.theme_config.font_family === 'serif', 'Brand preset includes design tokens and experience configuration')
  const importPath = path.join(tmpRoot, 'brand-import.json')
  fs.writeFileSync(importPath, JSON.stringify(preset))
  await guest.setInputFiles('input[type="file"][accept*="json"]', importPath)
  await guest.waitForFunction(() => document.body.innerText.includes('已载入') || document.body.innerText.includes('Preset loaded'))
  check(await guest.locator('input[name="copyright_text"]').inputValue() === '© E2E Brand Copyright', 'Brand preset import validates and fills the form without immediate save')
  await guest.screenshot({ path: path.join(OUT, '00-admin-branding.png'), fullPage: true })

  // --- Phase 2: Admin Appearance UI ---
  const appearanceRes = await guest.goto(BASE + '/admin/appearance', { waitUntil: 'networkidle' })
  check(appearanceRes.status() === 200 && appearanceRes.headers()['x-picfast-skin'] === undefined, 'Admin /admin/appearance served by official shell (no X-PicFast-Skin)')

  // Reproduce a configured package missing from the mounted skins directory.
  const missingPage = await guest.context().newPage()
  await missingPage.route('**/api/v1/admin/skins', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    json.data.active_skin = 'missing-test-skin'
    json.data.items.forEach((skin) => { skin.active = false })
    const pixel = json.data.registry.items.find((item) => item.id === 'pixel')
    Object.assign(pixel, { installed: true, installed_newer: true, installed_version: '2.0.0' })
    const bureau = json.data.registry.items.find((item) => item.id === 'bureau')
    bureau.newer_bundled_version = '2.0.0'
    await route.fulfill({ response, json })
  })
  await missingPage.goto(BASE + '/admin/appearance')
  const notice = await missingPage.getByTestId('skin-fallback').innerText()
  check(notice.includes('missing-test-skin') &&
    await missingPage.getByText(/^(当前使用|Active)$/).isVisible() &&
    await missingPage.getByRole('button', { name: /恢复默认皮肤|Restore default skin/ }).isVisible(),
    'Appearance distinguishes temporary fallback from the configured skin')
  const newerInstalled = missingPage.getByRole('button', { name: /已安装更高版本|Newer version installed/ })
  const bundled = missingPage.getByRole('button', { name: /安装随附版本 v2.0.0|Install bundled v2.0.0/ })
  check(await newerInstalled.isDisabled() && await bundled.isEnabled(),
    'Registry protects newer installs and identifies newer bundled packages')
  await missingPage.close()

  // Install all 8 curated themes through the remote registry cards
  for (let i = 0; i < 8; i++) {
    const btns = guest.locator('article div.px-4.pb-4 button', { hasText: /^安装$|^Install$/ })
    const n = await btns.count()
    if (n === 0) break
    const [resp] = await Promise.all([
      guest.waitForResponse((r) => r.url().endsWith('/api/v1/admin/skins/install-remote') && r.request().method() === 'POST'),
      btns.first().click(),
    ])
    check(resp.status() === 200, 'Curated theme installed through registry UI (HTTP ' + resp.status() + ')')
    await guest.waitForTimeout(300)
  }
  const listAfterRegistry = await adminApi('GET', '/admin/skins')
  const installedIds = listAfterRegistry.data.items.map((s) => s.id)
  check(['pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono'].every((id) => installedIds.includes(id)), 'All 8 curated themes installed via registry UI buttons', installedIds.join(','))
  const appearanceText = await guest.locator('body').innerText()
  check(!appearanceText.includes('官方皮肤包') && !appearanceText.includes('Official Skin Packages'), 'Appearance has one curated catalog without duplicate official packages')

  const firstCardDetails = guest.locator('details').first()
  check(await firstCardDetails.count() > 0 && !(await firstCardDetails.evaluate((el) => el.open)), 'Appearance cards start with secondary details collapsed')
  await firstCardDetails.locator('summary').click()
  const capText = await guest.locator('body').innerText()
  check(capText.includes('匿名上传') || capText.includes('Guest upload'), 'Appearance details expose routes and capabilities on demand')
  const registryInitial = await adminApi('GET', '/admin/skins')
  check(registryInitial.data.registry && registryInitial.data.registry.available && registryInitial.data.registry.items.length === 8, 'Remote theme registry lists all curated packages')
  const bureauArticle = guest.locator('article', { hasText: '商务 Bureau' }).first()
  const [remoteInstallResp] = await Promise.all([
    guest.waitForResponse((r) => r.url().endsWith('/api/v1/admin/skins/install-remote') && r.request().method() === 'POST'),
    bureauArticle.locator('div.px-4.pb-4 button', { hasText: /^重新安装$|^安装$|^Reinstall$|^Install$/ }).first().click(),
  ])
  check(remoteInstallResp.status() === 200, 'Remote registry package installs after SHA256 verification (HTTP ' + remoteInstallResp.status() + ')')
  await bureauArticle.locator('button', { hasText: /查看详情|View details/ }).first().click()
  check(await guest.locator('[role="dialog"]').isVisible(), 'Registry detail drawer opens with package metadata')
  const drawerText = await guest.locator('[role="dialog"]').innerText()
  check(drawerText.includes('SHA256') && drawerText.includes(registryInitial.data.registry.items.find((item) => item.id === 'bureau').version), 'Registry drawer exposes version and package hash')
  await guest.locator('button[aria-label="关闭详情"], button[aria-label="Close details"]').click()
  await guest.fill('input[placeholder*="搜索主题"], input[placeholder*="Search themes"]', 'Bureau')
  check(await guest.locator('article').count() === 1, 'Registry search filters remote cards by text')
  await guest.fill('input[placeholder*="搜索主题"], input[placeholder*="Search themes"]', '')
  const [refreshResp] = await Promise.all([
    guest.waitForResponse((r) => r.url().endsWith('/api/v1/admin/skins/registry/refresh') && r.request().method() === 'POST'),
    guest.locator('button', { hasText: /刷新目录|Refresh catalog/ }).click(),
  ])
  check(refreshResp.status() === 200, 'Registry refresh returns updated catalog')
  await guest.screenshot({ path: path.join(OUT, '00-admin-appearance.png'), fullPage: true })

  // Exercise the registry above, then overlay the packages built from this commit so
  // the matrix does not depend on the separate theme site being deployed first.
  const localOfficial = []
  for (const id of ['pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono']) {
    const installed = await adminApi('POST', '/admin/skins/install-official', { id })
    localOfficial.push(id + ':' + installed.status)
  }
  check(localOfficial.every((entry) => entry.endsWith(':200')), 'Current local official packages overlay registry versions before brand matrix', localOfficial.join(','))
  await setActiveSkin('pop')
  // Upgrading the active package must initialize the new switches before a reload.
  const previousPop = path.join(tmpRoot, 'previous-pop')
  fs.mkdirSync(previousPop)
  fs.writeFileSync(path.join(previousPop, 'skin.yaml'), 'id: pop\nname: Pop\nversion: 1.3.5\nroutes: [home]\n')
  fs.writeFileSync(path.join(previousPop, 'index.html'), '<html><body>Pop</body></html>')
  const uploadPop = async dir => {
    const [response] = await Promise.all([
      guest.waitForResponse(r => r.url().endsWith('/api/v1/admin/skins/install') && r.request().method() === 'POST'),
      guest.setInputFiles('input[type="file"][accept*=".zip"]', { name: 'pop.zip', mimeType: 'application/zip', buffer: packDir(dir) }),
    ])
    check(response.ok(), 'Install Pop package ' + path.basename(dir))
  }
  await uploadPop(previousPop)
  await guest.reload({ waitUntil: 'networkidle' })
  const switches = guest.locator('form').filter({ hasText: 'Confetti celebrations' }).locator('[role=switch]')
  check(await switches.count() === 0, 'Old Pop has no settings form')
  await uploadPop(path.resolve(__dirname, '../web/official-skins/pop'))
  await switches.first().waitFor({ state: 'visible', timeout: 8000 })
  const values = await switches.evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-checked')))
  check(values.length === 2 && values.every(v => v === 'true'), 'Active Pop upgrade shows both default settings immediately')
  const popSettings = await adminApi('PUT', '/admin/skins/settings', { settings: { confetti: false, sticker_shadows: false } })
  check(popSettings.status === 200 && popSettings.data.skin_settings.pop.confetti === false, 'Manifest-driven Pop settings persist through admin API', JSON.stringify(popSettings))
  await setActiveSkin('default')

  // Upload third-party aurora zip through admin UI file input
  const [auroraResp] = await Promise.all([
    guest.waitForResponse((r) => r.url().endsWith('/api/v1/admin/skins/install') && r.request().method() === 'POST'),
    guest.setInputFiles('input[type="file"][accept*=".zip"]', auroraZip),
  ])
  check(auroraResp.status() === 200, 'Third-party starter zip uploaded & installed via admin UI (HTTP ' + auroraResp.status() + ')')
  await guest.waitForTimeout(500)

  // Activate aurora via UI button in its card, then restore default via UI button
  const auroraCard = guest.locator('div.rounded-xl', { hasText: 'id: aurora' }).first()
  const useBtn = auroraCard.locator('button', { hasText: /^启用$|^Activate$/ }).first()
  if (await useBtn.count()) {
    const [actResp] = await Promise.all([
      guest.waitForResponse((r) => r.url().endsWith('/api/v1/admin/skins/active') && r.request().method() === 'PUT'),
      useBtn.click(),
    ])
    check(actResp.status() === 200, 'Activated third-party skin via UI card button')
  } else {
    check(false, 'Could not find Activate button inside aurora card')
  }
  const restoreBtn = guest.locator('button', { hasText: /恢复默认皮肤|Restore default skin/ }).first()
  try {
    await restoreBtn.waitFor({ state: 'visible', timeout: 8000 })
    await Promise.all([
      guest.waitForResponse((r) => r.url().endsWith('/api/v1/admin/skins/active') && r.request().method() === 'PUT'),
      restoreBtn.click(),
    ])
    await guest.waitForFunction(async () => {
      const r = await fetch('/api/v1/admin/skins', { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } })
      const j = await r.json()
      return j.data && j.data.active_skin === 'default'
    })
  } catch (e) {}
  check((await adminApi('GET', '/admin/skins')).data.active_skin === 'default', 'Restore-default button appears after activation and resets active skin to default')

  // --- Phase 3: Skin x Route matrix ---
  const skins = [
    { id: 'default', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
    { id: 'pop', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
    { id: 'muse', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
    { id: 'lumen', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
    { id: 'tint', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
    { id: 'editorial', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
    { id: 'pixel', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
    { id: 'bureau', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
    { id: 'mono', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
    { id: 'aurora', routes: ['home', 'gallery', 'upload', 'albums', 'tags', 'image'] },
  ]
  const guestHttp = await pwRequest.newContext({ baseURL: BASE })

  const sharedMemberCtx = await browser.newContext({ viewport: { width: 1360, height: 900 } })
  const member = await sharedMemberCtx.newPage()
  await member.goto(BASE + '/login', { waitUntil: 'networkidle' })
  await member.waitForSelector('#email', { timeout: 10000 })
  await member.fill('#email', ADMIN.email)
  await member.fill('#password', ADMIN.password)
  await member.click('button[type="submit"]')
  await member.waitForFunction(() => window.location.pathname === '/gallery', null, { timeout: 15000 })
  await member.waitForLoadState('networkidle')
  const memberLoginToken = await member.evaluate(() => localStorage.getItem('token'))
  check(!!memberLoginToken, 'Member logged in via UI once for shared context (no login rate-limit)')

  for (const s of skins) {
    try {
    await setActiveSkin(s.id)

    // Independently installed packages can outlive the server's Kit version.
    const legacy = await browser.newPage()
    try {
      const errors = []
      legacy.on('pageerror', e => errors.push(e.message))
      await legacy.route('**/_skin-kit/v1.js', async route => {
        const response = await route.fetch()
        const body = await response.text() + `
          for (const key of ['renderBrand', 'renderHeaderLinks', 'content', 'renderHomeContent']) delete window.PicFastKit[key];
          for (const key of ['logo_url', 'logo_dark_url', 'settings', 'interface_config', 'experience_config']) delete window.PicFastKit.boot[key];
        `
        await route.fulfill({ response, body })
      })
      const home = await legacy.goto(BASE + '/', { waitUntil: 'networkidle' })
      const fallback = await legacy.evaluate(() => ({
        name: document.querySelector('header')?.textContent.toLowerCase().includes('e2e brand'),
        oldKit: !window.PicFastKit?.renderBrand,
        upload: !!document.querySelector('input[type=file]'),
      }))
      check(home.headers()['x-picfast-skin'] === s.id && fallback.oldKit && fallback.name && fallback.upload && !errors.length,
        `[${s.id}] home supports Kit v1 without personalization helpers`, JSON.stringify({ fallback, errors }))
    } finally {
      await legacy.close()
    }

    // Guest home check
    await guestHttp.get(BASE + '/') // keep session fresh (not used for cookies)
    await guestCtx.clearCookies()
    await guest.goto(BASE + '/login', { waitUntil: 'networkidle' })
    await guest.evaluate(() => localStorage.clear())
    const navResponses = []
    const onResp = (r) => { if (r.request().isNavigationRequest() && r.request().frame() === guest.mainFrame()) navResponses.push(r) }
    guest.on('response', onResp)
    await guest.goto(BASE + '/', { waitUntil: 'networkidle' })
    guest.off('response', onResp)
    const gHomeRes = navResponses.length ? navResponses[navResponses.length - 1] : null
    const gSkin = gHomeRes ? gHomeRes.headers()['x-picfast-skin'] : ''
    const gFinalPath = new URL(guest.url()).pathname
    check(gSkin === s.id && (gFinalPath === '/' || gFinalPath === '/gallery'), `[${s.id}] guest / served by expected skin (got ${gSkin}, finalPath=${gFinalPath}, navCount=${navResponses.length})`)
    await guest.waitForTimeout(800)
    const homeText = await guest.evaluate(() => document.body.innerText.trim().length)
    check(homeText > 10, `[${s.id}] guest home rendered non-empty content (text len=${homeText})`)
    const brandState = await guest.evaluate(() => {
      const image = document.querySelector('header img')
      const icon = document.querySelector('link[rel="icon"]')
      const rootStyle = getComputedStyle(document.documentElement)
      return {
        title: document.title,
        icon: icon ? icon.getAttribute('href') || '' : '',
        logo: image ? image.getAttribute('src') || '' : '',
        loaded: image ? image.complete && image.naturalWidth > 0 : false,
        headerText: document.querySelector('header')?.textContent || '',
        footerText: document.querySelector('footer')?.textContent || '',
        customCSS: document.getElementById('picfast-site-theme')?.textContent || '',
        accent: rootStyle.getPropertyValue('--pink').trim(),
        contentWidth: rootStyle.getPropertyValue('--pf-content-max').trim(),
        bodyClass: document.body.className,
        bodyText: document.body.innerText,
        skinSettings: window.__PF_BOOT__?.settings || {},
      }
    })
    check(brandState.title === 'E2E Brand', `[${s.id}] document title follows site name`, brandState.title)
    check(brandState.icon.includes(firstKey), `[${s.id}] favicon follows site branding`, brandState.icon)
    check(brandState.logo.includes(firstKey) && brandState.loaded && brandState.headerText.toLowerCase().includes('e2e brand'), `[${s.id}] light logo and site name render in the header`, JSON.stringify(brandState))
    check(brandState.headerText.includes('E2E Docs') && brandState.footerText.includes('E2E Terms') && brandState.footerText.includes('© E2E Brand Copyright'), `[${s.id}] structured navigation, footer links and copyright render`, JSON.stringify(brandState))
    check(brandState.customCSS.includes('pf-e2e-brand-marker') && brandState.accent === '#123abc', `[${s.id}] global custom CSS and accent apply to the skin`, JSON.stringify(brandState))
    check(brandState.contentWidth === '1680px', `[${s.id}] content-width token renders`, JSON.stringify(brandState))
    if (s.id === 'default' || s.id === 'pop' || s.id === 'aurora') {
      check((brandState.bodyText.includes('E2E Home') || brandState.bodyText.includes('E2E 首页')) && brandState.bodyText.includes('E2E Block') && (brandState.bodyText.includes('E2E Announcement') || brandState.bodyText.includes('E2E 公告')), `[${s.id}] localized home hero, announcement and blocks render`, JSON.stringify(brandState))
    }
    if (s.id === 'pop') {
      check(brandState.skinSettings.confetti === false && brandState.skinSettings.sticker_shadows === false && brandState.bodyClass.includes('no-sticker-shadow'), '[pop] schema settings change runtime behavior', JSON.stringify(brandState))
    }
    await guest.evaluate(() => window.PicFastKit.setTheme('dark'))
    await guest.waitForFunction((key) => document.querySelector('header img')?.getAttribute('src')?.includes(key), darkLogoKey, { timeout: 5000 })
    check(true, `[${s.id}] dark logo follows the configured dark asset and theme change`)
    await guest.evaluate(() => window.PicFastKit.setTheme('light'))
    const gw = attachPageWatch(guest, 'guest-' + s.id)
    await guest.waitForTimeout(300)
    await gw.assertClean(`[${s.id}] home`)

    if (s.id === 'default' || s.id === 'pop' || s.id === 'muse' || s.id === 'lumen') {
      await guest.screenshot({ path: path.join(OUT, `home-${s.id}.png`), fullPage: false })
    }

    // Raw HTML official shell exemptions while skin active
    for (const p of ['/admin/appearance', '/settings/account', '/login']) {
      const r = await guestHttp.get(BASE + p)
      const h = await r.text()
      check(r.status() === 200 && !r.headers()['x-picfast-skin'] && h.includes('id="root"'), `[${s.id}] ${p} never skinned (HTTP 200, official HTML)`)
      check(h.includes('<title>E2E Brand</title>') && h.includes(`/i/${firstKey}.png`), `[${s.id}] ${p} official shell keeps branded title and favicon`)
    }

    // Member routes
    const routeUrls = {
      home: '/gallery', // logged-in home expected to redirect to /gallery; test gallery separately below
      gallery: '/gallery',
      upload: '/upload',
      albums: '/albums',
      tags: '/tags',
      image: '/images/' + firstKey,
    }
    const mw = attachPageWatch(member, 'member-' + s.id)
    for (const route of ['gallery', 'upload', 'albums', 'tags', 'image']) {
      const url = routeUrls[route]
      const mNavs = []
      const onM = (r) => { if (r.request().isNavigationRequest() && r.request().frame() === member.mainFrame()) mNavs.push(r) }
      member.on('response', onM)
      await member.goto(BASE + url, { waitUntil: 'networkidle', timeout: 20000 })
      member.off('response', onM)
      const res = mNavs.length ? mNavs[mNavs.length - 1] : null
      const actualSkin = res ? res.headers()['x-picfast-skin'] : '(none)'
      const expectedSkin = s.routes.includes(route) ? s.id : 'default'
      const fallbackHdr = res ? (res.headers()['x-picfast-skin-fallback'] || '') : ''
      check(actualSkin === expectedSkin, `[${s.id}] /${route} expected skin=${expectedSkin} got=${actualSkin}` + (expectedSkin !== s.id ? ` (fallback hdr=${fallbackHdr})` : ''))
      await member.waitForTimeout(600)
      const len = await member.evaluate(() => document.body.innerText.trim().length)
      check(len > 0, `[${s.id}] ${route} page body non-empty`)
      if (s.id === 'muse' && route === 'gallery') {
        await member.evaluate(() => localStorage.removeItem('theme'))
        await member.reload()
        await member.waitForFunction(() => Array.from(document.images).filter((image) => image.naturalWidth > 0).length >= 3, undefined, { timeout: 10000 })
        const isDarkClass = await member.evaluate(() => document.documentElement.classList.contains('dark'))
        check(isDarkClass, '[muse] defaults to dark night museum when user has no local theme override')
      }
      if (route === 'gallery' && s.routes.includes('gallery')) {
        const galImgs = await member.evaluate(() => Array.from(document.querySelectorAll('img')).filter((im) => im.naturalWidth > 0).length)
        check(galImgs >= 3, `[${s.id}] gallery actually loaded >=3 image thumbnails (loaded=${galImgs})`)
        await member.screenshot({ path: path.join(OUT, `gallery-${s.id}.png`), fullPage: false })
        if (s.id === 'tint') {
          await member.route('**/t/**', async (route) => {
            await new Promise((r) => setTimeout(r, 1000))
            try { await route.continue() } catch { /* navigation cancelled */ }
          })
          await member.goto(BASE + '/gallery', { waitUntil: 'domcontentloaded' })
          await member.waitForSelector('.wall-card img', { timeout: 10000 })
          const thumbLayout = await member.evaluate(() => Array.from(document.querySelectorAll('.wall-card img')).map((im) => {
            const r = im.getBoundingClientRect()
            return { complete: im.complete, width: Number(im.getAttribute('width')), height: Number(im.getAttribute('height')), renderedRatio: r.height > 0 ? r.width / r.height : 0 }
          }))
          const ratioReserved = thumbLayout.length >= 3 && thumbLayout.some((m) => !m.complete) && thumbLayout.every((m) => m.width > 0 && m.height > 0 && Math.abs(m.renderedRatio - m.width / m.height) < 0.02)
          check(ratioReserved, '[tint] lazy gallery thumbnails reserve their intrinsic aspect ratio before loading', JSON.stringify(thumbLayout))
          await member.waitForLoadState('networkidle')
          await member.unroute('**/t/**')
        }
        if (s.id === 'editorial') {
          const cover = await member.evaluate(() => {
            const img = document.querySelector('.plate.editorial-lead img')
            return { present: !!img, loaded: !!(img && img.complete && img.naturalWidth > 0), dark: document.documentElement.classList.contains('dark') }
          })
          check(cover.present && cover.loaded && !cover.dark, '[editorial] gallery opens with a light magazine cover story', JSON.stringify(cover))
        }
        if (s.id === 'pixel') {
          await member.waitForFunction(() => document.querySelectorAll('.pixel-thumbnail[data-pixel-ready="1"]').length >= 3, null, { timeout: 10000 })
          const pixelated = await member.evaluate(() => Array.from(document.querySelectorAll('.pixel-thumbnail')).filter((im) => (im.getAttribute('src') || '').startsWith('data:image/png')).length)
          check(pixelated >= 3, '[pixel] gallery renders low-resolution pixel thumbnails', 'pixelated=' + pixelated)
          const firstPixel = member.locator('.pixel-thumbnail').first()
          await firstPixel.focus()
          const focusedSrc = await firstPixel.getAttribute('src')
          check(/^(\/|blob:)/.test(focusedSrc || ''), '[pixel] keyboard focus restores the original same-origin thumbnail', focusedSrc || '')
          await firstPixel.blur()
          const blurredSrc = await firstPixel.getAttribute('src')
          check((blurredSrc || '').startsWith('data:image/png'), '[pixel] leaving focus restores the pixel thumbnail')
        }
        if (s.id === 'bureau') {
          const summary = await member.evaluate(() => ({
            present: !!document.querySelector('.dossier-summary'),
            total: Number(document.getElementById('dossierTotal')?.textContent || 0),
          }))
          check(summary.present && summary.total >= 3, '[bureau] gallery renders project file and access-control summary', JSON.stringify(summary))
        }
        if (s.id === 'mono') {
          await member.waitForSelector('.plate-frame img', { timeout: 10000 })
          const before = await member.evaluate(() => getComputedStyle(document.querySelector('.plate-frame img')).filter)
          await member.click('#colorBtn')
          await member.waitForFunction(() => document.body.classList.contains('mono-color'), null, { timeout: 5000 })
          await member.waitForSelector('.plate-frame img', { timeout: 10000 })
          const after = await member.evaluate(() => getComputedStyle(document.querySelector('.plate-frame img')).filter)
          check(before.includes('grayscale(1)') && after.includes('grayscale(0)'), '[mono] gallery switches between monochrome and original color', JSON.stringify({ before, after }))
          await member.click('#colorBtn')
          await member.waitForFunction(() => !document.body.classList.contains('mono-color'), null, { timeout: 5000 })
        }
        const contrastTargets = {
          default: ['.bg-primary', 'p[class*="text-muted-foreground/80"]'],
          lumen: ['.l-btn.primary'],
          pixel: ['.btn-pixel.pink'],
          bureau: ['.btn-bureau.secondary'],
        }[s.id]
        if (contrastTargets) {
          for (const selector of contrastTargets) {
            const ratio = await contrastRatio(member, selector)
            check(ratio !== null && ratio >= 4.5, `[${s.id}] ${selector} text contrast meets WCAG AA`, 'ratio=' + ratio)
          }
        }
      }
      if (route === 'image') {
        const detailLoaded = await member.evaluate(() => Array.from(document.querySelectorAll('img')).some((im) => im.naturalWidth > 100 && im.complete))
        check(detailLoaded, `[${s.id}] detail page rendered a loaded <img> (naturalWidth>100)`)
      }
    }
    await mw.assertClean(`[${s.id}] member routes`)

    // Kit domain helpers in real browser (for skins on gallery)
    if (s.id === 'default' || s.id === 'aurora' || s.id === 'pop') {
      await member.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
      await member.waitForTimeout(800)
      const kitRes = await member.evaluate(async (sampleKey) => {
        const pf = window.PicFastKit
        if (!pf) return { err: 'PicFastKit missing' }
        const alb = await pf.albums.create({ name: 'Browser Kit Album' })
        const up = await pf.images.list({ page: 1, page_size: 5 })
        await pf.images.update(sampleKey, { album_id: alb.id })
        const filtered = await pf.images.list({ album_id: alb.id })
        const tag = await pf.tags.create({ name: 'e2e-tag-' + Date.now() })
        await pf.tags.addToImage(up.items[0].id, tag.id)
        const allTags = await pf.tags.list()
        const strats = await pf.strategies.list()
        const session = await pf.refreshSession()
        await pf.images.update(sampleKey, { album_id: null }) // no-op per contract
        await pf.albums.remove(alb.id)
        return {
          albumId: alb.id, filteredCount: filtered.items.length,
          tagFound: Array.isArray(allTags) && allTags.some((t) => t.id === tag.id),
          stratCount: strats.length, userId: session && session.id,
        }
      }, firstKey)
      check(kitRes && kitRes.userId && kitRes.stratCount >= 1 && kitRes.tagFound, `[${s.id}] kit helpers (albums/images/tags/strategies/refreshSession) work in browser`, JSON.stringify(kitRes))
    }

    // Real upload cancellation in browser via delayed network route
    if (s.id === 'default') {
      await member.route('**/api/v1/images**', async (route) => {
        if (route.request().method() === 'POST') {
          await new Promise((r) => setTimeout(r, 600))
        }
        try { await route.continue() } catch { /* XHR aborted by client */ }
      })
      const cancelRes = await member.evaluate(async () => {
        const pf = window.PicFastKit
        const mk = (n) => new File([new Uint8Array(64 * 1024)], n, { type: 'image/png' })
        const cancelledCb = []
        const h = pf.upload([mk('c1.png'), mk('c2.png'), mk('c3.png')], {
          concurrency: 1,
          retries: 3,
          onFileError: (err) => { if (err && err.cancelled) cancelledCb.push(err) },
        })
        await new Promise((r) => setTimeout(r, 150))
        const before = h.items.map((i) => i.status)
        h.cancel()
        const done = await h.done
        return { before, after: h.items.map((i) => i.status), doneLen: done.length, cbCount: cancelledCb.length }
      })
      await member.unroute('**/api/v1/images**')
      check(cancelRes.before[0] === 'uploading' && cancelRes.after.every((st) => st === 'cancelled') && cancelRes.doneLen === 0 && cancelRes.cbCount === 1, 'Browser upload cancel aborts in-flight XHR and settles queue cleanly', JSON.stringify(cancelRes))
    }
    } catch (e) { check(false, `Unexpected exception while testing skin ${s.id}`, e.message) }
  }
  await guestHttp.dispose()
  await guestCtx.close()

  const memberStorageState = await sharedMemberCtx.storageState()
  // Fallback regression via an explicit partial skin
  {
    const tmpMini = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-mini-skin-'))
    fs.writeFileSync(path.join(tmpMini, 'skin.yaml'), 'id: mini-home\nname: Mini Home\nversion: 1.0.0\nroutes: [home, upload]\n')
    fs.writeFileSync(path.join(tmpMini, 'index.html'), '<!doctype html><html><head></head><body>mini-home-only</body></html>')
    const miniZip = path.join(tmpMini, 'mini.zip')
    fs.writeFileSync(miniZip, packDir(tmpMini))
    const fd = new FormData()
    fd.append('file', new Blob([fs.readFileSync(miniZip)], { type: 'application/zip' }), 'mini.zip')
    const ins = await fetch(BASE + '/api/v1/admin/skins/install', { method: 'POST', headers: { Authorization: 'Bearer ' + adminToken }, body: fd })
    check(ins.status === 200, 'Installed partial skin mini-home (home and upload) for fallback test')
    await setActiveSkin('mini-home')
    const fbRes = await pwRequest.newContext({ baseURL: BASE })
    const galHtml = await fbRes.get(BASE + '/gallery')
    check(galHtml.headers()['x-picfast-skin'] === 'default' && galHtml.headers()['x-picfast-skin-fallback'] === 'mini-home', 'Partial skin unimplemented route /gallery falls back to default with fallback header')
    const fallbackPage = await sharedMemberCtx.newPage()
    await fallbackPage.goto(BASE + '/gallery')
    await fallbackPage.locator('nav a[href="/upload"]:visible').first().click()
    await fallbackPage.getByText('mini-home-only').waitFor({ timeout: 5000 })
    check(new URL(fallbackPage.url()).pathname === '/upload', 'Fallback links return to the selected skin on supported routes')
    await fallbackPage.close()
    await fbRes.dispose()
    await setActiveSkin('default')
  }

  await sharedMemberCtx.close()

  // --- Phase 4: Cross-page preview persistence and exit (real browser) ---
  await setActiveSkin('default')
  const adminCtx = await browser.newContext({ viewport: { width: 1360, height: 900 }, storageState: memberStorageState })
  const adminPage = await adminCtx.newPage()
  // Dismiss optional onboarding modal? none expected.
  const prevRes = await adminPage.goto(BASE + '/?preview_skin=aurora', { waitUntil: 'networkidle' })
  check(prevRes.headers()['x-picfast-skin'] === 'aurora', 'Preview ?preview_skin=aurora serves aurora HTML')
  await adminPage.waitForTimeout(600)
  check(await adminPage.locator('#pf-preview-bar').isVisible(), 'Preview floating bar is visible')
  const previewState = await adminPage.evaluate(() => ({ preview: window.PicFastKit.boot.preview, skin: window.PicFastKit.boot.skin, title: document.title }))
  check(previewState.preview === true && previewState.skin === 'aurora' && previewState.title.includes('E2E Brand'), 'Starter aurora JS booted with pf.boot.skin=aurora & preview=true', JSON.stringify(previewState))
  await adminPage.screenshot({ path: path.join(OUT, 'preview-aurora-home.png') })

  // Click real <a href="/gallery"> inside starter skin nav
  const [navResp] = await Promise.all([
    adminPage.waitForNavigation({ waitUntil: 'networkidle' }),
    adminPage.locator('header a[href="/gallery"], .topbar a[href="/gallery"]').first().click(),
  ])
  const galleryBoot = await adminPage.evaluate(() => ({ skin: window.PicFastKit.boot.skin, preview: window.PicFastKit.boot.preview, route: window.PicFastKit.boot.route }))
  check(new URL(adminPage.url()).pathname === '/gallery' && navResp.headers()['x-picfast-skin'] === 'aurora' && galleryBoot.skin === 'aurora' && galleryBoot.preview === true, 'Clicking <a href="/gallery"> inside preview keeps preview across navigation without query param', JSON.stringify(galleryBoot))

  // Click Exit preview in floating bar
  const [exitResp] = await Promise.all([
    adminPage.waitForNavigation({ waitUntil: 'networkidle' }),
    adminPage.locator('#pf-preview-bar a').click(),
  ])
  const afterExit = await adminPage.evaluate(() => ({ skin: window.PicFastKit.boot.skin, preview: window.PicFastKit.boot.preview }))
  check(afterExit.skin === 'default' && afterExit.preview === false && exitResp.headers()['x-picfast-skin'] === 'default', 'Exit preview link clears preview cookie and returns to active default skin', JSON.stringify(afterExit))

  // next param login redirect + open-redirect safety
  const nextCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const np = await nextCtx.newPage()
  await np.goto(BASE + '/login?next=' + encodeURIComponent('/albums'))
  await np.fill('#email', ADMIN.email)
  await np.fill('#password', ADMIN.password)
  await np.click('button[type="submit"]')
  await np.waitForFunction(() => window.location.pathname === '/albums', null, { timeout: 15000 })
  check(new URL(np.url()).pathname === '/albums', 'Login with ?next=/albums lands on /albums (next preserved, single navigation)')
  await nextCtx.close()

  const evilCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const ep = await evilCtx.newPage()
  await ep.goto(BASE + '/login?next=' + encodeURIComponent('//evil.example.com/phish'))
  await ep.fill('#email', ADMIN.email)
  await ep.fill('#password', ADMIN.password)
  await ep.click('button[type="submit"]')
  await ep.waitForFunction(() => window.location.pathname === '/gallery', null, { timeout: 15000 })
  check(new URL(ep.url()).origin === BASE && new URL(ep.url()).pathname === '/gallery', 'Login with external //evil.example.com next safely falls back to /gallery')
  await evilCtx.close()

  // Guest home upload flow in real browser with default skin (guest upload enabled)
  const gUpCtx = await browser.newContext({ viewport: { width: 1360, height: 900 } })
  const gUp = await gUpCtx.newPage()
  await gUp.goto(BASE + '/', { waitUntil: 'networkidle' })
  const pngFile = path.join(os.tmpdir(), 'pf-e2e-guest-upload.png')
  fs.writeFileSync(pngFile, makePng(500, 400, [180, 50, 120]))
  const fileInputCount = await gUp.locator('input[type="file"]').count()
  if (fileInputCount > 0) {
    const [upResp] = await Promise.all([
      gUp.waitForResponse((r) => r.url().includes('/api/v1/upload') && r.request().method() === 'POST' && r.status() >= 200 && r.status() < 300, { timeout: 20000 }),
      gUp.locator('input[type="file"]').first().setInputFiles(pngFile),
    ])
    const upBody = await upResp.json()
    await gUp.waitForTimeout(800)
    check(!!upBody.data && !!upBody.data.key, 'Guest uploaded image through default skin browser UI', upBody.data && upBody.data.key)
    const bodyTxt = await gUp.evaluate(() => document.body.innerText)
    check(bodyTxt.includes(upBody.data.links.url) || (await gUp.locator('input[value]').count()) > 0, 'Guest upload result shows link/copy UI')
  } else {
    check(false, 'Guest home has no file input despite allow_guest_upload=true')
  }
  await gUp.screenshot({ path: path.join(OUT, 'guest-after-upload-default.png') })

  // --- Phase 5: Default skin native albums/tags, URL filter & queue cancel polish ---
  try {
    await setActiveSkin('default')
    const stamp = String(Date.now()).slice(-6)
    const albName = '纸上合集-' + stamp
    const tagName = '纸片标签-' + stamp
    const pCtx = await browser.newContext({ viewport: { width: 1360, height: 900 }, storageState: memberStorageState })
    const pp = await pCtx.newPage()
    await pp.goto(BASE + '/albums', { waitUntil: 'networkidle' })

    // 1. Create album via native paper UI
    await pp.locator('form input').nth(0).fill(albName)
    await pp.locator('form input').nth(1).fill('E2E polish album')
    await Promise.all([
      pp.waitForResponse((r) => r.url().endsWith('/api/v1/albums') && r.request().method() === 'POST'),
      pp.locator('form button[type="submit"]').click(),
    ])
    await pp.locator('text=' + albName).first().waitFor({ state: 'visible', timeout: 8000 })
    await pp.waitForTimeout(600)
    check(true, 'Default native AlbumsPage creates album via UI and renders paper card')
    await pp.screenshot({ path: path.join(OUT, 'default-albums-page.png') })

    // Attach sample image to new album via kit helper in browser
    const newAlbId = await pp.evaluate(async ([key, nm]) => {
      const pf = window.PicFastKit
      const list = await pf.albums.list({ page: 1, page_size: 50 })
      const alb = list.items.find((a) => a.name === nm)
      await pf.images.update(key, { album_id: alb.id })
      return alb.id
    }, [firstKey, albName])
    await pp.reload({ waitUntil: 'networkidle' })
    await pp.waitForTimeout(800)
    const coverLoaded = await pp.evaluate(() => Array.from(document.querySelectorAll('a[href^="/gallery?album_id="] img')).some((im) => im.naturalWidth > 0))
    check(coverLoaded, 'Default album card renders loaded cover mosaic thumbnails')

    // Click album cover link -> gallery URL filter chip
    await Promise.all([
      pp.waitForNavigation({ waitUntil: 'networkidle' }),
      pp.locator('a[href="/gallery?album_id=' + newAlbId + '"]').first().click(),
    ])
    let albChipVisible = true
    await pp.getByTestId('clear-album').waitFor({ state: 'visible', timeout: 6000 }).catch(() => { albChipVisible = false })
    check(pp.url().includes('album_id=' + newAlbId) && albChipVisible, 'Clicking album navigates to /gallery?album_id= and shows removable filter chip', 'url=' + pp.url() + ' chipVisible=' + albChipVisible)

    // 2. Detail drawer album select '—' sends album_id: null and actually clears album
    await pp.locator('.grid .pf-skin-mat.group').first().click()
    await pp.waitForTimeout(500)
    const aside = pp.locator('aside').first()
    const combo = aside.locator('button[role="combobox"], [role="combobox"]').nth(1)
    if (await combo.count()) {
      await combo.click()
      await pp.waitForTimeout(300)
      const noneOpt = pp.locator('[role="option"]').filter({ hasText: '—' }).first()
      await noneOpt.click()
      await pp.waitForTimeout(800)
      const clearedAlbum = await pp.evaluate(async (key) => (await window.PicFastKit.images.get(key)).album_id, firstKey)
      check(clearedAlbum === null, 'Gallery detail drawer album "—" PATCH album_id:null actually removes image from album', 'got album_id=' + clearedAlbum)
    } else {
      check(false, 'Detail drawer album combobox not found')
    }
    // Press Escape closes drawer
    await pp.keyboard.press('Escape')
    await pp.waitForTimeout(300)
    check(!(await pp.locator('aside').count()) || !(await pp.locator('aside').first().isVisible()), 'Escape key closes gallery detail drawer')

    // 3. Native TagsPage create + chip navigates to tag-filtered gallery + clear chip
    await pp.goto(BASE + '/tags', { waitUntil: 'networkidle' })
    await pp.locator('form input').first().fill(tagName)
    await Promise.all([
      pp.waitForResponse((r) => r.url().endsWith('/api/v1/tags') && r.request().method() === 'POST'),
      pp.locator('form button[type="submit"]').click(),
    ])
    const tagLink = pp.locator('a[href^="/gallery?tag_ids="]', { hasText: tagName }).first()
    await tagLink.waitFor({ state: 'visible', timeout: 8000 })
    await pp.screenshot({ path: path.join(OUT, 'default-tags-page.png') })
    const tagId = await tagLink.getAttribute('href')
    await pp.evaluate(async ([k, nm]) => {
      const pf = window.PicFastKit
      const tags = await pf.tags.list()
      const tg = tags.find((x) => x.name === nm)
      const imgs = await pf.images.list({ page: 1, page_size: 50 })
      const target = imgs.items.find((i) => i.key === k)
      if (target) await pf.tags.addToImage(target.id, tg.id)
    }, [firstKey, tagName])
    await Promise.all([
      pp.waitForNavigation({ waitUntil: 'networkidle' }),
      tagLink.click(),
    ])
    await pp.waitForTimeout(600)
    const tagChipVisible = await pp.getByTestId('clear-tag').isVisible()
    check(new URL(pp.url()).pathname === '/gallery' && pp.url().includes(tagId) && tagChipVisible, 'Clicking tag chip navigates to tag-filtered gallery with visible tag chip')
    await pp.screenshot({ path: path.join(OUT, 'default-gallery-tag-filter.png') })
    await pp.getByTestId('clear-tag').click()
    await pp.waitForTimeout(500)
    check(!pp.url().includes('tag_ids='), 'Clearing tag chip removes tag_ids filter from URL')

    // Only visible items may be used by any batch action.
    const selectPage = pp.getByTestId('gallery-select-page')
    const batch = pp.getByTestId('gallery-batch')
    await selectPage.click()
    await batch.waitFor()
    await pp.locator('select[name="permission"]').selectOption('0')
    await batch.waitFor({ state: 'detached' })
    await pp.getByTestId('gallery-reset').click()
    await selectPage.click()
    await batch.waitFor()
    await pp.getByTestId('gallery-advanced').click()
    await pp.locator('select[name="extension"]').selectOption('png')
    await batch.waitFor({ state: 'detached' })
    check(!(await batch.count()), 'Changing filters clears page selection even when the same images match')
    await pp.locator('[name="date_from"]').fill('2000-01-01')
    const [filteredResp] = await Promise.all([
      pp.waitForResponse((r) => r.url().includes('/api/v1/images?') && r.url().includes('date_to=')),
      pp.locator('[name="date_to"]').fill('2099-12-31'),
    ])
    const params = new URL(filteredResp.url()).searchParams
    check(params.get('extension') === 'png' && params.get('date_from') && params.get('date_to') && filteredResp.ok(),
      'Gallery combines format and date range in a single list request')
    await pp.getByTestId('gallery-reset').click()
    await selectPage.click()
    const [download] = await Promise.all([pp.waitForEvent('download'), pp.getByTestId('gallery-download').click()])
    const archive = fs.readFileSync(await download.path())
    check(download.suggestedFilename().endsWith('.zip') && archive.readUInt32LE(0) === 0x04034b50 &&
      archive.readUInt16LE(archive.length - 12) >= 3, 'ZIP includes all selected originals')
    await pp.setViewportSize({ width: 360, height: 760 })
    check(await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Expanded filters and batch actions fit a narrow mobile gallery')
    await pp.setViewportSize({ width: 1360, height: 900 })
    const moveButton = pp.getByTestId('gallery-move')
    const moveURL = '**/api/v1/images/batch-move'
    const moves = []
    const observeMove = (req) => {
      if (req.url().endsWith('/api/v1/images/batch-move') || (req.method() === 'PATCH' && req.url().includes('/api/v1/images/'))) {
        moves.push(req.method())
      }
    }
    const albumState = () => pp.evaluate(async (id) => {
      const pf = window.PicFastKit
      const album = (await pf.albums.list({ page_size: 100 })).items.find((a) => a.id === id)
      return { count: album.image_num, cover: album.cover_md5, total: (await pf.images.list({ album_id: id })).total }
    }, newAlbId)
    await pp.getByTestId('gallery-destination').selectOption(String(newAlbId))
    const beforeMove = await albumState()
    // Simulate a selection containing an image that disappeared after listing.
    await pp.route(moveURL, (route) => {
      const body = route.request().postDataJSON()
      body.keys.push('missing-e2e-image')
      return route.continue({ postData: JSON.stringify(body) })
    }, { times: 1 })
    const [failedMove] = await Promise.all([pp.waitForResponse(moveURL), moveButton.click()])
    await pp.locator('[data-testid="gallery-batch"][aria-busy="false"]').waitFor()
    check(failedMove.status() === 404 && await moveButton.isEnabled() && (await albumState()).total === beforeMove.total,
      'Invalid batch keeps the selection for retry and moves no images')
    pp.on('request', observeMove)
    await moveButton.click()
    await batch.waitFor({ state: 'detached' })
    const moved = await albumState()
    check(moved.total >= 3 && moved.total === moved.count && !!moved.cover, 'Batch move updates the album count and cover')
    // The moved photos need not appear on the recent-images page.
    const albumPage = await pCtx.newPage()
    await albumPage.route('**/api/v1/images?*', (route) => route.fulfill({
      json: { status: true, data: { total: 0, items: [] } },
    }))
    await albumPage.goto(BASE + '/albums', { waitUntil: 'networkidle' })
    const coverLink = albumPage.locator('a[href="/gallery?album_id=' + newAlbId + '"]').first()
    const cover = coverLink.locator('img')
    check(await cover.count() === 1 && await cover.evaluate((el) => el.naturalWidth > 0),
      'Album shows a cover even when the moved images are outside the latest page')
    await selectPage.click()
    await pp.getByTestId('gallery-destination').selectOption('none')
    await moveButton.click()
    await batch.waitFor({ state: 'detached' })
    pp.off('request', observeMove)
    const remaining = await albumState()
    check(remaining.total === 0 && remaining.count === 0 && !remaining.cover, 'Removing selected images clears the count and cover')
    check(moves.join(',') === 'POST,POST', 'Each gallery batch uses one request without individual patches')
    await albumPage.reload({ waitUntil: 'networkidle' })
    await coverLink.waitFor()
    check(await cover.count() === 0, 'The empty album has no stale cover after reload')
    await albumPage.close()

    // Dark mode screenshot of native gallery
    await pp.evaluate(() => window.PicFastKit.setTheme('dark'))
    await pp.waitForTimeout(400)
    await pp.screenshot({ path: path.join(OUT, 'default-gallery-dark.png') })
    await pp.evaluate(() => window.PicFastKit.setTheme('light'))

    // 4. Floating upload queue single-item cancel via UI X button
    await pp.route('**/api/v1/images**', async (route) => {
      if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 700))
      try { await route.continue() } catch { /* aborted */ }
    })
    const dtHandle = await pp.evaluateHandle(() => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(64 * 1024)], 'cancel-me-1.png', { type: 'image/png' }))
      dt.items.add(new File([new Uint8Array(64 * 1024)], 'cancel-me-2.png', { type: 'image/png' }))
      return dt
    })
    await pp.dispatchEvent('.pf-skin-root.flex', 'drop', { dataTransfer: dtHandle })
    const itemCancel = pp.locator('button[title="取消"], button[title="Cancel"]').first()
    let foundCancel = true
    await itemCancel.waitFor({ state: 'visible', timeout: 6000 }).catch(() => { foundCancel = false })
    if (!foundCancel) {
      const bodyText = await pp.evaluate(() => document.body.innerText.slice(-500))
      check(false, 'Upload queue per-item cancel button appears after drop', bodyText)
    } else {
      await itemCancel.click()
      await pp.waitForTimeout(500)
      const leftCancelButtons = await pp.locator('button[title="取消"], button[title="Cancel"]').count()
      check(leftCancelButtons === 1, 'Upload queue per-item cancel X removes cancelled item while other upload continues', 'remaining item cancel buttons=' + leftCancelButtons)
    }
    await pp.unroute('**/api/v1/images**')

    // 5. Visibility filter select calls server with permission=0 and filters results
    await adminApi('PATCH', '/images/' + firstKey, { permission: 0 })
    await pp.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
    const [visResp] = await Promise.all([
      pp.waitForResponse((r) => r.url().includes('/api/v1/images?') && r.url().includes('permission=0') && r.status() === 200),
      pp.locator('.pf-skin-mat select').nth(1).selectOption('0'),
    ])
    const visJson = await visResp.json()
    const onlyPrivate = (visJson.data.items || []).every((it) => it.permission === 0) && visJson.data.total >= 1
    check(onlyPrivate, 'Default gallery visibility filter requests permission=0 and returns only private images', 'total=' + visJson.data.total)
    await pp.locator('.pf-skin-mat select').nth(1).selectOption('all')
    await adminApi('PATCH', '/images/' + firstKey, { permission: 1 })

    // 6. View mode switcher framed -> list -> compact -> framed
    await pp.locator('button[title="列表视图"], button[title="List view"]').click()
    await pp.locator('[data-view="list"]').waitFor({ state: 'visible', timeout: 5000 })
    await pp.locator('button[title="紧凑缩略"], button[title="Compact tiles"]').click()
    await pp.locator('[data-view="compact"]').waitFor({ state: 'visible', timeout: 5000 })
    await pp.locator('button[title="装裱网格"], button[title="Framed grid"]').click()
    await pp.locator('[data-view="framed"]').waitFor({ state: 'visible', timeout: 5000 })
    check(true, 'Default gallery view mode switcher cycles list / compact / framed views')

    // 7. Detail drawer ArrowRight keyboard navigation and tag add form
    await pp.locator('[data-view="framed"] .pf-skin-mat.group').first().click()
    await pp.locator('aside').first().waitFor({ state: 'visible', timeout: 5000 })
    await pp.keyboard.press('ArrowRight')
    await pp.waitForTimeout(300)
    const posText = await pp.locator('aside h2').innerText()
    check(/2\s*\/\s*\d+/.test(posText), 'Drawer ArrowRight navigates to next image in current list', 'header=' + posText)
    const drawerTag = '抽屉标签' + stamp
    await pp.locator('aside form input').fill(drawerTag)
    await Promise.all([
      pp.waitForResponse((r) => /\/api\/v1\/images\/\d+\/tags$/.test(r.url()) && r.request().method() === 'POST'),
      pp.locator('aside form button[type="submit"]').click(),
    ])
    await pp.locator('aside').getByText('#' + drawerTag).first().waitFor({ state: 'visible', timeout: 6000 })
    check(true, 'Drawer tag form creates & attaches tag and renders tag chip')
    await pCtx.close()
  } catch (e) {
    check(false, 'Phase 5 default skin polish checks threw unexpectedly', e.message)
  }

  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: memberStorageState })
    for (const sid of ['default', 'pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono']) {
      const page = await ctx.newPage()
      try {
        await checkGalleryPagination(page, BASE, sid)
        check(true, '[' + sid + '] gallery reaches item 61, refreshes uploads and switches albums')
        if (sid === 'pixel') {
          await checkGalleryPagination(page, BASE, sid, true)
          check(true, '[pixel] standalone gallery supports Kit v1 without pf.gallery')
        }
      } catch (e) {
        check(false, '[' + sid + '] gallery pagination', e.message)
      } finally {
        await page.close()
      }
    }
    await ctx.close()
  }

  // --- Phase 6: Account menu placement, admin entry & cross-shell round-trip ---
  {
    const acCtx = await browser.newContext({ viewport: { width: 1360, height: 900 }, storageState: memberStorageState })
    const ap = await acCtx.newPage()
    for (const sid of ['default', 'pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono']) {
      await setActiveSkin(sid)
      await ap.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
      const trig = ap.locator('[data-testid="account-trigger"]').first()
      await trig.waitFor({ state: 'visible', timeout: 10000 })
      await trig.click()
      check(await trig.getAttribute('aria-haspopup') === 'menu', `[${sid}] account trigger announces its menu`)
      let adminVisible = true
      await ap.locator('[data-testid="admin-console-link"]:visible').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => { adminVisible = false })
      const settingsInMenu = await ap.locator('a[href="/settings/account"]:visible').count()
      const settingsInNav = await ap.locator('header nav a[href="/settings/account"], header nav a[href="/admin"]').count()
      check(adminVisible && settingsInMenu >= 1 && settingsInNav === 0, `[${sid}] Admin dropdown has Settings & Admin Console; primary nav only has skin routes`, `adminVisible=${adminVisible} settingsInMenu=${settingsInMenu} settingsInNav=${settingsInNav}`)
    }

    await setActiveSkin('pop')
    await ap.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
    await ap.locator('[data-testid="account-trigger"]').first().click()
    const [adminResp] = await Promise.all([
      ap.waitForNavigation({ waitUntil: 'networkidle' }),
      ap.locator('[data-testid="admin-console-link"]:visible').first().click(),
    ])
    check(new URL(ap.url()).pathname.startsWith('/admin') && !adminResp.headers()['x-picfast-skin'], 'Dropdown Admin Console link enters official admin shell')

    await ap.goto(BASE + '/settings/account', { waitUntil: 'networkidle' })
    const backLink = ap.locator('a[href="/gallery"]').filter({ hasText: /返回图库|Back to gallery/ }).first()
    await backLink.waitFor({ state: 'visible', timeout: 8000 })
    const [backResp] = await Promise.all([
      ap.waitForNavigation({ waitUntil: 'networkidle' }),
      backLink.click(),
    ])
    check(new URL(ap.url()).pathname === '/gallery' && backResp.headers()['x-picfast-skin'] === 'pop', 'Official settings shell Back-to-gallery returns to active skin (pop) gallery')
    await acCtx.close()

    const regRes = await fetch(BASE + '/api/v1/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Regular User', email: 'regular-' + Date.now() + '@e2e.local', password: 'RegularPass123!' }),
    })
    const regBody = await regRes.json()
    const regTokens = (regBody.data && (regBody.data.access_token ? regBody.data : regBody.data.tokens)) || null
    check(regRes.status < 300 && !!regTokens, 'Registered non-admin account via API for role-visibility test')
    if (regTokens) {
      const uCtx = await browser.newContext({ viewport: { width: 1360, height: 900 } })
      await uCtx.addCookies([{ name: 'picfast_token', value: regTokens.access_token, url: BASE }])
      const up = await uCtx.newPage()
      await up.goto(BASE + '/gallery', { waitUntil: 'domcontentloaded' }).catch(() => {})
      await up.evaluate((t) => localStorage.setItem('token', t), regTokens.access_token)
      for (const sid of ['default', 'pop', 'muse']) {
        await setActiveSkin(sid)
        await up.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
        await up.locator('[data-testid="account-trigger"]').first().waitFor({ state: 'visible', timeout: 10000 })
        await up.locator('[data-testid="account-trigger"]').first().click()
        const visibleAdminLinks = await up.locator('a[href="/admin"]:visible').count()
        const settingsVisible = await up.locator('a[href="/settings/account"]:visible').count()
        check(visibleAdminLinks === 0 && settingsVisible >= 1, `[${sid}] Non-admin user menu shows Settings but no Admin Console entry`, `visibleAdmin=${visibleAdminLinks} settings=${settingsVisible}`)
      }
      await uCtx.close()
    }
    await setActiveSkin('default')
  }

  // Reset active skin to default for cleanliness
  await setActiveSkin('default')
  // --- Phase 7: Mobile viewport integrity across all 5 skins (390px touch) ---
  {
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      storageState: memberStorageState,
    })
    const mp = await mobileCtx.newPage()
    for (const sid of ['default', 'pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono']) {
      await setActiveSkin(sid)
      await mp.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
      await mp.waitForTimeout(500)
      const mm = await mp.evaluate(() => {
        const trig = document.querySelector('[data-testid="account-trigger"]')
        const r = trig ? trig.getBoundingClientRect() : null
        const navHs = Array.from(document.querySelectorAll('header nav a')).filter((a) => a.getBoundingClientRect().width > 0).map((a) => a.getBoundingClientRect().height)
        return {
          innerW: Math.round(window.innerWidth),
          docW: document.documentElement.scrollWidth,
          trigLeft: r ? r.left : -1,
          trigRight: r ? r.right : 99999,
          maxNavH: navHs.length ? Math.max(...navHs) : 0,
        }
      })
      const ok = mm.innerW <= 391 && mm.docW <= 391 && mm.trigLeft >= 0 && mm.trigRight <= 391 && mm.maxNavH <= 48
      check(ok, `[${sid}] Mobile 390px header fits without viewport expansion, account menu reachable and nav unsqueezed`, JSON.stringify(mm))
    }
    // Lumen empty albums state renders explanatory row on a brand-new empty account
    const freshReg = await fetch(BASE + '/api/v1/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Empty Lib User', email: 'empty-' + Date.now() + '@e2e.local', password: 'EmptyPass123!' }),
    })
    const freshBody = await freshReg.json()
    const ft = freshBody.data && (freshBody.data.access_token || (freshBody.data.tokens && freshBody.data.tokens.access_token))
    if (ft) {
      const emptyCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
      await emptyCtx.addCookies([{ name: 'picfast_token', value: ft, url: BASE }])
      const ep = await emptyCtx.newPage()
      await setActiveSkin('lumen')
      await ep.goto(BASE + '/albums', { waitUntil: 'networkidle' })
      await ep.evaluate((token) => localStorage.setItem('token', token), ft)
      await ep.goto(BASE + '/albums', { waitUntil: 'networkidle' })
      await ep.waitForTimeout(500)
      const lumenAlbText = await ep.locator('body').innerText()
      check(lumenAlbText.includes('No albums yet') || lumenAlbText.includes('还没有相册'), 'Lumen empty albums page on empty account shows helpful empty-state guidance')
      await emptyCtx.close()
    } else {
      check(false, 'Could not create fresh empty account for Lumen empty-state test')
    }
    await mobileCtx.close()
    await setActiveSkin('default')
  }

  // --- Phase 8: Site footer config display & default 4-tab alignment ---
  {
    await adminApi('PUT', '/admin/settings', {
      site_description: 'E2E 站点描述 Slogan',
      footer_text_1: '团队文档',
      footer_link_1: 'https://example.com/docs',
      footer_text_2: '纯文本版权行',
      interface_config: {},
      experience_config: {},
      show_powered_by: true,
    })

    for (const w of [1440, 390]) {
      await setActiveSkin('default')
      const alCtx = await browser.newContext({ viewport: { width: w, height: 900 }, storageState: memberStorageState, isMobile: w < 500, hasTouch: w < 500 })
      const ap2 = await alCtx.newPage()
      const metrics = []
      for (const route of ['/gallery', '/upload', '/albums', '/tags']) {
        await ap2.goto(BASE + route, { waitUntil: 'networkidle' })
        await ap2.evaluate(() => window.scrollTo(0, 0))
        metrics.push(await ap2.evaluate(() => {
          const main = document.querySelector('main').getBoundingClientRect()
          const h1 = document.querySelector('main h1').getBoundingClientRect()
          return { mainLeft: Math.round(main.left), mainW: Math.round(main.width), h1Left: Math.round(h1.left), h1Top: Math.round(h1.top) }
        }))
      }
      const aligned = metrics.every((m) =>
        Math.abs(m.mainLeft - metrics[0].mainLeft) <= 1 &&
        Math.abs(m.mainW - metrics[0].mainW) <= 1 &&
        Math.abs(m.h1Left - metrics[0].h1Left) <= 1 &&
        Math.abs(m.h1Top - metrics[0].h1Top) <= 1
      )
      check(aligned, `Default 4 tab pages share identical content width and h1 position at ${w}px`, JSON.stringify(metrics))
      await alCtx.close()
    }

    for (const sid of ['default', 'pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono']) {
      await setActiveSkin(sid)
      const fCtx = await browser.newContext({ viewport: { width: 1360, height: 900 }, storageState: memberStorageState })
      const fp = await fCtx.newPage()
      await fp.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
      await fp.locator('.pf-kit-footer').first().waitFor({ state: 'attached', timeout: 8000 })
      await fp.waitForTimeout(400)
      const fInfo = await fp.evaluate(() => {
        const el = document.querySelector('.pf-kit-footer')
        return { text: el ? el.textContent : '', links: el ? Array.from(el.querySelectorAll('a')).map((a) => a.href) : [] }
      })
      check(fInfo.text.includes('团队文档') && fInfo.text.includes('纯文本版权行') && fInfo.text.includes('Powered by') && fInfo.links.some((h) => h.includes('example.com/docs')), `[${sid}] Site footer text, links and Powered by rendered on skin`)
      if (sid === 'lumen') {
        const overlap = await fp.evaluate(() => {
          window.scrollTo(0, document.body.scrollHeight)
          const f = document.querySelector('.pf-kit-footer').getBoundingClientRect()
          const sb = document.querySelector('.l-statusbar').getBoundingClientRect()
          return f.bottom - sb.top
        })
        check(overlap <= 1, 'Lumen site footer not covered by fixed bottom statusbar', 'overlapPx=' + overlap)
      }
      if (sid === 'default') check(fInfo.text.includes('E2E 站点描述 Slogan'), 'Default skin footer includes site_description')
      await fCtx.close()
    }

    await adminApi('PUT', '/admin/settings', { show_powered_by: false })
    await setActiveSkin('pop')
    const offCtx = await browser.newContext({ viewport: { width: 1360, height: 900 }, storageState: memberStorageState })
    const op = await offCtx.newPage()
    await op.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
    await op.waitForTimeout(400)
    const popFootText = await op.evaluate(() => { const el = document.querySelector('.pf-kit-footer'); return el ? el.textContent : '' })
    check(popFootText.includes('团队文档') && !popFootText.includes('Powered by'), 'show_powered_by=false hides Powered by on skin while keeping footer text')
    await op.goto(BASE + '/settings/account', { waitUntil: 'networkidle' })
    await op.waitForTimeout(600)
    const settingsFooterText = await op.evaluate(() => Array.from(document.querySelectorAll('footer')).map((f) => f.textContent).join('\n'))
    check(settingsFooterText.includes('团队文档') && settingsFooterText.includes('纯文本版权行') && !settingsFooterText.includes('Powered by'), 'Official settings shell renders SiteFooter links and respects show_powered_by toggle')
    await offCtx.close()

    const guestCtx = await browser.newContext({ viewport: { width: 1360, height: 900 } })
    const gp = await guestCtx.newPage()
    await gp.goto(BASE + '/login', { waitUntil: 'networkidle' })
    await gp.waitForTimeout(500)
    const loginFootText = await gp.evaluate(() => Array.from(document.querySelectorAll('footer')).map((f) => f.textContent).join('\n'))
    check(loginFootText.includes('团队文档'), 'Official login page displays site footer again')
    await guestCtx.close()
    await adminApi('PUT', '/admin/settings', { show_powered_by: true })
    await setActiveSkin('default')
  }


  // --- Phase 9: Chrome i18n, nav parity, mobile overflow, detail & footer alignment ---
  {
    const listRes = await adminApi('GET', '/images?page_size=10')
    const imgItems = (listRes.data && listRes.data.items) || []
    const detailKey = (imgItems[0] && imgItems[0].key) || memberKeys[0]
    if (detailKey) await adminApi('PATCH', '/images/' + detailKey, { permission: 0 })

    async function memberPageAt(w, h, locale) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, storageState: memberStorageState })
      await ctx.addInitScript((loc) => { if (!localStorage.getItem('language')) localStorage.setItem('language', loc) }, locale)
      return { ctx, p: await ctx.newPage() }
    }

    await setActiveSkin('default')
    {
      const { ctx, p } = await memberPageAt(1440, 900, 'en-US')
      await p.goto(BASE + '/upload', { waitUntil: 'networkidle' })
      const upText = await p.locator('main').innerText()
      check(upText.includes('No album') && !upText.includes('不指定相册') && upText.includes('Choose images'), 'Default upload uses localized No album and Choose images in en-US')

      await p.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
      const galBox = await p.evaluate(() => { const r = document.querySelector('main').firstElementChild.getBoundingClientRect(); return { x: r.x, w: r.width } })
      if (detailKey) {
        await p.goto(BASE + '/images/' + detailKey, { waitUntil: 'networkidle' })
        await p.waitForTimeout(300)
        const detInfo = await p.evaluate(() => {
          const r = document.querySelector('main').firstElementChild.getBoundingClientRect()
          const h1 = document.querySelector('main h1')
          return { x: r.x, w: r.width, h1: h1 ? h1.textContent : '', body: document.querySelector('main').innerText }
        })
        check(Math.abs(detInfo.w - galBox.w) <= 1 && Math.abs(detInfo.x - galBox.x) <= 1, 'Default image detail width matches gallery content width', JSON.stringify({ galBox, detInfo }))
        check(!detInfo.body.includes('Image not found') && detInfo.h1.length > 0, 'Default owner can view private image detail page', detInfo.body.slice(0, 120))
      }

      await p.goto(BASE + '/settings/account', { waitUntil: 'networkidle' })
      await p.waitForTimeout(300)
      const align = await p.evaluate(() => {
        const hd = document.querySelector('header > div.mx-auto').getBoundingClientRect()
        const ft = document.querySelector('body footer').getBoundingClientRect()
        return { hLeft: hd.left, fLeft: ft.left, hW: hd.width, fW: ft.width }
      })
      check(Math.abs(align.hLeft - align.fLeft) <= 1 && Math.abs(align.hW - align.fW) <= 1, 'Official settings footer container aligns with official header container', JSON.stringify(align))
      await ctx.close()
    }

    for (const sid of ['default', 'pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono']) {
      await setActiveSkin(sid)
      const { ctx, p } = await memberPageAt(1440, 900, 'en-US')
      await p.goto(BASE + '/upload', { waitUntil: 'networkidle' })
      await p.waitForTimeout(300)
      const navInfo = await p.evaluate(() => {
        const links = Array.from(document.querySelectorAll('a[href="/upload"]')).filter((a) => a.getBoundingClientRect().width > 0)
        return {
          count: links.length,
          active: links.some((a) => a.classList.contains('active') || a.className.includes('bg-muted')),
          hOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        }
      })
      check(navInfo.count >= 1 && navInfo.active && !navInfo.hOverflow, `[${sid}] primary nav includes Upload, marks it active on /upload, and fits desktop width`, JSON.stringify(navInfo))

      if (sid === 'muse') {
        const themeTxt = await p.locator('#themeBtn').textContent()
        check(!/[一-鿿]/.test(themeTxt || ''), 'Muse en-US theme button has no hardcoded Chinese kanji', String(themeTxt))
      }
      if (sid === 'lumen') {
        const hints = await p.locator('#statusHints').textContent()
        check(!!hints && !/[一-鿿]/.test(hints) && hints.includes('Command'), 'Lumen en-US status hints are localized and route-accurate', String(hints))
        await Promise.all([
          p.waitForNavigation({ waitUntil: 'networkidle', timeout: 15000 }).catch(() => {}),
          p.click('#langBtn'),
        ])
        await p.waitForTimeout(300)
        const zhHints = await p.locator('#statusHints').textContent()
        check((zhHints || '').includes('命令'), 'Lumen status hints switch to Chinese via language toggle button', String(zhHints))
      }
      if (sid === 'tint') {
        await p.goto(BASE + '/upload', { waitUntil: 'networkidle' })
        const opts = await p.evaluate(() => Array.from(document.querySelectorAll('main select')).map((s) => (s.options[0] && s.options[0].textContent || '').trim()))
        check(opts.includes('No album') && opts.includes('Default strategy'), 'Tint upload distinguishes No album and Default strategy labels', JSON.stringify(opts))
        await p.goto(BASE + '/albums', { waitUntil: 'networkidle' })
        const albText = await p.locator('main').innerText()
        check(!albText.includes('Dissolve') && !/\d+\s+Album\b/.test(albText), 'Tint album cards use clear Delete album and image count unit labels')
      }
      await ctx.close()
    }

    await setActiveSkin('muse')
    {
      const { ctx, p } = await memberPageAt(390, 844, 'en-US')
      for (const r of ['/gallery', '/albums', '/tags']) {
        await p.goto(BASE + r, { waitUntil: 'networkidle' })
        await p.waitForTimeout(300)
        const dims = await p.evaluate(() => ({ docW: document.documentElement.scrollWidth, winW: window.innerWidth }))
        check(dims.docW <= dims.winW + 1, `Muse ${r} has no horizontal overflow on 390px mobile with real content`, JSON.stringify(dims))
      }
      await ctx.close()
    }

    if (detailKey) await adminApi('PATCH', '/images/' + detailKey, { permission: 1 })
    await setActiveSkin('default')
  }


  // --- Phase 10: Wrong base_url image display, login-flash guard, dropdown stacking/fit/Esc ---
  {
    const publicKey = memberKeys[0]
    const imgApiPattern = /\/api\/v1\/(public\/)?images(\/[^/?]+)?(\?.*)?$/

    async function mockWrongBaseUrl(ctx) {
      await ctx.route('**/api/v1/**', async (route) => {
        const req = route.request()
        const u = new URL(req.url())
        if (req.method() !== 'GET' || !imgApiPattern.test(u.pathname)) return route.continue()
        const resp = await route.fetch()
        const ct = resp.headers()['content-type'] || ''
        if (!ct.includes('json')) return route.fulfill({ response: resp })
        const j = await resp.json()
        const fix = (o) => {
          if (!o || typeof o !== 'object') return
          for (const k of ['url', 'thumbnail_url']) {
            if (typeof o[k] === 'string' && /^https?:\/\//.test(o[k])) o[k] = o[k].replace(/^https?:\/\/[^/]+/, 'https://wrong-base-host.invalid')
          }
          if (o.links) {
            for (const k of ['url', 'thumbnail_url']) {
              if (typeof o.links[k] === 'string' && /^https?:\/\//.test(o.links[k])) o.links[k] = o.links[k].replace(/^https?:\/\/[^/]+/, 'https://wrong-base-host.invalid')
            }
          }
        }
        if (j.data && Array.isArray(j.data.items)) j.data.items.forEach(fix)
        else fix(j.data)
        await route.fulfill({ response: resp, body: JSON.stringify(j), headers: { ...resp.headers(), 'content-type': 'application/json' } })
      })
    }

    for (const sid of ['default', 'pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono', 'aurora']) {
      await setActiveSkin(sid)
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: memberStorageState })
      await ctx.addInitScript(() => localStorage.setItem('language', 'en-US'))
      await mockWrongBaseUrl(ctx)
      const p = await ctx.newPage()
      await p.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
      await p.waitForTimeout(900)
      const galImgs = await p.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('main img')).filter((i) => i.getBoundingClientRect().width > 60)
        return {
          count: imgs.length,
          loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
          nonRoot: imgs.filter((i) => !/^[/#]|^blob:|^data:/.test(i.getAttribute('src') || '')).map((i) => i.getAttribute('src')),
        }
      })
      check(galImgs.count > 0 && galImgs.loaded === galImgs.count && galImgs.nonRoot.length === 0, `[${sid}] gallery thumbnails load and use root-relative src even when base_url points to a wrong host`, JSON.stringify(galImgs))

      if (publicKey) {
        await p.goto(BASE + '/images/' + publicKey, { waitUntil: 'domcontentloaded' })
        await p.waitForFunction(() => Array.from(document.querySelectorAll('main img')).some((i) => i.getBoundingClientRect().width > 120 && i.complete && i.naturalWidth > 100), null, { timeout: 30000 })
        const detImg = await p.evaluate(() => {
          const imgs = Array.from(document.querySelectorAll('main img')).filter((i) => i.getBoundingClientRect().width > 120)
          return { count: imgs.length, ok: imgs.some((i) => i.complete && i.naturalWidth > 100 && /^(\/|blob:)/.test(i.getAttribute('src') || '')) }
        })
        check(detImg.count > 0 && detImg.ok, `[${sid}] detail image loads same-origin even when base_url points to a wrong host`, JSON.stringify(detImg))
      }
      await ctx.close()
    }

    // Login flash: cold session hint with slow /users/me must render skeleton (no login link), warm navigation must render trigger immediately
    for (const sid of ['default', 'pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono']) {
      await setActiveSkin(sid)
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: memberStorageState })
      const p = await ctx.newPage()
      // Warm sessionStorage hint with one clean session resolution first
      await p.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
      await p.locator('[data-testid="account-trigger"]').first().waitFor({ state: 'visible', timeout: 15000 })
      await ctx.route('**/api/v1/users/me', async (route) => {
        await new Promise((r) => setTimeout(r, 800))
        await route.continue()
      })
      await ctx.addInitScript(() => {
        if (window.__flashInitDone) return
        window.__flashInitDone = true
        const push = (state) => {
          try {
            const arr = JSON.parse(sessionStorage.getItem('__pfFlashLog') || '[]')
            if (arr[arr.length - 1] !== state) {
              arr.push(state)
              sessionStorage.setItem('__pfFlashLog', JSON.stringify(arr.slice(-20)))
            }
          } catch (e) {}
        }
        const scan = () => {
          const trig = document.querySelector('[data-testid="account-trigger"]')
          const loginA = Array.from(document.querySelectorAll('header a[href="/login"], .topbar a[href="/login"], .pop-tools a[href="/login"], .l-tools a[href="/login"], .muse-controls a[href="/login"], .editorial-controls a[href="/login"], .pixel-tools a[href="/login"], .bureau-tools a[href="/login"], .mono-controls a[href="/login"]')).find((el) => el.getBoundingClientRect().width > 0)
          push((trig ? 'trig' : 'no-trig') + '|login=' + (loginA ? 'visible' : 'hidden'))
        }
        document.addEventListener('DOMContentLoaded', () => {
          scan()
          new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true, characterData: true })
        })
      })

      // Ensure init script is installed on current document (React SPA navigations do not create new documents)
      await p.reload({ waitUntil: 'networkidle' })
      await p.locator('[data-testid="account-trigger"]').first().waitFor({ state: 'visible', timeout: 15000 })

      // 1) Warm full-page navigation via left tab link with slow session API: must never show login link, trigger immediately
      await p.evaluate(() => sessionStorage.removeItem('__pfFlashLog'))
      await p.evaluate(() => {
        const a = Array.from(document.querySelectorAll('a[href="/albums"]')).find((el) => el.getBoundingClientRect().width > 0)
        if (a) a.click()
      })
      await p.waitForURL('**/albums', { timeout: 15000 })
      await p.waitForTimeout(1300)
      const warm = await p.evaluate(() => ({
        log: JSON.parse(sessionStorage.getItem('__pfFlashLog') || '[]'),
        trig: !!document.querySelector('[data-testid="account-trigger"]'),
      }))
      check(warm.trig && warm.log.length > 0 && warm.log.every((s) => s.includes('login=hidden')), `[${sid}] slow-session tab navigation never flashes Login button`, JSON.stringify(warm))

      // 2) Cold sessionStorage hint with slow session API: unknown state must show placeholder, not premature login button
      await p.evaluate(() => sessionStorage.clear())
      await p.evaluate(() => sessionStorage.removeItem('__pfFlashLog'))
      await p.goto(BASE + '/gallery', { waitUntil: 'domcontentloaded' })
      await p.waitForTimeout(350)
      const coldEarly = await p.evaluate(() => ({
        loginVisible: Array.from(document.querySelectorAll('header a[href="/login"], .topbar a[href="/login"], .pop-tools a[href="/login"], .l-tools a[href="/login"], .muse-controls a[href="/login"], .editorial-controls a[href="/login"], .pixel-tools a[href="/login"], .bureau-tools a[href="/login"], .mono-controls a[href="/login"]')).some((el) => el.getBoundingClientRect().width > 0),
        trigVisible: !!document.querySelector('[data-testid="account-trigger"]'),
      }))
      await p.locator('[data-testid="account-trigger"]').first().waitFor({ state: 'visible', timeout: 10000 })
      check(!coldEarly.loginVisible && !coldEarly.trigVisible, `[${sid}] cold slow-session load shows placeholder instead of flashing Login before session resolves`, JSON.stringify(coldEarly))
      await ctx.close()
    }

    // Dropdown stacking, viewport bounds, Escape close across all 5 skins
    for (const sid of ['default', 'pop', 'muse', 'lumen', 'tint', 'editorial', 'pixel', 'bureau', 'mono']) {
      await setActiveSkin(sid)
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: memberStorageState })
      await ctx.addInitScript(() => localStorage.setItem('language', 'en-US'))
      const p = await ctx.newPage()
      for (const [vpLabel, vp] of [['desk', { width: 1440, height: 900 }], ['mob', { width: 390, height: 844 }]]) {
        await p.setViewportSize(vp)
        for (const route of ['/gallery', '/']) {
          await p.goto(BASE + route, { waitUntil: 'networkidle' })
          await p.waitForTimeout(350)
          const trig = p.locator('[data-testid="account-trigger"]').first()
          await trig.click()
          await p.waitForTimeout(120)
          const m = await p.evaluate(() => {
            const panels = Array.from(document.querySelectorAll('.acc-panel, [role="menu"]')).filter((el) => el.getBoundingClientRect().width > 0)
            if (!panels.length) return { open: false }
            const panel = panels[panels.length - 1]
            const pr = panel.getBoundingClientRect()
            const items = Array.from(panel.querySelectorAll('a, button')).filter((it) => it.getBoundingClientRect().width > 0)
            const bad = items.filter((it) => {
              const ir = it.getBoundingClientRect()
              const hit = document.elementFromPoint(ir.x + ir.width / 2, ir.y + ir.height / 2)
              return !panel.contains(hit)
            }).map((it) => it.textContent.trim())
            return { open: true, left: Math.round(pr.left), right: Math.round(pr.right), winW: innerWidth, bad }
          })
          check(m.open && m.left >= -0.5 && m.right <= m.winW + 0.5 && m.bad.length === 0, `[${sid}] account menu on ${route} at ${vpLabel} is clickable (not occluded) and inside viewport`, JSON.stringify(m))
          await p.keyboard.press('Escape')
          await p.waitForTimeout(100)
          const closedAfterEsc = await p.evaluate(() => Array.from(document.querySelectorAll('.acc-panel, [role="menu"]')).every((el) => el.getBoundingClientRect().width === 0))
          check(closedAfterEsc, `[${sid}] account menu closes on Escape at ${vpLabel} on ${route}`)
        }
      }
      if (sid === 'pop') {
        await p.setViewportSize({ width: 390, height: 844 })
        await p.goto(BASE + '/gallery', { waitUntil: 'networkidle' })
        const topH = await p.evaluate(() => Math.round(document.querySelector('.pop-top').getBoundingClientRect().height))
        check(topH <= 130, 'Pop mobile header stays compact (2 rows, not 220px 3-row stack)', 'height=' + topH)
      }
      await ctx.close()
    }

    await setActiveSkin('default')
  }

  await browser.close()

  console.log(`\n=== SUMMARY: ${results.length} checks, ${failures.length} failed ===`)
  fs.writeFileSync(path.join(OUT, 'e2e-report.json'), JSON.stringify({ results, failures }, null, 2))
  process.exit(failures.length ? 1 : 0)
}

main().catch((err) => { console.error('FATAL', err); process.exit(2) })

