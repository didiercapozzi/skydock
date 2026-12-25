import { plural, t } from '@lingui/core/macro'
import {
  clipLength,
  DAY_TOKEN,
  DUCK_RAMP,
  fadeInOf,
  fadeInto,
  fadeOutOf,
  filmLength,
  layerFadesOf,
  musicCrossfadeOf,
  musicFadesOf,
  NAME_TOKEN,
  speedOf,
  textFadesOf
} from '@skydock/scripts/client'
import type {
  EditClip,
  EditLayer,
  EditMusic,
  EditSource,
  EditText,
  FilmEdit
} from '@skydock/scripts/client'
import {
  changeLike,
  clockOf,
  FADE,
  fadeBlock,
  fadeMost,
  groupOf,
  importMarkers,
  itemOf,
  itemsOf,
  lengthOf,
  likeThese,
  musicFadeBlock,
  musicFadeOf,
  patchItems,
  placeClip,
  placed,
  removeMarker,
  renameMarker,
  setFade,
  setMusicFade,
  setSpeed,
  toggleMusicFade,
  trimClip,
  ungroup
} from '../helpers/filmTimeline'
import type { Grouped, Selected } from '../helpers/filmTimeline'
import { markName } from '../helpers/moments'
import { Mini } from './buttons'
import {
  Choices,
  COLOURS,
  EFFECTS,
  FadeLengths,
  Field,
  FONT_LOOK,
  FONTS,
  Slider,
  Swatches,
  Tick,
  Tile,
  TimeBox
} from './film-fields'
import { SpeedSelect } from './film-part'
import { Icon } from './icons'

const LAYER_LENGTH = { min: 0.5, max: 600 }

type Panel = {
  edit: FilmEdit
  onChange: (edit: FilmEdit) => void
  onRemove: () => void
}

const Heading = ({ children }: { children: React.ReactNode }) => (
  <h3 className='m-0 truncate text-lead font-semibold'>{children}</h3>
)

const Boxes = ({ children }: { children: React.ReactNode }) => (
  <div className='grid grid-cols-2 gap-2'>{children}</div>
)

const Remove = ({ onRemove }: Pick<Panel, 'onRemove'>) => (
  <Mini onClick={onRemove}>
    <Icon
      name='bin'
      size={13}
    />
    {t`Remove`}
  </Mini>
)

const Ungroup = ({ edit, item, onChange }: Pick<Panel, 'edit' | 'onChange'> & { item: Grouped }) =>
  groupOf(edit, item).length > 1 && (
    <Mini onClick={() => onChange(ungroup(edit, item))}>{t`Ungroup`}</Mini>
  )

const UnderSound = ({ edit, onChange }: Pick<Panel, 'edit' | 'onChange'>) => (
  <Slider
    label={t`Music under the camera sound`}
    value={edit.underSound}
    onChange={(underSound) => onChange({ ...edit, underSound })}
  />
)

const Markers = ({
  edit,
  kind,
  item: { id, markers = [] },
  onChange,
  onImport
}: Pick<Panel, 'edit' | 'onChange'> & {
  kind: 'clips' | 'music'
  item: EditClip | EditMusic
  onImport?: (() => void) | false
}) =>
  markers.length > 0 || onImport ? (
    <div className='grid grid-cols-[minmax(0,1fr)] gap-1.5'>
      <span className='text-micro text-ink-2'>{t`Markers`}</span>
      {markers.map(({ id: markId, label, at }, index) => (
        <span
          key={markId}
          className='flex items-center gap-1.5'>
          <input
            aria-label={t`Marker ${index + 1}`}
            value={label}
            maxLength={40}
            onChange={(e) => onChange(renameMarker(edit, kind, id, markId, e.target.value))}
            className='h-control-sm w-0 min-w-0 flex-1 rounded-corner border border-line-strong bg-pane px-2 text-small text-ink focus:border-accent focus:outline-none'
          />
          <span className='font-mono text-small text-ink-3 tabular-nums'>{clockOf(at)}</span>
          <button
            type='button'
            title={t`Take away the marker ${label}`}
            aria-label={t`Take away the marker ${label}`}
            onClick={() => onChange(removeMarker(edit, kind, id, markId))}
            className='tool-button'>
            <Icon
              name='close'
              size={12}
            />
          </button>
        </span>
      ))}
      {onImport && <Mini onClick={onImport}>{t`Import the jump marks`}</Mini>}
    </div>
  ) : null

