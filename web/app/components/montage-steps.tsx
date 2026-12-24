import { i18n } from '@lingui/core'
import type { MessageDescriptor } from '@lingui/core'
import { msg, t } from '@lingui/core/macro'
import type { MontageProgress, MontageStep } from '@skydock/scripts'
import { useState } from 'react'
import { Icon } from './icons'

const STEPS: Record<
  MontageStep,
  Record<'word' | 'todo' | 'how' | 'title' | 'gave' | 'about', MessageDescriptor>
> = {
  Edited: {
    word: msg`Edited`,
    todo: msg`to edit`,
    how: msg`Edit the film`,
    title: msg`Edit the film`,
    gave: msg`Film edited`,
    about: msg`Opens the film editor with the clips laid end to end. Trim them, add music and text, then render. Or press Done to keep the copies as they are.`
  },
  Rendered: {
    word: msg`Rendered`,
    todo: msg`to render`,
    how: msg`Render the film`,
    title: msg`Render the film`,
    gave: msg`Film rendered`,
    about: msg`Finish the edit and render the film. The board notices the film by itself.`
  },
  Uploaded: {
    word: msg`Uploaded`,
    todo: msg`to upload`,
    how: msg`Upload it`,
    title: msg`Upload it to the storage`,
    gave: msg`On the storage`,
    about: msg`The film is rendered. Upload it, the photos and the originals where you choose — or press Done to keep it here.`
  },
  Emailed: {
    word: msg`Emailed`,
    todo: msg`to email`,
    how: msg`Email the link`,
    title: msg`Email the link`,
    gave: msg`Link sent`,
    about: msg`The film is on the storage and the link works. The email is written already.`
  }
}

const todoOf = ({ next }: MontageProgress) => (next ? i18n._(STEPS[next].todo) : null)

const Tick = ({ size }: { size: number }) => (
  <Icon
    name='check'
    size={size}
    weight={3.5}
  />
)

const StepMeter = ({
  progress,
  className = 'flex-none'
}: {
  progress: MontageProgress
  className?: string
}) => {
  const { steps, at, next, kept } = progress
  const total = steps.length
  const how = next ? i18n._(STEPS[next].how) : ''
  const said = next
    ? t`Next: ${how} — ${at} of ${total} steps done`
    : kept
      ? t`Done — kept on this machine`
      : t`Every step done — ${total} of ${total}`
  return (
    <span
      role='img'
      aria-label={said}
      title={said}
      className={`flex gap-0.75 ${className}`}>
      {steps.map((step, i) => (
        <i
          key={step.name}
          className={`block h-1 min-w-2.5 flex-1 rounded-corner ${
            step.done ? 'bg-up' : i === at ? 'bg-accent' : 'bg-line'
          }`}
        />
      ))}
    </span>
  )
}

