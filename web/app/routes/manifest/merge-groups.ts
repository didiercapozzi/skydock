import { shiftGroupTo } from '@skydock/scripts'
import { editsFollow } from '../../../../packages/skydock-scripts/src/editFollows'
import { mergeJumps } from '../../../../packages/skydock-scripts/src/moveFiles'
import { refuse, refuseFrozen } from './change'
import type { Change } from './change'

/* Two jumps become one, and the one may be re-timed in the same move so that it starts, by its own run, at the anchor. */
const mergeGroupsIntent: Change = async ({ data, manifest, outputDir }) => {
  const { leftId, rightId, anchorEpoch } = data
  if (!leftId || !rightId) refuse('Merge needs two group ids.')
  refuseFrozen(manifest, [leftId, rightId])
  await editsFollow(manifest, outputDir, () => {
    mergeJumps(manifest, leftId, rightId)
    const merged = manifest.groups.find((g) => g.id === leftId)
    if (merged && anchorEpoch !== undefined) shiftGroupTo(manifest, merged, anchorEpoch)
  })
}

export { mergeGroupsIntent }
