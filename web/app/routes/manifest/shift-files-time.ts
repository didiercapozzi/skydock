import { t } from '@lingui/core/macro'
import { gatherFilesAt } from '@skydock/scripts'
import { editsFollow } from '../../../../packages/skydock-scripts/src/editFollows'
import { refuse, refuseFrozen } from './change'
import type { Intent } from './change'

/* Picked files all put on the anchor's day, the one with the lowest time of day at the anchor's time
   and each of the others as far after it as it was in its own day (RULES, Times and dates). An uploaded file is past editing, and a freed montage
   takes no change at all. */
const gatherFilesTime: Intent = async ({ data, manifest, outputDir }) => {
  const ids = new Set(data.fileIds)
  const { anchorEpoch } = data
  if (ids.size === 0) refuse(t`Pick the files to move in time.`)
  if (anchorEpoch === undefined) refuse(t`That is not a time.`)
  refuseFrozen(manifest, ids)
  if (manifest.files.some((f) => ids.has(f.id) && f.uploaded))
    refuse(t`It is on the storage — uploaded is the end of editing.`)
  await editsFollow(manifest, outputDir, () => {
    if (!gatherFilesAt(manifest, ids, anchorEpoch))
      refuse(t`Those files are no longer on the board.`)
  })
}

export { gatherFilesTime }
