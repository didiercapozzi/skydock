import { t } from '@lingui/core/macro'
import { changeBoard, MOMENTS } from '@skydock/scripts'
import { buildMissingMoments } from '../../../../packages/skydock-scripts/src/momentPass'
import { refuse, theFile } from './change'
import type { Intent } from './change'

/* One of a jump's moments, moved by hand. What the camera measured is a starting point: the exit
   decides where the music begins, and a second either way is the difference between a cut that
   lands and one that does not (RULES, Where the jump is in a clip).

   It belongs to the file rather than to the jump that holds it: the door was left at one instant,
   whatever anybody later does with the footage. Unlike a trim, it is not undone by processing again
   and does not make a copy stale — nothing is cut differently for it until somebody says so. */
const setMomentIntent: Intent = (asked) => {
  const { moment } = asked.data
  if (!moment) refuse(t`Say which moment it is.`)
  const file = theFile(asked, t`Move one mark at a time.`)

  const held = file.moments ?? { exit: 0 }
  const moved = { ...held, [moment.which]: moment.seconds }
  const inOrder = MOMENTS.flatMap((which) => moved[which] ?? [])
  if (inOrder.some((at, index) => index > 0 && at <= inOrder[index - 1]))
    refuse(t`A jump goes door, opening, canopy, ground — the marks have to say the same.`)

  file.foundMoments = file.foundMoments ?? file.moments ?? undefined
  file.moments = moved
}

/* The marks put back where the camera measured them, whatever was moved by hand since. Only a file
   that was moved has anything to go back to. */
const resetMomentsIntent: Intent = (asked) => {
  const file = theFile(asked, t`Put back one clip at a time.`)
  if (!file.foundMoments) refuse(t`Its marks are where the camera put them.`)
  file.moments = file.foundMoments
  delete file.foundMoments
}

/* For development only: a clip forgets where its jump is, marks moved by hand and all, and the pass
   that finds it runs again at once, with its progress shown as ever — for trying the finding out on
   real footage. Refused anywhere else, since it throws away what somebody may have corrected. */
const redoMomentsIntent: Intent = async (asked) => {
  if (!import.meta.env.DEV) refuse(t`This is only for development.`)
  await changeBoard(asked.manifestPath, (manifest) => {
    const file = theFile({ ...asked, manifest }, t`Redo one clip at a time.`)
    delete file.moments
    delete file.foundMoments
  })
  void buildMissingMoments(asked.outputDir).catch((e: unknown) => {
    console.error('[Moments] pass failed:', e)
  })
}

export { redoMomentsIntent, resetMomentsIntent, setMomentIntent }
