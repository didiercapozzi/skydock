import { plural, t } from '@lingui/core/macro'
import { imageAsStill } from '@skydock/scripts/client'
import type { EditSource, FilmEdit } from '@skydock/scripts/client'
import { useState } from 'react'
import { z } from 'zod'
import { addClip, addLayer, addMusic, addPhotos, addText, textPresets } from '../helpers/filmItems'
import { clockOf } from '../helpers/filmTimeline'
import { routingEngine } from '../helpers/routing'
import { useJobRow } from '../hooks/liveStore'
import type { Film } from '../hooks/useFilmReading'
import { Mini, MINI } from './buttons'
import { EFFECTS, Tile } from './film-fields'
import { CLIP_DRAG } from './film-timeline'
import { Icon } from './icons'
import { PickFiles } from './pick-files'
import { getFileUrl, getThumbUrl } from './utils'

type Tab = 'clips' | 'music' | 'images' | 'text'

const PICTURE_WIDTH = 0.3

const bringAnswerSchema = z.object({ ok: z.boolean(), error: z.string().optional() })

const Item = ({
  picture,
  name,
  meta,
  trailing,
  ...frame
}: React.HTMLAttributes<HTMLDivElement> & {
  picture: React.ReactNode
  name: string
  meta: React.ReactNode
  trailing?: React.ReactNode
}) => (
  <div
    {...frame}
    className='grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-corner border border-transparent p-1.5 hover:bg-well'>
    <span className='grid h-8.5 w-14 place-items-center overflow-hidden rounded-corner bg-well text-ink-3'>
      {picture}
    </span>
    <span className='grid min-w-0'>
      <span
        title={name}
        className='truncate font-medium'>
        {name}
      </span>
      <span className='flex gap-1.5 truncate font-mono text-small text-ink-3'>{meta}</span>
    </span>
    {trailing}
  </div>
)

const Add = ({ title, onClick }: { title?: string; onClick: () => void }) => (
  <button
    type='button'
    title={title}
    onClick={onClick}
    className='h-control-sm rounded-corner px-2 text-small font-bold text-accent-ink hover:bg-accent-soft'>
    {t`Add`}
  </button>
)

const Note = ({ children }: { children: React.ReactNode }) => (
  <p className='m-0 text-small text-ink-3'>{children}</p>
)

const SmallCopy = ({
  id,
  there = false,
  late,
  watching
}: {
  id: string
  there?: boolean
  late?: boolean
  watching: boolean
}) => {
  const making = useJobRow('proxy', id)
  if (there) return late && <span className='text-accent-ink'>{t`Ready`}</span>
  if (making?.at !== 'now') return watching && <span>{t`Preparing`}</span>
  return <span>{t`Making its small copy ${Math.round((making.part ?? 0) * 100)}%`}</span>
}

type Shelf = {
  film: Film
  opened: Film
  edit: FilmEdit
  at: number
  ripple: boolean
  title: string
  scratch: boolean
  watching: boolean
  onPut: (edit: FilmEdit) => void
  onPutUnpicked: (edit: FilmEdit) => void
  onPickClips: () => void
  onBroughtIn: () => void
}

const hasSmall = (one: EditSource) => one.small !== false

