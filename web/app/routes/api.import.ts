import { t } from '@lingui/core/macro'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import * as path from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeWebStream } from 'node:stream/web'
import { z } from 'zod'
import { getOutputDir, messageOf } from '@skydock/scripts'
import {
  beginDrop,
  dropRow,
  endDrop,
  goingDrop,
  leftRow,
  stopDrop,
  stopDropFile,
  wanted
} from '../../../packages/skydock-scripts/src/dropJobs'
import { importFile } from '../../../packages/skydock-scripts/src/importFile'
import type { ImportTarget } from '../../../packages/skydock-scripts/src/importFile'
import { catchUp } from '../../../packages/skydock-scripts/src/catchUp'
import type { Route } from './+types/api.import'

const targetOf = (raw: string | null): ImportTarget | null => {
  if (raw === 'sort') return { kind: 'sort' }
  if (raw?.startsWith('group:')) return { kind: 'group', groupId: raw.slice(6) }
  if (raw?.startsWith('dest:')) return { kind: 'destination', name: raw.slice(5) }
  return null
}

const reading = (from: string) => createReadStream(from, { highWaterMark: 16 * 1024 ** 2 })

const oneAfterTheOther = (first: string, second: string) => {
  const both = new PassThrough({ highWaterMark: 16 * 1024 ** 2 })
  pipeline(reading(first), both, { end: false })
    .then(() => pipeline(reading(second), both))
    .catch((e) => both.destroy(e))
  return both
}

class OutOfReach extends Error {}

const fileHere = async (from: string) => {
  const said = await stat(from).catch(() => null)
  if (said?.isFile()) return said
  const name = path.basename(from)
  throw new OutOfReach(t`${name} is not a file this machine can read.`)
}

const handedOver = async (request: Request, url: URL) => {
  const from = url.searchParams.get('path')
  if (from) {
    const said = await fileHere(from)
    const second = url.searchParams.get('secondLens')
    return {
      filename: path.basename(from),
      lastModified: said.mtimeMs,
      ...(second
        ? {
            size: said.size + (await fileHere(second)).size,
            body: oneAfterTheOther(from, second),
            secondLens: { startsAt: said.size }
          }
        : { size: said.size, body: reading(from) })
    }
  }
  const filename = url.searchParams.get('filename')
  if (!filename || !request.body) return null
  const startsAt = Number(url.searchParams.get('secondLensAt'))
  return {
    filename,
    ...(startsAt > 0 ? { secondLens: { startsAt } } : {}),
    lastModified: Number(url.searchParams.get('lastModified')),
    size:
      Number(url.searchParams.get('size')) || Number(request.headers.get('content-length')) || 0,
    body: Readable.fromWeb(request.body as NodeWebStream<Uint8Array>)
  }
}

const beginSchema = z.object({
  batch: z.string(),
  where: z.string(),
  files: z.array(z.object({ key: z.string(), name: z.string(), size: z.number() }))
})

const rowOf = (result: Awaited<ReturnType<typeof importFile>>) =>
  result.outcome === 'there'
    ? { at: 'skipped' as const, phase: 'there' }
    : result.outcome === 'kept'
      ? { at: 'skipped' as const, phase: 'kept', ...(result.reason ? { note: result.reason } : {}) }
      : { at: 'done' as const, phase: 'done' }

const action = async ({ request }: Route.ActionArgs) => {
  const url = new URL(request.url)
  const batch = url.searchParams.get('batch') ?? undefined
  if (url.searchParams.get('begin')) {
    const begun = beginSchema.safeParse(await request.json().catch(() => null))
    if (!begun.success)
      return Response.json({ ok: false, error: t`Nothing to add.` }, { status: 400 })
    beginDrop({ ...begun.data, outputDir: getOutputDir() })
    return Response.json({ ok: true })
  }
  const stopping = url.searchParams.get('cancel') && url.searchParams.get('job')
  if (stopping) {
    const key = url.searchParams.get('key')
    const done = key ? stopDropFile(stopping, key) : stopDrop(stopping)
    return Response.json({ ok: done })
  }
  if (url.searchParams.get('asks') && batch)
    return Response.json({ ok: true, ...wanted(batch, url.searchParams.get('key') ?? '') })
  if (url.searchParams.get('end') && batch) {
    endDrop(batch)
    return Response.json({ ok: true })
  }
  const target = targetOf(url.searchParams.get('target'))
  if (!target) return Response.json({ ok: false, error: t`Nothing to add.` }, { status: 400 })
  const key = url.searchParams.get('key') ?? undefined
  if (batch && key && !wanted(batch, key).go) {
    leftRow(batch, key)
    return Response.json({ ok: true, outcome: 'cancelled' })
  }
  const going = goingDrop(batch, key)
  try {
    const carried = await handedOver(request, url)
    if (!carried) return Response.json({ ok: false, error: t`Nothing to add.` }, { status: 400 })
    const result = await importFile({
      outputDir: getOutputDir(),
      ...carried,
      target,
      drop: batch && key ? { batch, key } : undefined,
      signal: going?.signal
    })
    if (key) dropRow(batch, { key, ...rowOf(result) })
    void catchUp()
    return Response.json({ ok: true, ...result })
  } catch (e) {
    if (going?.signal.aborted && batch && key) {
      leftRow(batch, key)
      return Response.json({ ok: true, outcome: 'cancelled' })
    }
    if (key) dropRow(batch, { key, at: 'failed', note: messageOf(e) })
    const outOfReach = e instanceof OutOfReach
    return Response.json({ ok: false, outOfReach, error: messageOf(e) }, { status: 422 })
  } finally {
    going?.done()
  }
}

export { action }
