import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'

const root = path.join(import.meta.dirname, '..')
const from = path.join(root, 'electron')
const into = path.join(root, 'build', 'electron')

const electron = path.join(root, 'node_modules', 'electron')
if (!fs.existsSync(electron)) throw new Error('Electron is not installed — run npm install')
if (!fs.existsSync(path.join(electron, 'dist'))) {
  console.log('[SkyDock] fetching the program the window is drawn by')
  execFileSync(process.execPath, ['install.js'], { cwd: electron, stdio: 'inherit' })
}

await build({
  entryPoints: ['main.ts', 'preload.ts'].map((name) => path.join(from, name)),
  outdir: into,
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron', 'electron-updater'],
  logLevel: 'info'
})
fs.copyFileSync(path.join(from, 'welcome.html'), path.join(into, 'welcome.html'))
console.log(`[SkyDock] the window is built into ${path.relative(root, into)}`)