const Crossfade = ({
  title,
  on,
  seconds,
  max,
  disabled,
  why,
  note,
  onSwitch,
  onLength
}: {
  title: string
  on: boolean
  seconds: number | undefined
  max: number
  disabled?: boolean
  why?: string
  note?: string | false
  onSwitch: (on: boolean) => void
  onLength: (seconds: number) => void
}) => (
  <>
    <span className='text-micro text-ink-2'>{title}</span>
    <Tick
      label={t`Crossfade`}
      checked={on}
      disabled={disabled}
      title={why}
      onChange={onSwitch}
    />
    {note && <span className='text-micro leading-normal text-ink-3'>{note}</span>}
    {on && seconds !== undefined && (
      <Slider
        label={t`Length of the crossfade`}
        value={seconds}
        min={FADE.least}
        max={max}
        step={0.1}
        shown={`${seconds.toFixed(1)}s`}
        onChange={onLength}
      />
    )}
  </>
)

const fadeWhy = (blocked: ReturnType<typeof fadeBlock>) =>
  blocked === 'first'
    ? t`The first clip has no clip before it to crossfade with`
    : blocked === 'gap'
      ? t`A gap separates the two clips: close it first`
      : blocked === 'short'
        ? t`A clip shorter than 0.4 seconds cannot crossfade`
        : t`Crossfade the picked clip with the clip before it`

const ClipPanel = ({
  clip,
  edit,
  sources,
  ripple,
  onChange,
  onOpenPart,
  onRemove
}: Panel & {
  clip: EditClip
  sources: Map<string, EditSource>
  ripple: boolean
  onOpenPart: () => void
}) => {
  const source = sources.get(clip.name)
  const index = edit.clips.indexOf(clip)
  const film = source && !source.still
  const fade = fadeInto(edit.clips, index)
  const blocked = fadeBlock(edit, clip.id)
  const under = clip.under ?? edit.underSound
  const underFade = clip.underFade ?? DUCK_RAMP
  const change = (patch: Partial<EditClip>) =>
    onChange(patchItems(edit, [{ kind: 'clip', id: clip.id }], patch))
  const trim =
    source &&
    ((side: 'start' | 'end', value: number) =>
      onChange(trimClip(edit, clip.id, side, value, source.seconds, ripple)))
  return (
    <>
      <Heading>{clip.name}</Heading>
      <Boxes>
        <TimeBox
          label={t`Starts at`}
          value={placed(edit)[index]?.from ?? 0}
          onCommit={(seconds) => onChange(placeClip(edit, clip.id, seconds, ripple))}
        />
        <TimeBox
          label={t`Length`}
          value={clipLength(clip)}
          onCommit={trim && ((seconds) => trim('end', clip.start + seconds * speedOf(clip)))}
        />
        {film && trim && (
          <>
            <TimeBox
              label={t`Source in`}
              value={clip.start}
              onCommit={(seconds) => trim('start', seconds)}
            />
            <TimeBox
              label={t`Source out`}
              value={clip.end}
              onCommit={(seconds) => trim('end', seconds)}
            />
          </>
        )}
        <FadeLengths
          fadeIn={fadeInOf(edit.clips, index)}
          fadeOut={fadeOutOf(edit.clips, index)}
          max={clipLength(clip) / 2}
          note={t`A fade in or out goes from and to black, and the sound from and to silence. Between two clips, use the crossfade below.`}
          whyIn={fade > 0 && t`The crossfade with the previous clip already fades this clip in.`}
          whyOut={
            fadeInto(edit.clips, index + 1) > 0 &&
            t`The crossfade into the next clip already fades this clip out.`
          }
          onChange={change}
        />
      </Boxes>
      {film && (
        <>
          <Mini onClick={onOpenPart}>
            <Icon
              name='scissors'
              size={13}
            />
            {t`Choose the part…`}
          </Mini>
          <Field label={t`Speed`}>
            <SpeedSelect
              value={speedOf(clip)}
              onChange={(speed) => onChange(setSpeed(edit, clip.id, speed, ripple))}
            />
          </Field>
        </>
      )}
      <Tick
        label={source?.sound ? t`Hear this clip` : t`This clip has no sound`}
        checked={clip.sound}
        disabled={!source?.sound}
        onChange={(sound) => change({ sound })}
      />
      {clip.sound && source?.sound && (
        <>
          <Slider
            label={t`Music under this clip`}
            value={under}
            onChange={(share) => change({ under: share })}
          />
          <Slider
            label={t`Music fade around this clip`}
            value={underFade}
            min={0.1}
            max={5}
            step={0.1}
            shown={`${underFade.toFixed(1)}s`}
            onChange={(seconds) => change({ underFade: seconds })}
          />
        </>
      )}
      {(blocked === null || fade > 0) && (
        <Crossfade
          title={t`Transition from the previous clip`}
          on={fade > 0}
          seconds={fade}
          max={fadeMost(edit, clip.id)}
          disabled={blocked !== null}
          why={fadeWhy(blocked)}
          onSwitch={(on) => onChange(setFade(edit, clip.id, on ? FADE.default : 0, ripple))}
          onLength={(seconds) => onChange(setFade(edit, clip.id, seconds, ripple))}
        />
      )}
      <Markers
        edit={edit}
        kind='clips'
        item={clip}
        onChange={onChange}
        onImport={
          (source?.marks.length ?? 0) > 0 &&
          (() => onChange(importMarkers(edit, sources, clip.id, markName)))
        }
      />
      <UnderSound
        edit={edit}
        onChange={onChange}
      />
      <Remove onRemove={onRemove} />
    </>
  )
}

