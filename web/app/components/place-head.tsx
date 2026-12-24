import { plural, t } from '@lingui/core/macro'
import { groupableCount, hasCompletePassenger, idsOf } from '@skydock/scripts/client'
import type { FileStatus } from '@skydock/scripts'
import { heldNote } from '../helpers/notes'
import { placeLabel } from '../helpers/places'
import type { Place } from '../helpers/places'
import { useBoard } from '../hooks/useBoardModel'
import { useCamera } from '../hooks/useCamera'
import type { Folder } from '../hooks/useFolder'
import { Go, Mini, Seg } from './buttons'
import { kindOf } from './file-list'
import type { Kind } from './file-list'
import { Icon } from './icons'
import { MontageMenu, WayDone, montageSub } from './montage-view'
import { PageHead, StatusCard } from './page-head'
import { MenuItem } from './settings-menu'
import type { ManifestFile, ManifestGroup } from './types'
import { dateLabel, formatSize, hhmm } from './utils'

const searchOf = ({ look, query }: Folder) => ({
  query,
  onQuery: (find: string) => look({ find: find || undefined }, { replace: true })
})

const CameraHead = ({ camera }: { camera: string }) => {
  const { setDialog } = useBoard()
  const { here, known, name, eject } = useCamera(camera)
  const seen = known ? `${dateLabel(known.lastSeen)} ${hhmm(known.lastSeen)}` : ''
  return (
    <PageHead
      tile={{ icon: 'camera' }}
      title={name}
      sub={here ? t`Plugged in` : known ? t`Not connected · last seen ${seen}` : t`Not in the list`}
      menu={
        (here || known) && (
          <>
            {here && (
              <MenuItem
                icon='eject'
                title={t`Let go of it as the desktop does, so it can be unplugged — nothing on it is touched`}
                onClick={() => void eject(here.mount)}>
                {t`Eject`}
              </MenuItem>
            )}
            {known && (
              <MenuItem
                icon='bin'
                danger
                onClick={() => setDialog({ kind: 'forget-camera', key: known.key })}>
                {t`Forget this camera…`}
              </MenuItem>
            )}
          </>
        )
      }
    />
  )
}

const MontageHead = ({
  who,
  montage,
  summary
}: {
  who: string
  montage?: ManifestGroup
  summary: string
}) => {
  const { emailedOn } = useBoard()
  const freed = Boolean(montage?.freed)
  return (
    <PageHead
      tile={{ letter: who.charAt(0).toUpperCase(), done: freed }}
      title={who}
      sub={montage ? montageSub(montage, emailedOn(montage)?.at ?? null) : summary}
      aside={freed && <WayDone />}
      menu={montage && !freed && <MontageMenu group={montage} />}
    />
  )
}

