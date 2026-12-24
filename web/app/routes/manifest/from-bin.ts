import { t } from '@lingui/core/macro'
import { scanMedia } from '@skydock/scripts'
import { catchUp } from '../../../../packages/skydock-scripts/src/catchUp'
import { bringBackFromBin } from '../../../../packages/skydock-scripts/src/bin'
import { refuse } from './change'
import type { Intent } from './change'

/* Files taken back out of the bin (RULES, Putting files in the bin): moved into the originals under
   the day each was shot, and scanned, which puts them in Fresh files as a scan puts any new file.
   A file whose footage is on the board already stays in the bin and is named. */
const fromBinIntent: Intent = async ({ data, manifest, outputDir }) => {
  const paths = data.paths ?? []
  if (paths.length === 0) refuse(t`Pick the files to bring back.`)
  const { back, kept } = await bringBackFromBin({ paths, manifest, outputDir })
  if (back.length > 0) {
    await scanMedia({ outputDir })
    void catchUp(outputDir)
  }
  return { fromBin: { back: back.length, kept } }
}

export { fromBinIntent }
