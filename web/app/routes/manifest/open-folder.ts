import { t } from '@lingui/core/macro'
import { getGroupProcessedDir } from '../../../../packages/skydock-scripts/src/process'
import { pathExists } from '../../../../packages/skydock-scripts/src/lib/fs'
import { openFolder } from '../../../../packages/skydock-scripts/src/player'
import { refuse, theMontage } from './change'
import type { Intent } from './change'

/* The folder a montage's film and edit are in, shown in the machine's own file manager, so that they can be
   taken and used as they are. A montage that was freed from this machine has no folder here. */
const openMontageFolder: Intent = async ({ data, manifest, outputDir }) => {
  const group = theMontage(manifest, data.groupId)
  if (group.freed)
    refuse(t`This montage is on the storage only — there is no folder of it here any more.`)
  const { dir } = getGroupProcessedDir(outputDir, group)
  if (!(await pathExists(dir)))
    refuse(t`Its folder is not there yet — it is made with the first edit of the film.`)
  const { opened, reason } = await openFolder(dir)
  if (!opened) refuse(reason ?? t`Could not open ${dir}.`)
}

export { openMontageFolder }
