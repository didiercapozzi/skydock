import { shiftGroupTo } from '@skydock/scripts'
import { editsFollow } from '../../../../packages/skydock-scripts/src/editFollows'
import { mergeJumps } from '../../../../packages/skydock-scripts/src/moveFiles'
import { refuseFrozen, theJump } from './change'
import type { Intent } from './change'

/* Two jumps become one, and the one may be re-timed in the same move so that it starts, by its own run, at the anchor. */
const mergeGroupsIntent: Intent = async ({ data, manifest, outputDir }) => {
  const left = theJump(manifest, data.leftId)
  const right = theJump(manifest, data.rightId)
  const { anchorEpoch } = data
  refuseFrozen(manifest, [left.id, right.id])
  await editsFollow(manifest, outputDir, () => {
    mergeJumps(manifest, left.id, right.id)
    if (anchorEpoch !== undefined) shiftGroupTo(manifest, theJump(manifest, left.id), anchorEpoch)
  })
}

export { mergeGroupsIntent }
