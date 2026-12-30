// Each skin must also work if its directory is installed directly on an older Kit v1 server.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../official-skins/', import.meta.url))
const menu = fs.readFileSync(new URL('./account-menu.js', import.meta.url), 'utf8')
  .trimEnd().split('\n').map((line) => line ? '  ' + line : '').join('\n')
const start = '  // BEGIN shared account menu'
const end = '  // END shared account menu'
for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const file = path.join(root, entry.name, 'app.js')
  const source = fs.readFileSync(file, 'utf8')
  const from = source.indexOf(start)
  const to = source.indexOf(end)
  if (from < 0 || to < from) throw new Error('Missing account menu markers in ' + file)
  const updated = source.slice(0, from) + start + '\n' + menu + '\n' + source.slice(to)
  if (source === updated) continue
  if (!process.argv.includes('--write')) throw new Error('Run pnpm sync:menus to update ' + file)
  fs.writeFileSync(file, updated)
}
