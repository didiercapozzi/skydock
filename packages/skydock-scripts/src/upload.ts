import { pathExists, walkFiles } from './lib/fs'
import * as path from 'node:path'
import { getDestinationDir, getGroupProcessedDir, isFlatGroup } from './process'
import { goneFromStorage, goneSent, uploadedFiles } from './gone'
import { parentOf } from './paths'
import { remoteMatches } from './fileStatus'
import type { RemoteListing } from './fileStatus'
import { originsDirOf, placeFolders, readOriginIndex, recordOrigins } from './originIndex'
import { originsOf } from './originEntry'
import type { OriginIndex } from './originEntry'
import { publishJumps } from './publish'
import type { Hears } from './publish'
import { listNasFiles } from './nas'
import { isNamedMontage } from './montageArtifacts'
import type { NasSession } from './nas'
import { nowSeconds } from './lib/clock'
import { messageOf } from './lib/words'
import type { RunningJob } from './live'
import { mapWithLimit } from './utils'
import type { Manifest, ManifestGroup } from './types'
import { resolveDestinationPath } from './workspace'

type UploadScope = { groupIds?: string[]; destination?: string }

type UploadTarget = {
  key: string
  label: string
  localDir: string
  remoteDir: string | null
  destination: string | null
  groupIds: string[]
  files?: string[]
  share?: boolean
}

const LIST_CONCURRENCY = 4

const listRemoteFiles = async (manifest: Manifest, session: NasSession) => {
  const wanted = [
    ...new Set([
      ...manifest.files.flatMap((f) => (f.uploaded ? [parentOf(f.uploaded.remotePath)] : [])),
      ...manifest.groups.flatMap((g) =>
        uploadedFiles(g.uploaded).map((f) => parentOf(f.remotePath))
      ),
      ...manifest.groups.flatMap((g) => g.uploaded?.sent?.flatMap((item) => item.to) ?? []),
      ...placeFolders(manifest)
    ])
  ]
  const sizes: Record<string, number | null> = {}
  const dirs: string[] = []
  await mapWithLimit(wanted, LIST_CONCURRENCY, async (dir) => {
    try {
      const entries = await listNasFiles(session.hostname, session.sessionId, dir)
      dirs.push(dir)
      for (const entry of entries) sizes[`${dir}/${entry.name}`] = entry.size
    } catch {}
  })
  return { dirs, sizes, at: nowSeconds() }
}

const groupsInScope = ({ groups }: Manifest, { groupIds = [], destination }: UploadScope) =>
  groups.filter((g) => (destination ? g.destination === destination : groupIds.includes(g.id)))

const destBaseOf = (destination: string | undefined, manifest: Manifest) =>
  resolveDestinationPath(destination, manifest.destinations ?? [])

const montagesRemoteDir = (manifest: Manifest, session: NasSession) => {
  const folders = placeFolders(manifest)
  return session.listsDir ?? (folders.length > 0 ? originsDirOf(folders) : null)
}

const earlierMontagesDirs = (manifest: Manifest) => {
  const folders = placeFolders(manifest)
  return folders.length > 0 ? [originsDirOf(folders)] : []
}

const targetForGroup = (
  group: ManifestGroup,
  outputDir: string,
  manifest: Manifest
): UploadTarget => {
  const { dir } = getGroupProcessedDir(outputDir, group)
  const destination = group.destination ?? null
  const flat = isFlatGroup(group)
  const base = destination ? destBaseOf(destination, manifest) : null
  return {
    key: `group:${group.id}`,
    label: group.label,
    localDir: dir,
    remoteDir: base === null ? null : flat ? base : `${base}/${path.basename(dir)}`,
    destination,
    groupIds: [group.id],
    share: false
  }
}

const dedupeTargets = (targets: UploadTarget[]) => {
  const byRemote = new Map<string, UploadTarget>()
  const unresolved: UploadTarget[] = []
  for (const target of targets) {
    if (target.remoteDir === null) {
      unresolved.push(target)
      continue
    }
    const existing = byRemote.get(target.remoteDir)
    if (existing) {
      existing.groupIds = [...new Set([...existing.groupIds, ...target.groupIds])]
      continue
    }
    byRemote.set(target.remoteDir, { ...target })
  }
  return [...byRemote.values(), ...unresolved]
}

