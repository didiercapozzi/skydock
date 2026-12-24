import {
  busySaid,
  busyWith,
  ensureNasSession,
  FREED_LOCKED,
  isMontage,
  passengerOf
} from '@skydock/scripts'
import type { BoardAnswer, BusyScope, Manifest } from '@skydock/scripts'
import { refuse } from '../../../../packages/ui/forms/server'
import type { ActionData } from './args'

type Asked = { data: ActionData; manifest: Manifest; manifestPath: string; outputDir: string }

type Said = Partial<BoardAnswer>

type Intent = (asked: Asked) => Said | void | Promise<Said | void>

const refuseFrozen = ({ groups }: Manifest, ids: Iterable<string | undefined>) => {
  const asked = new Set(ids)
  if (groups.some((g) => g.freed && (asked.has(g.id) || g.files.some((f) => asked.has(f.id)))))
    refuse(FREED_LOCKED)
}

const refuseFreedName = ({ groups }: Manifest, who: string) => {
  if (groups.some((g) => g.freed && isMontage(g) && passengerOf(g) === who))
    refuse(
      `${who}’s montage was freed from this machine — give this one another name, such as “${who} 2”.`
    )
}

const refuseBusy = (scope: BusyScope) => {
  const busy = busyWith(scope)
  if (busy) refuse(busySaid(busy))
}

const scopeOf = ({ groupId, groupIds, destination }: ActionData) => {
  const asked = groupIds ?? (groupId ? [groupId] : [])
  return { groupIds: asked.length > 0 ? asked : undefined, destination }
}

const theFile = ({ data, manifest }: Asked, one: string) => {
  const [id, ...others] = data.fileIds ?? []
  if (!id || others.length > 0) refuse(one)
  return manifest.files.find((f) => f.id === id) ?? refuse('That file is no longer on the board.')
}

/* what is said when the storage is needed and not connected, and why it is needed where that helps */
const connectFirst = async (because?: string) =>
  (await ensureNasSession()) ??
  refuse(`Connect the storage first${because ? ` — ${because}` : ''}.`)

export { connectFirst, refuse, refuseBusy, refuseFreedName, refuseFrozen, scopeOf, theFile }
export type { Asked, Intent }
