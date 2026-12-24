import { useSyncExternalStore } from 'react'
import { mergeRow } from '@skydock/scripts/client'
import type { JobRow, LiveEvent } from '@skydock/scripts'

type Heard<TKind extends LiveEvent['kind']> = Omit<Extract<LiveEvent, { kind: TKind }>, 'kind'>

type LiveFile = Pick<Heard<'file'>, 'work' | 'percent'>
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

const NO_FILES: Record<string, LiveFile> = {}
const NO_JOBS: Record<string, Job> = {}
const NO_CAMERAS: Cameras = { mounted: [], known: [], prompts: [] }

const liveFiles = slice(NO_FILES)
const liveJobs = slice(NO_JOBS)
const liveCameras = slice(NO_CAMERAS)
const liveDisk = slice<Disk | null>(null)

const forgetLive = () => {
  liveFiles.update(() => NO_FILES)
  liveJobs.update(() => NO_JOBS)
  liveCameras.update(() => NO_CAMERAS)
  liveDisk.update(() => null)
}

const liveKey = (work: LiveFile['work'], fileId: string) => `${work}:${fileId}`

const without = <T>(held: Record<string, T>, key: string) => {
  if (!(key in held)) return held
  const { [key]: _gone, ...rest } = held
  return rest
}

const takeLive = (event: LiveEvent) => {
  if (event.kind === 'job') {
    const { kind: _kind, row, rows, outcome: _outcome, ...fields } = event
    liveJobs.update((jobs) => {
      if (event.stage === 'done') return without(jobs, event.id)
      const known = jobs[event.id]?.rows ?? []
      return {
        ...jobs,
        [event.id]: { ...fields, rows: rows ?? (row ? mergeRow(known, row) : known) }
      }
    })
  }
  if (event.kind === 'file') {
    const { work, percent, fileId } = event
    const key = liveKey(work, fileId)
    liveFiles.update((now) =>
      now[key]?.percent === percent ? now : { ...now, [key]: { work, percent } }
    )
  }
  if (event.kind === 'file-done')
    liveFiles.update((now) => without(now, liveKey(event.work, event.fileId)))
  if (event.kind === 'cameras') liveCameras.update(() => event)
  if (event.kind === 'disk') liveDisk.update(() => event)
}

const SHOWN_FIRST: LiveFile['work'][] = ['process', 'moments', 'proxy']

const useLiveFile = (id: string | undefined) =>
  useSyncExternalStore(
    liveFiles.subscribe,
    () => {
      if (!id) return undefined
      const now = liveFiles.get()
      for (const work of SHOWN_FIRST) {
        const live = now[liveKey(work, id)]
        if (live) return live
      }
      return undefined
    },
    () => undefined
  )

const useCameraCopying = () =>
  useSyncExternalStore(
    liveJobs.subscribe,
    () => Object.values(liveJobs.get()).some((job) => job.type === 'camera-copy'),
    () => false
  )

const useCameras = () =>
  useSyncExternalStore(liveCameras.subscribe, liveCameras.get, () => NO_CAMERAS)

const useDisk = () => useSyncExternalStore(liveDisk.subscribe, liveDisk.get, () => null)

const useJobs = () =>
  Object.values(useSyncExternalStore(liveJobs.subscribe, liveJobs.get, () => NO_JOBS))

const NO_ROWS: JobRow[] = []

const useJobRows = (type: Job['type']) =>
  useSyncExternalStore(
    liveJobs.subscribe,
    () => Object.values(liveJobs.get()).find((job) => job.type === type)?.rows ?? NO_ROWS,
    () => NO_ROWS
  )

const useJobRow = (type: Job['type'], key: string) =>
  useSyncExternalStore(
    liveJobs.subscribe,
    () =>
      Object.values(liveJobs.get())
        .find((job) => job.type === type)
        ?.rows.find((row) => row.key === key),
    () => undefined
  )

const forgetJob = (id: string) => liveJobs.update((jobs) => without(jobs, id))

const forgetJobsOf = (type: Job['type']) =>
  liveJobs.update((jobs) =>
    Object.fromEntries(Object.entries(jobs).filter(([, job]) => job.type !== type))
  )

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
  useLiveFile
}
export type { Cameras, Disk, Job, LiveFile }