const DropzoneCard = ({ name, files }: { name: string; files: ManifestFile[] }) => {
  const model = useBoard()
  const { board, folderFor, nas, setDialog, statusOf } = model
  const { doing, isDoing, uploading } = board
  const busy = doing !== null
  const folder = folderFor(name)
  const total = files.length
  if (total === 0)
    return folder ? (
      <StatusCard
        tone='plain'
        icon='upload'
        title={t`Drop files here`}
        text={t`Or drag a jump from Fresh files onto ${name} in the sidebar.`}
      />
    ) : (
      <StatusCard
        tone='plain'
        icon='storage'
        title={t`Where should it go?`}
        text={t`Choose a folder on the storage. Files dropped here are sent there.`}>
        <Go onClick={() => setDialog({ kind: 'folder', destination: name })}>
          {t`Choose a folder…`}
        </Go>
      </StatusCard>
    )

  const being = (state: FileStatus) => files.filter((file) => statusOf(file) === state)
  const local = being('local')
  const toProcess = local.length
  const toUpload = being('processed').length
  const onStorage = being('uploaded').length
  const progress = { done: onStorage, of: total, word: t`${onStorage} of ${total} on the storage` }
  const here = model.scopeOfPlace(name)
  const held = model.placeHeld(name)
  const freeable = model.freeableOf(name)
  const free = freeable.files.length > 0 && (
    <Mini
      disabled={busy || held !== null}
      title={
        held
          ? heldNote(held)
          : t`Delete from this machine what ${name} has on the storage, once the storage is proved to hold it. Asks first.`
      }
      onClick={() =>
        nas.connected ? setDialog({ kind: 'free-place', place: name }) : model.openConnect()
      }>
      {isDoing('free-dropzone', name) ? t`Checking the storage…` : t`Free up space…`}
    </Mini>
  )

  if (toProcess > 0) {
    const processing = isDoing('process', name) || board.busyWith(here, ['process']) !== null
    return (
      <StatusCard
        tone='todo'
        icon='alert'
        title={plural(toProcess, {
          one: '# file needs processing',
          other: '# files need processing'
        })}
        text={t`Then it is ready to go to the storage.`}
        progress={progress}>
        <Go
          disabled={busy || held !== null}
          title={t`Make the copies that get handed over, for everything in ${name} that has none — ${plural(toProcess, { one: '# file', other: '# files' })}, whatever the search or the filter is showing.`}
          onClick={() =>
            void board.send({ intent: 'process', destination: name, fileIds: idsOf(local) })
          }>
          {processing
            ? t`Processing…`
            : t`Process ${plural(toProcess, { one: '# file', other: '# files' })}`}
        </Go>
        {processing && <Mini onClick={() => model.cancelProcess(here)}>{t`Cancel`}</Mini>}
        {free}
      </StatusCard>
    )
  }

  if (toUpload > 0) {
    const mine = uploading?.key === `dest:${name}`
    const uploadLabel = uploading?.label ?? ''
    return (
      <StatusCard
        tone='plain'
        icon='upload'
        title={plural(toUpload, {
          one: '# file is ready to upload',
          other: '# files are ready to upload'
        })}
        text={t`They go to the storage, into ${folder ?? t`its folder`}.`}
        progress={progress}>
        {free}
        <Go
          disabled={busy || uploading !== null || held === 'processing'}
          title={
            uploading && !mine
              ? t`Uploading ${uploadLabel} — wait for it, or cancel it`
              : t`Send everything in ${name} that is processed and not up there yet — ${plural(toUpload, { one: '# file', other: '# files' })}, whatever the search or the filter is showing.`
          }
          onClick={() => model.uploadPlace(name)}>
          {mine
            ? t`Uploading…`
            : t`Upload ${plural(toUpload, { one: '# file', other: '# files' })}`}
        </Go>
      </StatusCard>
    )
  }

  return (
    <StatusCard
      tone='done'
      icon='check'
      title={t`Everything is on the storage`}
      text={
        free
          ? t`You can free ${formatSize(freeable.bytes)} on this machine. It asks first.`
          : undefined
      }
      progress={progress}>
      {free}
    </StatusCard>
  )
}

const DropzoneHead = ({ name, folder }: { name: string; folder: Folder }) => {
  const { board, folderFor, placeHeld, setDialog } = useBoard()
  const { files } = folder
  return (
    <PageHead
      tile={{ icon: 'place' }}
      title={name}
      sub={
        files.length === 0
          ? t`No files yet`
          : plural(files.length, { one: '# file', other: '# files' })
      }
      search={searchOf(folder)}
      menu={
        <div className='flex flex-col'>
          <MenuItem
            icon='storage'
            onClick={() => setDialog({ kind: 'folder', destination: name })}>
            {folderFor(name) ? t`Change folder…` : t`Choose a folder…`}
          </MenuItem>
          <MenuItem
            icon='bin'
            danger
            disabled={board.doing !== null || placeHeld(name) !== null}
            title={t`Take this destination off the board — what is filed here goes back to Fresh files, and nothing is deleted`}
            onClick={() => setDialog({ kind: 'remove-place', place: name })}>
            {board.isDoing('remove-destination', name) ? t`Removing…` : t`Remove destination…`}
          </MenuItem>
        </div>
      }
      status={
        <DropzoneCard
          name={name}
          files={files}
        />
      }
    />
  )
}

