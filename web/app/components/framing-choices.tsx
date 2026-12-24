import { i18n } from '@lingui/core'
import { t } from '@lingui/core/macro'
import type { Rotation } from '@skydock/scripts'
import { SHAPES } from '../helpers/shapes'
import type { Shape } from '../helpers/shapes'

const ShapeChoices = ({ shape, onChoose }: { shape: Shape; onChoose: (shape: Shape) => void }) => (
  <span
    role='group'
    aria-label={t`Frame`}
    className='inline-flex h-control-sm self-start gap-px rounded-corner border border-line-2 bg-well p-0.5'>
    {SHAPES.map((option) => (
      <button
        key={option.shape}
        type='button'
        aria-pressed={option.shape === shape}
        title={i18n._(option.title)}
        onClick={() => onChoose(option.shape)}
        className={`inline-flex items-center justify-center rounded-corner px-2.25 text-small font-semibold whitespace-nowrap ${
          option.shape === shape ? 'bg-pane text-ink shadow-soft' : 'text-ink-2 hover:text-ink'
        }`}>
        {option.name ? i18n._(option.name) : option.shape}
      </button>
    ))}
  </span>
)

const TurnChoices = ({
  rotation,
  byKey = false,
  onTurn
}: {
  rotation: Rotation
  byKey?: boolean
  onTurn: (by: number) => void
}) => {
  const quarter = byKey ? t`Turn a quarter clockwise (R)` : t`Turn a quarter clockwise`
  const turns = [
    { label: '0°', to: 0, by: 360 - rotation, name: t`As shot`, title: t`Back to as shot` },
    { label: '↻ +90°', to: 90, by: 90, name: t`Quarter turn`, title: quarter },
    { label: '↻ +180°', to: 180, by: 180, name: t`Upside down`, title: t`Turn upside down` }
  ]
  return (
    <span
      role='group'
      aria-label={t`Turn`}
      className='grid grid-cols-3 gap-2'>
      {turns.map(({ label, to, by, name, title }) => (
        <button
          key={label}
          type='button'
          aria-label={label}
          aria-pressed={rotation === to}
          title={title}
          onClick={() => onTurn(by)}
          className={`flex h-16 flex-col items-center justify-center gap-0.5 rounded-corner text-small font-medium ${
            rotation === to ? 'bg-accent-soft text-accent-ink' : 'bg-well text-ink hover:bg-line'
          }`}>
          <span className='font-mono text-title'>{to}°</span>
          {name}
        </button>
      ))}
    </span>
  )
}

export { ShapeChoices, TurnChoices }
