import { t } from '@lingui/core/macro'
import { montageCalled, passengerName } from '@skydock/scripts'
import { freshIds } from '../../../../packages/skydock-scripts/src/clustering'
import { copyIntoMontage, moveFiles } from '../../../../packages/skydock-scripts/src/moveFiles'
import { refuse, refuseFreedName } from './change'
import type { Intent } from './change'

/* Picked files, or a whole jump, made a montage under one name (RULES, Making a montage). Whether
   they move or are copied is not the person's to decide: files still in Fresh files belong nowhere
   and move in; files that already belong somewhere — a dropzone, another montage — are copied, so
   that place keeps its own. A name that is already a montage's joins it as a jump of its own. */
const makeMontageIntent: Intent = async ({ data, manifest }) => {
  const ids = new Set(data.fileIds)
  const name = data.name?.trim()
  if (ids.size === 0) refuse(t`Pick the files the montage is made of.`)
  if (!name) refuse(t`Give the montage a name.`)
  const passenger = montageCalled(manifest.groups, name)
  refuseFreedName(manifest, passengerName(passenger))

  const fresh = freshIds(manifest)
  if ([...ids].every((id) => fresh.has(id))) {
    const startsAt = data.anchorEpoch
    await moveFiles(manifest, ids, { newGroup: true, montage: true, passenger, startsAt })
    return
  }
  const { copied, passedOver, freed } = copyIntoMontage(manifest, ids, passenger)
  if (copied > 0) return { copied: { files: copied, passedOver } }
  if (freed > 0)
    refuse(t`Freed from this machine — on the storage only, with no file here to copy.`)
  refuse(t`Those files are no longer on the board.`)
}

export { makeMontageIntent }
