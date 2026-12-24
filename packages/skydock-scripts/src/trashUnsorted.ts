import { rm } from 'node:fs/promises'
import * as path from 'node:path'
import { dropFiles, filesAmong, idsInJumps } from './boardFiles'
import { moveFile, pathExists } from './lib/fs'
import { idsOf } from './lib/words'
import { inJob } from './live'
import { getProxyPath, stopProxiesOf } from './proxy'
import { isMontage } from './filed'
import { slugOf } from './sending'
import { passengerOf } from './workspace'
import type { Manifest } from './types'
import { getTrashDir } from './utils'

const dropFromBoard = (manifest: Manifest, ids: Set<string>) => {
  const held = idsInJumps(manifest)
  const ofOneGone = manifest.files.filter((f) => f.copyOf !== undefined && ids.has(f.copyOf))
  for (const copy of ofOneGone) copy.freed = true
  dropFiles(manifest, new Set([...ids, ...idsOf(ofOneGone).filter((id) => !held.has(id))]))
}

const trashUnsorted = async (
  manifest: Manifest,
  ids: Set<string>,
  outputDir: string,
  trashDir = getTrashDir()
) => {
  const going = filesAmong(manifest, ids)
  if (going.length === 0) throw new Error('Those files are no longer on the board.')
  const copy = going.find((f) => f.copyOf)
  if (copy)
    throw new Error(
      `${copy.filename} is a copy — take it out of its jump instead; its original stays.`
    )
  const groups = new Map(manifest.groups.flatMap((g) => g.files.map((f) => [f.id, g] as const)))
  const needed = new Set(
    manifest.groups.flatMap((g) => (g.uploaded ? [] : g.files.map((f) => f.copyOf)))
  )
  const held = going.find((f) => needed.has(f.id))
  if (held)
    throw new Error(
      `${held.filename} was copied into a jump, which still needs it — take the copy out first.`
    )

  const originals = path.join(outputDir, 'original_files')
  const places = new Set(
    going.map((f) => {
      const group = groups.get(f.id)
      if (group && isMontage(group)) return `montage-${slugOf(passengerOf(group)) || 'montage'}`
      const place = group?.destination ?? f.destination
      return place ? `dropzone-${slugOf(place) || 'dropzone'}` : 'unsorted'
    })
  )
  const [only] = [...places]
  const from = places.size === 1 && only ? only : 'unsorted'
  const bin = path.join(trashDir, `${from}-${new Date().toISOString().replace(/[:.]/g, '-')}`)

  const release = stopProxiesOf(going.map((f) => f.path))
  await inJob({ type: 'trash', label: '', total: going.length }, async (binning) => {
    for (const file of going) {
      binning.working(file.filename)
      const within = path.relative(originals, file.path)
      const to = path.join(bin, within.startsWith('..') ? path.basename(file.path) : within)
      if (await pathExists(file.path)) await moveFile(file.path, to)
      for (const made of [file.processed?.path, getProxyPath(file, outputDir)])
        if (made) await rm(made, { force: true })
      binning.step()
    }
  }).finally(release)

  dropFromBoard(manifest, ids)

  return {
    count: going.length,
    bytes: going.reduce((n, f) => n + f.size, 0),
    bin
  }
}

export { dropFromBoard, trashUnsorted }