const StepLine = ({ progress, mini = false }: { progress: MontageProgress; mini?: boolean }) => {
  const { steps, at } = progress
  if (mini)
    return (
      <ol
        aria-hidden='true'
        className='m-0 flex list-none flex-wrap items-center gap-x-1.5 gap-y-2 p-0'>
        {steps.map((step, i) => (
          <li
            key={step.name}
            aria-current={i === at ? 'step' : undefined}
            className='flex items-center gap-2'>
            <span
              className={`grid size-chip place-items-center rounded-full ${
                step.done ? 'bg-up text-white' : 'bg-pane shadow-inset-ring-accent'
              }`}>
              {step.done && <Tick size={11} />}
            </span>
            <b className={`text-body ${i === at ? 'text-accent-ink' : ''}`}>
              {i18n._(STEPS[step.name].word)}
              {step.done && <span className='sr-only'> {t`— done`}</span>}
            </b>
            {i < steps.length - 1 && (
              <span
                className={`h-0.75 w-6.5 rounded-corner ${steps[i + 1]?.done ? 'bg-up' : 'bg-line'}`}
              />
            )}
          </li>
        ))}
      </ol>
    )
  const reach = Math.min(at, steps.length - 1) / (steps.length - 1)
  return (
    <ol
      aria-hidden='true'
      className='relative m-0 grid list-none gap-0 p-0 py-1'
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      <span
        className='absolute top-4.25 right-[8.33%] left-[8.33%] h-0.5 rounded-corner bg-line'
        aria-hidden='true'
      />
      <span
        className='absolute top-4.25 left-[8.33%] h-0.5 rounded-corner bg-up'
        style={{ width: `${reach * 83.33}%` }}
        aria-hidden='true'
      />
      {steps.map((step, i) => {
        const now = i === at
        return (
          <li
            key={step.name}
            aria-current={now ? 'step' : undefined}
            className='relative flex min-w-0 flex-col items-center gap-1 text-center'>
            <span
              aria-hidden='true'
              className={`grid size-control place-items-center rounded-full border-2 bg-pane text-body font-bold ${
                step.done
                  ? 'border-up bg-up text-white'
                  : now
                    ? 'border-accent shadow-halo'
                    : 'border-line-2 text-ink-3'
              }`}>
              {step.done ? (
                <Tick size={15} />
              ) : now ? (
                <span className='size-3 rounded-full bg-accent' />
              ) : (
                i + 1
              )}
            </span>
            <b
              className={`text-lead ${now ? 'text-accent-ink' : step.done ? 'text-ink' : 'text-ink-3'}`}>
              {i18n._(STEPS[step.name].word)}
              {step.done && <span className='sr-only'> {t`— done`}</span>}
            </b>
            <span className='max-w-full truncate text-small text-ink-3'>
              {step.done
                ? i18n._(STEPS[step.name].gave)
                : now
                  ? t`Next up`
                  : i18n._(STEPS[step.name].title)}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

const NextStep = ({
  progress,
  who,
  linked = true,
  film,
  mini = false,
  children
}: {
  progress: MontageProgress
  who?: string
  linked?: boolean
  mini?: boolean
  film?: React.ReactNode
  children: React.ReactNode
}) => {
  const [explained, explain] = useState(false)
  const { steps, at, kept } = progress
  const step = steps[at]
  return (
    <div className='flex w-full flex-col gap-4'>
      <StepLine
        progress={progress}
        mini={mini}
      />
      {kept && film && (
        <p className='m-0 text-small font-semibold text-up'>
          {t`Done — kept on this machine as it is.`}
        </p>
      )}
      {film ?? (
        <div className='flex items-center gap-3.5 rounded-corner bg-accent-soft px-4 py-3'>
          <span className='grid size-control-lg flex-none place-items-center rounded-corner bg-pane text-accent-ink'>
            <Icon
              name={step ? (step.name === 'Emailed' ? 'mail' : 'next') : 'check'}
              size={20}
            />
          </span>
          <div className='min-w-0 flex-1'>
            <div className='flex flex-wrap items-baseline gap-x-2'>
              <b className='font-display text-title font-semibold'>
                {step
                  ? step.name === 'Emailed' && who && linked
                    ? t`Send ${who} the link`
                    : i18n._(STEPS[step.name].title)
                  : kept
                    ? t`Done`
                    : t`Every step done`}
              </b>
              {step && (
                <span className='text-micro font-bold tracking-eyebrow text-accent-ink uppercase'>
                  {step.name === 'Emailed' ? t`Optional · last step` : t`Optional`}
                </span>
              )}
            </div>
            <p className={`m-0 text-body text-ink-2 ${explained ? '' : 'truncate'}`}>
              {step
                ? step.name === 'Emailed' && !linked
                  ? t`The film is on the storage, but it has no link to send — make one from the panel.`
                  : i18n._(STEPS[step.name].about)
                : kept
                  ? t`Kept on this machine as it is: open its folder and use the files, or edit and upload it later.`
                  : t`Every step done — whoever it is for has their film.`}
            </p>
          </div>
          {step && (
            <button
              type='button'
              aria-label={t`What happens?`}
              aria-expanded={explained}
              title={t`What happens?`}
              onClick={() => explain(!explained)}
              className='grid size-control flex-none cursor-pointer place-items-center rounded-corner border-0 bg-pane text-body font-bold text-accent-ink'>
              ?
            </button>
          )}
          <div className='flex-none'>{children}</div>
        </div>
      )}
    </div>
  )
}

export { NextStep, StepMeter, todoOf }