const MusicPanel = ({ piece, edit, onChange, onRemove }: Panel & { piece: EditMusic }) => {
  const { on } = musicFadeOf(edit, piece.id)
  const { into, out } = musicCrossfadeOf(piece, edit.music)
  const half = clipLength(piece) / 2
  const change = (patch: Partial<EditMusic>) =>
    onChange(patchItems(edit, [{ kind: 'music', id: piece.id }], patch))
  return (
    <>
      <Heading>{piece.name}</Heading>
      <Slider
        label={t`Volume`}
        value={piece.volume}
        onChange={(volume) => change({ volume })}
      />
      <Boxes>
        <FadeLengths
          {...musicFadesOf(piece, edit.music)}
          max={half}
          note={t`A fade in or out goes from and to silence. Between two pieces, use the crossfade below.`}
          whyIn={into > 0 && t`The crossfade with the previous piece already fades this piece in.`}
          whyOut={out > 0 && t`The crossfade into the next piece already fades this piece out.`}
          onChange={change}
        />
      </Boxes>
      {musicFadeBlock(edit, piece.id) === null && (
        <Crossfade
          title={t`Transition from the previous piece`}
          on={on}
          seconds={piece.fade}
          max={Math.max(FADE.least, half)}
          note={
            on &&
            piece.fade === undefined &&
            t`Over everything the two pieces share — drag the piece to share more or less, or untick to mix them as they are.`
          }
          onSwitch={() => onChange(toggleMusicFade(edit, piece.id))}
          onLength={(seconds) => onChange(setMusicFade(edit, piece.id, seconds))}
        />
      )}
      <Markers
        edit={edit}
        kind='music'
        item={piece}
        onChange={onChange}
      />
      <UnderSound
        edit={edit}
        onChange={onChange}
      />
      <Remove onRemove={onRemove} />
    </>
  )
}

