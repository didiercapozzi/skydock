import { t } from '@lingui/core/macro'
import {
  applyTemplate,
  captureTemplate,
  NAME_TOKEN,
  SLOT,
  sourcesByName
} from '@skydock/scripts/client'
import type { EditClip, EditSource, FilmEdit } from '@skydock/scripts/client'
import { useRef, useState } from 'react'
import { refusalOf } from '../../../packages/ui/forms'
import { addText, copyItems, pasteItems, titleText } from '../helpers/filmItems'
import type { Copied } from '../helpers/filmItems'
import {
  addMarkerAt,
  FADE,
  groupItems,
  isGrouped,
  itemOf,
  markersNear,
  moveLook,
  newItems,
  placeClip,
  placed,
  removeClip,
  removeItems,
  setClipFrame,
  setFade,
  setPart,
  setSpeed,
  splitClip,
  splitMusic,
  toggleMusicFade
} from '../helpers/filmTimeline'
import type { Selected } from '../helpers/filmTimeline'
import { routingEngine } from '../helpers/routing'
import { useFilmEdit } from '../hooks/useFilmEdit'
import { useFilmKeyboard } from '../hooks/useFilmKeyboard'
import type { Tools } from '../hooks/useFilmKeyboard'
import { useFilmPlayer } from '../hooks/useFilmPlayer'
import { useFilmReading } from '../hooks/useFilmReading'
import type { Film } from '../hooks/useFilmReading'
import { openLanesOf } from '../hooks/useFoldedLanes'
import { useLiveProgress } from '../hooks/useLiveProgress'
import { useStateOf } from '../hooks/useStateOf'
import { useRoundedWindow } from '../hooks/useWindowFrame'
import { Go, Mini } from './buttons'
import { FilmBench } from './film-bench'
import { candidatesSchema, FilmClipPicker } from './film-clip-picker'
import { FilmInspector, PickedPanel } from './film-inspector'
import { FilmLibrary } from './film-library'
import { FilmPart } from './film-part'
import { FilmControls, FilmMusic, FilmPreview } from './film-preview'
import { RenderPanel, RenderStatus, useFilmRender } from './film-render'
import { FilmShortcuts } from './film-shortcuts'
import {
  askFilmTemplates,
  FilmTemplateModal,
  FilmTemplatePicker,
  useFilmTemplates
} from './film-template-modals'
import { crossfadeOf } from './film-toolbar'
import { Icon } from './icons'

const A_FRAME = 0.05

type Opened = { groupId?: string; day?: string; template?: string; onClose: () => void }
type Dialog = 'start' | 'shortcuts' | 'template' | 'clips' | { part: string } | null

const toThousandth = (seconds: number) => Math.round(seconds * 1000) / 1000

const focusOn = (main: HTMLElement | null) => main?.focus()

const Page = ({
  title = t`Film editor`,
  scratch,
  day,
  status,
  tools,
  onClose,
  children,
  ...frame
}: React.HTMLAttributes<HTMLElement> & {
  title?: string
  scratch: boolean
  day?: string | undefined
  status?: React.ReactNode
  tools?: React.ReactNode
  onClose: () => void
}) => (
  <main
    {...frame}
    ref={focusOn}
    aria-label={t`Film editor`}
    tabIndex={-1}
    className={`flex h-dvh flex-col bg-ground text-ink ${useRoundedWindow() ? 'overflow-hidden rounded-corner' : ''}`}>
    <header className='drag-region flex h-13 flex-none items-center gap-3 border-b border-line bg-pane px-4'>
      <h2 className='m-0 flex min-w-0 items-center gap-2 truncate text-body font-normal text-ink-2'>
        <span className='max-desk:hidden'>{scratch ? t`Film templates` : t`Montages`}</span>
        <span className='text-ink-3 max-desk:hidden'>/</span>
        <strong className='truncate font-semibold text-ink'>{title}</strong>
        {day && <span className='max-desk:hidden'>· {day}</span>}
      </h2>
      {status}
      <span className='flex-1' />
      {tools}
      <button
        type='button'
        title={t`Close`}
        aria-label={t`Close`}
        onClick={({ detail }) => detail < 2 && onClose()}
        className='tool-button'>
        <Icon name='close' />
      </button>
    </header>
    {children}
  </main>
)

const Banner = ({
  children,
  buttons
}: {
  children: React.ReactNode
  buttons?: React.ReactNode
}) => (
  <div className='flex flex-none items-center gap-3 bg-local-soft px-4 py-2 text-body text-local'>
    <span className='flex-1'>{children}</span>
    {buttons}
  </div>
)

