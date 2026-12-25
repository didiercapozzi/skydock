import { t } from '@lingui/core/macro'
import {
  cameraWith,
  clipLength,
  layerFadesOf,
  musicLevelAt,
  rampAt,
  speedOf,
  textLookAt
} from '@skydock/scripts/client'
import type {
  EditClip,
  EditLayer,
  EditMusic,
  EditSource,
  EditText,
  FilmEdit,
  ImageSource,
  MusicSource
} from '@skydock/scripts/client'
import { useEffect, useRef, useState } from 'react'
import { boundaries, clockOf, heardIn } from '../helpers/filmTimeline'
import type { Grouped, Selected } from '../helpers/filmTimeline'
import { markName } from '../helpers/moments'
import { followPointer } from '../helpers/pointer'
import type { FilmPlayer } from '../hooks/useFilmPlayer'
import { Mini } from './buttons'
import { FONT_LOOK } from './film-fields'
import { Icon } from './icons'
import { ReframeView } from './reframe-view'
import { getFileUrl } from './utils'

const CENTRE_PULL = 0.02
const DRIFT = 0.3
const PICKED_OPACITY = 0.55

const dragOnStage = (
  e: React.PointerEvent<HTMLElement>,
  onPick: () => void,
  onPoint: (x: number, y: number) => void,
  onEnd?: () => void
) => {
  const stage = e.currentTarget.parentElement?.getBoundingClientRect()
  if (!stage) return
  e.preventDefault()
  e.stopPropagation()
  onPick()
  followPointer(
    e,
    (move) =>
      onPoint((move.clientX - stage.left) / stage.width, (move.clientY - stage.top) / stage.height),
    onEnd
  )
}

const within = (fraction: number) => Math.min(1, Math.max(0, fraction))

const TextOnFilm = ({
  text,
  at,
  picked,
  onPick,
  onMove,
  onGuides
}: {
  text: EditText
  at: number
  picked: boolean
  onPick: () => void
  onMove: (x: number, y: number) => void
  onGuides: (guides: { x: boolean; y: boolean }) => void
}) => {
  const look = textLookAt(text, at)
  if (look.opacity <= 0 && !picked) return null
  const grab = (e: React.PointerEvent<HTMLDivElement>) =>
    dragOnStage(
      e,
      onPick,
      (rawX, rawY) => {
        const snapX = Math.abs(rawX - 0.5) < CENTRE_PULL
        const snapY = Math.abs(rawY - 0.5) < CENTRE_PULL
        onGuides({ x: snapX, y: snapY })
        onMove(snapX ? 0.5 : within(rawX), snapY ? 0.5 : within(rawY))
      },
      () => onGuides({ x: false, y: false })
    )
  return (
    <div
      role='button'
      tabIndex={-1}
      aria-label={t`Move the text`}
      onPointerDown={grab}
      style={{
        left: `${(text.x + look.dx) * 100}%`,
        top: `${(text.y + look.dy) * 100}%`,
        fontSize: `${text.size * 100}cqh`,
        color: text.colour,
        opacity: picked ? Math.max(look.opacity, PICKED_OPACITY) : look.opacity,
        transform: `translate(-50%, -50%) scale(${look.scale})`
      }}
      className={`film-text absolute cursor-move leading-title whitespace-pre ${FONT_LOOK[text.font]} ${
        text.effect === 'lower-third' ? 'film-text-box' : ''
      } ${picked ? 'outline-2 outline-offset-4 outline-pick outline-dashed' : ''}`}>
      {text.text || ' '}
    </div>
  )
}

const LayerOnFilm = ({
  layer,
  picture,
  at,
  picked,
  onPick,
  onMove
}: {
  layer: EditLayer
  picture: ImageSource | undefined
  at: number
  picked: boolean
  onPick: () => void
  onMove: (x: number, y: number) => void
}) => {
  const into = at - layer.at
  if (into < 0 || into > layer.seconds) return null
  const { fadeIn, fadeOut } = layerFadesOf(layer)
  const opacity = rampAt(into, layer.seconds, fadeIn, fadeOut)
  if (layer.colour !== undefined)
    return (
      <div
        data-layer=''
        style={{ background: layer.colour, opacity }}
        className='pointer-events-none absolute inset-0'
      />
    )
  return picture ? (
    <img
      data-layer=''
      src={getFileUrl(picture.path)}
      alt=''
      draggable={false}
      onPointerDown={(e) => dragOnStage(e, onPick, (x, y) => onMove(within(x), within(y)))}
      style={{
        left: `${layer.x * 100}%`,
        top: `${layer.y * 100}%`,
        width: `${layer.width * 100}%`,
        opacity: picked ? Math.max(opacity, PICKED_OPACITY) : opacity,
        transform: 'translate(-50%, -50%)'
      }}
      className={`absolute max-h-none max-w-none cursor-move ${picked ? 'outline-2 outline-offset-2 outline-pick outline-dashed' : ''}`}
    />
  ) : null
}

