import * as crypto from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import * as http from 'node:http'
import * as https from 'node:https'
import * as path from 'node:path'
import { json } from 'node:stream/consumers'
import { pipeline } from 'node:stream/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { hashFile, walkFiles } from './lib/fs'
import { alreadyUp, sameSizeUnknown, worthReading } from './originEntry'
import type { OriginIndex } from './originEntry'
import { nowSeconds, stampOf } from './lib/clock'
import { lastSegment, parentOf } from './paths'
import { isStopped, stopSignal } from './tools'
import { stopIfUploadCancelled } from './uploading'
import { mapWithLimit } from './utils'
import {
  dsmFileMd5,
  dsmRequestUrl,
  dsmResponseSchema,
  dsmCopyMove,
  dsmRenameFile,
  ensureShareLink,
  listNasFiles
} from './nas'

type Jump = { localDir: string; remoteDir: string; files?: string[]; share?: boolean }

type UploadProgress = { filename: string; bytesUploaded: number; totalBytes: number }

type CheckProgress = { checked: number; total: number; filename: string }

type PlannedFile = { name: string; size: number; to: string }

type Hears = {
  onCheck?: (progress: CheckProgress) => void
  onPlan?: (plan: { send: PlannedFile[]; there: PlannedFile[]; taken: PlannedFile[] }) => void
  onProgress?: (progress: UploadProgress & { to: string }) => void
  onLanded?: (file: PlannedFile, how: 'sent' | 'there') => void
}

class UploadBlocked extends Error {
  override name = 'UploadBlocked'
}

type Origins = {
  index: OriginIndex
  of: (localPath: string) => { from?: string; cut?: [number, number] } | undefined
}

type UploadVerdict = {
  localPath: string
  remotePath: string
  md5: string
  size: number
  at: number
}

const MD5_CONCURRENCY = 4

const TRIES = 3

const TRY_AGAIN_AFTER_MS = 2000

const UNTIL_ANSWERED = 0.95

const tryAgain = async <T>(attempt: () => Promise<T>) => {
  for (let left = TRIES - 1; ; left--)
    try {
      return await attempt()
    } catch (e) {
      if (left === 0 || isStopped()) throw e
      await wait(TRY_AGAIN_AFTER_MS)
    }
}

const nameThere = (localPath: string) => path.basename(localPath).replace(/"/g, '')

const pathThere = ({ name, to }: PlannedFile) => `${to}/${name}`

const uploadFile = async (
  host: string,
  sid: string,
  remoteDir: string,
  localPath: string,
  onProgress?: (progress: UploadProgress) => void,
  { overwrite = false } = {}
) => {
  stopIfUploadCancelled()
  const filename = nameThere(localPath)
  const { size, mtimeMs } = await stat(localPath)
  const tell = (bytesUploaded: number) =>
    onProgress?.({ filename, bytesUploaded, totalBytes: size })
  const boundary = `----SkyDock${crypto.randomBytes(8).toString('hex')}`
  const field = (name: string, value: string) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`
  const before = Buffer.from(
    field('path', remoteDir) +
      field('create_parents', 'true') +
      field('overwrite', String(overwrite)) +
      field('mtime', String(Math.floor(mtimeMs))) +
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`
  )
  const after = Buffer.from(`\r\n--${boundary}--\r\n`)
  const url = dsmRequestUrl(host, {
    api: 'SYNO.FileStation.Upload',
    method: 'upload',
    version: '2',
    _sid: sid
  })
  const headers = {
    'Content-Type': `multipart/form-data; boundary=${boundary}`,
    'Content-Length': before.length + size + after.length
  }

  const sendOnce = async () => {
    const digest = crypto.createHash('md5')
    const body = async function* () {
      yield before
      let sent = 0
      for await (const chunk of createReadStream(localPath, { highWaterMark: 1024 * 1024 })) {
        digest.update(chunk)
        yield chunk
        sent += chunk.length
        tell(Math.floor(sent * UNTIL_ANSWERED))
      }
      yield after
    }
    const { request } = url.protocol === 'https:' ? https : http
    const asking = request(url, { method: 'POST', headers, signal: stopSignal() })
    const answered = new Promise<http.IncomingMessage>((resolve, reject) => {
      asking.on('response', resolve).on('error', reject)
    })
    const sending = pipeline(body, asking).then(() => answered)
    const said = await json(await Promise.race([answered, sending]))
    const { data } = dsmResponseSchema.safeParse(said)
    if (!data?.success) {
      const code = data?.error ? ` (DSM error ${data.error.code})` : ''
      throw new Error(`Upload failed for ${filename}${code}: ${JSON.stringify(said).slice(0, 200)}`)
    }
    tell(size)
    return digest.digest('hex')
  }

  tell(0)
  return { md5: await tryAgain(sendOnce), size }
}

