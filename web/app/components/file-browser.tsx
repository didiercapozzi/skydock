import { plural, t } from '@lingui/core/macro'
import { useState } from 'react'
import { isMontage, offGap, startOfFiles } from '@skydock/scripts/client'
import type { FileStatus, ManifestFile } from '@skydock/scripts'
import { dayLabel } from '../helpers/jumps'
import type { Card, DayOfFiles } from '../helpers/sections'
import { useBoard } from '../hooks/useBoardModel'
import type { Folder } from '../hooks/useFolder'
import type { Selection } from '../hooks/useSelection'
import { FileList, kindOf, newestFirst } from './file-list'
import { Icon } from './icons'
import { StepMeter, todoOf } from './montage-steps'
import { MontageAbove, MontageActions } from './montage-view'
import { Slices } from './slices'
import { kindsSaid } from './kinds'
import { dateLabel, hhmm, shortDate, weekday } from './utils'

const TAGS = {
  local: 'text-local',
  proc: 'text-proc',
  up: 'text-up',
  lock: 'text-lock'
}

const Tag = ({ tone, children }: { tone: keyof typeof TAGS; children: string }) => (
  <span
    className={`inline-flex h-chip items-center gap-1.5 rounded-full bg-pane px-2.25 text-micro font-bold whitespace-nowrap shadow-hairline before:size-1.5 before:rounded-full before:bg-current before:content-[''] ${TAGS[tone]}`}>
    {children}
  </span>
)

const progressTag = (files: ManifestFile[], statusOf: (file: ManifestFile) => FileStatus) => {
  const local = files.filter((f) => statusOf(f) === 'local').length
  const processed = files.filter((f) => statusOf(f) === 'processed').length
  if (local > 0) return <Tag tone='local'>{t`${local} to process`}</Tag>
  if (processed > 0) return <Tag tone='proc'>{t`${processed} to upload`}</Tag>
  return <Tag tone='up'>{t`uploaded`}</Tag>
}

const counts = (files: ManifestFile[]) => {
  const videos = files.filter((file) => kindOf(file) === 'video').length
  const photos = files.length - videos
  return t`${plural(videos, { one: '# video', other: '# videos' })} · ${plural(photos, { one: '# photo', other: '# photos' })}`
}

