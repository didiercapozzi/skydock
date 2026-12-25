import { t } from '@lingui/core/macro'
import { shiftGroupTo } from '@skydock/scripts'
import { editsFollow } from '../../../../packages/skydock-scripts/src/editFollows'
import { refuse, refuseFrozen, theJump } from './change'
import type { Intent } from './change'

/* A jump's files move in time together, so that its earliest file lands on the anchor (RULES,
   Times and dates). */
const shiftGroupTime: Intent = async ({ data, manifest, outputDir }) => {
  const jump = theJump(manifest, data.groupId)
  const { anchorEpoch } = data
  if (anchorEpoch === undefined) refuse(t`That is not a time.`)
  refuseFrozen(manifest, [jump.id])
  await editsFollow(manifest, outputDir, () => shiftGroupTo(manifest, jump, anchorEpoch))
}

export { shiftGroupTime }
