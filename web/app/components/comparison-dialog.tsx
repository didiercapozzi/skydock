import { plural, t } from '@lingui/core/macro'
import { startOfFiles } from '@skydock/scripts/client'
import { useEffect, useRef, useState } from 'react'
import type { FileStatus, ManifestFile, ManifestGroup, ProxyFact } from '@skydock/scripts'
import { WHOLE } from '../helpers/trim'
import { Go, Mini } from './buttons'
import { FileRow, FileThumb } from './file-row'
import { Icon } from './icons'
import type { IconName } from './icons'
import { fromLocalInput, toLocalInput } from './jump-time'
import { INPUT, Modal, Spacer } from './modal'
import { dateLabel, fileKey, formatSize, getFileUrl, getThumbUrl, hhmm, isVideoFile } from './utils'
import { VideoCropper } from './video-cropper'

type Side = 'left' | 'right'

type Sides = Record<Side, string>

const OTHER = { left: 'right', right: 'left' } as const satisfies Record<Side, Side>

const written = (epoch: number) => `${dateLabel(epoch)} ${hhmm(epoch)}`

const spanOf = (files: ManifestFile[]) => {
  const times = files.map(({ mtime }) => mtime)
  const [first, last] = [Math.min(...times), Math.max(...times)]
  return `${written(first)} — ${dateLabel(first) === dateLabel(last) ? hhmm(last) : written(last)}`
}

