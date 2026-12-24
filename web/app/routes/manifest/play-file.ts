import { t } from '@lingui/core/macro'
import { pathExists } from '../../../../packages/skydock-scripts/src/lib/fs'
import { openInPlayer } from '../../../../packages/skydock-scripts/src/player'
import { refuse, theFile } from './change'
import type { Intent } from './change'

/* A clip handed to the machine's own video player, which plays it at its full size with the
   graphics card decoding — where the browser, full screen, can only play what it has a decoder for
   (RULES, Cropping and turning).

   The file itself, never the small copy: the small copy is what the board plays, and the whole
   point of this is the picture as it was shot. A file freed from here is on the storage and not
   anywhere this machine can open, and says so rather than opening nothing. */
const playFile: Intent = async (asked) => {
  const { filename, path } = theFile(asked, t`Open one clip at a time.`)
  if (!(await pathExists(path)))
    refuse(
      t`${filename} is not on this machine any more — it is on the storage, and plays from the storage's own list.`
    )
  const { opened, reason } = await openInPlayer(path)
  if (!opened) refuse(reason ?? t`Could not open the player.`)
  return { played: { filename } }
}

export { playFile }
