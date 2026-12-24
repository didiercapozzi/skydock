import { folderOfUpload, isVideoFile, lostOf, ORIGINAL_MISSING } from '@skydock/scripts/client'
import type { BoardAnswer, LiveEvent } from '@skydock/scripts'
import type { StorageLook } from '../../../packages/skydock-scripts/src/storageLook'
import type { ActionData } from '../routes/manifest/args'
import type { ManifestFile, ManifestGroup } from '../components/types'

type Board = Required<
  Pick<BoardAnswer, 'groups' | 'looseFiles' | 'destinations' | 'outputs' | 'proxies' | 'montages'>
> &
  Partial<Omit<StorageLook, 'changed'>> & {
    at?: number
    hasManifest: boolean
    unmeasured: string[]
  }

type Told = Pick<Board, 'groups'> & Partial<Board> & Pick<BoardAnswer, 'scan'>

type Edits = Pick<ActionData, 'groups' | 'fileUpdates' | 'destinations'>

const NOTHING: Board = {
  groups: [],
  looseFiles: [],
  destinations: [],
  outputs: {},
  proxies: {},
  montages: {},
  hasManifest: false,
  unmeasured: []
}

const sameId =
  ({ id }: { id: string }) =>
  (one: { id: string }) =>
    one.id === id

const newest = (was: Board['remote'], now: Board['remote']) =>
  was && now && was.at > now.at ? was : (now ?? was)

const withAnswer = (board: Board, answer: Told): Board => {
  const {
    at,
    groups,
    looseFiles = board.looseFiles,
    destinations = board.destinations,
    outputs = board.outputs,
    proxies = board.proxies,
    montages = board.montages,
    nas = board.nas,
    storage = board.storage,
    hasManifest = board.hasManifest || answer.scan !== undefined
  } = answer
  const told = { ...board, nas, storage, remote: newest(board.remote, answer.remote) }
  return at !== undefined && board.at !== undefined && at < board.at
    ? told
    : {
        ...told,
        at,
        groups,
        looseFiles,
        destinations,
        outputs,
        proxies,
        montages,
        hasManifest
      }
}

const withFiles = (board: Board, change: (file: ManifestFile) => ManifestFile): Board => ({
  ...board,
  groups: board.groups.map((group) => ({ ...group, files: group.files.map(change) })),
  looseFiles: board.looseFiles.map(change)
})

const withEdits = (
  board: Board,
  { groups = [], fileUpdates = [], destinations = board.destinations }: Edits
): Board => {
  const edited = withFiles(board, (file) => fileUpdates.find(sameId(file)) ?? file)
  return {
    ...edited,
    destinations,
    groups: edited.groups.map((group) => ({
      ...group,
      ...groups.find(sameId(group)),
      files: group.files
    }))
  }
}

const withEvent = (board: Board, event: LiveEvent): Board => {
  if (event.kind === 'montage')
    return { ...board, montages: { ...board.montages, [event.groupId]: event.fact } }
  if (event.kind !== 'file-done') return board
  const { fileId, moments, ok, proxy, work } = event
  if (proxy) return { ...board, proxies: { ...board.proxies, [proxy.path]: proxy.fact } }
  if (moments !== undefined)
    return withFiles(board, (file) => (file.id === fileId ? { ...file, moments } : file))
  return work === 'moments' && !ok ? { ...board, unmeasured: [...board.unmeasured, fileId] } : board
}

const withoutDeadLinks = ({ groups, storage }: Board) =>
  groups.map((group): ManifestGroup => {
    const { uploaded } = group
    const folder = uploaded && folderOfUpload(uploaded)
    return folder && lostOf(storage?.lost, folder) === 'link'
      ? { ...group, uploaded: { ...uploaded, shareUrl: undefined } }
      : group
  })

const filesOf = ({ groups, looseFiles }: Pick<Board, 'groups' | 'looseFiles'>) => [
  ...groups.flatMap(({ files }) => files),
  ...looseFiles
]

const lastSent = ({ groups, looseFiles }: Board) =>
  [...groups, ...filesOf({ groups, looseFiles })].reduce(
    (latest, { uploaded }) => Math.max(latest, uploaded?.at ?? 0),
    0
  )

const proxyProgress = ({ proxies }: Board) => {
  const facts = Object.values(proxies)
  return {
    ready: facts.filter(({ state }) => state !== 'none').length,
    waiting: facts.filter(({ state, reason }) => state === 'none' && !reason).length,
    total: facts.length
  }
}

const jumpProgress = (board: Board) => {
  const clips = filesOf(board).filter(
    ({ path, freed }) =>
      isVideoFile(path) && !freed && board.proxies[path]?.reason !== ORIGINAL_MISSING
  )
  const read = clips.filter(
    ({ id, moments }) => moments !== undefined || board.unmeasured.includes(id)
  )
  return { read: read.length, total: clips.length }
}

export {
  filesOf,
  jumpProgress,
  lastSent,
  NOTHING,
  proxyProgress,
  withAnswer,
  withEdits,
  withEvent,
  withoutDeadLinks
}
export type { Board, Edits, Told }
