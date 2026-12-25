import { filesAmong } from './boardFiles'
import { busyAmong, workOf } from './busyScope'
import type { BusyScope, Work } from './busyScope'
import { idsOf } from './lib/words'
import { jobsUnderWay } from './live'
import { sharingFolder } from './montageArtifacts'
import type { Manifest, ManifestFile } from './types'

const busyWith = (scope: BusyScope, among?: Work['type'][]) =>
  busyAmong(jobsUnderWay().flatMap(workOf), scope, among)

const jumpsOfMontage = (manifest: Manifest, outputDir: string, groupId: string) => {
  const group = manifest.groups.find((g) => g.id === groupId)
  const sharing = group ? sharingFolder(manifest, outputDir, group) : []
  return [...new Set([groupId, ...idsOf(sharing)])]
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

export { busyWith, busyWithFiles, jumpsOfMontage, scopeOfFiles }
