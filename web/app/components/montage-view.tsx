import { i18n } from '@lingui/core'
import { msg, plural, t } from '@lingui/core/macro'
import {
  goneSent,
  hasCompletePassenger,
  isVideoFile,
  passengerOf,
  waitingForProxy
} from '@skydock/scripts/client'
import { lastSent } from '../helpers/board'
import { dayLabel, dayOf } from '../helpers/jumps'
import { heldNote } from '../helpers/notes'
import { parcelsOfGroup } from '../helpers/parcels'
import { useBoard } from '../hooks/useBoardModel'
import type { BoardModel } from '../hooks/useBoardModel'
import { useStorageFolder } from '../hooks/useStorageFolder'
import { StorageFiles } from './storage-folder'
import { Danger, Mini } from './buttons'
import { Icon } from './icons'
import { MenuItem } from './settings-menu'
import { Lock } from './inspector'
import { FilmStrip, GoneFromStorage, MontageCardActions, ParcelCards } from './montage-card'
import type { ItemActions } from './montage-card'
import { NextStep } from './montage-steps'
import type { ManifestGroup, ProxyFact } from '@skydock/scripts'
import { kindsSaid } from './kinds'
import { whyFrozen } from '../helpers/closed'
import { dayShort, formatSize, getPictureUrl, shortDate } from './utils'

const filmPicture = ({ files }: ManifestGroup, proxies: Record<string, ProxyFact>) => {
  const file = files.find((f) => isVideoFile(f.path)) ?? files[0]
  return file && getPictureUrl(file, proxies[file.path], 640)
}

const MontageActions = ({ group }: { group: ManifestGroup }) => {
  const model = useBoard()
  const { board } = model
  const progress = model.progressOf(group)
  if (group.freed || !progress || !hasCompletePassenger(group.passenger)) return null
  const facts = board.montages[group.id]
  const linked = Boolean(group.uploaded?.shareUrl)
  const toEmail = progress.steps[progress.at]?.name === 'Emailed'
  const markDone = (done: boolean) =>
    void board.send({ intent: 'mark-done', groupId: group.id, done })
  const actions = (compact: boolean) => (
    <MontageCardActions
      group={group}
      facts={facts}
      busy={board.doing !== null}
      freeing={board.isDoing('free-montage', group.id)}
      held={model.heldOf(group)}
      upload={board.uploading}
      proxiesWaiting={waitingForProxy(group.files, board.proxies).length}
      done={group.done !== undefined}
      compact={compact}
      onEdit={() => model.openEditor(group)}
      onUpload={() => model.askUpload(group)}
      onDone={() => markDone(true)}
      onReopen={() => markDone(false)}
      onOpenFolder={() => void board.send({ intent: 'open-folder', groupId: group.id })}
      onEmail={
        linked && toEmail
          ? {
              name: group.passenger?.firstname ?? '',
              open: () => model.setDialog({ kind: 'email', groupId: group.id })
            }
          : undefined
      }
      onFree={
        toEmail && !linked ? undefined : () => model.setDialog({ kind: 'free', groupId: group.id })
      }
    />
  )
  return (
    <NextStep
      progress={progress}
      who={group.passenger?.firstname}
      linked={linked}
      mini={Boolean(group.uploaded)}
      film={
        facts?.film && !group.uploaded ? (
          <FilmStrip
            facts={facts}
            picture={filmPicture(group, board.proxies)}>
            {actions(false)}
          </FilmStrip>
        ) : undefined
      }>
      {actions(true)}
    </NextStep>
  )
}

const HandedOver = ({
  group,
  itemActions,
  onLink,
  quiet
}: {
  group: ManifestGroup
  itemActions?: ItemActions
  onLink?: (dir: string, make: boolean) => void
  quiet?: boolean
}) => {
  const { board, goneOf, nas } = useBoard()
  const recorded = board.groups.find(({ id }) => id === group.id)
  return (
    <>
      <GoneFromStorage
        gone={recorded ? goneOf(recorded) : []}
        at={recorded?.uploaded?.at}
      />
      <ParcelCards
        parcels={parcelsOfGroup(group, board.destinations)}
        dsmHost={nas.host}
        gone={new Set(goneSent(group.uploaded, board.remote ?? null))}
        itemActions={itemActions}
        onLink={onLink}
        quiet={quiet}
      />
    </>
  )
}

