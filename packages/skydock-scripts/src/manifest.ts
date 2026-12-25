import { copyFile, mkdir, readFile } from 'node:fs/promises'
import * as path from 'node:path'
import { z } from 'zod'
import { editsOf } from './boardChange'
import { pathExists, statOrNull, writeJsonIfChanged } from './lib/fs'
import { jsonText } from './lib/json'
import { inTurns } from './lib/turns'
import { messageOf } from './lib/words'
import { groupsFileSchema, manifestFileSchema, manifestSchema } from './types'
import type { GroupsFile, Manifest, ManifestFile } from './types'
import { mapWithLimit } from './utils'

const MANIFEST_VERSION = 3

const getGroupsPath = (manifestPath: string) => path.join(path.dirname(manifestPath), 'groups.json')

const storedFileSchema = manifestFileSchema
  .extend({ id: z.string().optional(), proxy: z.string().optional() })
  .omit({ filename: true })
  .transform(({ proxy, ...file }) => ({
    ...file,
    id: file.id ?? file.path,
    filename: path.basename(file.path),
    ...(proxy === file.path ? { small: true as const } : {})
  }))

const storedManifestSchema = jsonText.pipe(
  manifestSchema.omit({ groups: true }).extend({
    version: manifestSchema.shape.version.default(1),
    files: z.array(storedFileSchema).default([])
  })
)

const storedGroupsSchema = jsonText.pipe(
  z.object({
    groups: z.array(
      groupsFileSchema.shape.groups.element
        .extend({
          label: z.string().optional(),
          publish: z.object({ shareUrl: z.string() }).optional()
        })
        .transform(({ label, publish, uploaded, ...group }) => ({
          ...group,
          label: label ?? group.id,
          ...(uploaded ? { uploaded: { ...publish, ...uploaded } } : {})
        }))
    )
  })
)

const readTextOrNull = (file: string) => readFile(file, 'utf-8').catch(() => null)

const readGroups = async (groupsPath: string) => {
  const text = await readTextOrNull(groupsPath)
  if (text === null) return []
  const parsed = storedGroupsSchema.safeParse(text)
  if (parsed.success) return parsed.data.groups
  throw new Error(
    `${groupsPath} cannot be read as a jumps file, so it will not be read as having none:\n${z.prettifyError(parsed.error)}`
  )
}

const withFiles = (groups: GroupsFile['groups'], files: ManifestFile[], version: number) => {
  const byId = new Map(files.map((file) => [file.id, file]))
  return groups.map((group) => ({
    ...group,
    files: group.files.flatMap(({ id, ...edits }) => {
      const file = byId.get(id)
      if (file && version < 3) Object.assign(file, editsOf(edits))
      return file ?? []
    })
  }))
}

const FOLDERS = /^(.*?)[\\/](original_files|processed|proxies|\.send|\.trash)[\\/](.+)$/
const PATH_KEYS = new Set(['path', 'localPath'])

const rebaseOnto = async (value: unknown, root: string, seen = new Set<unknown>()) => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return
  seen.add(value)
  const holder = value as Record<string, unknown>
  for (const [key, inside] of Object.entries(holder)) {
    if (typeof inside === 'string' && PATH_KEYS.has(key) && !inside.startsWith(root + path.sep)) {
      const found = FOLDERS.exec(inside)
      if (!found || (await pathExists(inside))) continue
      const here = path.join(root, found[2]!, found[3]!)
      if (await pathExists(here)) holder[key] = here
    } else await rebaseOnto(inside, root, seen)
  }
}

const RECORD_UNREADABLE =
  'The board’s record could not be read — nothing was changed. Mend or put back manifest.json in the work folder.'

const readRecordAsync = async (manifestPath: string) => {
  const text = await readTextOrNull(manifestPath)
  if (text === null) return { manifest: null, unreadable: await pathExists(manifestPath) }
  const groups = await readGroups(getGroupsPath(manifestPath))
  const stored = storedManifestSchema.safeParse(text)
  if (!stored.success) return { manifest: null, unreadable: true }
  const { files, version } = stored.data
  const manifest: Manifest = { ...stored.data, groups: withFiles(groups, files, version) }
  await rebaseOnto(manifest, path.dirname(manifestPath))
  return { manifest, unreadable: false }
}

const loadManifestAsync = async (manifestPath: string) =>
  (await readRecordAsync(manifestPath)).manifest

const stampOfFile = async (target: string) => {
  const stat = await statOrNull(target)
  return stat ? `${stat.size}:${stat.mtimeMs}` : 'none'
}

const pairStamp = async (manifestPath: string) =>
  `${await stampOfFile(manifestPath)}|${await stampOfFile(getGroupsPath(manifestPath))}`

declare global {
  var skydockManifestWritten: Map<string, string> | undefined
  var skydockManifestTurns: Map<string, ReturnType<typeof inTurns>> | undefined
  var skydockBoardChanges: Map<string, Waiting> | undefined
}

