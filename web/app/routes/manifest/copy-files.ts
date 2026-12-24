import { copyFiles } from '../../../../packages/skydock-scripts/src/moveFiles'
import { refuse, refuseFrozen } from './change'
import type { Change } from './change'

const copyFilesIntent: Change = ({ data, manifest }) => {
  const ids = new Set(data.fileIds)
  const { targetGroupId } = data
  if (ids.size === 0 || !targetGroupId) refuse('Pick files and a jump to copy them into.')
  refuseFrozen(manifest, [targetGroupId])
  const { copied, passedOver, freed } = copyFiles(manifest, ids, targetGroupId)
  if (copied > 0) return { copied: { files: copied, passedOver } }
  if (passedOver > 0) refuse('That jump already holds those files.')
  if (freed > 0)
    refuse('Freed from this machine — it is on the storage only, with no file here to copy.')
  refuse('Those files are no longer here.')
}

export { copyFilesIntent }
