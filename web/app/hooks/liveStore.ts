import { useSyncExternalStore } from 'react'
import { mergeRow } from '@skydock/scripts/client'
import type { JobRow, LiveEvent } from '@skydock/scripts'

type Heard<TKind extends LiveEvent['kind']> = Omit<Extract<LiveEvent, { kind: TKind }>, 'kind'>

type Job = Omit<Heard<'job'>, 'row' | 'rows' | 'outcome'> & { rows: JobRow[] }
type Cameras = Heard<'cameras'>
type Disk = Heard<'disk'>

type Slice<T> = {
  get: () => T
  update: (next: (before: T) => T) => void
  subscribe: (listener: () => void) => () => void
}

const nextFrame = (then: () => void) =>
  typeof requestAnimationFrame === 'function' ? requestAnimationFrame(then) : setTimeout(then, 16)

const slice = <T>(initial: T) => {
  let value = initial
  let waiting = false
  const listeners = new Set<() => void>()
  const tell = () => {
    waiting = false
    for (const listener of listeners) listener()
  }
  const made: Slice<T> = {
    get: () => value,
    update: (next) => {
      const was = value
      value = next(value)
      if (value === was || waiting) return
      waiting = true
      nextFrame(tell)
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
  return made
}

const NO_JOBS: Record<string, Job> = {}
const NO_ROWS: JobRow[] = []
const NO_CAMERAS: Cameras = { mounted: [], known: [], prompts: [] }

const liveJobs = slice(NO_JOBS)
const liveCameras = slice(NO_CAMERAS)
const liveDisk = slice<Disk | null>(null)

const forgetLive = () => {
  liveJobs.update(() => NO_JOBS)
  liveCameras.update(() => NO_CAMERAS)
  liveDisk.update(() => null)
}

const forgetJobs = (those: (job: Job) => boolean) =>
  liveJobs.update((jobs) =>
    Object.fromEntries(Object.entries(jobs).filter(([, job]) => !those(job)))
  )
const forgetJob = (id: string) => forgetJobs((job) => job.id === id)
const forgetJobsOf = (type: Job['type']) => forgetJobs((job) => job.type === type)

const takeLive = (event: LiveEvent) => {
  if (event.kind === 'cameras') liveCameras.update(() => event)
  if (event.kind === 'disk') liveDisk.update(() => event)
  if (event.kind !== 'job') return
  if (event.stage === 'done') return forgetJob(event.id)
  const { kind: _kind, row, rows, outcome: _outcome, ...fields } = event
  liveJobs.update((jobs) => {
    const known = jobs[event.id]?.rows ?? NO_ROWS
    return {
      ...jobs,
      [event.id]: { ...fields, rows: rows ?? (row ? mergeRow(known, row) : known) }
    }
  })
}

const useCameras = () =>
  useSyncExternalStore(liveCameras.subscribe, liveCameras.get, () => NO_CAMERAS)

const useDisk = () => useSyncExternalStore(liveDisk.subscribe, liveDisk.get, () => null)

const useJobs = () =>
  Object.values(useSyncExternalStore(liveJobs.subscribe, liveJobs.get, () => NO_JOBS))

const useAmongJobs = <T>(find: (jobs: Job[]) => T) =>
  useSyncExternalStore(
    liveJobs.subscribe,
    () => find(Object.values(liveJobs.get())),
    () => find([])
  )

const useCameraCopying = () =>
  useAmongJobs((jobs) => jobs.some(({ type }) => type === 'camera-copy'))

const useJobRows = (type: Job['type']) =>
  useAmongJobs((jobs) => jobs.find((job) => job.type === type)?.rows ?? NO_ROWS)

const rowOf = (jobs: Job[], type?: Job['type'], key?: string) => {
  const found = jobs
    .filter((job) => job.type === type)
    .flatMap(({ rows }) => rows.filter((row) => row.key === key))
  return found.find(({ at }) => at === 'now') ?? found[0]
}

const useJobRow = (type?: Job['type'], key?: string) =>
  useAmongJobs((jobs) => rowOf(jobs, type, key))

const WORK_ON_A_FILE = ['process', 'moments', 'proxy'] as const

const useWorkOn = (fileId?: string) => {
  const work = useAmongJobs((jobs) =>
    WORK_ON_A_FILE.find((type) => rowOf(jobs, type, fileId)?.at === 'now')
  )
  const row = useJobRow(work, fileId)
  return work && { work, part: row?.part ?? 0 }
}

export {
  forgetJob,
  forgetJobsOf,
  forgetLive,
  liveJobs,
  takeLive,
  useCameraCopying,
  useCameras,
  useDisk,
  useJobRow,
  useJobRows,
  useJobs,
  useWorkOn
}
export type { Cameras, Disk, Job }
