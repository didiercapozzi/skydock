import { t } from '@lingui/core/macro'
import { fadeInto, SLOT } from '@skydock/scripts/client'
import type { FilmEdit } from '@skydock/scripts/client'
import { useState } from 'react'
import { keyLabel } from '../helpers/filmKeys'
import type { FilmAction } from '../helpers/filmKeys'
import { fadeBlock, isGrouped, musicFadeBlock, musicFadeOf } from '../helpers/filmTimeline'
import type { Selected } from '../helpers/filmTimeline'
import type { Tools } from '../hooks/useFilmKeyboard'
import { useFilmKeys } from '../hooks/useFilmKeys'
import { ZOOM } from '../hooks/useTimelineView'
import { Mini } from './buttons'
import { fadeWhy } from './film-inspector'
import { Icon } from './icons'

const LENGTH = { min: 5, max: 3600 }

const crossfadeOf = (edit: FilmEdit, picked: Selected | undefined) => {
  if (picked?.kind === 'clip') {
    const blocked = fadeBlock(edit, picked.id)
    const index = edit.clips.findIndex((one) => one.id === picked.id)
    return { off: blocked !== null, on: fadeInto(edit.clips, index) > 0, why: fadeWhy(blocked) }
  }
  if (picked?.kind !== 'music')
    return {
      off: true,
      on: false,
      why: t`Pick a clip or a piece of music to crossfade it with the one before it`
    }
  const off = musicFadeBlock(edit, picked.id) !== null
  return {
    off,
    on: musicFadeOf(edit, picked.id).on,
    why: off
      ? t`There is no piece of music before this one to crossfade with`
      : t`Crossfade the picked piece with the piece before it`
  }
}

const Tool = ({
  action,
  tools,
  title,
  icon,
  pressed,
  children
}: {
  action: FilmAction
  tools: Tools
  title: string
  icon?: React.ComponentProps<typeof Icon>['name']
  pressed?: boolean
  children: string
}) => {
  const keys = useFilmKeys()[action].map(keyLabel)
  const { off, run } = tools[action]
  return (
    <Mini
      pressed={pressed}
      disabled={off}
      title={keys.length > 0 ? `${title} (${keys.join(', ')})` : title}
      keys={keys.join(' ') || undefined}
      onClick={run}>
      {icon && (
        <Icon
          name={icon}
          size={13}
        />
      )}
      {children}
    </Mini>
  )
}

const FilmLength = ({
  seconds,
  onChange
}: {
  seconds: number
  onChange: (seconds: number) => void
}) => {
  const [typed, setTyped] = useState<string | null>(null)
  const fits = (length: number) => length >= LENGTH.min && length <= LENGTH.max
  const wrong = typed !== null && !fits(Number(typed))
  return (
    <>
      <label className='inline-flex items-center gap-1.5 text-small text-ink-3'>
        {t`Film length (seconds)`}
        <input
          type='number'
          min={LENGTH.min}
          max={LENGTH.max}
          step={1}
          value={typed ?? String(seconds)}
          aria-invalid={wrong}
          onChange={({ target: { value } }) => {
            const length = Math.round(Number(value))
            setTyped(value)
            if (fits(length)) onChange(length)
          }}
          onBlur={() => setTyped(null)}
          className='h-control-sm w-20 rounded-corner border border-line-strong bg-pane px-2 text-body text-ink aria-invalid:border-local'
        />
      </label>
      {wrong && (
        <span
          role='alert'
          className='text-small text-local'>
          {t`Between ${LENGTH.min} and ${LENGTH.max} seconds`}
        </span>
      )}
    </>
  )
}

const FilmToolbar = ({
  edit,
  picks,
  tools,
  ripple,
  snap,
  pps,
  onGroup,
  onLength,
  onZoom
}: {
  edit: FilmEdit
  picks: Selected[]
  tools: Tools
  ripple: boolean
  snap: boolean
  pps: number
  onGroup: () => void
  onLength: (seconds: number) => void
  onZoom: (pps: number) => void
}) => {
  const slot = edit.clips.find((one) => one.id === SLOT)
  const crossfade = crossfadeOf(edit, picks[0])
  return (
    <div className='flex min-h-12 flex-none flex-wrap items-center gap-1.5 border-b border-line bg-pane px-2.5 py-1.5'>
      <Mini
        pressed
        title={t`Select (the tool the editor is always in)`}>
        <Icon
          name='select'
          size={13}
        />
        {t`Select`}
      </Mini>
      <Tool
        action='cut'
        tools={tools}
        icon='scissors'
        title={t`Cut at playhead`}>
        {t`Cut at playhead`}
      </Tool>
      <Mini
        disabled={picks.length < 2 || !picks.every(isGrouped)}
        title={t`Shift-click texts and pictures on the timeline, then group them to move together`}
        onClick={onGroup}>
        {t`Group`}
      </Mini>
      <Tool
        action='delete'
        tools={tools}
        icon='bin'
        title={t`Delete the picked item`}>
        {t`Delete`}
      </Tool>
      <Tool
        action='marker'
        tools={tools}
        icon='plus'
        title={t`Add a marker at the playhead, on the picked clip or piece of music`}>
        {t`Marker`}
      </Tool>
      <Tool
        action='fade'
        tools={tools}
        icon='fade'
        pressed={crossfade.on}
        title={crossfade.why}>
        {t`Crossfade`}
      </Tool>
      <span className='h-4.5 w-px flex-none bg-line' />
      <Tool
        action='ripple'
        tools={tools}
        pressed={ripple}
        title={t`Changing the video pulls the text and the music after it along`}>
        {t`Ripple`}
      </Tool>
      <Tool
        action='snap'
        tools={tools}
        pressed={snap}
        title={t`Snap texts and music to the playhead, the cuts, the jump marks and each other, and a trimmed clip edge to the jump marks`}>
        {t`Snap`}
      </Tool>
      <span className='flex-1' />
      {slot && (
        <FilmLength
          seconds={slot.end}
          onChange={onLength}
        />
      )}
      <label className='inline-flex items-center gap-1.5 text-small text-ink-3'>
        {t`Zoom`}
        <input
          type='range'
          aria-label={t`Zoom the timeline`}
          min={ZOOM.min}
          max={ZOOM.max}
          step={1}
          value={pps}
          onChange={(e) => onZoom(Number(e.target.value))}
          className='w-24 accent-accent'
        />
      </label>
    </div>
  )
}

export { crossfadeOf, FilmToolbar }
