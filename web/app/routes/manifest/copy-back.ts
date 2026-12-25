import { t } from '@lingui/core/macro'
import { scanMedia } from '@skydock/scripts'
import { catchUp } from '../../../../packages/skydock-scripts/src/catchUp'
import { copyBack } from '../../../../packages/skydock-scripts/src/copy'
import { refuse } from './change'
import type { Intent } from './change'

/* Files this machine gave back, asked for again from the card they are still on.

   Freeing is deliberate: the original goes once the storage is proved to hold it, and plugging the
   camera in again passes it over rather than undoing that choice (RULES, Freeing space). This is
   the one way back, and it is asked for file by file. What comes back rejoins the jump it was in —
   the scan knows it by what it contains, not by what it is called — and reads as local again, its
   delivered copy having gone with the freeing. */
const copyBackIntent: Intent = async ({ data, outputDir }) => {
  const paths = data.paths ?? []
  if (paths.length === 0) refuse(t`Nothing was asked for.`)
  const { copied, skipped } = await copyBack({ paths, outputDir })
  await scanMedia({ outputDir })
  void catchUp(outputDir)
  return { copiedBack: { copied, skipped } }
}

export { copyBackIntent }
