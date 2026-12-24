import {
  editsOf,
  idsOf,
  passengerOf,
  sameEdits,
  saveManifest,
  UPLOADED_LOCKED
} from '@skydock/scripts'
import type { ManifestGroup } from '@skydock/scripts'
import { renameEditedMontage } from '../../../../packages/skydock-scripts/src/renameMontage'
import { sharingFolder } from '../../../../packages/skydock-scripts/src/resetMontage'
import { boardAnswer } from '../../helpers/manifest'
import { placeNameProblem } from '../../helpers/places'
import type { Intent } from './change'

const decidedOf = ({ name, passenger, destination, montageJump }: ManifestGroup) => ({
  name,
  passenger,
  destination,
  montageJump
})

/* What the board decided about its jumps, its places and the crop of each file, saved — bar what a
   frozen montage forbids — and answered with what was saved, so the board redraws from the server
   rather than trusting its own optimistic copy (RULES, The board). Whatever else is known of a jump is
   the server's, and one that is not named is left as it is. A montage edited in SkyDock takes
   any change but one to its folder, and a new name renames it whole rather than leaving its edit
   behind (RULES, An edit holds the montage). */
const saveGroups: Intent = async ({
  data,
  manifest,
  manifestPath,
  outputDir,
  locks,
  frozenFiles,
  refuse,
  refuseFrozen
}) => {
  const places = manifest.destinations ?? []
  const asked = data.destinations ?? []
  const added = asked.filter(({ name }) => !places.some((place) => place.name === name))
  const problem = added.map(({ name }) => placeNameProblem(name)).find(Boolean)
  if (problem) return refuse(problem)

  const jumps = (data.groups ?? []).flatMap((incoming) => {
    const group = manifest.groups.find(({ id }) => id === incoming.id)
    const decided = decidedOf(incoming)
    const same = group && JSON.stringify(decidedOf(group)) === JSON.stringify(decided)
    return group && !same ? [{ group, decided }] : []
  })
  const lone = data.fileUpdates ?? []
  const files = [...(data.groups ?? []).flatMap((g) => g.files), ...lone].flatMap((incoming) => {
    const file = manifest.files.find(({ id }) => id === incoming.id)
    return file && !sameEdits(file, incoming) ? [{ file, edits: editsOf(incoming) }] : []
  })
  if (jumps.some(({ group }) => group.freed) || files.some(({ file }) => frozenFiles.has(file.id)))
    return refuseFrozen()
  const loneIds = new Set(idsOf(lone))
  if (files.some(({ file }) => loneIds.has(file.id) && (file.uploaded || file.freed)))
    return refuse(UPLOADED_LOCKED)

  for (const { group, decided } of jumps) {
    const after = { ...group, ...decided }
    const moved =
      group.destination !== after.destination || passengerOf(group) !== passengerOf(after)
    if (moved && locks.get(group.id) === 'edit') {
      const sharing = sharingFolder(manifest, outputDir, group)
      const refused = await renameEditedMontage({
        outputDir,
        before: group,
        after,
        sharing,
        files: manifest.files
      })
      if (refused) return refuse(refused)
      for (const jump of sharing) jump.passenger = after.passenger
    } else if (moved)
      for (const file of group.files) {
        delete file.processed
        delete file.uploaded
      }
    Object.assign(group, decided)
  }
  for (const { file, edits } of files) Object.assign(file, edits)
  manifest.destinations = [
    ...places.map((place) => {
      const folder = asked.find(({ name }) => name === place.name)?.path ?? place.path
      return folder === place.path ? place : { name: place.name, path: folder }
    }),
    ...added
  ]
  await saveManifest(manifestPath, manifest)
  return boardAnswer(manifest)
}

export { saveGroups }