const Deck = ({
  video,
  player,
  clip,
  opacity,
  front
}: {
  video: React.RefObject<HTMLVideoElement | null>
  player: FilmPlayer
  clip: EditClip | null
  opacity: number
  front: boolean
}) => {
  const { reframe, follow } = clip ?? {}
  const look = (seconds: number) => cameraWith(reframe!, follow, seconds)
  const place = `absolute inset-0 h-full w-full ${front ? 'z-10' : ''}`
  return (
    <>
      <video
        ref={video}
        playsInline
        muted
        preload='auto'
        onSeeked={player.onFrame}
        onError={player.onFrame}
        onLoadedData={player.onFrame}
        onLoadedMetadata={player.onSize}
        style={{ opacity }}
        className={`${place} object-contain ${clip && !reframe ? '' : 'invisible'}`}
      />
      {clip && reframe && (
        <div
          style={{ opacity }}
          className={`pointer-events-none ${place}`}>
          <ReframeView
            video={video}
            look={look(clip.start)}
            lookAt={look}
            aspect={player.upright ? 9 / 16 : 16 / 9}
            className='h-full w-full'
          />
        </div>
      )}
    </>
  )
}

const PieceOfMusic = ({
  src,
  at,
  volume,
  playing
}: {
  src: string
  at: number
  volume: number
  playing: boolean
}) => {
  const sound = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const player = sound.current
    if (!player) return
    if (!playing) return player.pause()
    if (Math.abs(player.currentTime - at) > DRIFT) player.currentTime = at
    player.volume = volume
    if (player.paused) void player.play().catch(() => undefined)
  }, [at, volume, playing])
  return (
    <audio
      ref={sound}
      src={src}
      preload='auto'
    />
  )
}

const FilmMusic = ({
  edit,
  sources,
  music,
  player: { at, playing }
}: {
  edit: FilmEdit
  sources: Map<string, EditSource>
  music: MusicSource[]
  player: FilmPlayer
}) => {
  const spans = heardIn(edit, sources)
  return edit.music.map((piece) => {
    const file = music.find((one) => one.name === piece.name)
    const into = at - piece.at
    return (
      file && (
        <PieceOfMusic
          key={piece.id}
          src={getFileUrl(file.path)}
          at={piece.start + into}
          volume={levelOf(edit, piece, spans, at)}
          playing={playing && into >= 0 && into < clipLength(piece)}
        />
      )
    )
  })
}

const levelOf = (edit: FilmEdit, piece: EditMusic, spans: ReturnType<typeof heardIn>, at: number) =>
  within(musicLevelAt(piece, edit.underSound, spans, at, edit.music))

const heardWords = (edit: FilmEdit, sources: Map<string, EditSource>, { at, lead }: FilmPlayer) => {
  const spans = heardIn(edit, sources)
  const loudest = Math.max(
    0,
    ...edit.music
      .filter((piece) => at >= piece.at && at < piece.at + clipLength(piece))
      .map((piece) => levelOf(edit, piece, spans, at))
  )
  const percent = Math.round(loudest * 100)
  const camera = lead?.clip.sound && sources.get(lead.clip.name)?.sound
  if (camera) return percent > 0 ? t`Camera sound · music ${percent}%` : t`Camera sound`
  return percent > 0 ? t`Music ${percent}%` : t`No sound`
}

