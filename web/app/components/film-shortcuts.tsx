import { t } from '@lingui/core/macro'
import { useEffect, useEffectEvent, useState } from 'react'
import {
  DEFAULT_KEYS,
  FILM_ACTIONS,
  keyLabel,
  keyName,
  keyNames,
  keyOwner,
  moveKey,
  refusedKey,
  withoutKey
} from '../helpers/filmKeys'
import type { FilmAction, FilmKeys } from '../helpers/filmKeys'
import { setFilmKeys, useFilmKeys } from '../hooks/useFilmKeys'
import { Mini } from './buttons'
import { ERROR, Modal, Spacer } from './modal'

const CHIP =
  'rounded-corner border border-line-2 bg-well px-1 text-micro leading-4 font-medium text-ink-2'

const NOT_YET = ['Shift', 'Control', 'Alt', 'Meta', 'Process', 'Unidentified']

const HIT =
  'inline-flex min-h-6 min-w-6 items-center justify-center focus-visible:outline-2 focus-visible:outline-accent'

const actionName = (action: FilmAction) =>
  ({
    cut: t`Cut`,
    fade: t`Crossfade`,
    ripple: t`Ripple`,
    snap: t`Snap`,
    title: t`Title`,
    delete: t`Delete`,
    marker: t`Marker`,
    previous: t`Previous clip`,
    next: t`Next clip`
  })[action]

type Step = {
  action: FilmAction
  replacing: string | null
  opener: Element | null
  key: string | null
  refusal: string | null
}

const isAction = (name: string): name is FilmAction => FILM_ACTIONS.some((one) => one === name)

const isDefault = (bound: FilmKeys, action: FilmAction) =>
  bound[action].join() === DEFAULT_KEYS[action].join()

const focusOnAdd = (action?: FilmAction) =>
  document.querySelector<HTMLElement>(`[data-add${action ? `=${action}` : ''}] button`)?.focus()

const question = (bound: FilmKeys, action: FilmAction, asked: string) => {
  const owner = keyOwner(bound, asked)
  const key = keyLabel(asked)
  const used = owner ? actionName(owner) : ''
  const wanted = actionName(action)
  return t`${key} is used by ${used}. Use it for ${wanted} instead?`
}

