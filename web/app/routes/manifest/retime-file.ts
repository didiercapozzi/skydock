import { t } from '@lingui/core/macro'
import { retimeFile } from '@skydock/scripts'
import { editsFollow } from '../../../../packages/skydock-scripts/src/editFollows'
import { refuse, refuseFrozen, theFile } from './change'
import type { Intent } from './change'

/* One file's time corrected on its own (RULES, Times and dates). An uploaded file is past editing,
   and a freed montage takes no change at all. */
const retimeFileIntent: Intent = async (asked) => {
  const { data, manifest, outputDir } = asked
  const { id, uploaded } = theFile(asked, t`Correct one file at a time.`)
  const { anchorEpoch } = data
  if (anchorEpoch === undefined) refuse(t`That is not a time.`)
  refuseFrozen(manifest, [id])
  if (uploaded) refuse(t`It is on the storage — uploaded is the end of editing.`)
  await editsFollow(manifest, outputDir, () => retimeFile(manifest, id, anchorEpoch))
}

export { retimeFileIntent }