const writtenHere = () => (globalThis.skydockManifestWritten ??= new Map())

const writeManifest = async (manifestPath: string, manifest: Manifest) => {
  const { groups, files, ...rest } = manifestSchema.parse(manifest)
  await mkdir(path.dirname(manifestPath), { recursive: true })
  await writeJsonIfChanged(getGroupsPath(manifestPath), {
    groups: groups.map(({ label, ...group }) => ({
      ...group,
      ...(label === group.id ? {} : { label }),
      files: group.files.map(({ id }) => ({ id }))
    }))
  })
  await writeJsonIfChanged(manifestPath, {
    ...rest,
    version: MANIFEST_VERSION,
    files: files.map(({ filename: _filename, ...file }) => file)
  })
  writtenHere().set(manifestPath, await pairStamp(manifestPath))
}

const turns = () =>
  (globalThis.skydockManifestTurns ??= new Map<string, ReturnType<typeof inTurns>>())

const inTurn = <T>(manifestPath: string, work: () => Promise<T>) => {
  const turn = turns().get(manifestPath) ?? inTurns()
  turns().set(manifestPath, turn)
  return turn(work)
}

const saveManifest = (manifestPath: string, manifest: Manifest) =>
  inTurn(manifestPath, () => writeManifest(manifestPath, manifest))

const readBoard = async (manifestPath: string, begin?: () => Manifest) => {
  const { manifest, unreadable } = await readRecordAsync(manifestPath)
  const board = manifest ?? (unreadable ? undefined : begin?.())
  if (!board)
    throw new Error(unreadable ? RECORD_UNREADABLE : 'No manifest found. Run a scan first.')
  return board
}

const keepFormer = (manifestPath: string, version: number) =>
  Promise.all(
    [manifestPath, getGroupsPath(manifestPath)].map((file) =>
      copyFile(file, file.replace(/json$/, `v${version}.json`)).catch(() => {})
    )
  )

type BoardChange<T> = (board: Manifest) => T | Promise<T>

const changeInTurn = <T>(manifestPath: string, change: BoardChange<T>, begin?: () => Manifest) =>
  inTurn(manifestPath, async () => {
    const board = await readBoard(manifestPath, begin)
    const { version } = board
    const answer = await change(board)
    if (version < MANIFEST_VERSION) await keepFormer(manifestPath, version)
    await writeManifest(manifestPath, board)
    return { board, answer }
  })

const changeBoard = async <T>(
  manifestPath: string,
  change: BoardChange<T>,
  begin?: () => Manifest
) => {
  await flushBoardChanges(manifestPath)
  return changeInTurn(manifestPath, change, begin)
}

const openBoard = async (manifestPath: string) => {
  await flushBoardChanges(manifestPath)
  return readBoard(manifestPath)
}

const BATCH_MS = 500

type Waiting = { changes: BoardChange<unknown>[]; timer: NodeJS.Timeout }

const waitingChanges = () => (globalThis.skydockBoardChanges ??= new Map())

const flushBoardChanges = async (manifestPath: string) => {
  const waiting = waitingChanges().get(manifestPath)
  if (!waiting) return inTurn(manifestPath, async () => {})
  waitingChanges().delete(manifestPath)
  clearTimeout(waiting.timer)
  await changeInTurn(manifestPath, async (board) => {
    for (const change of waiting.changes) await change(board)
  }).catch((e: unknown) => {
    console.warn('[Manifest] could not record what was waiting:', messageOf(e))
  })
}

const flushAllBoardChanges = () =>
  Promise.all([...new Set([...waitingChanges().keys(), ...turns().keys()])].map(flushBoardChanges))

const changeBoardSoon = (manifestPath: string, change: BoardChange<unknown>) => {
  const waiting = waitingChanges().get(manifestPath) ?? {
    changes: [],
    timer: setTimeout(() => void flushBoardChanges(manifestPath), BATCH_MS)
  }
  waitingChanges().set(manifestPath, waiting)
  waiting.changes.push(change)
}

const statProcessedOutputs = async (manifest: Manifest) =>
  Object.fromEntries(
    await mapWithLimit(
      manifest.files.flatMap(({ id, processed }) =>
        processed ? [{ id, at: processed.path }] : []
      ),
      16,
      async ({ id, at }) => {
        const stat = await statOrNull(at)
        return [id, { exists: stat !== null, size: stat?.size ?? 0 }] as const
      }
    )
  )

export {
  changeBoard,
  changeBoardSoon,
  flushAllBoardChanges,
  flushBoardChanges,
  getGroupsPath,
  loadManifestAsync,
  MANIFEST_VERSION,
  openBoard,
  pairStamp,
  readRecordAsync,
  saveManifest,
  statProcessedOutputs,
  writtenHere
}