const FreshCard = ({ folder }: { folder: Folder }) => {
  const { board } = useBoard()
  const jumps = folder.groups.length
  const loose = folder.loose.length
  const groupable = groupableCount(folder.loose)
  return jumps === 0 && loose === 0 ? (
    <StatusCard
      tone='done'
      icon='check'
      title={t`Nothing left to sort`}
      text={t`Copy more cameras off and rescan to see their jumps here.`}
    />
  ) : (
    <StatusCard
      tone='plain'
      icon='next'
      title={
        jumps > 0
          ? plural(jumps, {
              one: '# jump is waiting for a home',
              other: '# jumps are waiting for a home'
            })
          : plural(loose, {
              one: '# loose file is waiting for a home',
              other: '# loose files are waiting for a home'
            })
      }
      text={t`Drag one onto a destination in the sidebar — or open it and press Move to…`}>
      {groupable > 0 && (
        <Mini
          disabled={board.doing !== null}
          title={t`Gather the loose files here into jumps, by the gap rule — nothing is forgotten`}
          onClick={() => void board.send({ intent: 'regroup-loose' })}>
          {plural(groupable, { one: 'Group # loose file', other: 'Group # loose files' })}
        </Mini>
      )}
    </StatusCard>
  )
}

const FreshHead = ({ folder }: { folder: Folder }) => {
  const { board, setDialog } = useBoard()
  return (
    <PageHead
      tile={{ icon: 'fresh' }}
      title={t`Fresh files`}
      sub={t`What came off the cameras, waiting to be sorted`}
      search={searchOf(folder)}
      aside={
        <Seg
          label={t`Group`}
          value={folder.by}
          options={[
            ['jump', t`By jump`],
            ['day', t`By day`]
          ]}
          onPick={(by) => folder.look({ by })}
        />
      }
      menu={
        <MenuItem
          icon='back'
          danger
          disabled={board.doing !== null}
          title={t`Put Fresh files back — the times alone, or everything as just scanned. Asks which first.`}
          onClick={() => setDialog({ kind: 'reset-fresh' })}>
          {t`Reset Fresh files…`}
        </MenuItem>
      }
      status={<FreshCard folder={folder} />}
    />
  )
}

const DeliveredHead = ({ folder }: { folder: Folder }) => {
  const { delivered } = useBoard()
  return (
    <PageHead
      tile={{ icon: 'check', up: true }}
      title={t`Montages done`}
      sub={t`${plural(delivered, { one: '# montage', other: '# montages' })} · freed from this machine — everything is on the storage`}
      search={{ ...searchOf(folder), label: t`Find a montage` }}
    />
  )
}

