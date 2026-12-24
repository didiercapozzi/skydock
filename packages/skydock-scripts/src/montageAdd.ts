import { filesAmong } from './boardFiles'
import { looseFiles, startOfFiles } from './clustering'
import { isMontage } from './filed'
import { idsOf } from './lib/words'
import { isNamedMontage } from './montageArtifacts'
import { copyFiles, moveFiles } from './moveFiles'
import type { Manifest, ManifestFile, ManifestGroup } from './types'
import { isVideoFile, parseDayEpoch } from './utils'
import { passengerOf } from './workspace'

type ClipOrigin =
  | { kind: 'loose' }
  | { kind: 'dropzone'; name: string }
  | { kind: 'jump'; name: string }
  | { kind: 'montage'; name: string }

type ClipCandidate = {
  id: string
  filename: string
  path: string
  mtime: number
  origin: ClipOrigin
  freed: boolean
  still: boolean
}

const contentOf = (file: { id: string; copyOf?: string }) => file.copyOf ?? file.id

const originOf = (manifest: Manifest, file: ManifestFile): ClipOrigin => {
  const group = manifest.groups.find((g) => g.files.some((f) => contentOf(f) === contentOf(file)))
  if (group) {
    if (isNamedMontage(group)) return { kind: 'montage', name: passengerOf(group) }
    if (isMontage(group)) return { kind: 'montage', name: group.label }
    return { kind: 'jump', name: group.destination ?? group.label }
  }
  return file.destination ? { kind: 'dropzone', name: file.destination } : { kind: 'loose' }
}

const jumpTime = (group: ManifestGroup) =>
  group.files.length > 0 ? startOfFiles(group.files) : (parseDayEpoch(group.day) ?? 0)

/* Everything on the board that is not in this montage yet, the nearest in time to the jump first. */
const clipCandidates = (manifest: Manifest, groupId: string): ClipCandidate[] => {
  const group = manifest.groups.find((g) => g.id === groupId)
  if (!group) return []
  const held = new Set(group.files.map(contentOf))
  const at = jumpTime(group)
  return manifest.files
    .filter((f) => !f.copyOf && !held.has(contentOf(f)))
    .map((f) => ({
      id: f.id,
      filename: f.filename,
      path: f.path,
      mtime: f.mtime,
      origin: originOf(manifest, f),
      freed: f.freed === true,
      still: !isVideoFile(f.path)
    }))
    .sort((a, b) => Math.abs(a.mtime - at) - Math.abs(b.mtime - at))
}

/* Clips join a montage: those loose in Fresh files move in, those that are somewhere else are copied in
   and stay where they are. Nothing is made for them — a montage is edited where its clips are. */
const addToMontage = async (manifest: Manifest, groupId: string, ids: Set<string>) => {
  const group = manifest.groups.find((g) => g.id === groupId)
  if (!group) throw new Error('That montage is no longer on the board.')
  const before = new Set(idsOf(group.files))
  const loose = new Set(idsOf(looseFiles(manifest)))
  const asked = filesAmong(manifest, ids).filter((f) => !f.freed)
  const joining = new Set(idsOf(asked).filter((id) => loose.has(id)))
  const elsewhere = new Set(idsOf(asked).filter((id) => !loose.has(id)))

  await moveFiles(manifest, joining, { targetGroupId: groupId })
  const { passedOver } = copyFiles(manifest, elsewhere, groupId)

  return {
    keys: idsOf(group.files).filter((id) => !before.has(id)),
    freed: filesAmong(manifest, ids).length - asked.length,
    passedOver
  }
}

export { addToMontage, clipCandidates }
export type { ClipCandidate, ClipOrigin }
