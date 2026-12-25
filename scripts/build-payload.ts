import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  forWindows,
  placeProgram,
  programIn,
  sayDigest,
  systemBuiltFor,
  TOOLS,
  withUnpacked
} from './system'

const root = path.join(import.meta.dirname, '..')
const resources = path.join(root, 'build', 'resources')

const run = (program: string, args: string[]) => {
  console.log(`> ${program} ${args.join(' ')}`)
  execFileSync(program, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  })
}

const buildApp = () => {
  run('npm', ['run', 'build'])
  run('npx', ['tsx', path.join('scripts', 'build-server.ts')])
  const built = path.join(root, 'web', 'build')
  fs.rmSync(resources, { recursive: true, force: true })
  fs.cpSync(path.join(built, 'client'), path.join(resources, 'client'), { recursive: true })
  fs.copyFileSync(
    path.join(built, 'skydock-server.mjs'),
    path.join(resources, 'skydock-server.mjs')
  )
}

const EXIFTOOL_VERSION = '13.59'

const exiftoolFor = (system: string) =>
  forWindows(system)
    ? {
        from: `https://sourceforge.net/projects/exiftool/files/exiftool-${EXIFTOOL_VERSION}_64.zip/download`,
        folder: `exiftool-${EXIFTOOL_VERSION}_64`,
        program: 'exiftool(-k).exe',
        beside: 'exiftool_files'
      }
    : {
        from: `https://github.com/exiftool/exiftool/archive/refs/tags/${EXIFTOOL_VERSION}.tar.gz`,
        folder: `exiftool-${EXIFTOOL_VERSION}`,
        program: 'exiftool',
        beside: 'lib'
      }

const fetchExiftool = async (system: string) => {
  const { from, folder, program, beside } = exiftoolFor(system)
  const into = path.join(resources, 'exiftool')
  const target = programIn(into, 'exiftool', system)
  await withUnpacked(from, (unpacked) => {
    fs.cpSync(path.join(unpacked, folder, beside), path.join(into, beside), { recursive: true })
    fs.copyFileSync(path.join(unpacked, folder, program), target)
  })
  if (!forWindows(system)) {
    const said = fs.readFileSync(target, 'utf-8')
    fs.writeFileSync(target, said.replace(/^#![^\n]*\n/, '#!/usr/bin/perl\n'))
    fs.chmodSync(target, 0o755)
  }
  sayDigest(`exiftool ${EXIFTOOL_VERSION}`, target)
}

const placeTools = (system: string) => {
  const given = process.env.SKYDOCK_TOOLS_DIR?.trim()
  const folders = given
    ? [path.resolve(given)]
    : (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  const missing = TOOLS.filter((tool) => {
    const source = folders
      .map((folder) => programIn(folder, tool, system))
      .find((file) => fs.existsSync(file))
    if (source) placeProgram(source, programIn(resources, tool, system), system)
    return !source
  })
  if (missing.length > 0)
    throw new Error(
      `${missing.join(', ')} not found. Put the ones to ship in a folder and name it in SKYDOCK_TOOLS_DIR, or install them on this machine.`
    )
}

const system = systemBuiltFor()
console.log(`[SkyDock] packing for ${system}`)
buildApp()
await fetchExiftool(system)
placeTools(system)
console.log(`[SkyDock] everything the app carries is in ${path.relative(root, resources)}`)