const MontageAbove = ({ group, tabbed }: { group: ManifestGroup; tabbed: boolean }) => {
  const { frozen } = useBoard()
  return (
    <div className='mb-2 flex flex-col gap-3'>
      {!tabbed && <HandedOver group={group} />}
      {!group.uploaded && frozen.has(group.id) && <Lock>{whyFrozen()}</Lock>}
    </div>
  )
}

const holdOn = ({ board, heldOf }: BoardModel, group: ManifestGroup) => {
  const held = heldOf(group)
  return {
    disabled: board.doing !== null || held !== null,
    said: held ? heldNote(held) : undefined
  }
}

const RESET = msg`Back to just named — keeps the name, the trims, the frames and the times`
const DELETE = msg`Undo the montage, at any step — its files go back to Fresh files, loose, without their name or trims`

const WaysBack = ({ who }: { who: string }) => {
  const model = useBoard()
  const theirs = model.montagesOf(who)
  const [first] = theirs
  if (!first || theirs.some((g) => g.freed)) return null
  const { disabled, said } = holdOn(model, first)
  return (
    <div className='mt-auto flex flex-col gap-2 px-6 pt-4 pb-6'>
      <h3 className='m-0 eyebrow'>{t`Ways back`}</h3>
      <span className='flex flex-wrap items-center gap-2'>
        <Mini
          disabled={disabled}
          title={said ?? i18n._(RESET)}
          onClick={() => model.setDialog({ kind: 'take-back', mode: 'reset', who })}>
          {t`Reset…`}
        </Mini>
        <Danger
          size='mini'
          disabled={disabled}
          title={said ?? i18n._(DELETE)}
          onClick={() => model.setDialog({ kind: 'take-back', mode: 'delete', who })}>
          {t`Delete montage…`}
        </Danger>
      </span>
    </div>
  )
}

const Card = ({
  icon,
  title,
  aside,
  children
}: {
  icon: 'monitor' | 'storage'
  title: string
  aside?: React.ReactNode
  children: React.ReactNode
}) => (
  <section className='flex min-h-0 flex-col gap-3 overflow-hidden rounded-corner bg-pane p-5 shadow-hairline'>
    <div className='flex items-center gap-3'>
      <Icon
        name={icon}
        size={20}
        className={icon === 'storage' ? 'text-accent' : 'text-ink-3'}
      />
      <h3 className='m-0 font-display text-subhead font-semibold tracking-title'>{title}</h3>
      {aside && <span className='ml-auto'>{aside}</span>}
    </div>
    {children}
  </section>
)

const SAFE =
  'inline-flex h-6 items-center rounded-full bg-up-soft px-2.5 text-small font-bold text-up'

const jumpDay = (group: ManifestGroup) => dayLabel(dayOf(group))

const montageSub = (group: ManifestGroup, emailedAt: number | null) => {
  const day = jumpDay(group)
  if (group.freed) {
    const delivered = group.uploaded ? shortDate(group.uploaded.at) : ''
    const freed = dayShort(group.freed.at)
    return emailedAt
      ? t`All done — delivered ${delivered}, emailed ${shortDate(emailedAt)}, freed ${freed}`
      : t`Freed from this machine ${freed}`
  }
  if (group.uploaded) return t`Jump of ${day} · delivered ${dayShort(group.uploaded.at)}`
  const what = kindsSaid(group.files)
  const size = formatSize(group.files.reduce((n, f) => n + f.size, 0))
  return t`Jump of ${day} · ${what} · ${size}`
}

