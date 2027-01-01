// Each skin must also work if its directory is installed directly on an older Kit v1 server.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../official-skins/', import.meta.url))
// Bundle the same DOM-free model for installations predating pf.gallery.
const kit = fs.readFileSync(new URL('../../internal/skin/kit/v1.js', import.meta.url), 'utf8')
const model = kit.match(/  \/\/ BEGIN shared gallery model\n([\s\S]*?)  \/\/ END shared gallery model/)
if (!model) throw new Error('Missing Kit gallery model')
const blocks = [
  ['account menu', 'account-menu.js'],
  ['gallery pager', 'gallery-pager.js'],
].map(([name, file]) => ({
  start: '  // BEGIN shared ' + name,
  end: '  // END shared ' + name,
  source: ((file === 'gallery-pager.js' ? model[1].replace(/^  /gm, '') + '\n' : '') + fs.readFileSync(new URL(file, import.meta.url), 'utf8'))
    .trimEnd().split('\n').map((line) => line ? '  ' + line : '').join('\n'),
}))
for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const file = path.join(root, entry.name, 'app.js')
  const source = fs.readFileSync(file, 'utf8')
  let updated = source
  for (const block of blocks) {
    const from = updated.indexOf(block.start)
    const to = updated.indexOf(block.end)
    if (from < 0 || to < from) throw new Error('Missing ' + block.start + ' in ' + file)
    updated = updated.slice(0, from) + block.start + '\n' + block.source + '\n' + updated.slice(to)
  }
  if (source === updated) continue
  if (!process.argv.includes('--write')) throw new Error('Run pnpm sync:menus to update ' + file)
  fs.writeFileSync(file, updated)
}