const BIN = '.skydock-trash'

const binFor = (remotePath: string, at: Date) => {
  const folder = parentOf(remotePath)
  const above = parentOf(folder)
  return `${above === '/' || above === '' ? folder : above}/${BIN}/${stampOf(at)}`
}

const remoteDirOf = (localDir: string, remoteDir: string, file: string) =>
  path.posix.join(remoteDir, ...path.relative(localDir, path.dirname(file)).split(path.sep))

const verdict = (
  localPath: string,
  remotePath: string,
  md5: string,
  size: number
): UploadVerdict => ({ localPath, remotePath, md5, size, at: nowSeconds() })

const planUpload = async ({
  host,
  sid,
  localDir,
  remoteDir,
  onCheck,
  files,
  origins
}: Jump & {
  host: string
  sid: string
  onCheck?: Hears['onCheck']
  origins?: Origins
}) => {
  const going = await mapWithLimit(files ?? (await walkFiles(localDir)), 16, async (local) => ({
    local,
    name: nameThere(local),
    size: (await stat(local)).size,
    to: remoteDirOf(localDir, remoteDir, local)
  }))
  const dirs = [...new Set(going.map(({ to }) => to))]
  const sizes = new Map<string, number | null>()
  for (const dir of dirs)
    for (const { name, size } of await listNasFiles(host, sid, dir))
      sizes.set(`${dir}/${name}`, size)

  const found = new Map<string, { md5: string; from: string }>()
  const sameName = going.filter((file) => sizes.get(pathThere(file)) === file.size)
  let checked = 0
  await mapWithLimit(sameName, MD5_CONCURRENCY, async (file) => {
    const from = pathThere(file)
    const [md5, there] = await Promise.all([hashFile(file.local), dsmFileMd5(host, sid, from)])
    checked++
    onCheck?.({ checked, total: sameName.length, filename: file.name })
    if (md5 === there) found.set(file.local, { md5, from })
  })

  const learned = new Map<string, string>()
  const md5There = async (remotePath: string) => {
    const md5 = learned.get(remotePath) ?? (await dsmFileMd5(host, sid, remotePath))
    if (md5) learned.set(remotePath, md5)
    return md5
  }
  const twinOf = async (local: string, size: number) => {
    if (!origins || !worthReading(origins.index, { from: origins.of(local)?.from, size }))
      return null
    const md5 = await hashFile(local)
    const known = alreadyUp(origins.index, md5)
    if (known) return { md5, from: known.remotePath }
    for (const from of sameSizeUnknown(origins.index, size))
      if ((await md5There(from)) === md5) return { md5, from }
    return null
  }
  await mapWithLimit(going, MD5_CONCURRENCY, async ({ local, size, to }) => {
    const twin = found.has(local) ? null : await twinOf(local, size)
    if (!twin) return
    const isUsable =
      parentOf(twin.from) === to
        ? sizes.get(twin.from) === size
        : !sizes.has(`${to}/${lastSegment(twin.from)}`)
    if (isUsable) found.set(local, twin)
  })

  const known = going.flatMap((file) => {
    const twin = found.get(file.local)
    return twin ? [{ ...file, ...twin, isThere: parentOf(twin.from) === file.to }] : []
  })
  return {
    upload: going
      .filter(({ local }) => !found.has(local))
      .sort((a, b) => (a.local < b.local ? -1 : 1)),
    skip: known.flatMap(({ isThere, local, from, md5, size }) =>
      isThere ? [verdict(local, from, md5, size)] : []
    ),
    copyOver: known.filter(({ isThere }) => !isThere),
    seen: [...sizes].flatMap(([remotePath, size]) => {
      const md5 = learned.get(remotePath)
      return size === null ? [] : [{ remotePath, size, ...(md5 ? { md5 } : {}) }]
    }),
    held: [...sizes.keys()],
    dirs
  }
}

