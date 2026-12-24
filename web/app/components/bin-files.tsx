import { plural, t } from '@lingui/core/macro'
import { useState } from 'react'
import { binAnswerSchema } from '../../../packages/skydock-scripts/src/binEntry'
import type { BinAnswer, BinBatch } from '../../../packages/skydock-scripts/src/binEntry'
import { isVideoFile } from '@skydock/scripts/client'
import { routingEngine } from '../helpers/routing'
import { usePicked } from '../hooks/usePicked'
import { useLoaded } from '../hooks/useLoaded'
import { Go } from './buttons'
import { Empty, Looking, Problem } from './blurbs'
import { FileGroup, FileRow, Thumb } from './file-row'
import { Icon } from './icons'
import { Spacer } from './modal'
import { dateLabel, formatSize, getThumbUrl, hhmm } from './utils'

const fromWhere = (batch: BinBatch) => {
  const camera = batch.camera
  const montage = batch.montage
  const dropzone = batch.dropzone ?? ''
  return batch.from === 'fresh'
    ? t`Put in the bin from Fresh files`
    : batch.from === 'dropzone'
      ? t`Taken out of the dropzone ${dropzone}`
      : batch.from === 'montage'
        ? montage
          ? t`Taken out of the montage ${montage}`
          : t`Taken out of a montage`
        : batch.from === 'camera'
          ? camera
            ? t`Deleted from the camera ${camera}`
            : t`Deleted from the camera`
          : batch.folder
}

const pickLabel = (name: string) => t`Pick ${name}`

const BinFiles = ({
  stamp,
  query = '',
  bringing,
  onBringBack
}: {
  stamp: unknown
  query?: string
  bringing: boolean
  onBringBack: (paths: string[]) => void
}) => {
  const { picked, setPicked, toggle } = usePicked()
  const { data: answered, problem } = useLoaded({
    load: () => routingEngine.loader({ url: '/api/bin' }),
    schema: binAnswerSchema,
    failed: t`What is in the bin could not be read.`,
    stamp,
    paused: bringing
  })
  const [asked, setAsked] = useState<{ among: BinAnswer; paths: string[] }>()
  const leaving = asked && asked.among === answered ? asked.paths : []
  const needle = query.trim().toLowerCase()
  const batches = (answered?.batches ?? [])
    .map((batch) => ({
      ...batch,
      files: batch.files.filter(
        ({ path, name }) => !leaving.includes(path) && name.toLowerCase().includes(needle)
      )
    }))
    .filter((batch) => batch.files.length > 0)
  const files = batches.flatMap((b) => b.files)
  const chosen = files.filter((f) => picked.has(f.path))
  const count = files.length
  const picks = chosen.length

  return (
    <section
      aria-label={t`In the bin`}
      className='flex flex-col gap-3'>
      <div className='flex min-h-control-sm flex-wrap items-center gap-2'>
        {answered && (
          <span className='text-lead font-medium text-ink-3'>
            {plural(count, { one: '# file', other: '# files' })} ·{' '}
            {formatSize(files.reduce((n, f) => n + f.size, 0))}
          </span>
        )}
        <Spacer />
        {picks > 0 && (
          <span className='text-body text-ink-2'>
            <b className='font-semibold text-ink'>{t`${picks} picked`}</b> ·{' '}
            {formatSize(chosen.reduce((n, f) => n + f.size, 0))}
          </span>
        )}
        <Go
          disabled={chosen.length === 0 || bringing}
          title={t`Back into the originals, under the day each was shot, and into Fresh files`}
          onClick={() => {
            const paths = chosen.map((f) => f.path)
            onBringBack(paths)
            if (answered) setAsked({ among: answered, paths: [...leaving, ...paths] })
            setPicked(new Set())
          }}>
          {bringing
            ? t`Bringing back…`
            : chosen.length > 0
              ? t`Bring ${plural(picks, { one: '# file', other: '# files' })} back to Fresh files`
              : t`Bring back to Fresh files`}
        </Go>
      </div>
      {answered && (
        <p className='m-0 flex items-center gap-2.5 rounded-corner bg-well px-3 py-2 text-body font-medium text-ink-2'>
          <Icon
            name='bin'
            size={14}
            className='text-ink-3'
          />
          <span className='min-w-0'>
            {t`SkyDock never empties the bin. To delete these files for good, remove them yourself from`}{' '}
            <code className='font-mono text-small break-all text-ink'>{answered.dir}</code>
          </span>
        </p>
      )}
      {problem && <Problem>{problem}</Problem>}
      {answered === null && !problem ? (
        <Looking>{t`Looking in the bin…`}</Looking>
      ) : answered && batches.length === 0 ? (
        <Empty>{needle ? t`Nothing here matches that.` : t`The bin is empty.`}</Empty>
      ) : (
        batches.map((batch) => (
          <FileGroup
            key={batch.folder}
            title={fromWhere(batch)}
            count={`${dateLabel(batch.at)} ${hhmm(batch.at)} · ${plural(batch.files.length, { one: '# file', other: '# files' })}`}>
            {batch.files.map((file) => (
              <FileRow
                key={file.path}
                onClick={() => toggle(file.path)}
                picked={picked.has(file.path)}
                pick={{ label: pickLabel(file.name), onPick: () => toggle(file.path) }}
                picture={<Thumb src={getThumbUrl(file.path, isVideoFile(file.path) ? 1 : 0, 64)} />}
                name={file.name}
                meta={
                  <span className='tabular-nums'>
                    {dateLabel(file.mtime)} {hhmm(file.mtime)} · {formatSize(file.size)}
                  </span>
                }
              />
            ))}
          </FileGroup>
        ))
      )}
    </section>
  )
}

export { BinFiles }
