import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { packDir, parseManifest } from './skin-tool.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.env.THEME_FIXTURE_PORT || 18090)
const base = `http://127.0.0.1:${port}`
const packages = new Map()
const items = []

for (const id of ['bureau', 'editorial', 'lumen', 'mono', 'muse', 'pixel', 'pop', 'tint']) {
  const dir = path.join(root, 'web', 'official-skins', id)
  const manifest = parseManifest(fs.readFileSync(path.join(dir, 'skin.yaml'), 'utf8'))
  const zip = packDir(dir)
  const zipName = `${id}-${manifest.version}.zip`
  packages.set(`/packages/${zipName}`, zip)
  packages.set(`/packages/${id}.zip`, zip)
  items.push({
    id,
    name: manifest.name,
    description: manifest.description,
    version: manifest.version,
    min_skin_api: manifest.min_skin_api,
    max_skin_api: manifest.max_skin_api,
    routes: manifest.routes,
    capabilities: manifest.capabilities,
    preview_url: `${base}/skins/${id}/preview.jpg`,
    download_url: `${base}/packages/${zipName}`,
    latest_download_url: `${base}/packages/${id}.zip`,
    manifest_url: `${base}/skins/${id}/manifest.json`,
    detail_url: `${base}/skins/${id}/`,
    source_url: `https://github.com/atbeta/picfast-themes/tree/main/packages/${id}`,
    sha256: crypto.createHash('sha256').update(zip).digest('hex'),
    style: id === 'bureau' ? 'business' : id === 'editorial' ? 'editorial' : id === 'lumen' ? 'professional' : id === 'mono' ? 'monochrome' : id === 'pixel' || id === 'pop' ? 'playful' : 'artistic',
    tagline: manifest.description.split('—')[0].trim(),
    featured: true,
    added_at: '2026-12-29',
    tags: ['test', 'light', 'dark'],
  })
}

http.createServer((req, res) => {
  const url = new URL(req.url, base)
  if (url.pathname === '/registry.json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ schema_version: 1, skins: items }))
    return
  }
  if (url.pathname.startsWith('/skins/')) {
    const parts = url.pathname.split('/')
    const id = parts[2]
    if (parts[3] === 'preview.jpg') {
      res.setHeader('Content-Type', 'image/jpeg')
      fs.createReadStream(path.join(root, 'web', 'official-skins', id, 'preview.jpg')).pipe(res)
      return
    }
    if (parts[3] === 'manifest.json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(items.find((item) => item.id === id)))
      return
    }
    if (parts[3] === '') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.end('<!doctype html><title>Theme fixture</title><p>Theme registry fixture</p>')
      return
    }
  }
  if (packages.has(url.pathname)) {
    res.setHeader('Content-Type', 'application/zip')
    res.end(packages.get(url.pathname))
    return
  }
  res.writeHead(404)
  res.end()
}).listen(port, '127.0.0.1', () => console.log(`Theme registry fixture: ${base}/registry.json`))
