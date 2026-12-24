import { isMontage, montageCalled, passengerName, passengerOf } from '@skydock/scripts'
import { freshIds } from '../../../../packages/skydock-scripts/src/clustering'
import { copyIntoMontage, moveFiles } from '../../../../packages/skydock-scripts/src/moveFiles'
import { refuse } from './change'
import type { Intent } from './change'

/* Picked files, or a whole jump, made a montage under one name (RULES, Making a montage). Whether
   they move or are copied is not the person's to decide: files still in Fresh files belong nowhere
   and move in; files that already belong somewhere — a dropzone, another montage — are copied, so
   that place keeps its own. A name that is already a montage's joins it as a jump of its own. */
const makeMontageIntent: Intent = async ({ data, manifest }) => {
  const ids = new Set(data.fileIds)
  const name = data.name?.trim()
  if (ids.size === 0) refuse('Pick the files the montage is made of.')
  if (!name) refuse('Give the montage a name.')
  const passenger = montageCalled(manifest.groups, name)
  const who = passengerName(passenger)
  if (manifest.groups.some((g) => g.freed && isMontage(g) && passengerOf(g) === who))
    refuse(
      `${who}’s montage was freed from this machine — give this one another name, such as “${who} 2”.`
    )

  const fresh = freshIds(manifest)
  if ([...ids].every((id) => fresh.has(id))) {
    const startsAt = data.anchorEpoch
    await moveFiles(manifest, ids, { newGroup: true, montage: true, passenger, startsAt })
    return
  }
  const { copied, passedOver, freed } = copyIntoMontage(manifest, ids, passenger)
  if (copied > 0) return { copied: { files: copied, passedOver } }
  if (freed > 0) refuse('Freed from this machine — on the storage only, with no file here to copy.')
  refuse('Those files are no longer here.')
}

export { makeMontageIntent }