const ChangedClips = ({ edit, sources }: { edit: FilmEdit; sources: Map<string, EditSource> }) => {
  const names = (which: (clip: EditClip, source: EditSource | undefined) => boolean) => {
    const found = edit.clips.filter((clip) => which(clip, sources.get(clip.name)))
    return [...new Set(found.map((clip) => clip.name))].join(', ')
  }
  const gone = names((_, source) => !source)
  const shorter = names(
    (clip, source) => source !== undefined && !source.still && clip.end > source.seconds + A_FRAME
  )
  return (
    <>
      {gone && (
        <Banner>{t`Not in the montage any more: ${gone} — take it out of the film.`}</Banner>
      )}
      {shorter && (
        <Banner>
          {t`Shorter than when it was put in the film: ${shorter} — look at its part again.`}
        </Banner>
      )}
    </>
  )
}

const membersKey = (members: string[]) => [...members].sort().join()

const FilmDesk = ({
  groupId = '',
  day,
  template,
  film,
  refusal,
  watching,
  again,
  onClose
}: Opened &
  Pick<ReturnType<typeof useFilmReading>, 'refusal' | 'watching' | 'again'> & { film: Film }) => {
  const scratch = template !== undefined
  const [opened] = useState(film)
  const [inspected, setInspected] = useState<Selected[] | 'render'>([])
  const [dialog, setDialog] = useState<Dialog>(opened.saved ? null : 'start')
  const [note, setNote] = useState<string | null>()
  const [heard, setHeard] = useStateOf<string | null>(film, null)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [ripple, setRipple] = useState(true)
  const [snap, setSnap] = useState(true)
  const clipboard = useRef<Copied>([])
  const starters = useFilmTemplates(opened.saved)

  const post = async (intent: 'save' | 'render', now: FilmEdit, otherwise: string) =>
    refusalOf(
      await routingEngine
        .action({
          url: '/api/edit',
          searchParamsArgs: { groupId },
          actionArgs: { intent, groupId, edit: now }
        })
        .catch(() => null),
      otherwise
    )
  const keepTemplate = async (name: string, now: FilmEdit) => {
    const captured = captureTemplate(now, { name: '', day: '' })
    const { said } = await askFilmTemplates({
      intent: 'update',
      name,
      template: { ...captured, fade: film.fade }
    })
    return said
  }
  const { edit, change, act, ...kept } = useFilmEdit({
    laid: film.edit,
    send: (now) =>
      template === undefined
        ? post('save', now, t`The film could not be saved.`)
        : keepTemplate(template, now)
  })

  const sources = sourcesByName(film.images, film.sources)
  const player = useFilmPlayer(edit, sources)
  const { at, total, seek, pause } = player
  const render = useFilmRender(groupId, film.rendering)
  const picks = inspected === 'render' ? [] : inspected.filter((one) => itemOf(edit, one))
  const [picked] = picks
  const title = scratch ? NAME_TOKEN : film.title

  useLiveProgress(({ kind }) => {
    if (kind !== 'board' || watching) return
    void routingEngine
      .loader({ url: '/api/edit-clips', searchParamsArgs: { groupId } })
      .then((answer) => {
        const { data } = candidatesSchema.safeParse(answer)
        if (data?.ok) setHeard(membersKey(data.members))
      })
      .catch(() => undefined)
  }, !scratch)

  const pick = (items: Selected[], among = edit) => {
    openLanesOf(among, items)
    setInspected((now) => (now === 'render' && items.length === 0 ? now : items))
  }
  const put = (next: FilmEdit) => {
    act(next)
    pick(newItems(edit, next), next)
  }
  const remove = () => {
    act(removeItems(edit, picks, ripple))
    pick([])
  }
  const start = (next: FilmEdit) => {
    act(next)
    pick([])
  }

  const mark = () => {
    const number = markersNear(edit, picked).length + 1
    const marked = addMarkerAt(edit, picked ?? null, at, t`Marker ${number}`)
    if (marked) act(marked)
  }
  const crossfade = crossfadeOf(edit, picked)
  const toggleCrossfade = () => {
    if (picked?.kind === 'music') act(toggleMusicFade(edit, picked.id))
    if (picked?.kind === 'clip')
      act(setFade(edit, picked.id, crossfade.on ? 0 : FADE.default, ripple))
  }
  const onTimeline = placed(edit).filter(({ clip }) => clip.id !== SLOT)
  const here = onTimeline.findIndex(({ clip }) => picked?.kind === 'clip' && clip.id === picked.id)
  const goTo = (one: (typeof onTimeline)[number] | undefined) => {
    if (!one) return
    pick([{ kind: 'clip', id: one.clip.id }])
    seek(one.from)
  }
  const cut = scratch
    ? null
    : picked?.kind === 'music'
      ? splitMusic(edit, picked.id, at)
      : splitClip(edit, at)

  const tools: Tools = {
    cut: { off: cut === null, run: () => cut && put(cut) },
    delete: { off: picks.length === 0, run: remove },
    marker: { off: scratch, run: mark },
    fade: { off: crossfade.off, run: toggleCrossfade },
    ripple: { run: () => setRipple(!ripple) },
    snap: { run: () => setSnap(!snap) },
    title: { run: () => put(addText(edit, at, titleText(title))) },
    previous: { run: () => goTo(here < 0 ? onTimeline.at(-1) : onTimeline[here - 1]) },
    next: { run: () => goTo(onTimeline[here + 1]) }
  }

  useFilmKeyboard({
    tools,
    undo: kept.undo,
    copy: () => {
      if (picks.length > 0) clipboard.current = copyItems(edit, picks)
      return picks.length > 0
    },
    paste: () => {
      if (clipboard.current.length > 0) put(pasteItems(edit, clipboard.current, at, ripple))
      return clipboard.current.length > 0
    },
    nudge: (by) => {
      const one = onTimeline[here]
      if (one) change(placeClip(edit, one.clip.id, toThousandth(one.from + by), ripple))
      return one !== undefined
    },
    step: (by) => seek(toThousandth(at + by)),
    jump: (to) => seek(to === 'Home' ? 0 : total),
    toggle: player.toggle,
    help: () => setDialog('shortcuts')
  })

  const startFrom = (name: string | null) => {
    const chosen = starters.data?.templates.find((one) => one.name === name)
    setDialog(null)
    if (!chosen) return
    const {
      edit: next,
      left,
      cut: tooLong
    } = applyTemplate(edit, chosen.template, {
      name: film.title,
      day: day ?? '',
      music: film.music,
      images: film.images
    })
    start(next)
    const list = (left.length > 0 ? left : tooLong).join(', ')
    if (list)
      setNote(
        left.length > 0
          ? t`Not in the music folder, left out: ${list}`
          : t`Does not fit this film, left out: ${list}`
      )
  }

  const leave = async () => {
    pause()
    if (await kept.close()) onClose()
  }
  const renderFilm = async () => {
    pause()
    if (kept.unsaved && !(await kept.save())) return
    const why = await post('render', edit, t`The film could not be rendered.`)
    if (why === null) onClose()
    else setNote(why)
  }

  const aside =
    opened.setAside &&
    t`The saved edit could not be read (${opened.setAside.reason}), so it was kept aside as ${opened.setAside.as} and the film starts again from its first edit.`
  const said = kept.why ?? (note === undefined ? (aside ?? starters.problem) : note)
  const part =
    dialog !== null && typeof dialog === 'object'
      ? edit.clips.find((one) => one.id === dialog.part)
      : undefined
  const partSource = part && sources.get(part.name)
  const shown = { edit, film, sources, ripple, scratch }

  return (
    <Page
      {...kept.press}
      title={film.title}
      scratch={scratch}
      day={day}
      onClose={() => void leave()}
      status={
        <span className='text-small text-ink-3'>
          {kept.refused ? t`Not saved` : kept.unsaved ? t`Saving…` : t`Saved`}
        </span>
      }
      tools={
        <>
          <RenderStatus render={render} />
          <Mini
            disabled={!kept.undoable}
            title={t`Undo (Ctrl+Z)`}
            onClick={kept.undo}>
            {t`Undo`}
          </Mini>
          <Mini
            keys='?'
            title={t`Shortcuts (?)`}
            onClick={() => setDialog('shortcuts')}>
            {t`Shortcuts`}
          </Mini>
          {!scratch && (
            <>
              <Mini onClick={() => setDialog('template')}>{t`Film template…`}</Mini>
              <Go
                disabled={edit.clips.length === 0}
                title={t`Choose the format of the film, then render it`}
                onClick={() => setInspected('render')}>
                <Icon
                  name='download'
                  size={14}
                />
                {t`Render…`}
              </Go>
            </>
          )}
        </>
      }>
      {said && (
        <Banner
          buttons={
            <Mini onClick={() => (kept.why === null ? setNote(null) : kept.forgetWhy())}>
              {t`Dismiss`}
            </Mini>
          }>
          {said}
        </Banner>
      )}
      {refusal && <Banner buttons={<Mini onClick={again}>{t`Try again`}</Mini>}>{refusal}</Banner>}
      {heard !== null && heard !== dismissed && heard !== membersKey(film.members) && (
        <Banner
          buttons={
            <>
              <Mini onClick={again}>{t`Refresh the library`}</Mini>
              <Mini onClick={() => setDismissed(heard)}>{t`Dismiss`}</Mini>
            </>
          }>
          {t`A clip was added to this montage — refresh the library to see it.`}
        </Banner>
      )}
      {!scratch && (
        <ChangedClips
          edit={edit}
          sources={sources}
        />
      )}

      <div className='flex min-h-0 flex-1 flex-col max-wide:overflow-y-auto'>
        <div className='grid min-h-0 flex-1 grid-cols-[260px_minmax(0,1fr)_270px] overflow-auto max-wide:flex-none max-wide:grid-cols-2 max-wide:overflow-visible max-desk:grid-cols-1'>
          <FilmLibrary
            {...shown}
            opened={opened}
            at={at}
            title={title}
            watching={watching}
            onPut={put}
            onPutUnpicked={act}
            onPickClips={() => setDialog('clips')}
            onBroughtIn={again}
          />
          <div className='flex min-h-0 min-w-0 flex-col justify-center bg-well max-wide:order-first max-wide:h-[40vh] max-wide:min-h-72 max-wide:col-span-2 max-wide:border-b max-wide:border-line max-desk:col-span-1'>
            <FilmPreview
              edit={edit}
              sources={sources}
              images={film.images}
              player={player}
              picked={picked}
              onPick={(item) => pick([item])}
              onMove={(item, x, y) => change(moveLook(edit, item, x, y))}
            />
            <FilmControls
              edit={edit}
              sources={sources}
              player={player}
            />
          </div>
          <FilmInspector>
            {inspected === 'render' ? (
              <RenderPanel
                groupId={groupId}
                film={film}
                edit={edit}
                sources={sources}
                render={render}
                onChange={change}
                onRender={() => void renderFilm()}
                onBack={() => setInspected([])}
              />
            ) : (
              <PickedPanel
                {...shown}
                picks={picks}
                onChange={change}
                onRemove={remove}
                onOpenPart={(id) => setDialog({ part: id })}
              />
            )}
          </FilmInspector>
        </div>
        <FilmBench
          {...shown}
          player={player}
          picks={picks}
          tools={tools}
          snap={snap}
          onPick={pick}
          onGroup={() => {
            act(groupItems(edit, picks.filter(isGrouped)))
            pick(picks.slice(0, 1))
          }}
          onChange={change}
          onPut={put}
          onOpenPart={(id) => setDialog({ part: id })}
        />
        <FilmMusic
          edit={edit}
          sources={sources}
          music={film.music}
          player={player}
        />
      </div>

      {dialog === 'shortcuts' && (
        <FilmShortcuts
          scratch={scratch}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'start' && starters.data && starters.data.templates.length > 0 && (
        <FilmTemplatePicker
          templates={starters.data.templates}
          onChoose={startFrom}
        />
      )}
      {dialog === 'clips' && (
        <FilmClipPicker
          groupId={groupId}
          onAdded={again}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'template' && (
        <FilmTemplateModal
          edit={edit}
          who={{ name: film.title, day: day ?? '' }}
          onApply={start}
          onClose={() => setDialog(null)}
        />
      )}
      {part && partSource && (
        <FilmPart
          clip={part}
          source={partSource}
          onClose={() => setDialog(null)}
          onRemove={() => {
            act(removeClip(edit, part.id, ripple))
            setDialog(null)
          }}
          onPlace={({ start: from, end, speed, frame, rotation, reframe }) => {
            const trimmed = setPart(edit, part.id, from, end, ripple)
            const sped = setSpeed(trimmed, part.id, speed, ripple)
            const next = setClipFrame(sped, part.id, frame, rotation, reframe)
            act(next)
            seek(placed(next).find(({ clip }) => clip.id === part.id)?.from ?? at)
            setDialog(null)
          }}
        />
      )}
    </Page>
  )
}

const FilmEditor = (opened: Opened) => {
  const { groupId = '', day, template, onClose } = opened
  const { film, refusal, reading, watching, again } = useFilmReading({ groupId, template })
  return film ? (
    <FilmDesk
      {...opened}
      film={film}
      refusal={refusal}
      watching={watching}
      again={again}
    />
  ) : (
    <Page
      scratch={template !== undefined}
      day={day}
      onClose={onClose}>
      {refusal === undefined || reading ? (
        <p className='grid flex-1 place-items-center text-body text-ink-3'>{t`Opening the film…`}</p>
      ) : (
        <Banner buttons={<Mini onClick={again}>{t`Try again`}</Mini>}>{refusal}</Banner>
      )}
    </Page>
  )
}

export { FilmEditor }
