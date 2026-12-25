import { plural, t } from '@lingui/core/macro'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { z } from 'zod'
import { filmTemplateHref } from '../helpers/places'
import { routingEngine } from '../helpers/routing'
import { Go, Mini, MINI } from './buttons'
import {
  askFilmTemplates,
  MissingMusic,
  NameForm,
  summaryOf,
  useFilmTemplates
} from './film-template-modals'
import { ERROR, Modal, Spacer } from './modal'
import { PickFiles } from './pick-files'

const DeleteAsk = ({
  name,
  onDelete,
  onKeep
}: {
  name: string
  onDelete: () => void
  onKeep: () => void
}) => (
  <div className='flex flex-col gap-2'>
    <p className='m-0 text-body font-semibold text-ink'>{t`Delete this film template?`}</p>
    <p className='m-0 text-body text-ink-2'>
      {t`${name} goes. Films already made with it stay as they are.`}
    </p>
    <span className='flex gap-1.5'>
      <Go onClick={onDelete}>{t`Delete it`}</Go>
      <Mini
        autoFocus
        onClick={onKeep}>
        {t`Keep it`}
      </Mini>
    </span>
  </div>
)

type Doing = { kind: 'rename' | 'delete'; name: string } | { kind: 'create' } | null
type Outcome = { refused: string } | { said: string } | null

const importedSchema = z.object({
  ok: z.literal(true),
  name: z.string(),
  renamed: z.boolean(),
  added: z.number(),
  kept: z.array(z.string()),
  missing: z.array(z.string())
})
const answerSchema = z.discriminatedUnion('ok', [
  importedSchema,
  z.object({ ok: z.literal(false), error: z.string() })
])

const whatCame = ({ name, renamed, added, kept, missing }: z.infer<typeof importedSchema>) => {
  const left = kept.join(', ')
  const absent = missing.join(', ')
  return [
    t`Imported ${name}.`,
    added > 0 &&
      plural(added, {
        one: '# picture or piece of music brought in.',
        other: '# pictures and pieces of music brought in.'
      }),
    renamed && t`A film template of that name was already here, so it is kept as ${name}.`,
    left && t`Left as they were, since other files of the same names are already here: ${left}.`,
    absent && t`Not in the zip: ${absent}.`
  ]
    .filter(Boolean)
    .join(' ')
}

const exportIt = (name: string) => {
  const link = document.createElement('a')
  link.href = `/api/film-template-export?name=${encodeURIComponent(name)}`
  link.download = `${name}.film-template.zip`
  link.click()
}

