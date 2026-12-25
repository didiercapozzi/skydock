import { t } from '@lingui/core/macro'
import { TEXT_FADE } from '@skydock/scripts/client'
import type { TextEffect, TextFont } from '@skydock/scripts/client'
import { clockOf, TILE_LOOP } from '../helpers/filmTimeline'

const FONT_LOOK: Record<TextFont, string> = {
  clean: 'font-sans font-medium',
  bold: 'font-sans font-bold',
  elegant: 'font-serif italic',
  hand: 'film-hand'
}

const COLOURS = ['#ffffff', '#ffd84d', '#ff8a5c', '#7fd3ff', '#0f2f47'] as const

const SAMPLE_SIZE = 0.07
const SAMPLE_SCALE = { min: 0.7, max: 1.3 }
const SAMPLE_TOP = { min: 30, max: 65 }

const EFFECTS = (): Array<readonly [TextEffect, string]> => [
  ['fade', t`Fade`],
  ['rise', t`Rise`],
  ['pop', t`Pop`],
  ['lower-third', t`Lower third`]
]

const FONTS = (): Array<readonly [TextFont, string]> => [
  ['clean', t`Clean`],
  ['bold', t`Bold`],
  ['elegant', t`Elegant`],
  ['hand', t`Hand`]
]

const held = (value: number, { min, max }: { min: number; max: number }) =>
  Math.min(max, Math.max(min, value))

const Tile = ({
  effect,
  font,
  text,
  x = 0.5,
  y = 0.5,
  size = SAMPLE_SIZE,
  height
}: {
  effect: TextEffect
  font: TextFont
  text: string
  x?: number
  y?: number
  size?: number
  height: string
}) => (
  <span
    data-effect={effect}
    aria-hidden='true'
    className={`fx-tile relative block overflow-hidden rounded-corner ${height}`}>
    <span
      style={{ left: `${x * 100}%`, top: `${held(25 + y * 50, SAMPLE_TOP)}%` }}
      className='absolute max-w-full -translate-x-1/2 -translate-y-1/2'>
      <span
        style={{
          animationDuration: `${TILE_LOOP * TEXT_FADE}s`,
          fontSize: `calc(var(--text-subhead) * ${held(size / SAMPLE_SIZE, SAMPLE_SCALE)})`
        }}
        className={`fx-text film-text block truncate text-on-accent ${FONT_LOOK[font]} ${
          effect === 'lower-third' ? 'film-text-box' : ''
        }`}>
        {text}
      </span>
    </span>
  </span>
)

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className='grid gap-1'>
    <span className='text-micro text-ink-2'>{label}</span>
    {children}
  </label>
)

const Titled = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className='grid gap-1'>
    <span className='text-micro text-ink-2'>{label}</span>
    {children}
  </div>
)

const Choices = ({
  label,
  className,
  children
}: {
  label: string
  className: string
  children: React.ReactNode
}) => (
  <Titled label={label}>
    <span
      role='group'
      aria-label={label}
      className={className}>
      {children}
    </span>
  </Titled>
)

const secondsOf = (text: string) => {
  const [, minutes = '0', seconds = ''] = /^(?:(\d+):)?(\d*(?:[.,]\d+)?)$/.exec(text.trim()) ?? []
  return seconds === '' ? null : Number(minutes) * 60 + Number(seconds.replace(',', '.'))
}

const TimeBox = ({
  label,
  value,
  onCommit
}: {
  label: string
  value: number
  onCommit?: ((seconds: number) => void) | undefined
}) => (
  <Field label={label}>
    <input
      key={value}
      type='text'
      aria-label={label}
      readOnly={!onCommit}
      defaultValue={clockOf(value)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={({ currentTarget: box }) => {
        const seconds = box.value === box.defaultValue ? null : secondsOf(box.value)
        box.value = box.defaultValue
        if (seconds !== null && seconds !== value) onCommit?.(seconds)
      }}
      className='min-w-0 rounded-corner border border-line bg-well px-2 py-1 font-mono text-body tabular-nums read-only:text-ink-2'
    />
  </Field>
)

const Slider = ({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  shown,
  onChange
}: {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  shown?: string
  onChange: (value: number) => void
}) => (
  <Field label={label}>
    <span className='grid grid-cols-[1fr_52px] items-center gap-2'>
      <input
        type='range'
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className='w-full min-w-0 accent-accent'
      />
      <output className='text-right font-mono text-small text-ink-2 tabular-nums'>
        {shown ?? `${Math.round(value * 100)}%`}
      </output>
    </span>
  </Field>
)

const Tick = ({
  label,
  checked,
  disabled,
  title,
  onChange
}: {
  label: string
  checked: boolean
  disabled?: boolean
  title?: string
  onChange: (checked: boolean) => void
}) => (
  <label className='flex items-center gap-2 text-body'>
    <input
      type='checkbox'
      checked={checked}
      disabled={disabled}
      title={title}
      onChange={(e) => onChange(e.target.checked)}
      className='accent-accent'
    />
    {label}
  </label>
)

const Swatches = ({
  colours = COLOURS,
  value,
  onPick
}: {
  colours?: readonly string[]
  value?: string | undefined
  onPick: (colour: string) => void
}) => (
  <Choices
    label={t`Colour`}
    className='flex gap-2'>
    {colours.map((colour) => (
      <button
        key={colour}
        type='button'
        aria-label={colour}
        aria-pressed={value === undefined ? undefined : value.toLowerCase() === colour}
        onClick={() => onPick(colour)}
        style={{ background: colour }}
        className={`size-5.5 rounded-full ${
          value?.toLowerCase() === colour ? 'shadow-picked' : 'shadow-hairline'
        }`}
      />
    ))}
  </Choices>
)

const FadeLengths = ({
  fadeIn,
  fadeOut,
  max,
  whyIn,
  whyOut,
  note,
  onChange
}: {
  fadeIn: number
  fadeOut: number
  max: number
  whyIn?: string | false
  whyOut?: string | false
  note?: string
  onChange: (change: { fadeIn?: number; fadeOut?: number }) => void
}) => {
  const within = (seconds: number) => held(Math.round(seconds * 10) / 10, { min: 0, max })
  return (
    <>
      <TimeBox
        label={t({ message: 'Fade in', context: 'a fade from black, not a crossfade' })}
        value={fadeIn}
        onCommit={whyIn ? undefined : (seconds) => onChange({ fadeIn: within(seconds) })}
      />
      <TimeBox
        label={t`Fade out`}
        value={fadeOut}
        onCommit={whyOut ? undefined : (seconds) => onChange({ fadeOut: within(seconds) })}
      />
      {[note, whyIn, whyOut].map(
        (line) =>
          line && (
            <p
              key={line}
              className='col-span-2 m-0 text-small text-ink-3'>
              {line}
            </p>
          )
      )}
    </>
  )
}

export {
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
  TimeBox,
  Titled
}