const Clips = ({
  film: { sources, title, waiting },
  opened,
  edit,
  ripple,
  watching,
  onPut,
  onPutUnpicked,
  onPickClips
}: Shelf) => {
  const [unusedOnly, setUnusedOnly] = useState(false)
  const used = new Set(edit.clips.map((one) => one.name))
  const photos = sources.filter((one) => one.still)
  const videos = sources.length - photos.length
  return (
    <>
      <p className='eyebrow mx-0.5 mt-1 mb-1'>
        {t`${title} · ${plural(videos, { one: '# video', other: '# videos' })}`}
        {photos.length > 0 && t` · ${plural(photos.length, { one: '# photo', other: '# photos' })}`}
      </p>
      <p className='mx-0.5 mb-1 text-small text-ink-3'>
        {t`Drag a clip onto the video track, between two clips or at either end.`}
      </p>
      <span className='mx-0.5 mb-1 flex flex-wrap gap-2'>
        <Mini
          pressed={unusedOnly}
          onClick={() => setUnusedOnly(!unusedOnly)}>
          {t`Not used yet`}
        </Mini>
        {photos.some((one) => !used.has(one.name)) && (
          <Mini
            title={t`Put every photo that is not in the film at the end of it`}
            onClick={() => onPutUnpicked(addPhotos(edit, sources, ripple))}>
            {t`Add all photos`}
          </Mini>
        )}
      </span>
      {sources
        .filter((source) => !unusedOnly || !used.has(source.name))
        .map((source) => (
          <Item
            key={source.name}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(CLIP_DRAG, source.name)
              e.dataTransfer.effectAllowed = 'copy'
            }}
            picture={
              <img
                src={getThumbUrl(source.play, Math.min(1, source.seconds / 2), 160)}
                alt=''
                draggable={false}
                className='size-full object-cover'
              />
            }
            name={source.name}
            meta={
              <>
                <span>{source.still ? t`Photo` : clockOf(source.seconds)}</span>
                {used.has(source.name) && <span className='text-accent-ink'>{t`In the film`}</span>}
                {source.marks.length > 0 && (
                  <span>{plural(source.marks.length, { one: '# mark', other: '# marks' })}</span>
                )}
                {source.key && !source.still && (
                  <SmallCopy
                    id={source.key}
                    there={hasSmall(source)}
                    late={!opened.sources.some((one) => one.key === source.key && hasSmall(one))}
                    watching={watching}
                  />
                )}
              </>
            }
            trailing={
              <Add
                title={t`Put it at the end of the film`}
                onClick={() => onPut(addClip(edit, source, edit.clips.length, ripple))}
              />
            }
          />
        ))}
      {watching &&
        waiting.map(({ key, name }) => (
          <Item
            key={key}
            picture={
              <Icon
                name='montage'
                size={18}
              />
            }
            name={name}
            meta={
              <SmallCopy
                id={key}
                watching
              />
            }
          />
        ))}
      <button
        type='button'
        onClick={onPickClips}
        className={`mt-1 ${MINI}`}>
        <Icon
          name='plus'
          size={13}
        />
        {t`Add a clip…`}
      </button>
    </>
  )
}

const BringIn = ({
  label,
  accept,
  said,
  onFiles
}: {
  label: string
  accept: string
  said: string | null | undefined
  onFiles: (files: File[]) => void
}) => (
  <>
    <PickFiles
      accept={accept}
      onFiles={onFiles}
      className={`mt-2 ${MINI}`}>
      <Icon
        name='plus'
        size={13}
      />
      {label}
    </PickFiles>
    {said && <Note>{said}</Note>}
  </>
)

const Music = ({ film, edit, onPut }: Shelf) => (
  <>
    <Note>
      {t`The music is the film’s sound. Where a clip’s speaker is on, the music dips under the camera sound.`}
    </Note>
    {film.music.map((piece) => (
      <Item
        key={piece.name}
        picture={
          <Icon
            name='music'
            size={18}
          />
        }
        name={piece.name}
        meta={<span>{clockOf(piece.seconds)}</span>}
        trailing={<Add onClick={() => onPut(addMusic(edit, piece))} />}
      />
    ))}
    {film.music.length === 0 && <Note>{t`No music yet. Bring some in below.`}</Note>}
  </>
)

const Images = ({ film, edit, at, ripple, scratch, onPut }: Shelf) => {
  const add = (look: Parameters<typeof addLayer>[2]) => onPut(addLayer(edit, at, look))
  return (
    <>
      <Note>
        {t`A picture or a background goes in at the playhead, over the video and under the texts: drag it in the picture to place it. Full frame puts the picture on the video track instead, as a clip of five seconds.`}
      </Note>
      <span className='flex gap-2'>
        <Mini onClick={() => add({ colour: '#ffffff', width: 1 })}>{t`White background`}</Mini>
        <Mini onClick={() => add({ colour: '#000000', width: 1 })}>{t`Black background`}</Mini>
      </span>
      {film.images.map((image) => (
        <Item
          key={image.name}
          picture={
            <img
              src={getFileUrl(image.path)}
              alt=''
              loading='lazy'
              decoding='async'
              draggable={false}
              className='size-full object-contain'
            />
          }
          name={image.name}
          meta={
            <span>
              {image.width}×{image.height}
            </span>
          }
          trailing={
            <span className='flex items-center gap-1.5'>
              {!scratch && (
                <Mini
                  title={t`Put the picture on the video track, filling the frame`}
                  onClick={() =>
                    onPut(addClip(edit, imageAsStill(image), edit.clips.length, ripple))
                  }>
                  {t`Full frame`}
                </Mini>
              )}
              <Add onClick={() => add({ name: image.name, width: PICTURE_WIDTH })} />
            </span>
          }
        />
      ))}
      {film.images.length === 0 && <Note>{t`No pictures yet. Bring some in below.`}</Note>}
    </>
  )
}

