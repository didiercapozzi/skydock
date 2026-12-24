import * as fs from 'node:fs'
import * as path from 'node:path'
import { z } from 'zod'
import { fetched, placeProgram, programIn, systemBuiltFor, TOOLS, withUnpacked } from './system'

type Archive = { from: string; holds: string[] }

const BTBN = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest'

const osxExperts = (tool: string) => ({
  from: `https://www.osxexperts.net/${tool}711arm.zip`,
  holds: [tool]
})

const evermeetSchema = z.object({ download: z.object({ zip: z.object({ url: z.string() }) }) })

const evermeet = async (tool: string) => {
  const said = await fetched(`https://evermeet.cx/ffmpeg/info/${tool}/release`)
  const release = evermeetSchema.safeParse(await said.json())
  if (!release.success) throw new Error(`evermeet says nothing about where to get ${tool}`)
  return { from: release.data.download.zip.url, holds: [tool] }
}

const ARCHIVES: Record<string, () => Archive[] | Promise<Archive[]>> = {
  'x86_64-unknown-linux-gnu': () => [{ from: `${BTBN}-linux64-gpl.tar.xz`, holds: TOOLS }],
  'aarch64-unknown-linux-gnu': () => [{ from: `${BTBN}-linuxarm64-gpl.tar.xz`, holds: TOOLS }],
  'x86_64-apple-darwin': () => Promise.all(TOOLS.map(evermeet)),
  'aarch64-apple-darwin': () => TOOLS.map(osxExperts),
  'x86_64-pc-windows-msvc': () => [{ from: `${BTBN}-win64-gpl.zip`, holds: TOOLS }]
}

const fetchInto = async (system: string, into: string) => {
  const archives = await ARCHIVES[system]?.()
  if (!archives) throw new Error(`Nothing is listed to fetch for ${system}`)
  for (const { from, holds } of archives)
    await withUnpacked(from, (folder) => {
      const files = fs.readdirSync(folder, { recursive: true, encoding: 'utf-8' })
      for (const tool of holds) {
        const target = programIn(into, tool, system)
        const found = files.find((file) => path.basename(file) === path.basename(target))
        if (!found) throw new Error(`${path.basename(target)} is not in what was fetched`)
        placeProgram(path.join(folder, found), target, system)
      }
    })
}

const system = process.argv[3]?.trim() || systemBuiltFor()
const into = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '..', 'build', 'tools'))
fs.mkdirSync(into, { recursive: true })
if (TOOLS.every((tool) => fs.existsSync(programIn(into, tool, system))))
  console.error(`[SkyDock] already fetched, in ${into}`)
else await fetchInto(system, into)
console.log(into)
