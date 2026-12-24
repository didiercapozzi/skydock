import { leftWords, useTimeLeft } from '../hooks/useTimeLeft'
import { plural, t } from '@lingui/core/macro'
import { useState } from 'react'
import type { JobRow } from '@skydock/scripts'
import { refusalOf } from '../../../packages/ui/forms'
import { dsmFolderUrl } from '../helpers/dsm'
import { routingEngine } from '../helpers/routing'
import { liveJobs, useJobs } from '../hooks/liveStore'
import type { Job } from '../hooks/liveStore'
import { Mini } from './buttons'
import type { IconName } from './icons'
import { ProgressPanel } from './progress-panel'
import type { ProgressRow } from './progress-panel'
import type { ActionData } from '../routes/manifest/args'
import { formatSize } from './utils'

type Looks = {
  icon: IconName
  title: string
  aria?: string
  doing: string
  summary: string
  bar: string
  note?: (row: Job['rows'][number]) => string | undefined
  extra?: (row: Job['rows'][number], dsmHost?: string | null) => Partial<ProgressRow>
  doneFirst?: boolean
}

const looksOf = ({ type, label, stage, done, total, rows, phase }: Job): Looks => {
  const checking = stage === 'checking'
  switch (type) {
    case 'free':
    case 'free-place':
      return {
        icon: 'back',
        title: t`Freeing ${label}`,
        doing: checking ? t`Checking the storage` : t`Deleting`,
        summary: checking
          ? t`Proving the storage holds every file that went up — nothing is deleted before that`
          : type === 'free'
            ? t`Deleting what is here, and the whole of its folder`
            : t`Deleting what is here, file by file`,
        bar: t`Freed of ${label}`
      }
    case 'scan':
      return {
        icon: 'scan',
        title: t`Scanning ${label}`,
        doing: t`Reading`,
        summary: t`Reading each file, so it is known by what it contains`,
        bar: t`Scanned of ${label}`
      }
    case 'copy-back':
      return {
        icon: 'copying',
        title: t`Copying files back`,
        doing: t`Copying`,
        summary: t`Copying the files back off the card`,
        bar: t`Copied back`
      }
    case 'bin':
      return {
        icon: 'bin',
        title: t`Bringing files back from the bin`,
        doing: t`Moving`,
        summary: t`Moving the files back`,
        bar: t`Brought back from the bin`
      }
    case 'trash':
      return {
        icon: 'bin',
        title: t`Putting files in the bin`,
        doing: t`Moving`,
        summary: t`Moving the files into the bin`,
        bar: t`Put in the bin`
      }
    case 'bring':
      return {
        icon: 'back',
        title: t`Bringing back from the storage`,
        doing: t`Fetching`,
        summary: t`${done} of ${total} brought back`,
        bar: t`Brought back`,
        note: (row) => (row.at === 'failed' ? t`not brought back` : undefined)
      }
    case 'camera-delete':
      return {
        icon: 'camera',
        title: t`Deleting from the camera`,
        doing: t`Checking`,
        summary: t`${done} of ${plural(total, { one: '# file', other: '# files' })} deleted`,
        bar: t`Deleted from the camera`,
        doneFirst: true,
        note: (row) =>
          row.at === 'done'
            ? t`moved to the bin`
            : row.at === 'failed'
              ? t`not deleted`
              : row.phase === 'moving'
                ? t`moving to the bin`
                : row.phase === 'checked'
                  ? t`checked — waiting to move`
                  : undefined
      }
    case 'camera-copy': {
      const copied = rows.filter((row) => row.at === 'done').length
      const skipped = rows.filter((row) => row.at === 'skipped').length
      return {
        icon: 'copying',
        title: t`Copying the camera ${label}`,
        aria: t`Copying ${label}`,
        doing: t`Copying`,
        summary: `${plural(copied, { one: '# new file copied', other: '# new files copied' })}${
          skipped > 0
            ? ` · ${plural(skipped, { one: '# already here', other: '# already here' })}`
            : ''
        } · ${t`scanned when done`}`,
        bar: t`Copied off ${label}`,
        note: (row) =>
          row.at === 'skipped'
            ? t`already here`
            : row.at === 'failed'
              ? t`could not be read`
              : undefined
      }
    }
    case 'upload': {
      const bytes = formatSize(rows.reduce((sum, row) => sum + row.size, 0))
      const finished = rows.filter((row) => row.at !== 'now' && row.at !== 'later').length
      const count = rows.length
      return {
        icon: 'upload',
        title: t`Uploading ${label}`,
        doing: t`Sending`,
        summary:
          phase === 'archiving'
            ? t`Making the zips…`
            : phase === 'checking' && rows.length === 0
              ? total > 0
                ? t`Looking at what the storage holds — ${done} of ${total}`
                : t`Looking at what the storage holds…`
              : t`${finished} of ${plural(count, { one: '# item', other: '# items' })} on the storage — ${bytes} in all`,
        bar: t`Uploaded of ${label}`,
        extra: (row, dsmHost) => {
          const where = row.to ? `${row.to}/${row.name}` : row.name
          const href =
            dsmHost &&
            row.to &&
            (row.at === 'done' || row.at === 'skipped' || row.phase === 'taken')
              ? (dsmFolderUrl(dsmHost, where) ?? undefined)
              : undefined
          return {
            title: where,
            ...(href ? { href } : {}),
            ...(row.phase === 'zipping'
              ? {
                  doing: t`Zipping`,
                  note: `${t`zipping`} · ${Math.round((row.part ?? 0) * 100)}%`
                }
              : row.phase === 'zipped'
                ? { note: t`zipped` }
                : row.phase === 'sending'
                  ? { doing: t`Sending` }
                  : row.phase === 'there'
                    ? { note: t`already uploaded — not sent again` }
                    : row.phase === 'taken'
                      ? { note: t`already on the storage` }
                      : row.phase === 'failed'
                        ? { note: t`not sent` }
                        : {})
          }
        }
      }
    }
    case 'proxy':
      return {
        icon: 'play',
        title: t`Making small copies`,
        doing: t`Making`,
        summary: t`${done} of ${plural(total, { one: '# clip', other: '# clips' })} made — they play and scrub at once with one`,
        bar: t`Small copies made`
      }
    case 'moments':
      return {
        icon: 'scan',
        title: t`Finding the jumps`,
        doing: t`Reading`,
        summary: t`${done} of ${plural(total, { one: '# clip', other: '# clips' })} read for where the jump is`,
        bar: t`Jumps found`
      }
    case 'process':
      return {
        icon: 'copying',
        title: t`Preparing the files`,
        doing: phase === 'waiting' ? t`Waiting` : t`Copying`,
        summary:
          phase === 'waiting'
            ? t`Waiting for the processing asked for before it — it starts by itself`
            : t`${done} of ${plural(total, { one: '# file', other: '# files' })} prepared`,
        bar: t`Files prepared`
      }
    case 'render':
      return {
        icon: 'montage',
        title: t`Rendering ${label}’s film`,
        doing: t`Rendering`,
        summary: t`Putting the clips, the music and the text together into one film`,
        bar: t`Film rendered`,
        note: (row) => (row.at === 'now' ? `${Math.round((row.part ?? 0) * 100)}%` : undefined)
      }
    case 'import':
      return {
        icon: 'copying',
        title: t`Adding ${label}`,
        doing: t`Copying`,
        summary: [
          t`${done} of ${total} copied into the originals`,
          rows.find((row) => row.at === 'failed')?.note
        ]
          .filter(Boolean)
          .join(' — '),
        bar: t`Copied into ${label}`,
        note: (row) =>
          row.at === 'failed'
            ? t`not added`
            : row.phase === 'stitching'
              ? t`joining the two lenses…`
              : row.phase === 'reading'
                ? t`reading it…`
                : row.phase === 'cancelled'
                  ? t`Cancelled`
                  : undefined
      }
  }
}

