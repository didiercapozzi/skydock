import { plural, t } from '@lingui/core/macro'
import {
  clipLength,
  fadeInOf,
  fadeInto,
  fadeOutOf,
  layerFadesOf,
  musicFadesOf,
  SLOT,
  speedOf,
  textFadesOf,
  timelineEnd
} from '@skydock/scripts/client'
import type { EditSource, FilmEdit, MusicSource } from '@skydock/scripts/client'
import { Fragment, useEffect, useState } from 'react'
import { addClip } from '../helpers/filmItems'
import {
  clockOf,
  FADE,
  fadeBlock,
  fadeMost,
  hasItem,
  heardIn,
  itemsOf,
  markersWithin,
  musicStretches,
  nearestBoundary,
  overlapsOf,
  patchItems,
  placed,
  setFade,
  withGroups
} from '../helpers/filmTimeline'
import type { Overlap, Placed, Selected } from '../helpers/filmTimeline'
import { markName } from '../helpers/moments'
import { followPointer } from '../helpers/pointer'
import { useTimelineHands } from '../hooks/useTimelineHands'
import type { TimelineHands } from '../hooks/useTimelineHands'
import { HEAD } from '../hooks/useTimelineView'
import type { TimelineView } from '../hooks/useTimelineView'
import { Icon } from './icons'
import {
  Block,
  Edge,
  FadeHandle,
  Lane,
  MarkerFlag,
  MusicEnvelope,
  OverlapBand,
  Ramps,
  SeamButton,
  SeamMenu,
  StackedLane,
  Thumbs
} from './timeline-parts'

const RULER = 28
const SWEEP_FROM = 4
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120]
const TICK_ROOM = 70
const WIDEST = 8000
const AFTER_THE_END = 240
const CLIP_DRAG = 'skydock/clip'
const NOT_EMPTY = '[data-item], [data-seam], button, input, [role=slider]'
const GRIP = 'after:absolute after:inset-y-[30%] after:w-0.5 after:rounded-corner after:bg-accent'

type Tracks = {
  edit: FilmEdit
  sources: Map<string, EditSource>
  pps: number
  picks: Selected[]
  ripple: boolean
  hands: TimelineHands
  onPick: (picks: Selected[]) => void
  onChange: (edit: FilmEdit) => void
}

const fromStart = ({ clientX }: { clientX: number }, lane: Element, pps: number) =>
  Math.max(0, (clientX - lane.getBoundingClientRect().left) / pps)

const Fades = ({
  item,
  name,
  fadeIn,
  fadeOut,
  pps,
  picks,
  hands
}: Pick<Tracks, 'pps' | 'picks' | 'hands'> & {
  item: Selected
  name: string
  fadeIn: number | false
  fadeOut: number | false
}) =>
  (['fadeIn', 'fadeOut'] as const).map((side) => {
    const seconds = side === 'fadeIn' ? fadeIn : fadeOut
    return (
      seconds !== false && (
        <FadeHandle
          key={side}
          side={side}
          name={name}
          seconds={seconds}
          pps={pps}
          shown={hasItem(picks, item)}
          {...hands.fade(item, side, seconds)}
        />
      )
    )
  })

