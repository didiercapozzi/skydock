import { t } from '@lingui/core/macro'
import { busyWith, ensureNasSession, isMontage, passengerOf } from '@skydock/scripts'
import type { BoardAnswer, Busy, BusyScope, Manifest } from '@skydock/scripts'
import { refuse } from '../../../../packages/ui/forms/server'
import { whyFrozen } from '../../helpers/closed'
import type { ActionData } from './args'

type Asked = { data: ActionData; manifest: Manifest; manifestPath: string; outputDir: string }

type Said = Partial<BoardAnswer>

type Intent = (asked: Asked) => Said | void | Promise<Said | void>

const refuseFrozen = ({ groups }: Manifest, ids: Iterable<string | undefined>) => {
  const asked = new Set(ids)
  if (groups.some((g) => g.freed && (asked.has(g.id) || g.files.some((f) => asked.has(f.id)))))
    refuse(whyFrozen())
}

const refuseFreedName = ({ groups }: Manifest, who: string) => {
  if (groups.some((g) => g.freed && isMontage(g) && passengerOf(g) === who))
    refuse(
      t`${who}’s montage was freed from this machine — give this one another name, such as “${who} 2”.`
    )
}

const refuseWhile = (busy: Busy | null) => {
  if (busy === 'processing') refuse(t`It is being processed — wait for it to finish.`)
  if (busy === 'uploading') refuse(t`It is being uploaded — wait for the upload to finish.`)
  if (busy === 'rendering')
    refuse(t`Its film is being rendered — wait for the render to finish, or cancel it.`)
}

const refuseBusy = (scope: BusyScope) => refuseWhile(busyWith(scope))

const scopeOf = ({ groupId, groupIds, destination }: ActionData) => {
  const asked = groupIds ?? (groupId ? [groupId] : [])
  return { groupIds: asked.length > 0 ? asked : undefined, destination }
}

const theJump = ({ groups }: Manifest, id: string | undefined) =>
  groups.find((group) => group.id === id) ?? refuse(t`That jump is no longer on the board.`)

const theMontage = ({ groups }: Manifest, id: string | undefined) =>
  groups.filter(isMontage).find((group) => group.id === id) ??
  refuse(t`That montage is no longer on the board.`)

const theFile = ({ data, manifest }: Asked, one: string) => {
  const [id, ...others] = data.fileIds ?? []
  if (!id || others.length > 0) refuse(one)
  return manifest.files.find((f) => f.id === id) ?? refuse(t`That file is no longer on the board.`)
}

/* what is said when the storage is needed and not connected, and why it is needed where that helps */
const connectFirst = async (because?: string) =>
  (await ensureNasSession()) ??
  refuse(because ? t`Connect the storage first — ${because}.` : t`Connect the storage first.`)

export {
  connectFirst,
  refuse,
  refuseBusy,
  refuseFreedName,
  refuseFrozen,
  refuseWhile,
  scopeOf,
  theFile,
  theJump,
  theMontage
}
export type { Asked, Intent }