const FilmTemplatesDialog = ({ onClose }: { onClose: () => void }) => {
  const navigate = useNavigate()
  const [doing, setDoing] = useState<Doing>(null)
  const [outcome, setOutcome] = useState<Outcome>(null)
  const { data, problem, again } = useFilmTemplates()

  const ask = async (call: Parameters<typeof askFilmTemplates>[0]) => {
    const { said, name } = await askFilmTemplates(call)
    setOutcome(said === null ? null : { refused: said })
    if (said !== null) return null
    setDoing(null)
    again()
    return name
  }

  const importIt = async ([file]: File[]) => {
    if (!file) return
    setOutcome(null)
    const body = new FormData()
    body.append('file', file)
    const answer = await routingEngine
      .upload({ url: '/api/film-template-import', body })
      .catch(() => null)
    const { data: made } = answerSchema.safeParse(answer)
    if (!made?.ok)
      return setOutcome({
        refused: made?.error ?? t`That film template could not be imported.`
      })
    setOutcome({ said: whatCame(made) })
    again()
  }

  const templates = data?.templates ?? []
  const asking = doing?.kind === 'create' ? null : doing

  return (
    <Modal
      label={t`Film templates`}
      title={t`Film templates`}
      wide
      onClose={onClose}
      footer={
        <>
          <Spacer />
          <Mini onClick={onClose}>{t`Close`}</Mini>
        </>
      }>
      {!data && !problem && (
        <p className='m-0 text-body text-ink-3'>{t`Reading the film templates…`}</p>
      )}
      {problem && <p className={`m-0 ${ERROR}`}>{problem}</p>}
      {data && templates.length === 0 && (
        <p className='m-0 rounded-corner border border-dashed border-line-2 px-3 py-4 text-center text-body text-ink-3'>
          {t`No film template yet. Make one here, or keep a film you have edited from its editor.`}
        </p>
      )}
      <div className='flex flex-col gap-1.5'>
        {templates.map(({ name, template, missing }) => (
          <div
            key={name}
            className='flex flex-col gap-1.5 rounded-corner border border-line-2 bg-pane px-3 py-2'>
            <span className='flex flex-wrap items-center gap-2'>
              <b className='text-body font-semibold text-ink'>{name}</b>
              <span className='text-small text-ink-3'>{summaryOf(template)}</span>
              <Spacer />
              {!asking && (
                <>
                  <Mini
                    label={t`Edit ${name}`}
                    onClick={() => navigate(filmTemplateHref(name))}>
                    {t`Edit`}
                  </Mini>
                  <Mini
                    label={t`Rename ${name}`}
                    onClick={() => setDoing({ kind: 'rename', name })}>
                    {t`Rename`}
                  </Mini>
                  <Mini
                    label={t`Export ${name} with its pictures and music`}
                    title={t`A zip of ${name} with the pictures and the music it uses, to keep or to bring to another machine`}
                    onClick={() => exportIt(name)}>
                    {t`Export`}
                  </Mini>
                  <Mini
                    label={t`Duplicate ${name}`}
                    onClick={() => void ask({ intent: 'duplicate', name })}>
                    {t`Duplicate`}
                  </Mini>
                  <Mini
                    label={t`Delete ${name}`}
                    onClick={() => setDoing({ kind: 'delete', name })}>
                    {t`Delete`}
                  </Mini>
                </>
              )}
            </span>
            <MissingMusic names={missing} />
            {asking?.name === name && asking.kind === 'rename' && (
              <NameForm
                initial={name}
                submitLabel={() => t`Rename`}
                onSubmit={async (to) => {
                  await ask({ intent: 'rename', name, to })
                }}
                onCancel={() => setDoing(null)}
              />
            )}
            {asking?.name === name && asking.kind === 'delete' && (
              <DeleteAsk
                name={name}
                onDelete={() => void ask({ intent: 'delete', name })}
                onKeep={() => setDoing(null)}
              />
            )}
          </div>
        ))}
      </div>
      {(data?.broken ?? []).map((name) => (
        <div
          key={name}
          className='flex flex-col gap-1.5 rounded-corner border border-line-2 bg-pane px-3 py-2'>
          <span className='flex flex-wrap items-center gap-2'>
            <b className='text-body font-semibold text-ink'>{name}</b>
            <span className='text-small text-ink-3'>{t`This file cannot be read as a film template.`}</span>
            <Spacer />
            {!asking && (
              <Mini
                label={t`Delete ${name}`}
                onClick={() => setDoing({ kind: 'delete', name })}>
                {t`Delete`}
              </Mini>
            )}
          </span>
          {asking?.name === name && (
            <DeleteAsk
              name={name}
              onDelete={() => void ask({ intent: 'delete', name })}
              onKeep={() => setDoing(null)}
            />
          )}
        </div>
      ))}
      {outcome &&
        ('refused' in outcome ? (
          <p
            role='alert'
            className={`m-0 ${ERROR}`}>
            {outcome.refused}
          </p>
        ) : (
          <p
            role='status'
            className='m-0 text-body text-ink-2'>
            {outcome.said}
          </p>
        ))}
      {doing?.kind === 'create' ? (
        <NameForm
          submitLabel={() => t`Create and open`}
          onSubmit={async (name) => {
            const made = await ask({ intent: 'create', name })
            if (made !== null) await navigate(filmTemplateHref(made))
          }}
          onCancel={() => setDoing(null)}
        />
      ) : (
        <span className='flex flex-wrap gap-1.5'>
          <Go onClick={() => setDoing({ kind: 'create' })}>{t`New film template`}</Go>
          <PickFiles
            one
            accept='.zip,application/zip'
            label={t`The zip of a film template`}
            title={t`Bring in a film template exported from SkyDock, with its pictures and music`}
            className={MINI}
            onFiles={(files) => void importIt(files)}>
            {t`Import…`}
          </PickFiles>
        </span>
      )}
    </Modal>
  )
}

export { FilmTemplatesDialog }
