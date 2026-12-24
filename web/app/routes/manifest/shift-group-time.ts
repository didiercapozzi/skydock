import { shiftGroupTo } from '@skydock/scripts'
import { editsFollow } from '../../../../packages/skydock-scripts/src/editFollows'
import { refuse, refuseFrozen } from './change'
import type { Intent } from './change'

/* A jump's files move in time together, so that its earliest file lands on the anchor (RULES,
   Times and dates). */
const shiftGroupTime: Intent = async ({ data, manifest, outputDir }) => {
  const { groupId, anchorEpoch } = data
  if (!groupId) refuse('Shift needs a group id.')
  refuseFrozen(manifest, [groupId])
  if (anchorEpoch === undefined) refuse('Shift needs a valid anchor time.')
  const target = manifest.groups.find((g) => g.id === groupId) ?? refuse('Group not found.')
  if (target.files.length === 0) refuse('Group has no files.')
  await editsFollow(manifest, outputDir, () => shiftGroupTo(manifest, target, anchorEpoch))
}

export { shiftGroupTime }