const refuseTaken = (taken: PlannedFile[]) => {
  if (taken.length === 0) return
  throw new UploadBlocked(
    taken.length === 1
      ? `${taken[0]?.name} is already on the storage, so nothing was sent. Rename or delete it there, then upload again.`
      : `${taken.length} files are already on the storage, so nothing was sent. Rename or delete them there, then upload again.`
  )
}

const publishJumps = async (
  { host, sid, jumps, origins }: { host: string; sid: string; jumps: Jump[]; origins?: Origins },
  { onCheck, onPlan, onProgress, onLanded }: Hears = {}
) => {
  const plans = await mapWithLimit(jumps, 1, async (jump) => {
    stopIfUploadCancelled()
    return { ...jump, ...(await planUpload({ ...jump, host, sid, onCheck, origins })) }
  })
  const send = plans.flatMap(({ upload, copyOver }) => [...upload, ...copyOver])
  const there = plans.flatMap(({ skip }) =>
    skip.map(({ remotePath, size }) => ({
      name: lastSegment(remotePath),
      size,
      to: parentOf(remotePath)
    }))
  )
  const held = new Set(plans.flatMap((plan) => plan.held))
  const taken = send.filter((file) => held.has(pathThere(file)))
  onPlan?.(taken.length > 0 ? { send: [], there: [], taken } : { send, there, taken })
  refuseTaken(taken)

  type Known = (typeof plans)[number]['copyOver'][number]
  const copyAcross = async ({ from, to, name }: Known) => {
    stopIfUploadCancelled()
    if (!(await dsmCopyMove(host, sid, from, to, { keepSource: true }))) return false
    const called = lastSegment(from)
    return called === name || (await dsmRenameFile(host, sid, `${to}/${called}`, name))
  }
  const publishOne = async ({
    upload,
    copyOver,
    skip,
    share,
    remoteDir
  }: (typeof plans)[number]) => {
    const left = [...upload]
    const copied: UploadVerdict[] = []
    for (const file of copyOver) {
      if (await copyAcross(file)) {
        copied.push(verdict(file.local, pathThere(file), file.md5, file.size))
        onLanded?.(file, 'there')
      } else left.push(file)
    }
    const sent: UploadVerdict[] = []
    for (const file of left) {
      const { local, to } = file
      const { md5, size } = await uploadFile(host, sid, to, local, (progress) =>
        onProgress?.({ ...progress, to })
      )
      sent.push(verdict(local, pathThere(file), md5, size))
      onLanded?.(file, 'sent')
    }
    return {
      shareUrl: share === false ? null : await ensureShareLink(host, sid, remoteDir),
      uploaded: sent.length,
      skipped: skip.length,
      copied: copied.length,
      files: [...sent, ...copied, ...skip]
    }
  }
  return {
    published: await mapWithLimit(plans, 1, publishOne),
    storage: {
      seen: plans.flatMap(({ seen }) => seen),
      dirs: plans.flatMap(({ dirs }) => dirs),
      paths: [...held]
    }
  }
}

export { binFor, planUpload, publishJumps, uploadFile }
export type { Hears, UploadVerdict }