const TextPanel = ({
  text,
  edit,
  scratch,
  onChange,
  onRemove
}: Panel & { text: EditText; scratch: boolean }) => {
  const item = { kind: 'text', id: text.id } as const
  const change = (patch: Partial<EditText>) => onChange(changeLike(edit, item, patch, []))
  return (
    <>
      <Field label={t`Text`}>
        <textarea
          value={text.text}
          rows={2}
          maxLength={200}
          onChange={(e) => change({ text: e.target.value })}
          className='resize-none rounded-corner border border-line-strong bg-pane px-3 py-2 text-body text-ink focus:border-accent focus:outline-none'
        />
      </Field>
      {scratch && (
        <p className='m-0 text-small text-ink-3'>
          {t`Write ${NAME_TOKEN} and ${DAY_TOKEN} where the name and the day go.`}
        </p>
      )}
      <Choices
        label={t`Effect`}
        className='grid grid-cols-2 gap-1.5'>
        {EFFECTS().map(([effect, name]) => (
          <button
            key={effect}
            type='button'
            aria-label={name}
            aria-pressed={text.effect === effect}
            onClick={() => change({ effect })}
            className={`fx-card grid gap-1 overflow-hidden rounded-corner border border-line bg-pane pb-1.5 text-micro text-ink-2 ${
              text.effect === effect
                ? 'border-accent text-accent-ink shadow-ring focus-visible:border-accent'
                : 'hover:border-line-strong focus-visible:border-accent'
            }`}>
            <Tile
              effect={effect}
              font='bold'
              text='Aa'
              height='h-10'
            />
            {name}
          </button>
        ))}
      </Choices>
      <Choices
        label={t`Font`}
        className='grid grid-cols-4 gap-1.5'>
        {FONTS().map(([font, name]) => (
          <button
            key={font}
            type='button'
            aria-label={name}
            title={name}
            aria-pressed={text.font === font}
            onClick={() => change({ font })}
            className={`h-9 rounded-corner border text-lead ${FONT_LOOK[font]} ${
              text.font === font
                ? 'border-accent bg-accent-soft text-accent-ink shadow-ring'
                : 'border-line bg-pane text-ink hover:border-line-strong focus-visible:border-accent'
            }`}>
            Aa
          </button>
        ))}
      </Choices>
      <Slider
        label={t`Size`}
        value={text.size}
        min={0.02}
        max={0.3}
        step={0.005}
        shown={`${Math.round(text.size * 100)}`}
        onChange={(size) => change({ size })}
      />
      <Slider
        label={t`Shown for`}
        value={text.seconds}
        min={0.5}
        max={20}
        step={0.5}
        shown={`${text.seconds}s`}
        onChange={(seconds) => change({ seconds })}
      />
      <Boxes>
        <FadeLengths
          {...textFadesOf(text)}
          max={text.seconds / 2}
          onChange={change}
        />
      </Boxes>
      <Swatches
        value={text.colour}
        onPick={(colour) => change({ colour })}
      />
      <Ungroup
        edit={edit}
        item={item}
        onChange={onChange}
      />
      <Remove onRemove={onRemove} />
    </>
  )
}

const LayerPanel = ({ layer, edit, onChange, onRemove }: Panel & { layer: EditLayer }) => {
  const item = { kind: 'layer', id: layer.id } as const
  const change = (patch: Partial<EditLayer>) => onChange(changeLike(edit, item, patch, []))
  return (
    <>
      <Heading>{layer.name ?? t`Background`}</Heading>
      <Boxes>
        <TimeBox
          label={t`Starts at`}
          value={layer.at}
          onCommit={(at) => change({ at })}
        />
        <TimeBox
          label={t`Length`}
          value={layer.seconds}
          onCommit={(seconds) =>
            change({
              seconds: Math.min(LAYER_LENGTH.max, Math.max(LAYER_LENGTH.min, seconds))
            })
          }
        />
        <FadeLengths
          {...layerFadesOf(layer)}
          max={layer.seconds / 2}
          onChange={change}
        />
      </Boxes>
      {layer.name !== undefined && (
        <>
          <Slider
            label={t`Across`}
            value={layer.x}
            onChange={(x) => change({ x })}
          />
          <Slider
            label={t`Down`}
            value={layer.y}
            onChange={(y) => change({ y })}
          />
          <Slider
            label={t`Width`}
            value={layer.width}
            min={0.02}
            onChange={(width) => change({ width })}
          />
        </>
      )}
      {layer.colour !== undefined && (
        <Swatches
          colours={[...COLOURS, '#000000']}
          value={layer.colour}
          onPick={(colour) => change({ colour })}
        />
      )}
      <Ungroup
        edit={edit}
        item={item}
        onChange={onChange}
      />
      <Remove onRemove={onRemove} />
    </>
  )
}

