import { plural, t } from '@lingui/core/macro'
import {
  filmNameOf,
  hasCompletePassenger,
  lastSegment,
  passengerFrom,
  passengerName
} from '@skydock/scripts/client'
import type { Busy, ManifestFile, ManifestGroup, MontageFact, ProxyFact } from '@skydock/scripts'
import { useState } from 'react'
import { Go, Mini } from './buttons'
import { kindOf } from './file-list'
import { Icon } from './icons'
import { dsmFolderUrl } from '../helpers/dsm'
import { heldNote } from '../helpers/notes'
import type { Inside, Parcel, ParcelItem } from '../helpers/parcels'
import type { Uploading } from '../hooks/useBoardState'
import { LinkButtons } from './share-link'
import { fileKey, formatFilmSize, getFileUrl, getPictureUrl, hhmm, localeDate, pad } from './utils'

type Passenger = NonNullable<ManifestGroup['passenger']>

const useTypedName = (initial: string, passengers: Passenger[]) => {
  const [name, setName] = useState(initial)
  const typed = passengerFrom(name)
  const same = passengerName(typed).toLowerCase()
  const joins = passengers.find((one) => passengerName(one).toLowerCase() === same)
  return { name, setName, passenger: joins ?? typed, joined: joins ? passengerName(joins) : '' }
}

const NameField = ({
  name,
  autoFocus,
  onName,
  onSave,
  onCancel
}: {
  name: string
  autoFocus?: boolean
  onName: (name: string) => void
  onSave: () => void
  onCancel?: () => void
}) => (
  <input
    type='text'
    value={name}
    placeholder={t`Name`}
    aria-label={t`Name`}
    autoFocus={autoFocus}
    onChange={(e) => onName(e.target.value)}
    onKeyDown={(e) => {
      e.stopPropagation()
      if (e.key === 'Enter') onSave()
      if (e.key === 'Escape') onCancel?.()
    }}
    className='h-control min-w-0 flex-1 rounded-corner border border-transparent bg-well px-3 text-body font-medium text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none'
  />
)

const PassengerName = ({
  group,
  passengers,
  onSave
}: {
  group: ManifestGroup
  passengers: Passenger[]
  onSave: (firstname: string, lastname: string) => void
}) => {
  const was = passengerName(group.passenger)
  const { name, setName, passenger, joined } = useTypedName(was, passengers)
  const changed = hasCompletePassenger(passenger) && passengerName(passenger) !== was
  const save = () => {
    if (changed) onSave(passenger.firstname, passenger.lastname)
  }
  const cancel = () => setName(was)
  return (
    <span className='flex flex-col gap-2'>
      <span className='flex gap-1.5'>
        <NameField
          name={name}
          onName={setName}
          onSave={save}
          onCancel={cancel}
        />
        {changed && <Go onClick={save}>{t`Save`}</Go>}
        {changed && <Mini onClick={cancel}>{t`Cancel`}</Mini>}
      </span>
      {changed && joined && (
        <span className='text-micro font-medium text-accent-ink'>{t`Joins ${joined}’s montage`}</span>
      )}
    </span>
  )
}

const FRAMES = 4

const PassengerFrames = ({
  files,
  proxies
}: {
  files: ManifestFile[]
  proxies: Record<string, ProxyFact>
}) => (
  <span className='flex gap-0.75'>
    {[...files]
      .sort((a, b) => Number(kindOf(b) === 'video') - Number(kindOf(a) === 'video'))
      .slice(0, FRAMES)
      .map((file) => (
        <img
          key={fileKey(file)}
          src={getPictureUrl(file, proxies[file.path], 80)}
          alt=''
          loading='lazy'
          decoding='async'
          className='h-6 w-control rounded-corner bg-well object-cover'
        />
      ))}
  </span>
)