const Ruler = ({
  at,
  total,
  pps,
  view,
  onSeek
}: {
  at: number
  total: number
  pps: number
  view: TimelineView
  onSeek: (t: number) => void
}) => {
  const step = STEPS.find((one) => one * pps >= TICK_ROOM) ?? 300
  const ticks = Math.floor(Math.max(total * pps + AFTER_THE_END, WIDEST) / pps / (step / 2)) + 1
  return (
    <div className='sticky top-0 z-20 flex h-7 border-b border-line bg-well'>
      <span
        style={{ width: HEAD }}
        className='sticky left-0 z-10 flex-none border-r border-line bg-well'
      />
      <div
        role='slider'
        tabIndex={0}
        aria-label={t`Timeline ruler`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={at}
        onPointerDown={(e) => {
          const lane = e.currentTarget
          onSeek(fromStart(e, lane, pps))
          view.drag(e, (_, event) => onSeek(fromStart(event, lane, pps)))
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          onSeek(at + (e.key === 'ArrowLeft' ? -1 : 1))
        }}
        className='relative flex-1 cursor-pointer overflow-hidden'>
        {Array.from({ length: ticks }, (_, tick) => (
          <span
            key={tick}
            style={{ left: (tick * step * pps) / 2 }}
            className={`absolute bottom-0 border-l border-line-strong pl-1 font-mono text-micro text-ink-3 tabular-nums ${
              tick % 2 === 0 ? 'top-0' : 'top-5'
            }`}>
            {tick % 2 === 0 && clockOf((tick * step) / 2).replace(/\.0$/, '')}
          </span>
        ))}
      </div>
    </div>
  )
}

const Transitions = ({
  kind,
  edit,
  pps,
  ripple,
  onPick,
  onChange
}: Tracks & { kind: Overlap['kind'] }) => {
  const [opened, setOpened] = useState<string | null>(null)
  useEffect(() => {
    if (opened === null) return
    const away = ({ target }: PointerEvent) => {
      if (target instanceof Element && !target.closest(`[data-seam=${kind}]`)) setOpened(null)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [opened, kind])
  return overlapsOf(edit)
    .filter((one) => one.kind === kind)
    .map((overlap) => {
      const { id } = overlap
      return (
        <Fragment key={id}>
          <OverlapBand
            overlap={overlap}
            edit={edit}
            pps={pps}
            open={opened === id}
            onPress={() => {
              onPick([{ kind: kind === 'clips' ? 'clip' : 'music', id }])
              setOpened(opened === id ? null : id)
            }}
          />
          {opened === id && (
            <SeamMenu
              overlap={overlap}
              edit={edit}
              ripple={ripple}
              pps={pps}
              onChange={onChange}
              onClose={() => setOpened(null)}
            />
          )}
        </Fragment>
      )
    })
}

const Texts = ({ picks, ...tracks }: Tracks) => {
  const { edit, pps, hands } = tracks
  const lit = withGroups(edit, picks)
  return (
    <StackedLane
      lane='text'
      name={t`Text`}
      tag='T1'
      note={t`Your titles`}
      tall={40}
      stretches={edit.texts}
      pps={pps}
      counted={(many) => plural(many, { one: '# text', other: '# texts' })}>
      {(rowOf) =>
        edit.texts.map((text) => {
          const row = rowOf(text.id)
          const item = { kind: 'text', id: text.id } as const
          const words = text.text || t`Text`
          const fades = textFadesOf(text)
          return (
            row && (
              <Block
                key={text.id}
                item={item}
                at={text.at}
                seconds={text.seconds}
                pps={pps}
                row={row}
                look='bg-accent-soft px-2 text-accent-ink'
                picked={hasItem(lit, item)}
                onPress={(e) => hands.moveBlock(e, item, text)}>
                <Ramps
                  {...fades}
                  pps={pps}
                />
                <Fades
                  {...fades}
                  {...tracks}
                  picks={picks}
                  item={item}
                  name={words}
                />
                <span className='pointer-events-none flex h-full items-center'>{words}</span>
                <Edge
                  side='end'
                  label={t`Make the text longer or shorter`}
                  onGrab={(e) => hands.stretchBlock(e, item, text)}
                />
              </Block>
            )
          )
        })
      }
    </StackedLane>
  )
}

const Images = ({ picks, ...tracks }: Tracks) => {
  const { edit, pps, hands } = tracks
  const { layers = [] } = edit
  const lit = withGroups(edit, picks)
  return (
    layers.length > 0 && (
      <StackedLane
        lane='images'
        name={t`Images`}
        tag='I1'
        note={t`Over the video`}
        tall={40}
        stretches={layers}
        pps={pps}
        counted={(many) => plural(many, { one: '# image', other: '# images' })}>
        {(rowOf) =>
          layers.map((layer) => {
            const row = rowOf(layer.id)
            const item = { kind: 'layer', id: layer.id } as const
            const name = layer.name ?? layer.colour ?? ''
            const fades = layerFadesOf(layer)
            return (
              row && (
                <Block
                  key={layer.id}
                  item={item}
                  at={layer.at}
                  seconds={layer.seconds}
                  pps={pps}
                  row={row}
                  title={name}
                  look='bg-well px-2 text-ink-2'
                  picked={hasItem(lit, item)}
                  onPress={(e) => hands.moveBlock(e, item, layer)}>
                  <Ramps
                    {...fades}
                    pps={pps}
                  />
                  <Fades
                    {...fades}
                    {...tracks}
                    picks={picks}
                    item={item}
                    name={name}
                  />
                  <span className='pointer-events-none flex h-full items-center gap-1.5'>
                    {layer.colour !== undefined && (
                      <i
                        style={{ background: layer.colour }}
                        className='size-3 flex-none rounded-corner shadow-hairline'
                      />
                    )}
                    {name}
                  </span>
                  <Edge
                    side='end'
                    label={t`Make the picture longer or shorter`}
                    onGrab={(e) => hands.stretchBlock(e, item, layer)}
                  />
                </Block>
              )
            )
          })
        }
      </StackedLane>
    )
  )
}

const Clip = ({
  one,
  onOpenPart,
  ...tracks
}: Tracks & { one: Placed; onOpenPart: (id: string) => void }) => {
  const { edit, sources, pps, picks, hands, onPick } = tracks
  const { clip, index, from } = one
  const item = { kind: 'clip', id: clip.id } as const
  const source = sources.get(clip.name)
  const picked = hasItem(picks, item)
  const crossfade = fadeInto(edit.clips, index)
  const fadeIn = fadeInOf(edit.clips, index)
  const fadeOut = fadeOutOf(edit.clips, index)
  const into = (at: number) => ((at - clip.start) / speedOf(clip)) * pps
  return (
    <div
      data-item={`clip:${clip.id}`}
      role='button'
      tabIndex={0}
      aria-pressed={picked}
      title={source?.still ? clip.name : t`${clip.name} · double-click to choose the part`}
      onPointerDown={(e) => hands.moveClip(e, one)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onPick([item])
      }}
      onDoubleClick={(e) => {
        if (e.target === e.currentTarget && !source?.still) onOpenPart(clip.id)
      }}
      style={{ left: from * pps, width: Math.max(4, clipLength(clip) * pps - 2) }}
      className={`group absolute inset-y-1.25 cursor-grab overflow-hidden rounded-corner border bg-proc-soft ${
        picked ? 'border-accent shadow-ring' : 'border-line-strong'
      }`}>
      {source && (
        <Thumbs
          clip={clip}
          source={source}
          pps={pps}
        />
      )}
      <Ramps
        fadeIn={fadeIn}
        fadeOut={fadeOut}
        pps={pps}
      />
      <Fades
        {...tracks}
        item={item}
        name={clip.name}
        fadeIn={crossfade === 0 && fadeIn}
        fadeOut={fadeInto(edit.clips, index + 1) === 0 && fadeOut}
      />
      <span
        style={{ marginLeft: crossfade * pps }}
        className='pointer-events-none absolute top-0.75 right-1.75 left-1.75 truncate text-micro font-medium text-here [text-shadow:0_1px_2px_rgba(0,0,0,0.5)]'>
        {clip.name}
      </span>
      {source?.marks
        .filter((mark) => mark.at >= clip.start && mark.at <= clip.end)
        .map((mark) => (
          <span
            key={mark.which}
            title={markName(mark.which)}
            style={{ left: into(mark.at) }}
            className='pointer-events-none absolute inset-y-0 w-0.5 bg-local-bar'>
            <span className='absolute top-0 left-1 rounded-full bg-local-bar px-1.5 text-micro font-semibold text-here'>
              {markName(mark.which)}
            </span>
          </span>
        ))}
      {markersWithin(clip).map((mark) => (
        <MarkerFlag
          key={mark.id}
          mark={mark}
          left={into(mark.at)}
        />
      ))}
      <Edge
        side='start'
        label={t`Trim the start`}
        look={picked ? `${GRIP} after:left-0.75` : ''}
        onGrab={(e) => hands.trimClip(e, one, 'start')}
      />
      <Edge
        side='end'
        label={t`Trim the end`}
        look={picked ? `${GRIP} after:right-0.75` : ''}
        onGrab={(e) => hands.trimClip(e, one, 'end')}
      />
    </div>
  )
}

const CrossfadeZone = ({
  one: { clip, index, from },
  edit,
  pps,
  ripple,
  hands,
  onChange
}: Tracks & { one: Placed }) => {
  const fade = fadeInto(edit.clips, index)
  const set = (seconds: number) =>
    setFade(edit, clip.id, Math.max(FADE.least, fade + seconds), ripple)
  return (
    fade > 0 && (
      <div
        role='slider'
        tabIndex={0}
        aria-label={t`Crossfade into ${clip.name}`}
        aria-valuemin={FADE.least}
        aria-valuemax={fadeMost(edit, clip.id)}
        aria-valuenow={fade}
        title={t`Drag to make the crossfade longer or shorter`}
        onPointerDown={(e) =>
          hands.grab(e, { kind: 'clip', id: clip.id }, (seconds) => ({ edit: set(-seconds) }))
        }
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          onChange(set((e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowLeft' ? 1 : -1)))
        }}
        style={{
          left: from * pps,
          width: Math.max(8, fade * pps),
          clipPath: 'polygon(0 0, 100% 0, 85% 100%, 0 100%)'
        }}
        className='absolute inset-y-1.25 cursor-ew-resize bg-accent-soft text-accent focus-visible:outline-2 focus-visible:outline-accent'>
        <svg
          aria-hidden='true'
          preserveAspectRatio='none'
          viewBox='0 0 100 100'
          className='pointer-events-none absolute inset-0 h-full w-full'>
          <path
            d='M0 100 L100 0'
            fill='none'
            stroke='currentColor'
            strokeWidth='2'
            vectorEffect='non-scaling-stroke'
          />
        </svg>
      </div>
    )
  )
}

const Video = ({
  onPut,
  onOpenPart,
  ...tracks
}: Tracks & { onPut: (edit: FilmEdit) => void; onOpenPart: (id: string) => void }) => {
  const [dropAt, setDropAt] = useState<number | null>(null)
  const { edit, sources, pps, ripple, onPick, onChange } = tracks
  const all = placed(edit)
  const cutUnder = (e: React.DragEvent) => nearestBoundary(edit, fromStart(e, e.currentTarget, pps))
  return (
    <Lane
      name={t`Video`}
      tag='V1'
      note={t`Linked to Camera sound`}
      height={58}>
      <div
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(CLIP_DRAG)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          setDropAt(cutUnder(e).at)
        }}
        onDragLeave={() => setDropAt(null)}
        onDrop={(e) => {
          setDropAt(null)
          const source = sources.get(e.dataTransfer.getData(CLIP_DRAG))
          if (!source) return
          e.preventDefault()
          onPut(addClip(edit, source, cutUnder(e).index, ripple))
        }}
        className='absolute inset-0'>
        {all.map(({ clip, from }) =>
          clip.gap ? (
            <span
              key={clip.id}
              style={{ left: (from - clip.gap) * pps, width: Math.max(0, clip.gap * pps - 2) }}
              className='pointer-events-none absolute inset-y-1.25 rounded-corner border border-dashed border-line-strong'
            />
          ) : null
        )}
        {all.map((one) =>
          one.clip.id === SLOT ? (
            <span
              key={one.clip.id}
              style={{
                left: one.from * pps,
                width: Math.max(4, clipLength(one.clip) * pps - 2)
              }}
              className='absolute inset-y-1.25 flex items-center overflow-hidden rounded-corner border border-line-strong bg-well px-2 text-micro font-medium text-ink-3'>
              {t`Your clips`}
            </span>
          ) : (
            <Clip
              key={one.clip.id}
              {...tracks}
              one={one}
              onOpenPart={onOpenPart}
            />
          )
        )}
        {all.map((one) => (
          <CrossfadeZone
            key={one.clip.id}
            {...tracks}
            one={one}
          />
        ))}
        <Transitions
          {...tracks}
          kind='clips'
        />
        {all.map(({ clip, index, from }) =>
          fadeBlock(edit, clip.id) === null && fadeInto(edit.clips, index) === 0 ? (
            <SeamButton
              key={clip.id}
              at={from}
              pps={pps}
              label={t`Add a crossfade from ${edit.clips[index - 1]?.name ?? ''} into ${clip.name}`}
              onAdd={() => {
                onChange(setFade(edit, clip.id, FADE.default, ripple))
                onPick([{ kind: 'clip', id: clip.id }])
              }}
            />
          ) : null
        )}
        {dropAt !== null && (
          <span
            style={{ left: dropAt * pps - 1 }}
            className='pointer-events-none absolute inset-y-0 w-1 rounded-full bg-accent shadow-glow'
          />
        )}
      </div>
    </Lane>
  )
}

const Speaker = ({
  on,
  heard,
  onToggle
}: {
  on: boolean
  heard: boolean
  onToggle: () => void
}) => (
  <button
    type='button'
    disabled={!heard}
    aria-pressed={on}
    aria-label={on ? t`Mute the camera sound` : t`Hear this clip`}
    title={
      !heard
        ? t`This clip has no sound`
        : on
          ? t`Camera sound heard, the music dips under it`
          : t`Hear this clip: the music dips under it`
    }
    onPointerDown={(e) => e.stopPropagation()}
    onClick={onToggle}
    className={`grid size-7 flex-none place-items-center rounded-full disabled:opacity-40 ${
      on ? 'bg-accent text-on-accent' : 'bg-pane text-ink-3'
    }`}>
    <Icon
      name={on ? 'sound' : 'muted'}
      size={13}
    />
  </button>
)

const CameraSound = ({ edit, sources, pps, picks, onPick, onChange }: Tracks) => {
  const all = placed(edit).filter(({ clip }) => clip.id !== SLOT)
  return (
    <Lane
      name={t`Camera sound`}
      tag='A1'
      note={t`From the cameras`}
      height={44}>
      {all.map(({ clip, from }) => {
        const item = { kind: 'clip', id: clip.id } as const
        return (
          <div
            key={clip.id}
            onPointerDown={() => onPick([item])}
            style={{ left: from * pps, width: Math.max(4, clipLength(clip) * pps - 2) }}
            className={`absolute inset-y-1.25 flex items-center gap-1 overflow-hidden rounded-corner border bg-well pr-1 pl-1.75 ${
              hasItem(picks, item) ? 'border-accent shadow-ring' : 'border-line-strong'
            }`}>
            <span
              className={`min-w-0 flex-1 truncate text-micro font-medium ${clip.sound ? 'text-ink' : 'text-ink-3'}`}>
              {clip.name}
            </span>
            <Speaker
              on={clip.sound}
              heard={sources.get(clip.name)?.sound === true}
              onToggle={() => onChange(patchItems(edit, [item], { sound: !clip.sound }))}
            />
          </div>
        )
      })}
      {all.map(({ clip, index, from }) => {
        const fade = fadeInto(edit.clips, index)
        return (
          fade > 0 && (
            <span
              key={clip.id}
              aria-hidden='true'
              style={{ left: from * pps, width: Math.max(8, fade * pps) }}
              className='pointer-events-none absolute inset-y-1.25 border-l border-accent bg-linear-to-br from-transparent to-accent-soft'
            />
          )
        )
      })}
    </Lane>
  )
}

const Music = ({ music, ...tracks }: Tracks & { music: MusicSource[] }) => {
  const { edit, sources, pps, picks, hands } = tracks
  const spans = heardIn(edit, sources)
  return (
    <StackedLane
      lane='music'
      name={t`Music`}
      tag='M1'
      note={t`From the music`}
      tall={52}
      stretches={musicStretches(edit)}
      pps={pps}
      counted={(many) => plural(many, { one: '# piece', other: '# pieces' })}>
      {(rowOf, folded) => (
        <>
          {spans.map((span) => (
            <span
              key={span.from}
              title={t`The music dips under the camera sound here`}
              style={{ left: span.from * pps, width: (span.to - span.from) * pps }}
              className='pointer-events-none absolute inset-y-0 bg-accent-soft'
            />
          ))}
          {edit.music.map((piece) => {
            const row = rowOf(piece.id)
            const item = { kind: 'music', id: piece.id } as const
            const longest = music.find((one) => one.name === piece.name)?.seconds ?? piece.end
            return (
              row && (
                <Block
                  key={piece.id}
                  item={item}
                  at={piece.at}
                  seconds={clipLength(piece)}
                  pps={pps}
                  row={row}
                  title={piece.name}
                  look='bg-up-soft text-up'
                  picked={hasItem(picks, item)}
                  onPress={(e) => hands.moveMusic(e, piece)}>
                  <MusicEnvelope
                    piece={piece}
                    edit={edit}
                    spans={spans}
                    pps={pps}
                  />
                  <Fades
                    {...musicFadesOf(piece, edit.music)}
                    {...tracks}
                    item={item}
                    name={piece.name}
                  />
                  {markersWithin(piece).map((mark) => (
                    <MarkerFlag
                      key={mark.id}
                      mark={mark}
                      left={(mark.at - piece.start) * pps}
                    />
                  ))}
                  <span className='pointer-events-none absolute top-1 left-2'>
                    {piece.name} · {Math.round(piece.volume * 100)}%
                  </span>
                  <Edge
                    side='start'
                    label={t`Make the music start later or earlier`}
                    look='hover:bg-up/40'
                    onGrab={(e) => hands.trimMusic(e, piece, 'start', longest)}
                  />
                  <Edge
                    side='end'
                    label={t`Make the music longer or shorter`}
                    look='hover:bg-up/40'
                    onGrab={(e) => hands.trimMusic(e, piece, 'end', longest)}
                  />
                </Block>
              )
            )
          })}
          {!folded && (
            <Transitions
              {...tracks}
              kind='music'
            />
          )}
        </>
      )}
    </StackedLane>
  )
}

const FilmTimeline = ({
  music,
  at,
  view,
  snap,
  onSeek,
  onPut,
  onOpenPart,
  ...rest
}: Omit<Tracks, 'hands'> & {
  music: MusicSource[]
  at: number
  view: TimelineView
  snap: boolean
  onSeek: (t: number) => void
  onPut: (edit: FilmEdit) => void
  onOpenPart: (id: string) => void
}) => {
  const [square, setSquare] = useState<React.CSSProperties | null>(null)
  const { box, touch, guide } = view
  const { edit, pps, picks, onPick } = rest
  const hands = useTimelineHands({ ...rest, at, view, snap })
  const tracks = { ...rest, hands }
  const total = timelineEnd(edit)

  /* A square drawn with the mouse on the empty timeline picks every item it touches — with Shift, in
     addition to what is picked — and the usual actions then apply to all of them. */
  const sweep = (e: React.PointerEvent<HTMLDivElement>) => {
    const scroller = e.currentTarget
    const { left, top } = scroller.getBoundingClientRect()
    if (e.button !== 0 || e.pointerType === 'touch') return
    if (e.target instanceof Element && e.target.closest(NOT_EMPTY)) return
    if (e.clientX - left < HEAD || e.clientY - top < RULER) return
    e.preventDefault()
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const held = e.shiftKey ? picks : []
    let drawn: DOMRect | null = null
    followPointer(
      e,
      ({ clientX, clientY }) => {
        const [across, down] = [Math.abs(clientX - e.clientX), Math.abs(clientY - e.clientY)]
        if (!drawn && Math.hypot(across, down) < SWEEP_FROM) return
        drawn = new DOMRect(
          Math.min(clientX, e.clientX),
          Math.min(clientY, e.clientY),
          across,
          down
        )
        const from = scroller.getBoundingClientRect()
        setSquare({
          left: drawn.left - from.left + scroller.scrollLeft,
          top: drawn.top - from.top + scroller.scrollTop,
          width: across,
          height: down
        })
      },
      ({ type }) => {
        const hole = drawn
        setSquare(null)
        if (!hole || type === 'pointercancel') return
        const touched = [...scroller.querySelectorAll<HTMLElement>('[data-item]')]
          .filter((one) => {
            const at = one.getBoundingClientRect()
            return (
              at.left < hole.right &&
              at.right > hole.left &&
              at.top < hole.bottom &&
              at.bottom > hole.top
            )
          })
          .map((one) => one.dataset.item)
        const items = itemsOf(edit)
          .map(({ kind, id }) => ({ kind, id }))
          .filter((one) => touched.includes(`${one.kind}:${one.id}`) && !hasItem(held, one))
        onPick([...held, ...items])
      }
    )
  }

  return (
    <div
      ref={box}
      {...touch}
      onPointerDown={sweep}
      className='relative min-h-0 flex-1 touch-none overflow-auto bg-ground'>
      <div
        style={{ width: HEAD + total * pps + AFTER_THE_END }}
        className='relative min-w-full'>
        {square && (
          <span
            aria-hidden='true'
            data-sweep
            style={square}
            className='pointer-events-none absolute z-30 border border-accent bg-accent/15'
          />
        )}
        <Ruler
          at={at}
          total={total}
          pps={pps}
          view={view}
          onSeek={onSeek}
        />
        <Texts {...tracks} />
        <Images {...tracks} />
        <Video
          {...tracks}
          onPut={onPut}
          onOpenPart={onOpenPart}
        />
        <CameraSound {...tracks} />
        <Music
          {...tracks}
          music={music}
        />
        {guide !== null && (
          <span
            data-snap-guide=''
            aria-hidden='true'
            style={{ left: HEAD + guide * pps }}
            className='pointer-events-none absolute top-7 bottom-0 z-30 w-0 border-l border-dashed border-pick'
          />
        )}
        <span
          style={{ left: HEAD + at * pps }}
          className='pointer-events-none absolute top-0 bottom-0 z-5 w-px bg-accent'>
          <span
            style={{ clipPath: 'polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%)' }}
            className='absolute -left-1.5 top-0 h-3 w-3 bg-accent'
          />
        </span>
      </div>
    </div>
  )
}

export { CLIP_DRAG, FilmTimeline }
