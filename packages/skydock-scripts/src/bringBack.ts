import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import * as path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeWebStream } from 'node:stream/web'
import { NO_EDITS } from './boardChange'
import { counted } from './lib/counted'
import { pathExists } from './lib/fs'
import { dsmRequestUrl, normalizeNasPath } from './nas'
import type { NasSession } from './nas'
import type { Manifest } from './types'
import { sizeOf } from './utils'

const fetchNasFile = async (
  { hostname, sessionId }: NasSession,
  filePath: string,
  localPath: string,
  onBytes?: (landed: number, total: number) => void
) => {
  const url = dsmRequestUrl(hostname, {
    api: 'SYNO.FileStation.Download',
    version: '2',
    method: 'download',
    path: JSON.stringify([normalizeNasPath(filePath)]),
    mode: 'download',
    _sid: sessionId
  })
  const res = await fetch(url.toString())
  if (!res.ok || !res.body) throw new Error(`The storage answered ${res.status} for ${filePath}.`)
  const partial = `${localPath}.part`
  await mkdir(path.dirname(localPath), { recursive: true })
  const total = Number(res.headers.get('content-length') ?? 0)
  const bytes = counted((landed) => onBytes?.(landed, total))
  try {
    await pipeline(
      Readable.fromWeb(res.body as NodeWebStream<Uint8Array>),
      bytes.through,
      createWriteStream(partial)
    )
    await rename(partial, localPath)
  } catch (e) {
    await rm(partial, { force: true })
    throw e
  }
  return { id: bytes.id(), size: await sizeOf(localPath) }
}

const restored = (
  board: Manifest,
  fileId: string,
  found: { id: string; size: number },
  reviving = true
) => {
  const file = board.files.find((f) => f.id === fileId)
  if (!file) return board
  const original = found.id === file.id
  Object.assign(
    file,
    found,
    { freed: undefined },
    original ? {} : { ...NO_EDITS, processed: undefined }
  )
  if (reviving)
    for (const group of board.groups) if (group.files.includes(file)) group.freed = undefined
  return board
}

const bringBack = async ({
  manifest,
  session,
  fileId,
  onStart,
  onBytes
}: {
  manifest: Manifest
  session: NasSession
  fileId: string
  onStart?: (name: string, size: number) => void
  onBytes?: (landed: number, total: number) => void
}) => {
  const entry = manifest.files.find((f) => f.id === fileId)
  if (!entry) throw new Error('That file is no longer on the board.')
  const sent = entry.uploaded
  if (!sent) throw new Error(`${entry.filename} was never uploaded, so there is nothing to fetch.`)
  if (await pathExists(entry.path)) throw new Error(`${entry.filename} is already on this machine.`)

  onStart?.(entry.filename, sent.size)
  const found = await fetchNasFile(session, sent.remotePath, entry.path, onBytes)
  restored(manifest, fileId, found)
  return { filename: entry.filename, original: found.id === fileId, found }
}

export { bringBack, restored }