const rowsOf = (job: Job, looks: Looks, dsmHost?: string | null): ProgressRow[] => {
  const failed = job.stage === 'failed'
  const made: ProgressRow[] =
    job.rows.length > 0
      ? job.rows.map((row) => ({
          key: row.key,
          name: row.name,
          size: row.size,
          at: row.at,
          part: row.at === 'now' ? row.part : undefined,
          note: looks.note?.(row),
          ...looks.extra?.(row, dsmHost),
          ...(job.type === 'import' &&
          job.stage === 'working' &&
          (row.at === 'later' || row.at === 'now')
            ? { cancel: () => void stopImport(job.id, row.key) }
            : {}),
          tint: looks.doneFirst ? row.at === 'done' : undefined
        }))
      : job.name
        ? [{ key: job.name, name: job.name, size: 0, at: failed ? 'failed' : 'now' }]
        : []
  return looks.doneFirst
    ? [...made.filter((r) => r.at === 'done'), ...made.filter((r) => r.at !== 'done')]
    : made
}

const partOf = ({ rows, done, total }: Job) => {
  if (rows.length === 0) return total > 0 ? done / total : 0
  const sized = rows.some(({ size }) => size > 0)
  const weightOf = ({ size }: JobRow) => (sized ? size : 1)
  const whole = rows.reduce((sum, row) => sum + weightOf(row), 0)
  const through = rows.reduce(
    (sum, row) =>
      sum + weightOf(row) * (row.at === 'now' ? (row.part ?? 0) : row.at === 'later' ? 0 : 1),
    0
  )
  return through / whole
}