const NameMontage = ({
  pictures,
  initial = '',
  keeps,
  passengers,
  onSave,
  onCancel
}: {
  pictures?: React.ReactNode
  initial?: string
  keeps?: string
  passengers: Passenger[]
  onSave: (passenger: Passenger) => void
  onCancel: () => void
}) => {
  const { name, setName, passenger, joined } = useTypedName(initial, passengers)
  const complete = hasCompletePassenger(passenger)
  const save = () => {
    if (complete) onSave(passenger)
  }
  const copied = keeps ? t` — copied, ${keeps} keeps its own` : ''
  return (
    <span className='flex flex-col gap-2'>
      {pictures}
      <span className='flex gap-1.5'>
        <NameField
          name={name}
          autoFocus
          onName={setName}
          onSave={save}
          onCancel={onCancel}
        />
        <Go
          disabled={!complete}
          onClick={save}>
          {joined ? t`Join montage` : keeps ? t`Copy into montage` : t`Make montage`}
        </Go>
      </span>
      <span className='flex items-start justify-between gap-2'>
        <span
          className={`text-micro leading-normal ${joined ? 'font-medium text-accent-ink' : 'text-ink-3'}`}>
          {joined
            ? t`Joins ${joined}’s montage${copied}`
            : complete
              ? t`A new montage${copied}`
              : t`A name: a person, an event`}
        </span>
        <Mini onClick={onCancel}>{t`Cancel`}</Mini>
      </span>
    </span>
  )
}

const runtime = (seconds: number | null) =>
  seconds === null ? null : `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`

const filmUrl = (film: NonNullable<MontageFact['film']>) =>
  `${getFileUrl(film.path)}?v=${film.mtime}`

