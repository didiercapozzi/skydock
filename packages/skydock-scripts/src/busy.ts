import { filesAmong } from './boardFiles'
import { busyAmong, workOf } from './busyScope'
import type { Busy, BusyScope, Work } from './busyScope'
import { idsOf } from './lib/words'
import { jobsUnderWay } from './live'
import { getGroupProcessedDir, isFlatGroup } from './process'
import type { Manifest, ManifestFile } from './types'

const busyWith = (scope: BusyScope, among?: Work['type'][]) =>
  busyAmong(jobsUnderWay().flatMap(workOf), scope, among)

const busySaid = (busy: Busy) =>
  busy === 'processing'
    ? 'It is being processed — wait for it to finish.'
    : busy === 'uploading'
      ? 'It is being uploaded — wait for the upload to finish.'
      : 'Its film is being rendered — wait for the render to finish, or cancel it.'

const jumpsOfMontage = (manifest: Manifest, outputDir: string, groupId: string) => {
  const group = manifest.groups.find((g) => g.id === groupId)
  if (!group || isFlatGroup(group)) return [groupId]
  const { dir } = getGroupProcessedDir(outputDir, group)
  return [
    groupId,
    ...manifest.groups
      .filter(
        (g) => g.id !== groupId && !isFlatGroup(g) && getGroupProcessedDir(outputDir, g).dir === dir
      )
      .map((g) => g.id)
  ]
}

const scopeOfFiles = (manifest: Manifest, ids: Set<string>) => {
  const touched = ({ id, copyOf }: ManifestFile) =>
    ids.has(id) || (copyOf !== undefined && ids.has(copyOf))
  return {
    groupIds: idsOf(manifest.groups.filter((g) => g.files.some(touched))),
    destinations: [
      ...new Set(filesAmong(manifest, ids).flatMap((f) => (f.destination ? [f.destination] : [])))
    ]
  }
}

const busyWithFiles = (manifest: Manifest, ids: Set<string>) => {
  const scope = scopeOfFiles(manifest, ids)
  const loose = scope.groupIds.length === 0 && scope.destinations.length === 0
  return busyWith(scope, loose ? ['process', 'render'] : undefined)
}

export { busySaid, busyWith, busyWithFiles, jumpsOfMontage, scopeOfFiles }
