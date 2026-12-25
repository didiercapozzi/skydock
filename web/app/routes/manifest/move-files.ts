import { t } from '@lingui/core/macro'
import { whyUploaded } from '../../helpers/closed'
import { moveFiles } from '../../../../packages/skydock-scripts/src/moveFiles'
import { refuse, refuseFrozen } from './change'
import type { Intent } from './change'

/* Files go from wherever they are into a jump, a new jump or a place — the one move a drag on the
   board and a drop from the computer both make (RULES, Jumps). */
const moveFilesIntent: Intent = async ({ data, manifest }) => {
  const ids = new Set(data.fileIds)
  if (ids.size === 0) refuse(t`Select at least one file to move.`)
  refuseFrozen(manifest, [...ids, data.targetGroupId])
  if (manifest.files.some((f) => ids.has(f.id) && (f.uploaded || f.freed))) refuse(whyUploaded())
  await moveFiles(manifest, ids, {
    targetGroupId: data.targetGroupId,
    newGroup: data.newGroup,
    montage: data.montage,
    destination: data.destination,
    name: data.name,
    startsAt: data.anchorEpoch
  })
}

export { moveFilesIntent }
