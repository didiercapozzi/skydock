import { plural, t } from '@lingui/core/macro'
import {
  CRF_RANGE,
  DEFAULT_FPS,
  estimatedBytes,
  estimateKey,
  filmLength,
  OUTPUT_CRF,
  OUTPUT_FPS,
  sizeWords,
  timelineEnd
} from '@skydock/scripts/client'
import type { EditSource, FilmEdit } from '@skydock/scripts/client'
import { useState } from 'react'
import { z } from 'zod'
import { clockOf } from '../helpers/filmTimeline'
import { routingEngine } from '../helpers/routing'
import { useJobs } from '../hooks/liveStore'
import type { Job } from '../hooks/liveStore'
import type { Film } from '../hooks/useFilmReading'
import { useLoaded } from '../hooks/useLoaded'
import { leftWords, useTimeLeft } from '../hooks/useTimeLeft'
import { Go, Mini, Seg } from './buttons'
import { Slider, Titled } from './film-fields'
import { Icon } from './icons'
import { partOf, StopButton, stopOf } from './jobs-panel'

const SIZE_AFTER = 600
const FORMAT_NAMES = { h264: 'H.264', h265: 'H.265', av1: 'AV1' } as const

const estimateSchema = z.object({
  estimate: z.array(z.object({ crf: z.number(), bytesPerSecond: z.number() })).nullable()
})

const useFilmRender = (groupId: string, running: boolean) => {
  const [seen, setSeen] = useState(false)
  const job = useJobs().find((one) => one.type === 'render' && one.groupIds?.includes(groupId))
  if (job && !seen) setSeen(true)
  return {
    job,
    rendering: job ? job.stage !== 'failed' : running && !seen,
    done: seen && !job
  }
}

type Rendering = ReturnType<typeof useFilmRender>

const Going = ({ job }: { job: Job }) => {
  const part = partOf(job)
  const left = useTimeLeft(part)
  const stop = stopOf(job)
  return (
    <span className='flex items-center gap-1.5 text-small text-ink-3'>
      <span>
        {t`Rendering the film · ${Math.round(part * 100)}%`}
        {left !== null && ` · ${leftWords(left)}`}
      </span>
      {stop && <StopButton stop={stop} />}
    </span>
  )
}

const RenderStatus = ({ render: { job, rendering, done } }: { render: Rendering }) =>
  job ? (
    rendering ? (
      <Going
        key={job.id}
        job={job}
      />
    ) : (
      <span className='text-small text-local'>{job.reason}</span>
    )
  ) : rendering ? (
    <span className='text-small text-ink-3'>{t`A render is running`}</span>
  ) : (
    done && <span className='text-small text-up'>{t`The film is rendered`}</span>
  )

const RenderPanel = ({
  groupId,
  film,
  edit,
  sources,
  render: { rendering, done },
  onChange,
  onRender,
  onBack
}: {
  groupId: string
  film: Film
  edit: FilmEdit
  sources: Map<string, EditSource>
  render: Rendering
  onChange: (edit: FilmEdit) => void
  onRender: () => void
  onBack: () => void
}) => {
  const { data, problem } = useLoaded({
    of: estimateKey(groupId, edit),
    load: async (signal) => {
      await new Promise((resolve) => setTimeout(resolve, SIZE_AFTER))
      return signal.aborted
        ? null
        : routingEngine.action({
            url: '/api/edit',
            searchParamsArgs: { groupId },
            actionArgs: { intent: 'estimate', groupId, edit }
          })
    },
    schema: estimateSchema,
    failed: ''
  })
  const { format = 'h264', fps = DEFAULT_FPS } = edit.output ?? {}
  const crf = edit.output?.crf ?? OUTPUT_CRF[format]
  const { least, most } = CRF_RANGE
  const heard =
    edit.music.length > 0 ||
    edit.clips.some((clip) => clip.sound && sources.get(clip.name)?.sound === true)
  const size = data?.estimate && estimatedBytes(data.estimate, crf, timelineEnd(edit), heard)
  const output = (change: FilmEdit['output']) =>
    onChange({ ...edit, output: { ...edit.output, ...change } })
  return (
    <>
      <h3 className='m-0 text-lead font-semibold'>{t`Render the film`}</h3>
      <p className='m-0 text-body text-ink-2'>
        {t`${plural(edit.clips.length, { one: '# clip', other: '# clips' })} · ${clockOf(filmLength(edit))}`}
      </p>
      {film.formats.length > 1 && (
        <Titled label={t`Format`}>
          <Seg
            label={t`Format`}
            wide
            value={format}
            options={film.formats.map((one) => [one, FORMAT_NAMES[one]] as const)}
            onPick={(chosen) => output({ format: chosen, crf: undefined })}
          />
        </Titled>
      )}
      <Titled label={t`Frame rate`}>
        <Seg
          label={t`Frame rate`}
          wide
          value={String(fps)}
          options={OUTPUT_FPS.map((rate) => [String(rate), String(rate)] as const)}
          onPick={(rate) => output({ fps: Number(rate) })}
        />
      </Titled>
      <Slider
        label={t`Quality`}
        value={least + most - crf}
        min={least}
        max={most}
        step={1}
        shown={`${Math.round(((most - crf) / (most - least)) * 100)}%`}
        onChange={(value) => output({ crf: least + most - value })}
      />
      <p className='m-0 flex justify-between text-small text-ink-3'>
        <span>{t`Smallest file`}</span>
        <span>{t`Best quality`}</span>
      </p>
      {!data && problem === null && (
        <p className='m-0 text-body text-ink-3'>{t`Estimating the size…`}</p>
      )}
      {size && <p className='m-0 text-body font-medium text-ink'>{t`About ${sizeWords(size)}`}</p>}
      <Go
        disabled={edit.clips.length === 0 || rendering}
        title={t`Render the film into the montage’s folder, from the processed copies`}
        onClick={onRender}>
        <Icon
          name='download'
          size={14}
        />
        {film.film || done ? t`Render again` : t`Render the film`}
      </Go>
      <Mini onClick={onBack}>{t`Back to the film`}</Mini>
    </>
  )
}

export { RenderPanel, RenderStatus, useFilmRender }
export type { Rendering }
