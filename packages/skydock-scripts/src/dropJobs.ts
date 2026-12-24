import { job, stopJobs } from './live'
import type { RunningJob } from './live'
import { hasEnded } from './liveShape'
import type { JobRowPatch } from './liveShape'

type Drop = {
  running: RunningJob
  silence: NodeJS.Timeout
  going: Map<string, AbortController>
}

declare global {
  var skydockDrops: Map<string, Drop> | undefined
}

const drops = () => (globalThis.skydockDrops ??= new Map<string, Drop>())

const SILENT_FOR_MS = 120_000

const beginDrop = ({
  batch,
  where,
  files,
  outputDir
}: {
  batch: string
  where: string
  files: Array<{ key: string; name: string; size: number }>
  outputDir?: string
}) => {
  const running = job({
    type: 'import',
    label: where,
    rows: files,
    record: { kind: 'import', outputDir, passOver: true }
  })
  const silence = setTimeout(() => {
    running.fail('The drop was cut off.')
    drops().delete(batch)
  }, SILENT_FOR_MS).unref()
  drops().set(batch, { running, silence, going: new Map() })
  return running.id
}

const dropRow = (batch: string | undefined, patch: JobRowPatch) => {
  const drop = batch ? drops().get(batch) : undefined
  drop?.silence.refresh()
  drop?.running.row(patch)
}

const leftRow = (batch: string, key: string) =>
  dropRow(batch, { key, at: 'skipped', phase: 'cancelled', note: 'Cancelled' })

/* Whether a file of the drop is still wanted, said before it is sent: a whole drop cancelled and a file
   cancelled on its own are both answered here, so nothing of them is carried over for nothing. */
const wanted = (batch: string, key: string) => {
  const drop = drops().get(batch)
  const stopped = drop?.running.signal.aborted === true
  const left = drop?.running.rowsNow().some((row) => row.key === key && row.phase === 'cancelled')
  return { go: !stopped && !left, stopped }
}

const goingDrop = (batch: string | undefined, key: string | undefined) => {
  const drop = batch ? drops().get(batch) : undefined
  if (!drop || !key) return undefined
  const stopper = new AbortController()
  drop.going.set(key, stopper)
  return {
    signal: AbortSignal.any([stopper.signal, drop.running.signal]),
    done: () => {
      drop.going.delete(key)
    }
  }
}

const byJob = (jobId: string) => [...drops()].find(([, drop]) => drop.running.id === jobId)

const notEnded = ({ running }: Drop) => running.rowsNow().filter((row) => !hasEnded(row))

const stopDropFile = (jobId: string, key: string) => {
  const [batch, drop] = byJob(jobId) ?? []
  if (!batch || !drop || !notEnded(drop).some((row) => row.key === key)) return false
  const stopper = drop.going.get(key)
  if (stopper) stopper.abort()
  else leftRow(batch, key)
  return true
}

const stopDrop = (jobId: string) => {
  const [batch, drop] = byJob(jobId) ?? []
  if (!batch || !drop) return false
  stopJobs(({ id }) => id === jobId)
  for (const { key } of notEnded(drop)) if (!drop.going.has(key)) leftRow(batch, key)
  return true
}

const endDrop = (batch: string) => {
  const drop = drops().get(batch)
  if (!drop) return
  clearTimeout(drop.silence)
  drops().delete(batch)
  const { running } = drop
  const rows = running.rowsNow()
  const copied = rows.filter(({ at }) => at === 'done').length
  const skipped = rows.filter(({ at, phase }) => at === 'skipped' && phase !== 'cancelled').length
  running.finish(
    running.signal.aborted ? { outcome: { state: 'stopped', copied, skipped } } : undefined
  )
}

export { beginDrop, dropRow, endDrop, goingDrop, leftRow, stopDrop, stopDropFile, wanted }