const MontageStorage = ({ group, quiet = false }: { group: ManifestGroup; quiet?: boolean }) => {
  const { board } = useBoard()
  const { folder, link } = useStorageFolder(
    { groupId: group.id },
    lastSent(board),
    board.setProblem
  )
  return (
    <StorageFiles
      listing={folder}
      onLink={quiet ? undefined : link}>
      {(itemActions) => (
        <HandedOver
          group={group}
          itemActions={itemActions}
          quiet={quiet}
          onLink={
            quiet
              ? undefined
              : (folder, make) =>
                  void board.send({ intent: 'montage-link', link: { folder, make } })
          }
        />
      )}
    </StorageFiles>
  )
}

const MontageBody = ({ group }: { group: ManifestGroup }) => {
  const model = useBoard()
  const { board } = model
  if (!group.uploaded) return null
  const gone = model.goneOf(group).length > 0
  const items = parcelsOfGroup(group, board.destinations).flatMap((p) => p.items)
  const stored = items.reduce((n, item) => n + (item.size ?? 0), 0)
  const shareUrl = group.uploaded.shareUrl
  if (group.freed) {
    const emailed = model.emailedOn(group)
    const bytes = formatSize(group.freed.bytes)
    return (
      <div className='flex flex-col gap-4 pb-6'>
        <div className='grid grid-cols-3 gap-3.5'>
          <div className='rounded-corner bg-pane px-4.5 py-4 shadow-hairline'>
            <div className='eyebrow'>{t`Stored`}</div>
            <div className='mt-0.5 font-display text-display font-semibold tracking-display'>
              {plural(items.length, { one: '# item', other: '# items' })}
            </div>
            <div className='text-small text-ink-3'>{t`${formatSize(stored)} on the storage`}</div>
          </div>
          <div className='rounded-corner bg-pane px-4.5 py-4 shadow-hairline'>
            <div className='eyebrow'>{t`Link`}</div>
            <div className='mt-1.5 flex items-center gap-2'>
              <span
                className={
                  shareUrl
                    ? SAFE
                    : 'inline-flex h-6 items-center rounded-full bg-well px-2.5 text-small font-bold text-ink-2'
                }>
                {shareUrl ? t`active` : t`no link`}
              </span>
              {shareUrl && (
                <span className='truncate font-mono text-small text-ink-3'>
                  …/{shareUrl.split('/').pop()}
                </span>
              )}
            </div>
            {emailed && (
              <div className='mt-1 text-small text-ink-3'>
                {t`emailed ${shortDate(emailed.at)}`}
              </div>
            )}
          </div>
          <div className='rounded-corner bg-pane px-4.5 py-4 shadow-hairline'>
            <div className='eyebrow'>{t`This machine`}</div>
            <div className='mt-0.5 font-display text-display font-semibold tracking-display'>
              {t`Empty`}
            </div>
            <div className='text-small text-ink-3'>{t`freed ${bytes} on ${shortDate(group.freed.at)}`}</div>
          </div>
        </div>
        <Card
          icon='storage'
          title={t`Only on the storage now`}
          aside={<span className='text-small text-ink-3'>{t`press a zip to see inside`}</span>}>
          <MontageStorage
            group={group}
            quiet
          />
        </Card>
      </div>
    )
  }
  return (
    <div className='flex flex-col gap-4 pb-6'>
      <MontageActions group={group} />
      <div
        className='grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-4.5 max-roomy:grid-cols-1'
        style={{ minHeight: 'calc(100vh - 470px)' }}>
        <Card
          icon='monitor'
          title={t`On this machine`}>
          <div>
            <div className='font-display text-display leading-title font-semibold tracking-display'>
              {formatSize(group.files.reduce((n, f) => n + f.size, 0))}
            </div>
            <div className='text-small text-ink-3'>{kindsSaid(group.files)}</div>
          </div>
          {!gone && (
            <div className='flex items-start gap-2.5 rounded-corner bg-well px-3.5 py-3 text-body'>
              <Icon
                name='check'
                size={18}
                weight={2.4}
                className='flex-none text-up'
              />
              <span>{t`Everything here is also on the storage.`}</span>
            </div>
          )}
          <div className='mt-auto'>
            <Mini
              disabled={board.doing !== null || model.heldOf(group) !== null}
              title={t`Delete it from this machine — only once the storage is proved to hold every file`}
              onClick={() => model.setDialog({ kind: 'free', groupId: group.id })}>
              {t`Free up space…`}
            </Mini>
            <p className='m-0 mt-1.5 text-small text-ink-3'>
              {t`Deletes what is here once the storage is proved to hold it. Asks first.`}
            </p>
          </div>
        </Card>
        <Card
          icon='storage'
          title={t`On the storage`}
          aside={!gone && <span className={SAFE}>{t`safe`}</span>}>
          <MontageStorage
            group={group}
            quiet
          />
        </Card>
      </div>
    </div>
  )
}

