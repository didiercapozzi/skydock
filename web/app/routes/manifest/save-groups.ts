import { editsOf, idsInJumps, isMontage, passengerOf, sameEdits } from '@skydock/scripts'
import type { ManifestGroup } from '@skydock/scripts'
import { hasEdit } from '../../../../packages/skydock-scripts/src/montageArtifacts'
import { renameEditedMontage } from '../../../../packages/skydock-scripts/src/renameMontage'
import { sharingFolder } from '../../../../packages/skydock-scripts/src/montageArtifacts'
import { forgetUpload } from '../../../../packages/skydock-scripts/src/resetMontage'
import { whyUploaded } from '../../helpers/closed'
import { placeNameProblem } from '../../helpers/places'
import { refuse, refuseFreedName, refuseFrozen } from './change'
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
const saveGroups: Intent = async ({ data, manifest, outputDir }) => {
  const places = manifest.destinations ?? []
  const asked = data.destinations ?? []
  const added = asked.filter(({ name }) => !places.some((place) => place.name === name))
  const problem = added.map(({ name }) => placeNameProblem(name)).find(Boolean)
  if (problem) refuse(problem)

  const jumps = (data.groups ?? []).flatMap((incoming) => {
    const group = manifest.groups.find(({ id }) => id === incoming.id)
    const decided = decidedOf(incoming)
    if (!group || JSON.stringify(decidedOf(group)) === JSON.stringify(decided)) return []
    const moved =
      group.destination !== decided.destination || passengerOf(group) !== passengerOf(decided)
    return [{ group, decided, moved }]
  })
  const updates = [...(data.groups ?? []).flatMap((g) => g.files), ...(data.fileUpdates ?? [])]
  const files = updates.flatMap((incoming) => {
    const file = manifest.files.find(({ id }) => id === incoming.id)
    return file && !sameEdits(file, incoming) ? [{ file, edits: editsOf(incoming) }] : []
  })
  refuseFrozen(manifest, [
    ...jumps.map(({ group }) => group.id),
    ...files.map(({ file }) => file.id)
  ])
  const held = idsInJumps(manifest)
  if (files.some(({ file }) => !held.has(file.id) && (file.uploaded || file.freed)))
    refuse(whyUploaded())

  for (const { decided, moved } of jumps)
    if (moved && isMontage(decided)) refuseFreedName(manifest, passengerOf(decided))

  for (const { group, decided, moved } of jumps) {
    if (moved && (await hasEdit(outputDir, group))) {
      const sharing = sharingFolder(manifest, outputDir, group)
      const after = { ...group, ...decided }
      await renameEditedMontage({
        outputDir,
        before: group,
        after,
        sharing,
        files: manifest.files
      })
      for (const jump of sharing) {
        jump.passenger = after.passenger
        forgetUpload(jump)
      }
    } else if (moved) {
      forgetUpload(group)
      for (const file of group.files) {
        delete file.processed
        delete file.uploaded
      }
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
}

export { saveGroups }