const FilmStrip = ({
  facts,
  picture,
  children
}: {
  facts?: MontageFact
  picture?: string
  children?: React.ReactNode
}) => {
  const [watching, setWatching] = useState(false)
  if (!facts?.film) return null
  const film = facts.film
  const renderedAt = hhmm(film.mtime)
  return (
    <div
      className={`relative h-62.5 flex-none overflow-hidden rounded-corner bg-stage text-white shadow-card [--color-ink-2:rgba(255,255,255,0.8)] [--color-ink-3:rgba(255,255,255,0.7)] [--color-ink:#fff] [--color-line:rgba(255,255,255,0.3)] [--color-well:rgba(255,255,255,0.2)]`}>
      {watching ? (
        <>
          <video
            src={filmUrl(film)}
            controls
            autoPlay
            className='h-full w-full bg-black'
          />
          <button
            type='button'
            aria-label={t`Close the player`}
            title={t`Close the player`}
            onClick={() => setWatching(false)}
            className='absolute top-2 right-2 grid h-7 w-7 place-items-center rounded-full border-0 bg-black/60 text-white hover:bg-black/80'>
            <Icon
              name='close'
              size={14}
            />
          </button>
        </>
      ) : (
        <>
          {picture && (
            <img
              src={picture}
              alt=''
              className='absolute inset-0 h-full w-full object-cover'
            />
          )}
          <span className='absolute inset-0 bg-(image:--gradient-veil-side)' />
          <div className='absolute top-0 right-27.5 bottom-0 left-6.5 z-1 flex flex-col justify-center gap-2'>
            <span className='text-micro font-bold tracking-eyebrow uppercase opacity-85'>
              {t`The film`}
            </span>
            <b className='font-display text-display tracking-display break-words'>
              {filmNameOf(facts.baseName)}
            </b>
            <span className='font-semibold opacity-90'>
              {[runtime(film.seconds), formatFilmSize(film.size), t`rendered ${renderedAt}`]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <div className='mt-2 flex flex-wrap items-center gap-2.5'>{children}</div>
          </div>
          <button
            type='button'
            aria-label={t`Watch the film here`}
            title={t`Watch the film here`}
            onClick={() => setWatching(true)}
            className='absolute top-1/2 right-8.5 z-1 -mt-8 grid size-16 place-items-center rounded-full border-0 bg-white/92 text-stage-ink hover:bg-white'>
            <Icon
              name='play'
              size={26}
            />
          </button>
        </>
      )}
    </div>
  )
}

const EditFilm = ({ title, onEdit }: { title: string; onEdit: () => void }) => (
  <Go
    title={title}
    onClick={onEdit}>
    {t`Edit the film`}
  </Go>
)

/* What can always be done with a montage, beside its next step: set it as done — kept here as it is, without
   being uploaded — or take that back, and open its folder to use the files on their own. */
const MontageCardActions = ({
  group,
  facts,
  busy,
  held = null,
  upload = null,
  freeing = false,
  proxiesWaiting = 0,
  done = false,
  compact = false,
  onEdit,
  onUpload,
  onEmail,
  onFree,
  onDone,
  onReopen,
  onOpenFolder
}: {
  group: ManifestGroup
  facts?: MontageFact
  busy: boolean
  held?: Busy | null
  upload?: Uploading | null
  freeing?: boolean
  proxiesWaiting?: number
  done?: boolean
  compact?: boolean
  onEdit: () => void
  onUpload: () => void
  onEmail?: { name: string; open: () => void }
  onFree?: () => void
  onDone?: () => void
  onReopen?: () => void
  onOpenFolder?: () => void
}) => {
  const heldSaid = held ? heldNote(held) : undefined
  const uploadingThis = upload?.groupIds?.includes(group.id)
  const uploading = upload?.label ?? ''
  const folder = (facts?.edit || facts?.film) && onOpenFolder && (
    <Mini
      disabled={busy}
      title={t`Show the folder of its film and its edit, to use them on their own`}
      onClick={onOpenFolder}>
      {t`Open its folder`}
    </Mini>
  )
  const step = !facts?.edit ? (
    <>
      {proxiesWaiting > 0 && (
        <span className='text-small text-ink-3'>
          {plural(proxiesWaiting, { one: 'waiting for # proxy', other: 'waiting for # proxies' })}
        </span>
      )}
      <EditFilm
        title={
          proxiesWaiting > 0
            ? t`Open the film editor with the clips laid end to end — ${plural(proxiesWaiting, { one: '# clip plays', other: '# clips play' })} at full size until its small copy is made`
            : t`Open the film editor with the clips laid end to end`
        }
        onEdit={onEdit}
      />
    </>
  ) : onEmail ? (
    <Go
      title={t`Everything is on the storage — send the link to whoever the film is for`}
      onClick={onEmail.open}>
      {t`Email ${onEmail.name}…`}
    </Go>
  ) : !facts.film ? (
    <EditFilm
      title={t`Open the film editor`}
      onEdit={onEdit}
    />
  ) : !group.uploaded ? (
    <>
      <Go
        disabled={busy || upload !== null || held !== null}
        title={
          upload && !uploadingThis
            ? t`Uploading ${uploading} — wait for it, or cancel it`
            : (heldSaid ??
              t`Zip the photos and the rushes, then send the film and the photos to the montage’s folder`)
        }
        onClick={onUpload}>
        <Icon
          name='upload'
          size={14}
          weight={2}
        />
        {uploadingThis ? t`Uploading…` : t`Upload…`}
      </Go>
      {!compact && (
        <Mini
          title={t`Open the film editor`}
          onClick={onEdit}>
          <Icon
            name='open'
            size={14}
            className='text-ink-2'
          />
          {t`Edit the film`}
        </Mini>
      )}
    </>
  ) : (
    onFree && (
      <Go
        disabled={busy || held !== null}
        title={
          heldSaid ??
          t`Delete it from this machine — only once the storage is proved to hold every file`
        }
        onClick={onFree}>
        {freeing ? t`Checking the storage…` : t`Free up space…`}
      </Go>
    )
  )
  return (
    <span className='flex flex-wrap items-center gap-2'>
      {done
        ? onReopen && (
            <Go
              disabled={busy}
              title={t`Not done after all: its next steps are offered again`}
              onClick={onReopen}>
              {t`Reopen`}
            </Go>
          )
        : step}
      {!done && !compact && onDone && (
        <Mini
          disabled={busy || held !== null}
          title={t`Set it as done and keep it here as it is — nothing is uploaded, and it can be reopened`}
          onClick={onDone}>
          {t`Done`}
        </Mini>
      )}
      {(done || !compact) && folder}
    </span>
  )
}

const INSIDE_SHOWN = 3

const FolderInside = ({ line }: { line: Extract<Inside, { kind: 'folder' }> }) => {
  const [all, setAll] = useState(false)
  const count = line.files.length
  const named = all ? line.files : line.files.slice(0, INSIDE_SHOWN)
  const more = count - named.length
  return (
    <div>
      <span className='flex items-baseline gap-2'>
        <span className='font-mono text-micro font-semibold text-ink-2'>{line.name}</span>
        <span className='text-micro text-ink-3'>
          {line.name === 'videos/'
            ? plural(count, { one: '# clip', other: '# clips' })
            : line.name === 'photos/'
              ? plural(count, { one: '# photo', other: '# photos' })
              : plural(count, { one: '# file', other: '# files' })}
        </span>
      </span>
      {named.map((name) => (
        <span
          key={name}
          className='block truncate pl-4 font-mono text-micro'>
          {name}
        </span>
      ))}
      {count > INSIDE_SHOWN && (
        <button
          type='button'
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className='ml-4 cursor-pointer border-0 bg-transparent p-0 text-micro font-semibold text-accent-ink hover:underline'>
          {all ? t`Show fewer` : t`+ ${more} more — show all`}
        </button>
      )}
    </div>
  )
}

const InsideList = ({ inside }: { inside: Inside[] }) => (
  <div className='mt-0.5 mb-1.5 ml-7.5 flex flex-col gap-1 border-l border-line-2 pl-3 text-ink-3'>
    <span className='text-micro font-semibold tracking-eyebrow uppercase'>{t`Inside`}</span>
    {inside.map((line) =>
      line.kind === 'folder' ? (
        <FolderInside
          key={line.name}
          line={line}
        />
      ) : (
        <span
          key={line.name}
          className='font-mono text-micro text-ink-2'>
          {line.name}
        </span>
      )
    )}
  </div>
)

type ItemActions = (path: string) => { buttons: React.ReactNode; onPlay?: () => void } | null

const ROW =
  'flex min-w-0 flex-1 items-center gap-2.5 rounded-corner px-2 py-1.5 text-ink no-underline hover:bg-well'

const ParcelRow = ({
  item,
  dsm,
  missing,
  actions
}: {
  item: ParcelItem
  dsm: string | null
  missing: boolean
  actions: ReturnType<ItemActions>
}) => {
  const [open, setOpen] = useState(false)
  const inside = missing ? [] : (item.inside ?? [])
  const holds = inside.length > 0
  const press = holds
    ? {
        title: open ? t`Close what is inside` : t`Show what is inside`,
        onClick: () => setOpen(!open),
        'aria-expanded': open
      }
    : !dsm && actions?.onPlay
      ? { title: t`Play it from the storage`, onClick: actions.onPlay }
      : null
  const body = (
    <>
      {holds && (
        <Icon
          name='next'
          size={12}
          className={`flex-none text-ink-3 transition-transform duration-150 ${open ? 'rotate-90' : ''}`}
        />
      )}
      <span
        className={`min-w-0 flex-1 truncate font-mono text-small ${missing ? 'text-ink-3 line-through' : ''}`}
        title={item.name}>
        {item.name}
      </span>
      {missing && (
        <span className='inline-flex h-chip flex-none items-center rounded-full bg-pane shadow-hairline px-2.25 text-micro font-bold whitespace-nowrap text-local'>
          {t`no longer on the storage`}
        </span>
      )}
      <span className='flex-none text-body whitespace-nowrap text-ink-3'>{item.what}</span>
      {item.dated && (
        <span
          title={item.dated.about}
          className='flex-none text-body whitespace-nowrap text-ink-3 tabular-nums'>
          {item.dated.when}
        </span>
      )}
      {item.size ? (
        <span className='mr-1 flex-none text-body whitespace-nowrap text-ink-3'>
          {formatFilmSize(item.size)}
        </span>
      ) : null}
    </>
  )
  return (
    <div>
      <div className='flex items-center gap-2'>
        {press ? (
          <button
            type='button'
            {...press}
            className={`${ROW} cursor-pointer border-0 bg-transparent text-left`}>
            {body}
          </button>
        ) : (
          <a
            {...(dsm && {
              href: dsm,
              target: '_blank',
              rel: 'noreferrer',
              title: t`Show it in the storage’s own web interface, in a new tab`
            })}
            className={ROW}>
            {body}
          </a>
        )}
        {!missing && actions?.buttons}
      </div>
      {holds && open && <InsideList inside={inside} />}
    </div>
  )
}

const ParcelCard = ({
  parcel,
  dsmHost,
  gone,
  itemActions,
  onLink,
  quiet = false
}: {
  parcel: Parcel
  dsmHost?: string | null
  gone?: Set<string>
  itemActions?: ItemActions
  onLink?: (dir: string, make: boolean) => void
  quiet?: boolean
}) => {
  const { dir, shareUrl } = parcel
  const dsm = dsmHost ? dsmFolderUrl(dsmHost, dir) : null
  return (
    <div className='mt-2.5 rounded-corner shadow-hairline'>
      <div className='flex flex-wrap items-center gap-2.5 rounded-t-corner bg-well px-3.5 py-2.75 text-body'>
        {parcel.title && <b className='font-bold'>{parcel.title}</b>}
        {dsm ? (
          <a
            href={dsm}
            target='_blank'
            rel='noreferrer'
            title={t`Show this folder in the storage’s own web interface, in a new tab`}
            className='font-mono text-micro text-accent-ink hover:underline'>
            {dir}
          </a>
        ) : (
          <span className='font-mono text-micro text-ink-3'>{dir}</span>
        )}
        <span className='ml-auto text-micro text-ink-3'>{parcel.tag}</span>
      </div>
      <div className='px-1.5 py-1'>
        {parcel.items.map((item) => {
          const missing = gone?.has(item.path) ?? false
          return (
            <ParcelRow
              key={item.path}
              item={item}
              dsm={dsmHost && !missing ? dsmFolderUrl(dsmHost, item.path) : null}
              missing={missing}
              actions={itemActions?.(item.path) ?? null}
            />
          )
        })}
        {!quiet && (shareUrl || onLink) && (
          <div className='mt-1 flex items-center gap-2.5 border-t border-line-2 px-2 pt-2 pb-1.5'>
            <Icon
              name='link'
              size={14}
              className='text-ink-3'
            />
            {shareUrl ? (
              <a
                href={shareUrl}
                target='_blank'
                rel='noreferrer'
                className='truncate font-mono text-micro text-accent-ink hover:underline'>
                {shareUrl}
              </a>
            ) : (
              <span className='text-micro text-ink-3'>{t`No link`}</span>
            )}
            {onLink && (
              <span className='ml-auto'>
                <LinkButtons
                  shareUrl={shareUrl}
                  onLink={(make) => onLink(dir, make)}
                />
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

const ParcelCards = ({
  parcels,
  ...rest
}: { parcels: Parcel[] } & Omit<React.ComponentProps<typeof ParcelCard>, 'parcel'>) =>
  parcels.map((parcel) => (
    <ParcelCard
      key={parcel.key}
      parcel={parcel}
      {...rest}
    />
  ))

const GoneFromStorage = ({ gone, at }: { gone: { remotePath: string }[]; at?: number }) => {
  if (gone.length === 0) return null
  const uploadedOn = at ? localeDate(at) : ''
  return (
    <p className='mt-2.5 mb-0 rounded-corner bg-changed-soft px-3.5 py-2.5 text-body text-changed'>
      {at ? t`Uploaded ${uploadedOn}, but ` : ''}
      {plural(gone.length, {
        one: 'this is no longer on the storage:',
        other: 'these are no longer on the storage:'
      })}{' '}
      <code className='font-mono text-micro'>
        {gone.map((f) => lastSegment(f.remotePath)).join(', ')}
      </code>{' '}
      {plural(gone.length, {
        one: '— upload again to put it back.',
        other: '— upload again to put them back.'
      })}
    </p>
  )
}

export {
  FilmStrip,
  GoneFromStorage,
  MontageCardActions,
  NameMontage,
  ParcelCards,
  PassengerFrames,
  PassengerName
}
export type { ItemActions, Passenger }