const FilmPreview = ({
  edit,
  sources,
  images,
  player,
  picked,
  onPick,
  onMove
}: {
  edit: FilmEdit
  sources: Map<string, EditSource>
  images: ImageSource[]
  player: FilmPlayer
  picked: Selected | undefined
  onPick: (item: Grouped) => void
  onMove: (item: Grouped, x: number, y: number) => void
}) => {
  const [guides, setGuides] = useState({ x: false, y: false })
  const { at, lead, blend, front, level, upright, decks } = player
  const shown = lead && sources.has(lead.clip.name) ? lead.clip : null
  const isPicked = (kind: Grouped['kind'], id: string) => picked?.kind === kind && picked.id === id
  return (
    <div className='film-room relative grid min-h-0 flex-1 place-items-center p-3'>
      <div
        style={{
          aspectRatio: upright ? '9 / 16' : '16 / 9',
          width: upright
            ? 'min(100cqw, calc(100cqh * 9 / 16))'
            : 'min(100cqw, calc(100cqh * 16 / 9))'
        }}
        className='film-stage relative overflow-hidden rounded-corner bg-stage'>
        <div className='absolute inset-0 isolate'>
          {decks.map((video, deck) => (
            <Deck
              key={deck}
              video={video}
              player={player}
              clip={deck === front ? shown : (blend?.out.clip ?? null)}
              opacity={deck === front ? level : 1}
              front={deck === front}
            />
          ))}
        </div>
        {picked?.kind === 'text' && <div className='film-safe pointer-events-none absolute' />}
        {guides.x && (
          <div className='pointer-events-none absolute inset-y-0 left-1/2 w-px bg-pick' />
        )}
        {guides.y && (
          <div className='pointer-events-none absolute inset-x-0 top-1/2 h-px bg-pick' />
        )}
        {(edit.layers ?? []).map((layer) => (
          <LayerOnFilm
            key={layer.id}
            layer={layer}
            picture={images.find((one) => one.name === layer.name)}
            at={at}
            picked={isPicked('layer', layer.id)}
            onPick={() => onPick({ kind: 'layer', id: layer.id })}
            onMove={(x, y) => onMove({ kind: 'layer', id: layer.id }, x, y)}
          />
        ))}
        {edit.texts.map((text) => (
          <TextOnFilm
            key={text.id}
            text={text}
            at={at}
            picked={isPicked('text', text.id)}
            onPick={() => onPick({ kind: 'text', id: text.id })}
            onMove={(x, y) => onMove({ kind: 'text', id: text.id }, x, y)}
            onGuides={setGuides}
          />
        ))}
        {edit.clips.length === 0 && (
          <p className='absolute inset-0 grid place-items-center p-6 text-center text-lead text-paper'>
            {t`Drag clips from the left onto the timeline to start the film.`}
          </p>
        )}
        <span className='absolute top-3 left-3 rounded-full bg-scrim px-3 py-1 text-small font-semibold text-paper'>
          {heardWords(edit, sources, player)}
        </span>
      </div>
    </div>
  )
}

const ROUND =
  'grid size-8 place-items-center rounded-full border border-line-strong bg-pane text-ink-2'

const FilmControls = ({
  edit,
  sources,
  player: { at, total, lead, playing, seek, toggle }
}: {
  edit: FilmEdit
  sources: Map<string, EditSource>
  player: FilmPlayer
}) => {
  const cuts = boundaries(edit)
  const marks = (lead && sources.get(lead.clip.name)?.marks) ?? []
  return (
    <div className='flex flex-none items-center justify-center gap-3 px-4 py-2'>
      <button
        type='button'
        aria-label={t`Previous clip`}
        onClick={() => seek(cuts.filter((cut) => cut < at - 0.2).at(-1) ?? 0)}
        className={ROUND}>
        <Icon
          name='skipBack'
          size={14}
        />
      </button>
      <button
        type='button'
        aria-label={playing ? t`Pause` : t`Play`}
        title={t`Play or pause (Enter, Space)`}
        aria-keyshortcuts='Enter Space'
        onClick={toggle}
        className='grid size-9.5 place-items-center rounded-full bg-ink text-pane'>
        <Icon
          name={playing ? 'pause' : 'play'}
          size={14}
        />
      </button>
      <button
        type='button'
        aria-label={t`Next clip`}
        onClick={() => seek(cuts.find((cut) => cut > at + 0.01) ?? total)}
        className={ROUND}>
        <Icon
          name='skipNext'
          size={14}
        />
      </button>
      <span className='min-w-23 text-center font-mono text-body tabular-nums'>
        {`${clockOf(at)} / ${clockOf(total)}`}
      </span>
      {lead &&
        marks
          .filter((mark) => mark.at >= lead.clip.start && mark.at <= lead.clip.end)
          .map((mark) => (
            <Mini
              key={mark.which}
              title={t`Go to this mark`}
              onClick={() => seek(lead.from + (mark.at - lead.clip.start) / speedOf(lead.clip))}>
              {markName(mark.which)}
            </Mini>
          ))}
    </div>
  )
}

export { FilmControls, FilmMusic, FilmPreview }