const KindSeg = ({ folder }: { folder: Folder }) => {
  const { files, kind, look } = folder
  const videos = files.filter((file) => kindOf(file) === 'video').length
  const photos = files.length - videos
  const options: [Kind, string, number, string][] = [
    ['all', t`All`, files.length, t`Show everything`],
    ['video', t`Videos`, videos, t`Show only the ${videos} videos`],
    ['photo', t`Photos`, photos, t`Show only the ${photos} photos`]
  ]
  return (
    <span
      role='group'
      aria-label={t`Videos or photos`}
      className='inline-flex gap-0.5 rounded-corner bg-well p-1 shadow-inset'>
      {options.map(([value, label, count, title]) => (
        <button
          key={value}
          type='button'
          aria-pressed={kind === value}
          disabled={count === 0 && kind !== value}
          title={title}
          onClick={() => look({ kind: value })}
          className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-corner px-4 text-lead font-semibold whitespace-nowrap transition-colors duration-150 disabled:cursor-default disabled:opacity-45 ${
            kind === value
              ? 'bg-pane text-accent-ink shadow-card'
              : 'text-ink-2 hover:bg-pane/60 hover:text-accent-ink'
          }`}>
          {label}
          <span className='text-lead font-semibold text-ink-3 tabular-nums'>{count}</span>
        </button>
      ))}
    </span>
  )
}

const PlainHead = ({ place, folder }: { place: Place; folder: Folder }) => {
  const { query, onQuery } = searchOf(folder)
  const holds = folder.files.length > 0
  return (
    <div className='flex flex-wrap items-center gap-x-3.5 gap-y-2.5 px-7 pt-4 pb-2'>
      <div className='flex min-w-0 flex-wrap items-baseline gap-x-3'>
        <h1 className='m-0 font-display text-display leading-title font-bold tracking-display text-ink'>
          {placeLabel(place)}
        </h1>
        {holds && <p className='m-0 text-body font-medium text-ink-3'>{folder.summary}</p>}
      </div>
      <div className='ml-auto flex flex-wrap items-center gap-x-3.5 gap-y-2'>
        <label className='flex h-9 w-40 items-center gap-2.5 rounded-corner bg-well px-3 text-ink-3 focus-within:shadow-focus max-desk:w-32.5'>
          <Icon name='narrow' />
          <input
            type='text'
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={t`Narrow by name`}
            aria-label={t`Find a file`}
            className='bare-input'
          />
        </label>
        {holds && <KindSeg folder={folder} />}
      </div>
    </div>
  )
}

const Owed = ({
  done = false,
  children,
  onClick
}: {
  done?: boolean
  children: React.ReactNode
  onClick?: () => void
}) => {
  const look = `text-body font-semibold ${done ? 'text-up' : 'text-local'}`
  return onClick ? (
    <button
      type='button'
      onClick={onClick}
      className={`border-0 bg-transparent p-0 hover:underline ${look}`}>
      {children}
    </button>
  ) : (
    <span className={look}>{children}</span>
  )
}

const MontagesOwed = ({ place, groups }: { place: Place; groups: ManifestGroup[] }) => {
  const { pickPlace, progressOf } = useBoard()
  const named = groups.filter(({ passenger }) => hasCompletePassenger(passenger))
  const at = (...steps: (string | null)[]) =>
    named.filter((group) => steps.includes(progressOf(group)?.next ?? null)).length
  const unnamed = groups.length - named.length
  const toEdit = at('Edited')
  const toRender = at('Rendered')
  const toUpload = at('Uploaded')
  const uploaded = at('Emailed', null)
  if (groups.length === 0) return null
  return (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5 text-body'>
      {unnamed > 0 && (
        <Owed onClick={place.kind === 'unnamed' ? undefined : () => pickPlace({ kind: 'unnamed' })}>
          {t`${unnamed} to name`}
        </Owed>
      )}
      {toEdit > 0 && <Owed>{t`${toEdit} to edit`}</Owed>}
      {toRender > 0 && <Owed>{t`${toRender} to render`}</Owed>}
      {toUpload > 0 && <Owed>{t`${toUpload} to upload`}</Owed>}
      {uploaded > 0 && <Owed done>{t`${uploaded} uploaded`}</Owed>}
    </div>
  )
}

const PlaceHead = ({
  place,
  folder,
  montage
}: {
  place: Place
  folder: Folder
  montage?: ManifestGroup
}) => {
  if (place.kind === 'camera') return <CameraHead camera={place.name} />
  if (place.kind === 'dz')
    return (
      <DropzoneHead
        name={place.name}
        folder={folder}
      />
    )
  if (place.kind === 'pax')
    return (
      <MontageHead
        who={place.name}
        montage={montage}
        summary={folder.summary}
      />
    )
  if (place.kind === 'sort') return <FreshHead folder={folder} />
  if (place.kind === 'delivered') return <DeliveredHead folder={folder} />
  return (
    <PlainHead
      place={place}
      folder={folder}
    />
  )
}

export { MontagesOwed, PlaceHead }
