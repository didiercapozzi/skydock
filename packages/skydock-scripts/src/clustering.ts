import { GROUP_GAP_SECONDS } from './constants'
import { isFiled } from './filed'
import type { Manifest, ManifestFile, ManifestGroup } from './types'
import { formatDay, sortFilesByMtime } from './plain'
import { idsOf } from './lib/words'

const splitByGap = (files: ManifestFile[]) => {
  const batches: ManifestFile[][] = []
  let current: ManifestFile[] = []
  let last = 0
  for (const file of sortFilesByMtime(files)) {
    if (current.length > 0 && file.mtime - last >= GROUP_GAP_SECONDS) {
      batches.push(current)
      current = []
    }
    current.push(file)
    last = file.mtime
  }
  if (current.length > 0) batches.push(current)
  return batches
}

const mainRun = (held: ManifestFile[]) => {
  const own = held.filter((f) => !f.copyOf)
  const runs = splitByGap(own.length > 0 ? own : held)
  return runs.reduce<ManifestFile[]>((a, b) => (b.length > a.length ? b : a), [])
}

const offGap = (held: ManifestFile[]) => {
  const main = new Set(mainRun(held))
  return new Set(held.filter((f) => !f.copyOf && !main.has(f)).map((f) => f.id))
}

const startOfFiles = (files: ManifestFile[]) => mainRun(files)[0]?.mtime ?? 0

const dayOfFiles = (files: ManifestFile[]) =>
  files.length === 0 ? '' : formatDay(startOfFiles(files))

const buildGroup = (files: ManifestFile[], id: string, label: string) => ({
  id,
  label,
  day: dayOfFiles(files),
  files
})

const nextGroupId = ({ groups }: Manifest) => {
  let n = 1
  while (groups.some((group) => group.id === `group_${n}`)) n++
  return `group_${n}`
}

const groupNewFiles = (manifest: Manifest, added: ManifestFile[]) => {
  const unfiled = manifest.groups.filter((g) => !isFiled(g))
  for (const batch of splitByGap(added)) {
    const first = batch[0]!.mtime
    const last = batch[batch.length - 1]!.mtime
    const near = unfiled.find((g) => {
      const own = g.files.filter((f) => !f.copyOf).map((f) => f.mtime)
      return (
        own.length > 0 &&
        first - Math.max(...own) < GROUP_GAP_SECONDS &&
        Math.min(...own) - last < GROUP_GAP_SECONDS
      )
    })
    if (near) {
      near.files = sortFilesByMtime([...near.files, ...batch])
      near.day = dayOfFiles(near.files)
    } else if (batch.length > 1) groupFromFiles(manifest, batch)
  }
}

const groupFromFiles = (manifest: Manifest, files: ManifestFile[], destination?: string) => {
  if (files.length === 0) return null
  const id = nextGroupId(manifest)
  const group: ManifestGroup = {
    ...buildGroup(sortFilesByMtime(files), id, id),
    ...(destination ? { destination } : {})
  }
  manifest.groups.push(group)
  return group
}

const freshIds = (manifest: Manifest) => {
  const filed = new Set(manifest.groups.filter(isFiled).flatMap((g) => idsOf(g.files)))
  return new Set(idsOf(manifest.files.filter((f) => !f.destination && !filed.has(f.id))))
}

const looseFiles = (manifest: Manifest) => {
  const grouped = new Set(manifest.groups.flatMap((g) => idsOf(g.files)))
  return manifest.files.filter((f) => !grouped.has(f.id) && !f.destination)
}

const regroupLooseFiles = (manifest: Manifest) => {
  const batches = splitByGap(looseFiles(manifest)).filter((files) => files.length > 1)
  for (const files of batches) groupFromFiles(manifest, files)
  return batches.length
}

const groupableCount = (files: ManifestFile[]) =>
  splitByGap(files)
    .filter((run) => run.length > 1)
    .reduce((n, run) => n + run.length, 0)

const restamp = (manifest: Manifest, ids: Set<string>, next: (mtime: number) => number) => {
  const picked = manifest.files.filter((f) => ids.has(f.id))
  for (const file of picked) file.mtime = next(file.mtime)
  const touched = manifest.groups.filter((g) => g.files.some((f) => ids.has(f.id)))
  for (const group of touched) group.files = sortFilesByMtime(group.files)
  return {
    found: picked.length > 0,
    whole: touched.filter((g) => g.files.every((f) => ids.has(f.id)))
  }
}

const restampWithDays = (...asked: Parameters<typeof restamp>) => {
  const { found, whole } = restamp(...asked)
  for (const group of whole) group.day = dayOfFiles(group.files)
  return found
}

const shiftFiles = (manifest: Manifest, ids: Set<string>, offsetSeconds: number) =>
  restampWithDays(manifest, ids, (mtime) => mtime + offsetSeconds)

const shiftGroupTo = (manifest: Manifest, group: ManifestGroup, anchorEpoch: number) =>
  shiftFiles(
    manifest,
    new Set(idsOf(group.files)),
    Math.round(anchorEpoch) - startOfFiles(group.files)
  )

const retimeFile = (manifest: Manifest, id: string, epoch: number) =>
  restamp(manifest, new Set([id]), () => Math.round(epoch)).found

const secondsIntoDay = (epoch: number) => {
  const at = new Date(epoch * 1000)
  return at.getHours() * 3600 + at.getMinutes() * 60 + at.getSeconds()
}

const gatherFilesAt = (manifest: Manifest, ids: Set<string>, anchorEpoch: number) => {
  const times = manifest.files.filter((f) => ids.has(f.id)).map((f) => secondsIntoDay(f.mtime))
  const later = secondsIntoDay(anchorEpoch) - Math.min(...times)
  const day = new Date(Math.round(anchorEpoch) * 1000)
  return restampWithDays(manifest, ids, (mtime) =>
    Math.floor(
      new Date(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        0,
        0,
        later + secondsIntoDay(mtime)
      ).getTime() / 1000
    )
  )
}

export {
  dayOfFiles,
  freshIds,
  groupFromFiles,
  groupableCount,
  groupNewFiles,
  looseFiles,
  offGap,
  regroupLooseFiles,
  retimeFile,
  shiftFiles,
  gatherFilesAt,
  shiftGroupTo,
  splitByGap,
  startOfFiles
}
