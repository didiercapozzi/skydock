import { t } from '@lingui/core/macro'
import { changeBoard } from '@skydock/scripts'
import type { Manifest } from '@skydock/scripts'
import { normalizeNasPath, setShareLink } from '../../../../packages/skydock-scripts/src/nas'
import { withinStorage } from '../../../../packages/skydock-scripts/src/storageFolder'
import { connectFirst, refuse } from './change'
import type { Intent } from './change'

const placeAt = ({ destinations = [] }: Manifest, folder: string) =>
  destinations.find((d) => d.path && normalizeNasPath(d.path) === normalizeNasPath(folder))

/* A destination's folder on the storage handed out by a link — made, or taken away — by hand: uploading
   into a destination gives it none. Taking one away leaves the folder and its files where they were
   (RULES, Principles). A link the storage already has is handed back rather than a second one made. */
const destinationLink: Intent = async ({ data, manifest, manifestPath }) => {
  const session = await connectFirst()
  if (!data.link) refuse(t`Say which folder the link is for.`)
  const { folder, make } = data.link
  if (!placeAt(manifest, folder)) refuse(t`That destination is no longer on the board.`)
  if (!withinStorage(manifest, session, `${folder}/x`))
    refuse(t`That folder is not one SkyDock delivers into.`)
  const shareUrl = await setShareLink(session, folder, make)
  await changeBoard(manifestPath, (saved) => {
    const place = placeAt(saved, folder)
    if (place) place.shareUrl = shareUrl
  })
}

export { destinationLink }