const SeveralPanel = ({
  picks,
  edit,
  sources,
  ripple,
  onChange,
  onRemove
}: Panel & { picks: Selected[]; sources: Map<string, EditSource>; ripple: boolean }) => {
  const picked = itemsOf(edit).filter(({ kind, id }) =>
    picks.some((one) => one.kind === kind && one.id === id)
  )
  const first = itemOf(edit, picks[0]!)
  const [clips, pieces] = [
    edit.clips.filter((one) => picked.some(({ item }) => item === one)),
    edit.music.filter((one) => picked.some(({ item }) => item === one))
  ]
  const films = clips.filter((clip) => !sources.get(clip.name)?.still)
  const audible = clips.filter((clip) => sources.get(clip.name)?.sound)
  const change = (patch: Record<string, unknown>) =>
    onChange(patchItems(edit, likeThese(edit, picks), patch))
  return (
    <>
      <Heading>{plural(picks.length, { other: '# items picked' })}</Heading>
      <Boxes>
        <FadeLengths
          fadeIn={first?.fadeIn ?? 0}
          fadeOut={first?.fadeOut ?? 0}
          max={Math.min(...picked.map(({ item }) => lengthOf(item))) / 2}
          onChange={change}
        />
      </Boxes>
      {pieces.length === picks.length && (
        <Slider
          label={t`Volume`}
          value={pieces[0]!.volume}
          onChange={(volume) => change({ volume })}
        />
      )}
      {clips.length === picks.length && (
        <>
          <Field label={t`Speed`}>
            <SpeedSelect
              value={speedOf(films[0] ?? {})}
              onChange={(speed) =>
                onChange(films.reduce((all, one) => setSpeed(all, one.id, speed, ripple), edit))
              }
            />
          </Field>
          <Tick
            label={t`Hear these clips`}
            checked={audible.length > 0 && audible.every((one) => one.sound)}
            disabled={audible.length === 0}
            onChange={(sound) =>
              onChange(
                patchItems(
                  edit,
                  audible.map(({ id }) => ({ kind: 'clip', id })),
                  { sound }
                )
              )
            }
          />
        </>
      )}
      {picks.every((one) => one.kind === 'text') && (
        <Swatches onPick={(colour) => change({ colour })} />
      )}
      <Remove onRemove={onRemove} />
    </>
  )
}

const FilmPanel = ({
  edit,
  scratch,
  onChange
}: Pick<Panel, 'edit' | 'onChange'> & { scratch: boolean }) => {
  const length = clockOf(filmLength(edit))
  return (
    <>
      <Heading>{t`The film`}</Heading>
      <p className='m-0 text-body text-ink-2'>
        {scratch
          ? length
          : t`${plural(edit.clips.length, { one: '# clip', other: '# clips' })} · ${length}`}
      </p>
      <p className='m-0 text-small text-ink-3'>
        {t`Pick a clip, a piece of music or a text on the timeline to change it. Double-click a clip to choose its part.`}
      </p>
      <UnderSound
        edit={edit}
        onChange={onChange}
      />
    </>
  )
}

const PickedPanel = ({
  picks,
  edit,
  sources,
  ripple,
  scratch,
  onOpenPart,
  ...rest
}: Panel & {
  picks: Selected[]
  sources: Map<string, EditSource>
  ripple: boolean
  scratch: boolean
  onOpenPart: (id: string) => void
}) => {
  if (picks.length > 1)
    return (
      <SeveralPanel
        {...rest}
        edit={edit}
        picks={picks}
        sources={sources}
        ripple={ripple}
      />
    )
  const one = itemsOf(edit).find(({ kind, id }) => picks[0]?.kind === kind && picks[0].id === id)
  if (one?.kind === 'clip')
    return (
      <ClipPanel
        {...rest}
        edit={edit}
        clip={one.item}
        sources={sources}
        ripple={ripple}
        onOpenPart={() => onOpenPart(one.id)}
      />
    )
  if (one?.kind === 'music')
    return (
      <MusicPanel
        {...rest}
        edit={edit}
        piece={one.item}
      />
    )
  if (one?.kind === 'text')
    return (
      <TextPanel
        {...rest}
        edit={edit}
        text={one.item}
        scratch={scratch}
      />
    )
  return one ? (
    <LayerPanel
      {...rest}
      edit={edit}
      layer={one.item}
    />
  ) : (
    <FilmPanel
      edit={edit}
      scratch={scratch}
      onChange={rest.onChange}
    />
  )
}

const FilmInspector = ({ children }: { children: React.ReactNode }) => (
  <aside
    aria-label={t`Inspector`}
    className='flex min-h-0 min-w-0 flex-col border-l border-line bg-pane max-wide:h-72 max-wide:border-l-0'>
    <div className='flex flex-none items-center border-b border-line px-2.5 py-2'>
      <h3 className='m-0 rounded-corner bg-well px-2 py-1 text-body font-medium text-ink'>{t`Inspector`}</h3>
    </div>
    <div className='grid min-h-0 flex-1 auto-rows-max grid-cols-[minmax(0,1fr)] gap-3.5 overflow-auto p-2.5'>
      {children}
    </div>
  </aside>
)

export { fadeWhy, FilmInspector, Heading, PickedPanel }
