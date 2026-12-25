import { t } from '@lingui/core/macro'
import { copyFiles } from '../../../../packages/skydock-scripts/src/moveFiles'
import { refuse, refuseFrozen } from './change'
import type { Intent } from './change'

const copyFilesIntent: Intent = ({ data, manifest }) => {
  const ids = new Set(data.fileIds)
  const { targetGroupId } = data
  if (ids.size === 0 || !targetGroupId) refuse(t`Pick files and a jump to copy them into.`)
  refuseFrozen(manifest, [targetGroupId])
  const { copied, passedOver, freed } = copyFiles(manifest, ids, targetGroupId)
  if (copied > 0) return { copied: { files: copied, passedOver } }
  if (passedOver > 0) refuse(t`That jump already holds those files.`)
  if (freed > 0)
    refuse(t`Freed from this machine — on the storage only, with no file here to copy.`)
  refuse(t`Those files are no longer on the board.`)
}

export { copyFilesIntent }
