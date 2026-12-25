import { t } from '@lingui/core/macro'
import { filmLength, SLOT, timelineEnd } from '@skydock/scripts/client'
import type { EditSource, FilmEdit } from '@skydock/scripts/client'
import { useState } from 'react'
import { clockOf, patchItems } from '../helpers/filmTimeline'
import type { Selected } from '../helpers/filmTimeline'
import { followPointer } from '../helpers/pointer'
import type { Tools } from '../hooks/useFilmKeyboard'
import type { FilmPlayer } from '../hooks/useFilmPlayer'
import type { Film } from '../hooks/useFilmReading'
import {
  resizedTimeline,
  setTimelineHeight,
  TIMELINE_HEIGHT,
  useTimelineHeight
} from '../hooks/useTimelineHeight'
import { useTimelineView, ZOOM } from '../hooks/useTimelineView'
import { FilmTimeline } from './film-timeline'
import { FilmToolbar } from './film-toolbar'

const SIDES = 200
const LEAST_ROOM = 600
const SHORT_FILM = 10

const zoomThatFits = (edit: FilmEdit) => {
  const room = Math.max(LEAST_ROOM, window.innerWidth - SIDES)
  return Math.min(ZOOM.max, Math.max(ZOOM.min, room / Math.max(SHORT_FILM, timelineEnd(edit))))
}

const HeightBar = ({ height }: { height: number }) => (
  <div
    role='separator'
    aria-orientation='horizontal'
    aria-label={t`Height of the timeline`}
    aria-valuenow={height}
    aria-valuemin={TIMELINE_HEIGHT.least}
    aria-valuemax={TIMELINE_HEIGHT.most}
    tabIndex={0}
    onKeyDown={(e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      e.preventDefault()
      setTimelineHeight(
        resizedTimeline(height + (e.key === 'ArrowUp' ? 1 : -1) * TIMELINE_HEIGHT.step)
      )
    }}
    onPointerDown={(e) => {
      e.preventDefault()
      followPointer(e, ({ clientY }) =>
        setTimelineHeight(resizedTimeline(height + e.clientY - clientY))
      )
    }}
    className='h-1.5 flex-none cursor-row-resize touch-none bg-well hover:bg-line focus-visible:bg-accent-soft'
  />
)

const FilmBench = ({
  edit,
  film,
  sources,
  player,
  picks,
  tools,
  ripple,
  snap,
  scratch,
  onPick,
  onGroup,
  onChange,
  onPut,
  onOpenPart
}: {
  edit: FilmEdit
  film: Film
  sources: Map<string, EditSource>
  player: FilmPlayer
  picks: Selected[]
  tools: Tools
  ripple: boolean
  snap: boolean
  scratch: boolean
  onPick: (picks: Selected[]) => void
  onGroup: () => void
  onChange: (edit: FilmEdit) => void
  onPut: (edit: FilmEdit) => void
  onOpenPart: (id: string) => void
}) => {
  const height = useTimelineHeight()
  const [pps, setPps] = useState(() => zoomThatFits(edit))
  const { at, seek } = player
  const view = useTimelineView({ pps, at, onZoom: setPps })
  return (
    <>
      <HeightBar height={height} />
      <div
        style={{ height }}
        className='flex flex-none flex-col border-t border-line'>
        <FilmToolbar
          edit={edit}
          picks={picks}
          tools={tools}
          ripple={ripple}
          snap={snap}
          pps={pps}
          onGroup={onGroup}
          onLength={(end) => onChange(patchItems(edit, [{ kind: 'clip', id: SLOT }], { end }))}
          onZoom={view.zoomTo}
        />
        <FilmTimeline
          edit={edit}
          sources={sources}
          music={film.music}
          pps={pps}
          at={at}
          view={view}
          picks={picks}
          snap={snap}
          ripple={ripple}
          onSeek={seek}
          onPick={onPick}
          onChange={onChange}
          onPut={onPut}
          onOpenPart={onOpenPart}
        />
        <div className='flex flex-none flex-wrap gap-4 border-t border-line bg-pane px-3 py-2 text-small text-ink-3'>
          <span>
            {t`Film`}{' '}
            <b className='font-mono font-medium text-ink-2'>{clockOf(filmLength(edit))}</b>
          </span>
          <span>
            {scratch
              ? t`Texts and music that end with the film stay at the end, whatever its length.`
              : t`Edited on the small copies, rendered from the clips themselves`}
          </span>
        </div>
      </div>
    </>
  )
}

export { FilmBench }