const resolveUploadTargets = async ({
  outputDir,
  manifest,
  scope,
  remote
}: {
  outputDir: string
  manifest: Manifest
  scope: UploadScope
  remote?: RemoteListing | null
}) => {
  const groups = groupsInScope(manifest, scope).filter((g) => !isNamedMontage(g) && !g.freed)
  const targets = groups.map((g) => targetForGroup(g, outputDir, manifest))
  if (scope.destination) {
    const hasLone = manifest.files.some((f) => f.destination === scope.destination && !f.freed)
    if (hasLone) {
      const base = destBaseOf(scope.destination, manifest)
      targets.push({
        key: `dest:${scope.destination}`,
        label: scope.destination,
        localDir: getDestinationDir(outputDir, scope.destination),
        remoteDir: base,
        destination: scope.destination,
        groupIds: [],
        share: false
      })
    }
  }
  const sent = new Set(
    manifest.files.flatMap((file) =>
      file.uploaded &&
      file.processed &&
      file.uploaded.localPath === file.processed.path &&
      file.uploaded.size === file.processed.size &&
      remoteMatches(file, remote)
        ? [file.processed.path]
        : []
    )
  )
  const pending = await Promise.all(
    targets.map(async (target) => {
      if (!target.destination || target.files || !(await pathExists(target.localDir))) return target
      const left = (await walkFiles(target.localDir)).filter((file) => !sent.has(file))
      return { ...target, files: left }
    })
  )
  return dedupeTargets(
    pending.filter((target) => target.files === undefined || target.files.length > 0)
  )
}

const PLACE_OF = {
  waiting: 'later',
  sending: 'now',
  sent: 'done',
  there: 'skipped',
  taken: 'failed'
} as const

const saidOn = (sending: RunningJob): Hears => {
  const rowOf = (
    { name, size, to }: { name: string; size: number; to: string },
    phase: keyof typeof PLACE_OF
  ) => ({ key: `${to}/${name}`, name, size, to, at: PLACE_OF[phase], phase })
  return {
    onCheck: ({ checked, total, filename }) => {
      sending.counted(checked, total)
      sending.phase('checking', filename)
    },
    onPlan: ({ send, there, taken }) => {
      sending.rows([
        ...send.map((file) => rowOf(file, 'waiting')),
        ...taken.map((file) => ({ ...rowOf(file, 'taken'), note: 'taken' })),
        ...there.map((file) => rowOf(file, 'there'))
      ])
      sending.phase('uploading')
    },
    onProgress: ({ filename: name, bytesUploaded, totalBytes: size, to }) =>
      sending.row({
        ...rowOf({ name, size, to }, 'sending'),
        part: size > 0 ? bytesUploaded / size : 0
      }),
    onLanded: (file, how) => sending.row({ ...rowOf(file, how), part: undefined })
  }
}

const uploadTargets = async ({
  session,
  targets,
  manifest,
  sending
}: {
  session: NasSession
  targets: UploadTarget[]
  manifest: Manifest
  sending?: RunningJob
}) => {
  if (targets.length === 0) throw new Error('Nothing to upload yet — process it first.')
  const jumps = await Promise.all(
    targets.map(async ({ remoteDir, ...target }) => {
      if (remoteDir === null)
        throw new Error(
          target.destination
            ? `Choose a NAS folder for ${target.destination}, or set a default upload folder.`
            : 'Choose an upload folder first.'
        )
      if (!(await pathExists(target.localDir)))
        throw new Error(`Processed files not found for ${target.label}. Process it again.`)
      return { ...target, remoteDir }
    })
  )
  const folders = placeFolders(manifest)
  const origins = originsOf(manifest)
  const index = await readOriginIndex(session, folders).catch((): OriginIndex => ({
    version: 1,
    files: {}
  }))
  sending?.rows([])
  sending?.phase('checking')
  const { published, storage } = await publishJumps(
    {
      host: session.hostname,
      user: session.username,
      password: '',
      jumps,
      origins: { index, of: (localPath) => origins.get(localPath) }
    },
    sending && saidOn(sending)
  )
  const files = published.flatMap((one) => one.files)
  const ours = new Set(files.map(({ remotePath }) => remotePath))
  const at = nowSeconds()
  const originsProblem = await recordOrigins(
    session,
    folders,
    [
      ...storage.seen
        .filter(({ remotePath }) => !ours.has(remotePath))
        .map((file) => ({ ...file, at })),
      ...files.map(({ localPath, ...file }) => ({ ...file, ...origins.get(localPath) }))
    ],
    storage
  ).then(
    () => undefined,
    (e: unknown) => `the storage’s list of what it holds was not updated: ${messageOf(e)}`
  )
  return {
    shareUrls: published.flatMap(({ shareUrl }) => shareUrl ?? []),
    uploaded: published.reduce((sum, one) => sum + one.uploaded, 0),
    skipped: published.reduce((sum, one) => sum + one.skipped, 0),
    files,
    ...(originsProblem ? { originsProblem } : {})
  }
}

const uploadScope = async ({
  outputDir,
  manifest,
  session,
  scope,
  sending
}: {
  outputDir: string
  manifest: Manifest
  session: NasSession
  scope: UploadScope
  sending?: RunningJob
}) => {
  const remote = await listRemoteFiles(manifest, session)
  const targets = await resolveUploadTargets({ outputDir, manifest, scope, remote })
  return uploadTargets({ session, targets, manifest, sending })
}

export {
  destBaseOf,
  LIST_CONCURRENCY,
  goneSent,
  uploadedFiles,
  goneFromStorage,
  groupsInScope,
  listRemoteFiles,
  resolveUploadTargets,
  earlierMontagesDirs,
  montagesRemoteDir,
  targetForGroup,
  uploadScope,
  uploadTargets
}
export type { UploadTarget }