const whyRefused = (e: KeyboardEvent, bound: FilmKeys, action: FilmAction) => {
  if (e.key === 'Dead') return t`A dead key cannot be set`
  if ((e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState('AltGraph'))
    return t`Ctrl, Cmd and Alt are for other things`
  const key = keyName(e.key)
  if (e.shiftKey && /^\p{L}$/u.test(key)) return t`Shift cannot be held with a letter`
  for (const alias of keyNames(e)) {
    const owner = alias === key ? null : keyOwner(bound, alias)
    if (!owner || owner === action) continue
    const aliasLabel = keyLabel(alias)
    const used = actionName(owner)
    return t`${aliasLabel} on this keycap is used by ${used}`
  }
  return refusedKey(key)
}

const Keys = ({
  action,
  bound,
  editing,
  onStep,
  onChange
}: {
  action: FilmAction
  bound: FilmKeys
  editing: boolean
  onStep: (replacing: string | null) => void
  onChange: (keys: FilmKeys) => void
}) => {
  const tool = actionName(action)
  const keys = bound[action].map((key) => ({ key, label: keyLabel(key) }))
  if (!editing)
    return (
      <span className='flex flex-wrap items-center gap-1'>
        {keys.map(({ key, label }) => (
          <span
            key={key}
            className={CHIP}>
            {label}
          </span>
        ))}
      </span>
    )
  return (
    <span className='flex flex-wrap items-center gap-1'>
      {keys.map(({ key, label }) => (
        <span
          key={key}
          className={`${CHIP} inline-flex items-center`}>
          <button
            type='button'
            aria-label={t`${label}, change the key of ${tool}`}
            title={t`Change this key`}
            className={`${HIT} px-1`}
            onClick={() => onStep(key)}>
            {label}
          </button>
          <button
            type='button'
            aria-label={t`Remove key ${label} from ${tool}`}
            title={t`Remove this key`}
            className={`${HIT} ml-1 px-2 text-ink-3 hover:text-ink`}
            onClick={() => onChange(withoutKey(bound, action, key))}>
            ×
          </button>
        </span>
      ))}
      <span data-add={action}>
        <Mini
          label={t`Add a key to ${tool}`}
          onClick={() => onStep(null)}>
          {t`Add a key`}
        </Mini>
      </span>
      {!isDefault(bound, action) && (
        <Mini
          label={t`Reset ${tool}`}
          onClick={() => onChange({ ...bound, [action]: DEFAULT_KEYS[action] })}>
          {t`Reset`}
        </Mini>
      )}
    </span>
  )
}

const FilmShortcuts = ({ scratch, onClose }: { scratch: boolean; onClose: () => void }) => {
  const bound = useFilmKeys()
  const [editing, setEditing] = useState(false)
  const [step, setStep] = useState<Step | null>(null)
  const capturing = step ? actionName(step.action) : ''

  const change = (keys: FilmKeys, action?: FilmAction) => {
    setFilmKeys(keys)
    setStep(null)
    focusOnAdd(action)
  }
  const bind = ({ action, replacing }: Step, key: string) => {
    const moved = moveKey(bound, action, key)
    change(replacing && replacing !== key ? withoutKey(moved, action, replacing) : moved, action)
  }
  const cancel = () => {
    setStep(null)
    if (step?.opener instanceof HTMLElement && step.opener.isConnected) step.opener.focus()
    else focusOnAdd(step?.action)
  }

  const listen = useEffectEvent((e: KeyboardEvent) => {
    if (!step || (step.key !== null && e.key !== 'Escape')) return
    if (NOT_YET.includes(e.key) || e.isComposing || e.keyCode === 229) return
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat) return
    if (e.key === 'Escape') return cancel()
    const key = keyName(e.key)
    const refusal = whyRefused(e, bound, step.action)
    const owner = keyOwner(bound, key)
    if (refusal) setStep({ ...step, refusal })
    else if (owner && owner !== step.action) setStep({ ...step, key, refusal: null })
    else bind(step, key)
  })
  const listening = step !== null
  useEffect(() => {
    if (!listening) return
    window.addEventListener('keydown', listen, true)
    return () => window.removeEventListener('keydown', listen, true)
  }, [listening])

  const sections: [string, [FilmAction | string, string][]][] = [
    [
      t`Playing`,
      [
        ['Enter, Space', t`play or stop; in a text box they type instead`],
        ['←  →', t`move the playhead 0.1 second, 1 second with Shift`],
        ['Home, End', t`go to the start or the end of the timeline`]
      ]
    ],
    [
      t`Tools`,
      [
        [
          'cut',
          scratch
            ? t`cut at the playhead; Cut is off here, so this key does nothing`
            : t`cut at the playhead`
        ],
        [
          'fade',
          t`crossfade the picked clip or piece of music with the one before it, or take the crossfade off`
        ],
        ['delete', t`delete the picked item`],
        ['ripple', t`turn Ripple on or off`],
        ['snap', t`turn Snap on or off`],
        ['title', t`add a text at the playhead`],
        ['marker', t`add a marker at the playhead, on the picked clip or piece of music`]
      ]
    ],
    [
      t`Picking`,
      [
        ['previous', t`pick the clip before the picked one, and go to its start`],
        ['next', t`pick the clip after the picked one, and go to its start`]
      ]
    ],
    [
      t`Editing`,
      [
        ...(scratch
          ? []
          : ([['Alt + ←  →', t`move the picked clip 0.1 second, 1 second with Shift`]] as [
              string,
              string
            ][])),
        ['⌘/Ctrl + C', t`copy the picked clips, texts, pictures or music`],
        ['⌘/Ctrl + V', t`paste them at the playhead`],
        ['⌘/Ctrl + Z', t`undo`],
        ['?', t`this list`],
        ['Esc', t`close this list`]
      ]
    ]
  ]
  return (
    <Modal
      label={t`Film editor shortcuts`}
      title={t`Film editor shortcuts`}
      onClose={onClose}
      footer={
        <>
          <span className='text-small text-ink-3'>
            {t`A button you clicked does not take Enter or Space: they play. Reach it with Tab and they press it.`}
          </span>
          <Spacer />
          {editing && FILM_ACTIONS.some((action) => !isDefault(bound, action)) && (
            <Mini onClick={() => change(DEFAULT_KEYS)}>{t`Reset to defaults`}</Mini>
          )}
          <Mini
            pressed={editing}
            onClick={() => {
              setEditing(!editing)
              setStep(null)
            }}>
            {editing ? t`Done editing` : t`Edit shortcuts`}
          </Mini>
          <Mini onClick={onClose}>{t`Close`}</Mini>
        </>
      }>
      <div
        role='status'
        aria-live='polite'
        className={step ? 'rounded-corner bg-well px-3 py-2 text-body text-ink-2' : 'sr-only'}>
        {step && step.key === null && t`Press the new key for ${capturing}. Esc cancels.`}
        {step && step.key !== null && (
          <span className='flex items-center gap-2'>
            <span>{question(bound, step.action, step.key)}</span>
            <Spacer />
            <Mini
              autoFocus
              onClick={() => step.key !== null && bind(step, step.key)}>
              {t`Move`}
            </Mini>
            <Mini onClick={cancel}>{t`Cancel`}</Mini>
          </span>
        )}
        {step?.refusal && <span className={`mt-1 block ${ERROR}`}>{step.refusal}</span>}
      </div>
      {editing && (
        <p className='m-0 text-small text-ink-3'>
          {t`Only the keys of the tools can be changed. The other keys are fixed.`}
        </p>
      )}
      <div className='grid grid-cols-[fit-content(50%)_1fr] gap-x-4 gap-y-3'>
        {sections.map(([heading, keys]) => (
          <section
            key={heading}
            className='col-span-2 grid grid-cols-subgrid'>
            <h5 className='col-span-2 m-0 mb-1.5 text-micro font-bold text-ink-3'>{heading}</h5>
            <dl className='col-span-2 m-0 grid grid-cols-subgrid items-center gap-y-1.5 text-body'>
              {keys.map(([key, does]) => (
                <div
                  key={key}
                  className='contents'>
                  <dt>
                    {isAction(key) ? (
                      <Keys
                        action={key}
                        bound={bound}
                        editing={editing}
                        onStep={(replacing) =>
                          setStep({
                            action: key,
                            replacing,
                            opener: document.activeElement,
                            key: null,
                            refusal: null
                          })
                        }
                        onChange={(keys) => change(keys, key)}
                      />
                    ) : (
                      <span className={CHIP}>{key}</span>
                    )}
                  </dt>
                  <dd className='m-0 text-ink-2'>{does}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  )
}

export { FilmShortcuts }