const countOf = ({ done, total, rows: known }: Job, rows: ProgressRow[]) => {
  if (known.length === 0) return `${done}/${total}`
  const now = rows.findIndex(({ at }) => at === 'now')
  const at = now === -1 ? rows.filter((row) => row.at !== 'later').length : now
  return `${Math.min(at + 1, rows.length)}/${rows.length}`
}

type Stop = { ask: () => Promise<boolean>; word: string; busy: string; title: string }

const StopButton = ({ stop: { ask, word, busy, title } }: { stop: Stop }) => {
  const [stopping, setStopping] = useState(false)
  const stop = async () => {
    setStopping(true)
    if (!(await ask())) setStopping(false)
  }
  return (
    <Mini
      disabled={stopping}
      title={title}
      onClick={() => void stop()}>
      {stopping ? busy : word}
    </Mini>
  )
}

const accepted = (asked: Promise<unknown>) =>
  asked.then(
    (answer) => refusalOf(answer, '') === null,
    () => false
  )

const cancel = (actionArgs: ActionData) =>
  accepted(routingEngine.action({ url: '/api/manifest', actionArgs }))

const stopImport = (job: string, key?: string) =>
  fetch(`/api/import?${new URLSearchParams({ cancel: '1', job, ...(key ? { key } : {}) })}`, {
    method: 'POST'
  }).then(
    ({ ok }) => ok,
    () => false
  )

const stopOf = ({ type, id, groupIds }: Job): Stop | null => {
  const words = { word: t`Cancel`, busy: t`Cancelling…` }
  switch (type) {
    case 'import':
      return {
        ...words,
        ask: () => stopImport(id),
        title: t`Cancel the whole list — what is already copied stays, the rest is left out`
      }
    case 'camera-copy':
      return {
        word: t`Stop`,
        busy: t`Stopping…`,
        ask: () =>
          accepted(routingEngine.action({ url: '/api/camera', actionArgs: { stop: true } })),
        title: t`Stop after the file under way — what came across stays, the rest stays on the card`
      }
    case 'upload':
      return {
        ...words,
        ask: () => cancel({ intent: 'cancel-upload' }),
        title: t`Stop it now — nothing of it is recorded, and what already went up is found there next time`
      }
    case 'render':
      return {
        ...words,
        ask: () => cancel({ intent: 'cancel-render', groupId: groupIds?.[0] }),
        title: t`Stop this film’s render now — the film as it was before stays as it is`
      }
    case 'process':
      return {
        ...words,
        ask: () => cancel({ intent: 'cancel-process', jobId: id }),
        title: t`Stop it now — the copies already finished stay, and nothing of it counts as processed`
      }
    default:
      return null
  }
}

const JobPanel = ({ job, dsmHost }: { job: Job; dsmHost?: string | null }) => {
  const looks = looksOf(job)
  const rows = rowsOf(job, looks, dsmHost)
  const failed = job.stage === 'failed'
  const stop = stopOf(job)
  const through = partOf(job)
  const left = useTimeLeft(job.id, through, job.stage === 'working')
  return (
    <ProgressPanel
      label={looks.aria ?? looks.title}
      icon={looks.icon}
      title={looks.title}
      barLabel={looks.bar}
      barTitle={t`${job.done} of ${job.total} steps`}
      doing={looks.doing}
      rows={rows}
      through={through}
      counted={countOf(job, rows)}
      summary={
        failed ? (
          <span className='text-local'>{job.reason}</span>
        ) : left === null ? (
          looks.summary
        ) : (
          `${looks.summary} · ${leftWords(left)}`
        )
      }
      action={
        failed ? (
          <Mini onClick={() => liveJobs.update(({ [job.id]: _put, ...rest }) => rest)}>
            {t`Dismiss`}
          </Mini>
        ) : (
          stop && <StopButton stop={stop} />
        )
      }
    />
  )
}

const JobsPanel = ({ dsmHost }: { dsmHost?: string | null }) => (
  <>
    {useJobs().map((job) => (
      <JobPanel
        key={job.id}
        job={job}
        dsmHost={dsmHost}
      />
    ))}
  </>
)

const headlineOf = (job: Job) => {
  const { icon, title } = looksOf(job)
  return {
    icon,
    what:
      job.type === 'camera-copy' ? t`${job.label} · copying ${job.done} of ${job.total}` : title,
    part: partOf(job)
  }
}

export { headlineOf, JobsPanel, looksOf, partOf, StopButton, stopOf }
