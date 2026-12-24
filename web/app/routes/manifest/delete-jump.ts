import { deleteJump } from '../../../../packages/skydock-scripts/src/moveFiles'
import { refuse, refuseBusy, refuseFrozen } from './change'
import type { Intent } from './change'

/* A jump is deleted and its files go back to Unsorted, loose (RULES, Jumps). Not a montage with an
   edit, not one freed to the storage, not files already uploaded — uploaded is the end of editing —
   and not while it is itself being processed, uploaded or rendered. */
const deleteJumpIntent: Intent = async ({ data, manifest }) => {
  const group =
    manifest.groups.find((g) => g.id === data.groupId) ??
    refuse('That jump is no longer on the board.')
  refuseFrozen(manifest, [group.id])
  if (group.uploaded || group.files.some((f) => f.uploaded))
    refuse('This jump is on the storage — uploaded is the end of editing.')
  refuseBusy({ groupIds: [group.id] })
  await deleteJump(manifest, group.id)
}

export { deleteJumpIntent }
