import { t } from '@lingui/core/macro'
import { changeBoard, folderOfUpload } from '@skydock/scripts'
import { setShareLink } from '../../../../packages/skydock-scripts/src/nas'
import { withinStorage } from '../../../../packages/skydock-scripts/src/storageFolder'
import { connectFirst, refuse } from './change'
import type { Intent } from './change'
import { changeListed } from './storage'

/* A montage's folder on the storage, handed out by a link — made, or taken away — and the storage's
   list told which, so that any machine of the club sees it. A link taken away takes nothing off the
   storage: the folder stays exactly where it was (RULES, Principles). A link the storage already has
   is handed back rather than a second one made. */
const montageLink: Intent = async ({ data, manifest, manifestPath }) => {
  const session = await connectFirst(t`the list of montages is kept there`)
  if (!data.link) refuse(t`Say which folder the link is for.`)
  const { folder, make } = data.link
  if (!withinStorage(manifest, session, `${folder}/x`))
    refuse(t`That folder is not one SkyDock delivers into.`)
  const shareUrl = await setShareLink(session, folder, make)
  const { board } = await changeBoard(manifestPath, ({ groups }) => {
    for (const { uploaded } of groups)
      if (uploaded && folderOfUpload(uploaded) === folder) uploaded.shareUrl = shareUrl
  })
  const listing = await changeListed(session, board, folder, (entry) => {
    entry.shareUrl = shareUrl
  })
  return listing ?? refuse(t`This montage is not on the storage’s list — upload it first.`)
}

export { montageLink }
