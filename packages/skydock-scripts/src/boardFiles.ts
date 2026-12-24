import { idsOf } from './lib/words'
import type { Manifest, ManifestGroup } from './types'

const filesAmong = (manifest: Manifest, ids: Set<string>) =>
  manifest.files.filter((f) => ids.has(f.id))

const filesOfPlace = (manifest: Manifest, name: string) => [
  ...manifest.groups.filter((g) => g.destination === name).flatMap((g) => g.files),
  ...manifest.files.filter((f) => f.destination === name)
]

const idsInJumps = (manifest: Manifest) => new Set(manifest.groups.flatMap((g) => idsOf(g.files)))

const takeFromJumps = (
  manifest: Manifest,
  ids: Set<string>,
  keptEmpty: (group: ManifestGroup) => boolean = () => false
) => {
  manifest.groups = manifest.groups.filter((group) => {
    const left = group.files.filter((f) => !ids.has(f.id))
    const untouched = left.length === group.files.length
    group.files = left
    return untouched || left.length > 0 || keptEmpty(group)
  })
}

const dropFiles = (
  manifest: Manifest,
  ids: Set<string>,
  keptEmpty?: (group: ManifestGroup) => boolean
) => {
  manifest.files = manifest.files.filter((f) => !ids.has(f.id))
  takeFromJumps(manifest, ids, keptEmpty)
}

export { dropFiles, filesAmong, filesOfPlace, idsInJumps, takeFromJumps }
