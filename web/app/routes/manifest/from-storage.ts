import { t } from '@lingui/core/macro'
import { changeBoard, inJob } from '@skydock/scripts'
import { bringBack, restored } from '../../../../packages/skydock-scripts/src/bringBack'
import { catchUp } from '../../../../packages/skydock-scripts/src/catchUp'
import { connectFirst, theFile } from './change'
import type { Intent } from './change'

/* One file fetched back off the storage, for footage this machine no longer holds: freeing deleted
   the original once the storage was proved to have it, and this is the way back (RULES, Freeing
   space). */

const bringBackIntent: Intent = async (asked) => {
  const { manifest, manifestPath, outputDir } = asked
  const { id: key } = theFile(asked, t`Nothing was asked for.`)
  const session = await connectFirst()
  const { found, ...back } = await inJob(
    {
      type: 'bring',
      label: '',
      record: { kind: 'bring', outputDir }
    },
    async (bringing) => {
      const fetched = await bringBack({
        manifest,
        session,
        fileId: key,
        onStart: (name, size) => bringing.rows([{ key, name, size, at: 'now', part: 0 }]),
        onBytes: (landed, total) =>
          bringing.row({ key, at: 'now', part: total > 0 ? Math.min(1, landed / total) : 0 })
      })
      bringing.row({ key, at: 'done', part: 1 })
      return fetched
    }
  )
  await changeBoard(manifestPath, (saved) => {
    restored(saved, key, found)
  })
  void catchUp(outputDir)
  return { broughtBack: back }
}

export { bringBackIntent }