const DaySection = ({
  day: { key: day, files },
  children
}: {
  day: DayOfFiles
  children: React.ReactNode
}) => {
  const { statusOf } = useBoard()
  const done = files.every((file) => file.freed || statusOf(file) === 'uploaded')
  const [shown, setShown] = useState(!done)
  if (done && !shown)
    return (
      <button
        type='button'
        aria-expanded={false}
        onClick={() => setShown(true)}
        className='my-1.5 flex w-full items-center gap-3 rounded-corner border-0 bg-well px-4.5 py-3.5 text-left font-semibold text-ink-2 hover:bg-line'>
        <Icon
          name='check'
          size={16}
          weight={2.6}
          className='text-up'
        />
        <span>{dayLabel(day, true)}</span>
        <span className='font-medium text-ink-3'>
          {plural(files.length, {
            one: '# file, on the storage',
            other: '# files, on the storage'
          })}
        </span>
        <Icon
          name='next'
          size={14}
          className='ml-auto rotate-90 text-ink-3'
        />
      </button>
    )
  return (
    <section>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1 pt-3.5 pb-2.5'>
        <span className='text-lead font-bold text-ink'>{dayLabel(day, true)}</span>
        <span className='text-body font-medium text-ink-3'>
          {plural(files.length, { one: '# file', other: '# files' })}
        </span>
        <span className='self-center'>{progressTag(files, statusOf)}</span>
        {done && (
          <button
            type='button'
            aria-label={t`Fold this day`}
            title={t`Fold this day`}
            onClick={() => setShown(false)}
            className='ml-auto grid size-7 place-items-center rounded-corner border-0 bg-transparent text-ink-3 hover:bg-well hover:text-ink'>
            <Icon
              name='next'
              size={14}
              className='-rotate-90'
            />
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

const JumpCard = ({
  card: { files, group, label },
  open,
  onOpen,
  onCompare
}: {
  card: Extract<Card, { kind: 'jump' }>
  open: boolean
  onOpen: () => void
  onCompare?: () => void
}) => {
  const { board, drag, progressOf } = useBoard()
  const frozen = group.freed !== undefined
  const strays = offGap(group.files).size
  const over = drag.overTarget === `group:${group.id}`
  const from = startOfFiles(group.files)
  const progress = progressOf(group)
  return (
    <div
      {...drag.groupDropTarget(group.id)}
      role='button'
      tabIndex={0}
      aria-pressed={open}
      aria-label={`${label}, ${dateLabel(from)} ${hhmm(from)}, ${counts(files)}`}
      draggable={!frozen}
      onDragStart={(e) => {
        if (e.target !== e.currentTarget) return
        e.stopPropagation()
        drag.startJumpDrag(group.id, e)
      }}
      onClick={(e) => (onCompare && (e.ctrlKey || e.metaKey) ? onCompare() : onOpen())}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        onOpen()
      }}
      title={
        frozen
          ? t`Click to list its files`
          : t`Click to list its files · ⌘/ctrl-click a second jump to compare the two · drop files here to move them into it, holding alt to copy them instead · drag onto a folder to file the whole jump`
      }
      className={`relative flex w-full flex-col overflow-hidden rounded-corner bg-pane text-left ${
        frozen ? 'cursor-pointer' : 'cursor-grab'
      } ${over ? 'shadow-ring-pick' : open ? 'shadow-picked' : 'shadow-soft'}`}>
      <Slices
        files={frozen ? [] : files}
        proxies={board.proxies}
        width={320}
        className='h-22'
      />
      <span className='pointer-events-none flex min-h-14.5 items-center justify-between gap-2 px-3.5 py-2'>
        <span className='min-w-0'>
          <b className='block truncate font-display text-subhead font-semibold tracking-title'>
            {label}
          </b>
          <span className='block truncate text-body text-ink-3'>
            {weekday(new Date(from * 1000), 'short')} {shortDate(from)} · {hhmm(from)} ·{' '}
            {kindsSaid(files, ', ')}
          </span>
        </span>
        <span className='flex flex-none flex-col items-end gap-1'>
          {frozen ? (
            <Tag tone='lock'>{t`storage only`}</Tag>
          ) : progress ? (
            <Tag tone={progress.next ? 'local' : 'up'}>{todoOf(progress) ?? t`done`}</Tag>
          ) : (
            <Tag tone='local'>{t`to file`}</Tag>
          )}
          {strays > 0 && (
            <span
              title={plural(strays, {
                one: '# file more than 15 minutes from the rest of this jump — the gap rule would not have put it here',
                other:
                  '# files more than 15 minutes from the rest of this jump — the gap rule would not have put them here'
              })}
              className='pointer-events-auto inline-flex h-chip items-center rounded-full bg-changed-soft px-2.25 text-micro font-bold whitespace-nowrap text-changed'>
              ⧗ {t`${strays} off the gap`}
            </span>
          )}
        </span>
      </span>
      {progress && (
        <span className='px-3.5 pb-2.5'>
          <StepMeter progress={progress} />
        </span>
      )}
    </div>
  )
}

const LooseCard = ({
  files,
  open,
  onOpen
}: {
  files: ManifestFile[]
  open: boolean
  onOpen: () => void
}) => (
  <button
    type='button'
    aria-pressed={open}
    aria-label={`${t`Loose files`}, ${counts(files)}`}
    title={t`Click to list its files`}
    onClick={onOpen}
    className={`relative flex h-37.5 w-full cursor-pointer flex-col justify-between overflow-hidden rounded-corner border-2 border-dashed border-line-strong bg-transparent p-3 text-left text-ink-3 hover:border-ink-3 ${
      open ? 'shadow-picked' : ''
    }`}>
    <span className='text-small font-semibold'>
      {plural(files.length, { one: '# file', other: '# files' })}
    </span>
    <b className='font-display text-subhead font-bold tracking-title'>{t`Loose`}</b>
  </button>
)

const FileBrowser = ({
  folder,
  selection,
  alone,
  tabbed,
  empty,
  onOpenFile,
  onCompare
}: {
  folder: Folder
  selection: Selection
  alone: boolean
  tabbed: boolean
  empty: string
  onOpenFile: (file: ManifestFile) => void
  onCompare: (left: string, right: string) => void
}) => {
  const { board, deliveredName, drag, statusContext, view } = useBoard()
  const { cards, days, groups, jump, kind, look, open } = folder
  const strays = new Set(groups.flatMap(({ files }) => [...offGap(files)]))
  const list = (files: ManifestFile[], prepared = false) => (
    <FileList
      files={files}
      kind={kind}
      shape={view}
      prepared={prepared}
      picked={selection.pickedFiles}
      previewed={selection.previewed}
      statusContext={statusContext}
      proxies={board.proxies}
      offGap={strays}
      sortKey={newestFirst}
      deliveredName={deliveredName}
      onFile={selection.clickFile}
      onPick={selection.pickFile}
      onOpen={onOpenFile}
      onDragFile={(file, e) => drag.startFileDrag(file, selection.pickedFiles, e)}
    />
  )
  const show = ({ key }: Card) => {
    look({ card: key })
    selection.clear()
  }

  if (days.length > 0)
    return (
      <div className='@container'>
        {days.map((day) => (
          <DaySection
            key={day.key}
            day={day}>
            {list(day.files)}
          </DaySection>
        ))}
      </div>
    )
  if (cards.length === 0)
    return (
      <div className='mt-3 rounded-corner border-2 border-dashed border-line-strong px-4 py-7 text-center font-medium text-ink-3'>
        {empty}
      </div>
    )

  const montage = open?.kind === 'jump' && isMontage(open.group) ? open.group : undefined
  const label = open?.kind === 'jump' ? open.label : t`Loose files`
  return (
    <div className='@container flex flex-col gap-6'>
      {!alone && (
        <div className='grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4'>
          {cards.map((card) =>
            card.kind === 'jump' ? (
              <JumpCard
                key={card.key}
                card={card}
                open={card.key === open?.key}
                onOpen={() => show(card)}
                onCompare={
                  jump && jump.id !== card.group.id
                    ? () => onCompare(jump.id, card.group.id)
                    : undefined
                }
              />
            ) : (
              <LooseCard
                key={card.key}
                files={card.files}
                open={card.key === open?.key}
                onOpen={() => show(card)}
              />
            )
          )}
        </div>
      )}
      {open && (
        <section
          key={open.key}
          aria-label={label}
          className='flex flex-col gap-4.5'>
          {montage && <MontageActions group={montage} />}
          {montage && (
            <MontageAbove
              group={montage}
              tabbed={tabbed}
            />
          )}
          {!montage?.freed && (
            <>
              <div className='flex items-center gap-3 font-display text-title font-semibold tracking-title'>
                {montage ? <h3 className='m-0 text-title font-semibold'>{t`Its files`}</h3> : label}
                <span className='inline-flex h-6 items-center rounded-full bg-well px-2.5 font-sans text-small font-bold tracking-normal text-ink-2'>
                  {open.kind === 'loose'
                    ? t`in no jump · ${open.files.length}`
                    : counts(open.files)}
                </span>
              </div>
              {list(open.files, montage !== undefined)}
            </>
          )}
        </section>
      )}
    </div>
  )
}

export { FileBrowser }
