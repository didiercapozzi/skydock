import { rm } from 'node:fs/promises'
import { NO_EDITS } from './boardChange'
import { dropFiles, filesAmong } from './boardFiles'
import { dayOfFiles, freshIds, regroupLooseFiles } from './clustering'
import { shotTimes } from './scan'
import { isFiled } from './filed'
import { idsOf } from './lib/words'
import type { Manifest } from './types'
import { sortFilesByMtime } from './utils'

const resetFreshTimes = async (manifest: Manifest) => {
  const fresh = freshIds(manifest)
  if (fresh.size === 0) return null
  const files = filesAmong(manifest, fresh)
  const times = await shotTimes(files.map((f) => f.path))
  for (const file of files) file.mtime = times.get(file.path) || file.mtime
  const jumps = manifest.groups.filter((g) => !isFiled(g))
  for (const jump of jumps) {
    jump.files = sortFilesByMtime(jump.files)
    jump.day = dayOfFiles(jump.files)
  }
  return { files: fresh.size, jumps: jumps.length }
}

const resetFresh = async (manifest: Manifest) => {
  const fresh = freshIds(manifest)
  if (fresh.size === 0) return null
  const files = filesAmong(manifest, fresh)
  for (const { processed } of files)
    if (processed) await rm(processed.path, { force: true }).catch(() => undefined)

  const originals = files.filter((f) => !f.copyOf)
  const times = await shotTimes(originals.map((f) => f.path))
  manifest.groups = manifest.groups.filter(isFiled)
  dropFiles(manifest, new Set(idsOf(files.filter((f) => f.copyOf))))
  for (const file of originals)
    Object.assign(file, NO_EDITS, {
      mtime: times.get(file.path) || file.mtime,
      processed: undefined,
      uploaded: undefined
    })
  return { files: originals.length, jumps: regroupLooseFiles(manifest) }
}

export { resetFresh, resetFreshTimes }