const MontageMenu = ({ group }: { group: ManifestGroup }) => {
  const model = useBoard()
  const { setDialog } = model
  const { id: groupId, uploaded, passenger } = group
  const facts = model.board.montages[groupId]
  const { disabled, said } = holdOn(model, group)
  const firstname = passenger?.firstname ?? ''
  const who = passengerOf(group)
  return (
    <div className='flex flex-col'>
      {uploaded?.shareUrl && (
        <MenuItem
          icon='mail'
          onClick={() => setDialog({ kind: 'email', groupId })}>
          {model.emailedOn(group) ? t`✓ Emailed · again…` : t`Email ${firstname}…`}
        </MenuItem>
      )}
      <MenuItem
        icon='montage'
        onClick={() => model.openEditor(group)}>
        {t`Edit the film`}
      </MenuItem>
      {facts?.film && (
        <MenuItem
          icon='upload'
          disabled={disabled}
          title={said}
          onClick={() => model.askUpload(group)}>
          {model.asOnStorage(group).uploaded ? t`Upload again…` : t`Upload…`}
        </MenuItem>
      )}
      {uploaded && (
        <MenuItem
          icon='eject'
          disabled={disabled}
          title={said}
          onClick={() => setDialog({ kind: 'free', groupId })}>
          {t`Free up space…`}
        </MenuItem>
      )}
      {group.files.some(({ moments }) => moments) && (
        <MenuItem
          icon='scissors'
          onClick={() => model.trimToJump(group)}>
          {t`Trim every clip to the jump`}
        </MenuItem>
      )}
      {facts?.edit && (
        <MenuItem
          icon='back'
          disabled={disabled}
          title={said ?? t`Keep the edit aside and take it away — the copies and the film stay`}
          onClick={() => setDialog({ kind: 'start-again', groupId })}>
          {t`Start the edit again…`}
        </MenuItem>
      )}
      <MenuItem
        icon='back'
        disabled={disabled}
        title={said ?? i18n._(RESET)}
        onClick={() => setDialog({ kind: 'take-back', mode: 'reset', who })}>
        {t`Reset…`}
      </MenuItem>
      <MenuItem
        icon='bin'
        danger
        disabled={disabled}
        title={said ?? i18n._(DELETE)}
        onClick={() => setDialog({ kind: 'take-back', mode: 'delete', who })}>
        {t`Delete montage…`}
      </MenuItem>
    </div>
  )
}

const WayDone = () => (
  <span
    aria-hidden='true'
    className='flex items-center gap-1'>
    {[0, 1, 2, 3, 4, 5].map((n) => (
      <span
        key={n}
        className='flex items-center gap-1'>
        <span className='grid size-mark place-items-center rounded-full bg-up text-white'>
          <Icon
            name='check'
            size={10}
            weight={4}
          />
        </span>
        {n < 5 && <span className='h-0.75 w-3.5 rounded-corner bg-up' />}
      </span>
    ))}
  </span>
)

export {
  MontageBody,
  MontageMenu,
  MontageStorage,
  WayDone,
  montageSub,
  MontageAbove,
  MontageActions,
  WaysBack
}
