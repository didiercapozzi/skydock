import { changeBoard, ensureNasSession, folderOfUpload, nowSeconds } from '@skydock/scripts'
import { refuse } from './change'
import type { Intent } from './change'
import { changeListed } from './storage'

/* The passenger was emailed — or, taken back, was not. It is kept on the board, so it stands whatever
   the storage does, and on the storage's list too where the montage has a row, so that any machine of
   the club can see it. */
const markEmailed: Intent = async ({ data, manifestPath }) => {
  if (!data.emailed) refuse('Say which montage was emailed.')
  const { folder, to, sent } = data.emailed
  const emailed = sent ? { at: nowSeconds(), ...(to ? { to } : {}) } : undefined
  const { board, answer: held } = await changeBoard(manifestPath, ({ groups }) => {
    const group = groups.find((g) => g.uploaded && folderOfUpload(g.uploaded) === folder)
    if (group) group.emailed = emailed
    return group !== undefined
  })
  const session = await ensureNasSession()
  if (!session && !held) refuse('This montage is not on the board.')
  const listing = session
    ? await changeListed(session, board, folder, (entry) => {
        entry.emailed = emailed
      })
    : {}
  if (!listing && !held) refuse('This montage is not on the board or on the storage’s list.')
  return { board, ...listing }
}

export { markEmailed }