const Clip = ({ path }: { path: string }) => {
  const video = useRef<HTMLVideoElement>(null)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [zoom, setZoom] = useState(1)
  return (
    <>
      <video
        ref={video}
        controls
        src={getFileUrl(path)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        className='h-50 max-w-full self-center rounded-corner bg-stage'
      />
      <VideoCropper
        {...WHOLE}
        readOnly
        duration={Number.isFinite(duration) ? duration : 0}
        currentTime={time}
        zoom={zoom}
        thumbSrc={(seek) => getThumbUrl(path, seek)}
        onSeek={(to) => {
          setTime(to)
          if (video.current) video.current.currentTime = to
        }}
        onCropChange={() => {}}
        onZoomChange={setZoom}
      />
    </>
  )
}

const Turn = ({
  icon,
  label,
  action,
  onClick
}: {
  icon: IconName
  label: string
  action: string
  onClick: () => void
}) => (
  <button
    type='button'
    aria-label={label}
    title={label}
    data-action={action}
    onClick={onClick}
    className='grid h-7 w-7 place-items-center rounded-corner border border-line-strong bg-pane text-ink-2 hover:bg-well hover:text-ink'>
    <Icon
      name={icon}
      size={15}
    />
  </button>
)

const JumpSide = ({
  side,
  jump: { files },
  label,
  proxies,
  place,
  onTurn
}: {
  side: Side
  jump: ManifestGroup
  label: string
  proxies: Record<string, ProxyFact>
  place: string
  onTurn: (by: -1 | 1) => void
}) => {
  const list = useRef<HTMLDivElement>(null)
  const [chosen, setChosen] = useState<string>()
  const at = Math.max(
    0,
    files.findIndex(({ id }) => id === chosen)
  )
  const file = files[at]
  const run = spanOf(files)
  const position = at + 1

  const rows = () => [...(list.current?.querySelectorAll<HTMLElement>('[data-compare-file]') ?? [])]
  const focusRow = (to: number) => {
    const all = rows()
    const row = all[Math.max(0, Math.min(all.length - 1, to))]
    row?.focus()
    row?.scrollIntoView({ block: 'nearest' })
  }
  const turn = (by: -1 | 1) => {
    onTurn(by)
    requestAnimationFrame(() => focusRow(0))
  }
  const choose = (which: number) => setChosen(files[which]?.id)
  const keys: Record<string, (from: number) => void> = {
    ArrowDown: (from) => focusRow(from + 1),
    ArrowUp: (from) => focusRow(from - 1),
    Home: () => focusRow(0),
    End: () => focusRow(files.length - 1),
    ArrowLeft: () => turn(-1),
    ArrowRight: () => turn(1),
    Enter: choose,
    ' ': choose
  }

  return (
    <div
      data-compare-side={side}
      className='flex min-w-0 flex-1 flex-col overflow-hidden'>
      <div className='border-b border-line-2 bg-well px-3 py-2.5'>
        <div className='mb-2 flex items-center gap-2'>
          <Turn
            icon='previous'
            label={t`Previous jump`}
            action={`group-prev-${side}`}
            onClick={() => onTurn(-1)}
          />
          <h3 className='min-w-0 truncate text-body font-semibold'>{label}</h3>
          <Turn
            icon='next'
            label={t`Next jump`}
            action={`group-next-${side}`}
            onClick={() => onTurn(1)}
          />
          <span className='ml-auto font-mono text-micro text-ink-3 tabular-nums'>{place}</span>
        </div>
        <p className='text-small text-ink-2'>
          {plural(files.length, { one: `# file • ${run}`, other: `# files • ${run}` })}
        </p>
      </div>

      <div
        role='listbox'
        aria-label={t`Files of ${label}`}
        ref={list}
        onKeyDown={(e) => {
          const go = keys[e.key]
          if (!go) return
          e.preventDefault()
          go(rows().findIndex((row) => row === document.activeElement))
        }}
        className='flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2'>
        {files.map((one, index) => (
          <FileRow
            key={one.id}
            data-compare-file='true'
            role='option'
            aria-selected={index === at}
            tabIndex={index === at ? 0 : -1}
            onClick={() => setChosen(one.id)}
            previewed={index === at}
            picture={<FileThumb path={one.path} />}
            name={one.filename}
            meta={<span className='tabular-nums'>{formatSize(one.size)}</span>}
          />
        ))}
      </div>

      {file && (
        <div className='flex h-80 shrink-0 flex-col gap-2 border-t border-line-2 px-4 py-3'>
          {isVideoFile(file.filename) ? (
            <Clip
              key={fileKey(file)}
              path={proxies[file.path]?.play ?? file.path}
            />
          ) : (
            <img
              src={getFileUrl(file.path)}
              alt={file.filename}
              className='min-h-0 max-w-full flex-1 self-center rounded-corner object-contain'
            />
          )}
          <p className='mt-auto shrink-0 text-small text-ink-2'>
            {t`File ${position} of ${files.length}:`}{' '}
            <span className='font-mono text-ink'>{file.filename}</span>
            {' · '}
            <span className='text-ink'>{written(file.mtime)}</span>
          </p>
        </div>
      )}
    </div>
  )
}

const MergeDate = ({
  sides,
  onMerge,
  onClose
}: {
  sides: { side: Side; label: string; jump: ManifestGroup }[]
  onMerge: (anchorEpoch: number) => void
  onClose: () => void
}) => {
  const [choice, setChoice] = useState<Side | 'custom'>('left')
  const [typed, setTyped] = useState(() => toLocalInput(startOfFiles(sides[0]?.jump.files ?? [])))
  const [day = '', time = ''] = typed.split('T')
  const picked = sides.find(({ side }) => side === choice)
  const anchor = picked ? startOfFiles(picked.jump.files) : fromLocalInput(typed)
  const row = (which: Side | 'custom', name: string) => (
    <label
      key={which}
      className='flex cursor-pointer items-center gap-2 rounded-corner border border-line-2 px-3 py-2 text-body text-ink hover:bg-well has-checked:border-pick has-checked:bg-pick-soft'>
      <input
        type='radio'
        name='merge-date'
        data-date-choice={which}
        checked={choice === which}
        onChange={() => setChoice(which)}
      />
      {name}
    </label>
  )
  return (
    <Modal
      label={t`Merge date`}
      title={t`Merge date`}
      onClose={onClose}
      footer={
        <>
          <Spacer />
          <Mini onClick={onClose}>{t`Cancel`}</Mini>
          <Go
            disabled={anchor === null}
            onClick={() => anchor !== null && onMerge(anchor)}>
            {t`Confirm merge`}
          </Go>
        </>
      }>
      <p className='m-0 text-body text-ink-2'>
        {t`When did the merged jump start? Every file moves by the same amount.`}
      </p>
      {sides.map(({ side, label, jump }) => row(side, `${label} — ${jump.day}`))}
      {row('custom', t`Custom`)}
      {choice === 'custom' && (
        <div className='flex gap-2 pl-7'>
          <input
            type='date'
            aria-label={t`Day`}
            data-custom-date='true'
            value={day}
            onChange={(e) => setTyped(`${e.target.value}T${time}`)}
            className={INPUT}
          />
          <input
            type='time'
            aria-label={t`Time`}
            data-custom-time='true'
            value={time.slice(0, 5)}
            onChange={(e) => setTyped(`${day}T${e.target.value}`)}
            className={INPUT}
          />
        </div>
      )}
    </Modal>
  )
}

const ComparisonDialog = ({
  jumps,
  shown,
  labels,
  proxies,
  statusOf,
  onShow,
  onClose,
  onMerge
}: {
  jumps: ManifestGroup[]
  shown: Sides
  labels: Map<string, string>
  proxies: Record<string, ProxyFact>
  statusOf: (file: ManifestFile) => FileStatus
  onShow: (shown: Sides) => void
  onClose: () => void
  onMerge: (leftId: string, rightId: string, anchorEpoch: number) => void
}) => {
  const box = useRef<HTMLDivElement>(null)
  const [dating, setDating] = useState(false)
  const sides = (['left', 'right'] as const).flatMap((side) => {
    const jump = jumps.find(({ id }) => id === shown[side])
    return jump ? [{ side, jump, label: labels.get(jump.id) ?? jump.label }] : []
  })
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[data-compare-file][tabindex="0"]')?.focus()
  }, [])

  const turn = (side: Side, by: -1 | 1) => {
    const others = jumps.filter(({ id }) => id !== shown[OTHER[side]])
    const from = others.findIndex(({ id }) => id === shown[side])
    const next = others[(from + by + others.length) % others.length]
    if (next) onShow({ ...shown, [side]: next.id })
  }

  return (
    <Modal
      data-comparison-dialog='true'
      label={t`Compare jumps`}
      title={t`Compare jumps`}
      full
      onClose={onClose}
      footer={
        <>
          <Spacer />
          <Mini onClick={onClose}>{t`Close`}</Mini>
          <Go
            disabled={sides.some(({ jump }) =>
              jump.files.some((file) => statusOf(file) !== 'local')
            )}
            onClick={() => setDating(true)}>
            {t`Merge`}
          </Go>
        </>
      }>
      <div
        ref={box}
        className='flex flex-1 divide-x divide-line overflow-hidden'>
        {sides.map(({ side, jump, label }) => (
          <JumpSide
            key={side}
            side={side}
            jump={jump}
            label={label}
            proxies={proxies}
            place={`${jumps.indexOf(jump) + 1} / ${jumps.length}`}
            onTurn={(by) => turn(side, by)}
          />
        ))}
      </div>
      {dating && (
        <MergeDate
          sides={sides}
          onMerge={(anchor) => onMerge(shown.left, shown.right, anchor)}
          onClose={() => setDating(false)}
        />
      )}
    </Modal>
  )
}

export { ComparisonDialog }
export type { Sides }