const Texts = ({ edit, at, title, onPut }: Shelf) => (
  <>
    <Note>{t`A text goes in at the playhead. Drag it in the picture to place it.`}</Note>
    <span className='grid gap-2'>
      {textPresets(title).map(({ name, look }) => (
        <button
          key={name}
          type='button'
          aria-label={name}
          onClick={() => onPut(addText(edit, at, look))}
          className='fx-card grid gap-0.5 rounded-corner border border-line bg-pane p-2 text-left hover:border-line-strong hover:bg-well focus-visible:border-accent'>
          <Tile
            {...look}
            height='h-12'
          />
          <span className='mt-1 text-body font-medium text-ink'>{name}</span>
          <span className='text-micro text-ink-3'>
            {EFFECTS().find(([effect]) => effect === look.effect)?.[1]}
          </span>
        </button>
      ))}
    </span>
  </>
)

const FilmLibrary = (shelf: Shelf) => {
  const [tab, setTab] = useState<Tab>('clips')
  const [said, setSaid] = useState<Partial<Record<Tab, string | null>>>({})
  const { scratch, onBroughtIn } = shelf

  const bringIn = async (
    to: 'music' | 'images',
    files: File[],
    busy: string,
    otherwise: string
  ) => {
    const say = (words: string | null) => setSaid((now) => ({ ...now, [to]: words }))
    const body = new FormData()
    for (const file of files) body.append('files', file)
    say(busy)
    const { data } = bringAnswerSchema.safeParse(
      await routingEngine.upload({ url: `/api/${to}`, body }).catch(() => null)
    )
    say(data?.ok ? null : (data?.error ?? otherwise))
    onBroughtIn()
  }

  return (
    <aside
      aria-label={t`Library`}
      className='flex min-h-0 min-w-0 flex-col border-r border-line bg-pane max-wide:h-72 max-desk:border-r-0 max-desk:border-b'>
      <div
        role='group'
        aria-label={t`Library`}
        className='flex flex-none items-center gap-1 border-b border-line px-2.5 py-2'>
        {(
          [
            ['clips', t`Clips`],
            ['music', t`Music`],
            ['images', t`Images`],
            ['text', t`Text`]
          ] as const
        ).map(([one, name]) => (
          <button
            key={one}
            type='button'
            aria-pressed={tab === one}
            onClick={() => setTab(one)}
            className={`rounded-corner px-2 py-1 font-medium ${
              tab === one ? 'bg-well text-ink' : 'text-ink-2 hover:bg-well'
            }`}>
            {name}
          </button>
        ))}
      </div>
      <div className='flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto p-2.5 *:flex-none'>
        {tab === 'clips' &&
          (scratch ? (
            <Note>
              {t`A film template has no clips. Your clips take the place of the grey bar when it is used.`}
            </Note>
          ) : (
            <Clips {...shelf} />
          ))}
        {tab === 'music' && (
          <>
            <Music {...shelf} />
            <BringIn
              label={t`Bring in music…`}
              accept='audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac'
              said={said.music}
              onFiles={(files) =>
                void bringIn(
                  'music',
                  files,
                  t`Bringing the music in…`,
                  t`The music could not be brought in.`
                )
              }
            />
          </>
        )}
        {tab === 'images' && (
          <>
            <Images {...shelf} />
            <BringIn
              label={t`Bring in pictures…`}
              accept='image/*,.png,.jpg,.jpeg,.webp'
              said={said.images}
              onFiles={(files) =>
                void bringIn(
                  'images',
                  files,
                  t`Bringing the pictures in…`,
                  t`The pictures could not be brought in.`
                )
              }
            />
          </>
        )}
        {tab === 'text' && <Texts {...shelf} />}
      </div>
    </aside>
  )
}

export { FilmLibrary }
