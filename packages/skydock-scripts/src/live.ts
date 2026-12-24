import * as crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import type { proxyFactSchema } from './boardAnswer'
import { messageOf } from './lib/words'
import { stoppable } from './tools'
import { recordTransfer } from './transfers'
import type { Transfer } from './transfers'
import { hasEnded, liveEventSchema, mergeRow } from './liveShape'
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

type Running = { now: Job & { rows: JobRow[] }; stop: AbortController; ended: Promise<void> }

type Bus = {
  listeners: Set<(event: LiveEvent) => void>
  jobs: Map<string, Running>
  latest: Map<string, Exclude<LiveEvent, Job>>
}

declare global {
  var skydockLive: Bus | undefined
}

const bus = () =>
  (globalThis.skydockLive ??= { listeners: new Set(), jobs: new Map(), latest: new Map() })

const lastSaid = (what: 'cameras' | 'disk') => bus().latest.get(what)

const tell = (event: LiveEvent) => {
  for (const listener of bus().listeners) listener(event)
}

const publish = (event: Exclude<LiveEvent, Job>) => {
  const { latest } = bus()
  if (event.kind === 'file') latest.set(`${event.work}:${event.fileId}`, event)
  if (event.kind === 'file-done') latest.delete(`${event.work}:${event.fileId}`)
  if (event.kind === 'cameras' || event.kind === 'disk') {
    if (isDeepStrictEqual(latest.get(event.kind), event)) return
    latest.set(event.kind, event)
  }
  tell(event)
}

const subscribe = (listener: (event: LiveEvent) => void) => {
  const { listeners, jobs, latest } = bus()
  for (const event of latest.values()) listener(event)
  for (const { now } of jobs.values()) listener(now)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const runningJobs = (those: (job: Job) => boolean) =>
  [...bus().jobs.values()].filter(({ now }) => those(now))

const jobsUnderWay = (type?: Job['type']) =>
  runningJobs((one) => type === undefined || one.type === type).map(({ now }) => now)

const stopJobs = (those: (job: Job) => boolean) => {
  const going = runningJobs(those)
  for (const { stop } of going) stop.abort()
  return going.length > 0
}

const whenEnded = async (those: (job: Job) => boolean) => {
  await Promise.all(runningJobs(those).map(({ ended }) => ended))
}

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

type Listed = Pick<JobRow, 'key' | 'name' | 'size'> & Partial<JobRow>

const listed = (row: Listed) => ({ at: 'later' as const, ...row })

const STOPPED: JobOutcome = { state: 'stopped', copied: 0, skipped: 0 }

const job = ({
  type,
  label,
  total = 0,
  rows = [],
  record,
  scope
}: {
  type: Job['type']
  label: string
  total?: number
  rows?: Listed[]
  scope?: { groupIds: string[]; destinations: string[] }
  record?: Recorded
}) => {
  const id = crypto.randomUUID()
  const said = new Map<string, { at: number; part: number; phase?: string }>()
  const stop = new AbortController()
  let end = () => {}
  const ended = new Promise<void>((resolve) => (end = resolve))
  const running: Running = {
    now: { kind: 'job', id, type, label, stage: 'working', done: 0, total, rows: [], ...scope },
    stop,
    ended
  }
  bus().jobs.set(id, running)
  const say = ({ row, ...news }: Partial<Job> = {}) => {
    if (!bus().jobs.has(id)) return
    const { name: _name, ...before } = running.now
    const known = news.rows ?? before.rows
    const rows = row ? mergeRow(known, row) : known
    const counted =
      rows.length > 0 ? { done: rows.filter(hasEnded).length, total: rows.length } : {}
    const now = { ...before, ...news, ...counted, rows }
    running.now = now
    const over = now.stage === 'done' || now.stage === 'failed'
    const transfer = over && record && transferOf(record, now)
    if (transfer) void recordTransfer(transfer, record.outputDir).catch(() => undefined)
    if (over) {
      bus().jobs.delete(id)
      end()
    }
    tell({ ...now, row, rows: news.rows })
  }
  say(rows.length > 0 ? { rows: rows.map(listed) } : {})
  return {
    id,
    signal: stop.signal,
    rowsNow: () => running.now.rows,
    widen: (groupIds: string[]) =>
      say({ groupIds: [...new Set([...(running.now.groupIds ?? []), ...groupIds])] }),
    checking: (name?: string) => say({ stage: 'checking', name }),
    phase: (phase: string, name?: string) => say({ phase, name }),
    working: (name?: string) => say({ stage: 'working', name }),
    step: () => {
      running.now.done++
    },
    counted: (done: number, total: number) => {
      Object.assign(running.now, { done, total })
    },
    rows: (all: Listed[]) => say({ rows: all.map(listed) }),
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
    finish: (ended?: { outcome?: JobOutcome; reason?: string }) => say({ ...ended, stage: 'done' }),
    fail: (reason: string, outcome?: JobOutcome) =>
      say({
        stage: 'failed',
        reason,
        outcome,
        rows: running.now.rows.map((row) =>
          row.at === 'now' ? { ...row, at: 'failed' as const } : row
        )
      })
  }
}

type RunningJob = ReturnType<typeof job>

const inJob = async <T>(
  start: Parameters<typeof job>[0],
  work: (running: RunningJob) => Promise<T>
) => {
  const running = job(start)
  try {
    const result = await stoppable().run(running.signal, () => work(running))
    running.finish()
    return result
  } catch (e) {
    if (running.signal.aborted) running.finish({ outcome: STOPPED })
    else running.fail(messageOf(e))
    throw e
  }
}

export {
  following,
  inJob,
  job,
  jobsUnderWay,
  lastSaid,
  liveEventSchema,
  mergeRow,
  publish,
  STOPPED,
  stopJobs,
  subscribe,
  whenEnded
}
export type { Job, JobRow, LiveEvent, RunningJob }
