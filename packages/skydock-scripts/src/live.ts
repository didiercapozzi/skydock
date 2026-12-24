import * as crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import type { proxyFactSchema } from './boardAnswer'
import { messageOf } from './lib/words'
import { recordTransfer } from './transfers'
import type { Transfer } from './transfers'
import { liveEventSchema, mergeRow } from './liveShape'
import type { JobOutcome, JobRow, JobRowPatch, LiveEvent, workSchema } from './liveShape'
import type { jumpMomentsSchema } from './types'

type Job = Extract<LiveEvent, { kind: 'job' }>

type Recorded = {
  kind: Transfer['kind']
  outputDir?: string
  to?: string
  label?: string
  quietIfIdle?: boolean
  passOver?: boolean
}

type Bus = {
  listeners: Set<(event: LiveEvent) => void>
  underWay: Map<string, LiveEvent>
}

declare global {
  var skydockLive: Bus | undefined
}

const bus = () => (globalThis.skydockLive ??= { listeners: new Set(), underWay: new Map() })

const lastSaid = (what: 'cameras' | 'disk') => bus().underWay.get(what)

const tell = (event: LiveEvent) => {
  for (const listener of bus().listeners) listener(event)
}

const publish = (event: Exclude<LiveEvent, Job>) => {
  const { underWay } = bus()
  if (event.kind === 'file') underWay.set(`${event.work}:${event.fileId}`, event)
  if (event.kind === 'file-done') underWay.delete(`${event.work}:${event.fileId}`)
  if (event.kind === 'cameras' || event.kind === 'disk') {
    if (isDeepStrictEqual(underWay.get(event.kind), event)) return
    underWay.set(event.kind, event)
  }
  tell(event)
}

const subscribe = (listener: (event: LiveEvent) => void) => {
  const { listeners, underWay } = bus()
  for (const event of underWay.values()) listener(event)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const TAKES_UP_AGAIN = new Set<string>(['proxy', 'moments'])

const workUnderWay = () =>
  [...bus().underWay.values()].flatMap((event) =>
    event.kind === 'job' && !TAKES_UP_AGAIN.has(event.type)
      ? [{ type: event.type, label: event.label }]
      : []
  )

const STEP = 2
const SOON_MS = 150

const following = (work: z.infer<typeof workSchema>, fileId: string | undefined) => {
  let last = -1
  const at = (percent: number) => {
    if (!fileId || percent <= last || (last >= 0 && percent < last + STEP)) return
    last = percent
    publish({ kind: 'file', work, fileId, percent })
  }
  at(0)
  return {
    at,
    done: (
      ok: boolean,
      landed?: {
        proxy?: { path: string; fact: z.infer<typeof proxyFactSchema> }
        moments?: z.infer<typeof jumpMomentsSchema> | null
      }
    ) => {
      if (fileId) publish({ kind: 'file-done', work, fileId, ok, ...landed })
    }
  }
}

const transferOf = (
  { kind, to, label, quietIfIdle, passOver }: Recorded,
  { label: called, stage, outcome, reason, rows }: Job & { rows: JobRow[] }
) => {
  const passed = passOver ? rows.filter((row) => row.at === 'skipped' && !row.note) : []
  const listed = rows.filter((row) => !passed.includes(row))
  if (quietIfIdle && stage === 'done' && listed.every((row) => row.at === 'later')) return null
  return {
    kind,
    label: label ?? rows[0]?.name ?? called,
    state:
      stage === 'failed'
        ? ('failed' as const)
        : outcome?.state === 'stopped'
          ? ('cancelled' as const)
          : ('done' as const),
    ...(reason ? { reason } : {}),
    items: listed.map((row) => ({
      name: row.name,
      size: row.size,
      ...(row.note ? { note: row.note } : {}),
      ...(row.to ? { to: row.to } : to && row.at === 'done' ? { to } : {}),
      result: row.at === 'later' || row.at === 'now' ? ('left' as const) : row.at
    })),
    ...(passed.length > 0 ? { passedOver: passed.length } : {})
  }
}

const job = ({
  type,
  label,
  total,
  record,
  scope
}: {
  type: Job['type']
  label: string
  total: number
  scope?: { groupIds: string[]; destinations: string[] }
  record?: Recorded
}) => {
  const id = crypto.randomUUID()
  const said = new Map<string, { at: number; part: number; phase?: string }>()
  let now: Job & { rows: JobRow[] } = {
    kind: 'job',
    id,
    type,
    label,
    stage: 'working',
    done: 0,
    total,
    rows: [],
    ...scope
  }
  const say = ({ row, ...news }: Partial<Job> = {}) => {
    const { name: _name, ...before } = now
    const rows = news.rows ?? now.rows
    now = { ...before, ...news, rows: row ? mergeRow(rows, row) : rows }
    now.done = Math.min(now.done, now.total)
    const over = now.stage === 'done' || now.stage === 'failed'
    const transfer = over && record && transferOf(record, now)
    if (transfer) void recordTransfer(transfer, record.outputDir).catch(() => undefined)
    if (over) bus().underWay.delete(`job:${id}`)
    else bus().underWay.set(`job:${id}`, now)
    tell({ ...now, row, rows: news.rows })
  }
  say()
  return {
    id,
    scope: () => ({ groupIds: now.groupIds ?? [], destinations: now.destinations ?? [] }),
    widen: (groupIds: string[]) =>
      say({ groupIds: [...new Set([...(now.groupIds ?? []), ...groupIds])] }),
    checking: (name?: string) => say({ stage: 'checking', name }),
    phase: (phase: string, name?: string) => say({ phase, name }),
    working: (name?: string) => say({ stage: 'working', name }),
    step: () => {
      now.done++
    },
    at: (done: number) => {
      now.done = done
    },
    expect: (total: number) => {
      now.total = total
    },
    rows: (all: Array<Pick<JobRow, 'key' | 'name' | 'size'> & Partial<JobRow>>) =>
      say({ rows: all.map((one) => ({ at: 'later' as const, ...one })) }),
    row: (patch: JobRowPatch) => {
      if (patch.part !== undefined && patch.at === 'now') {
        const { key, part, phase } = patch
        const at = Date.now()
        const last = said.get(key)
        if (last && last.phase === phase && at - last.at < SOON_MS)
          if (part < 1 && part < last.part + STEP / 100) return
        said.set(key, { at, part, phase })
      }
      say({ row: patch })
    },
    finish: (ended?: { outcome?: JobOutcome; reason?: string }) =>
      say({ ...ended, stage: 'done', done: now.total }),
    fail: (reason: string, outcome?: JobOutcome) =>
      say({
        stage: 'failed',
        reason,
        outcome,
        rows: now.rows.map((row) => (row.at === 'now' ? { ...row, at: 'failed' as const } : row))
      })
  }
}

const inJob = async <T>(
  start: Parameters<typeof job>[0],
  work: (running: ReturnType<typeof job>) => Promise<T>
) => {
  const running = job(start)
  try {
    const result = await work(running)
    running.finish()
    return result
  } catch (e) {
    running.fail(messageOf(e))
    throw e
  }
}

export {
  following,
  inJob,
  job,
  lastSaid,
  liveEventSchema,
  mergeRow,
  publish,
  subscribe,
  workUnderWay
}
export type { JobRow, LiveEvent }
