import { t } from '@lingui/core/macro'
import { hasCompletePassenger, passengerName, slugOf, startOfFiles } from '@skydock/scripts/client'
import { useState } from 'react'
import { parcelsOfGroup } from '../helpers/parcels'
import { useBoard } from '../hooks/useBoardModel'
import { Mini } from './buttons'
import { Hint, Lock, Part, Starts, Strip, Who } from './inspector'
import { kindsSaid } from './kinds'
import { PassengerName } from './montage-card'
import { WaysBack } from './montage-view'
import { LinkButtons } from './share-link'
import type { ManifestGroup } from '@skydock/scripts'
import { dayShort, shortDate } from './utils'

const Line = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className='flex min-w-0 items-baseline justify-between gap-3 border-t border-line-2 py-2.5 text-lead first:border-t-0'>
    <span className='flex-none text-ink-3'>{label}</span>
    <b className='min-w-0 truncate text-right'>{children}</b>
  </div>
)

const Delivery = ({ group }: { group: ManifestGroup }) => {
  const model = useBoard()
  const emailed = group.freed ? model.emailedOn(group) : null
  const parcels = parcelsOfGroup(group, model.board.destinations)
  const handed = parcels.find((p) => p.handed) ?? parcels[0]
  const originals = parcels.find((p) =>
    p.items.some((item) => item.what.includes(t`the originals`))
  )
  const shareUrl = group.uploaded?.shareUrl
  const link = handed && (
    <Part heading={t`Link`}>
      {shareUrl && !group.freed && (
        <div className='truncate border-t border-line-2 pt-2.5 font-mono text-small'>
          {shareUrl.replace(/^https?:\/\/[^/]+/, '…')}
        </div>
      )}
      <span className='flex items-center gap-3'>
        {!shareUrl && <span className='text-body text-ink-3'>{t`No link`}</span>}
        <LinkButtons
          shareUrl={shareUrl}
          busy={model.board.doing !== null}
          onLink={(make) =>
            void model.board.send({ intent: 'montage-link', link: { folder: handed.dir, make } })
          }
        />
      </span>
    </Part>
  )
  return (
    <>
      {!group.freed && link}
      <Part heading={t`Delivery`}>
        <div>
          {emailed && <Line label={t`Emailed`}>{dayShort(emailed.at)}</Line>}
          {emailed?.to && <Line label={t`To`}>{emailed.to}</Line>}
          {handed && <Line label={group.freed ? t`Film in` : t`Film`}>{handed.title}</Line>}
          {originals && (
            <Line label={group.freed ? t`Originals in` : t`Originals`}>{originals.title}</Line>
          )}
        </div>
      </Part>
      {group.freed && link}
    </>
  )
}

const WhoItIsFor = ({ group }: { group: ManifestGroup }) => {
  const { edited, montagesOf, passengers, renameMontage, statusOf } = useBoard()
  const [renaming, setRenaming] = useState(false)
  const who = passengerName(group.passenger)
  const alone = montagesOf(who).length === 1
  if (who && !renaming)
    return (
      <Part heading={t`Who it is for`}>
        <div>
          <Line label={t`Name`}>{who}</Line>
          <Line label={t`Folder`}>
            <span className='font-mono text-small font-medium'>{slugOf(who)}</span>
          </Line>
          <div className='pt-1'>
            <Mini onClick={() => setRenaming(true)}>{t`Change the name`}</Mini>
          </div>
        </div>
      </Part>
    )
  const cost = !who
    ? null
    : edited.has(group.id)
      ? t`Its folder, its copies, its edit and its film take the new name — nothing is processed again.`
      : group.files.some((file) => statusOf(file) !== 'local')
        ? t`Already processed — a new name means processing it again, into the new folder.`
        : null
  return (
    <Part heading={t`Who it is for`}>
      <PassengerName
        group={group}
        passengers={passengers.filter((other) => !alone || passengerName(other) !== who)}
        onSave={(firstname, lastname) => {
          setRenaming(false)
          void renameMontage(group.id, { firstname, lastname })
        }}
      />
      {!who && (
        <Hint>{t`Give it a name — a person, an event. It becomes the montage’s folder.`}</Hint>
      )}
      {cost && <Hint>{cost}</Hint>}
      {who && group.uploaded && (
        <p className='m-0 text-micro text-changed'>
          {t`Already uploaded — it must be uploaded again, and the old folder stays on the storage under the old name.`}
        </p>
      )}
    </Part>
  )
}

const MontagePanel = ({ group }: { group: ManifestGroup }) => {
  const model = useBoard()
  const { board, emailedOn, frozen, heldOf } = model
  const busy = board.doing !== null
  const named = hasCompletePassenger(group.passenger)
  const pictured = !named && !group.freed && group.files.length > 0
  const emailed = emailedOn(group)
  const sub = group.freed
    ? t`Freed from this machine`
    : group.uploaded
      ? emailed
        ? t`Uploaded · emailed ${shortDate(emailed.at)}`
        : t`Uploaded · not emailed yet`
      : `${shortDate(startOfFiles(group.files))} · ${kindsSaid(group.files)}`
  return (
    <>
      {pictured && <Strip files={group.files} />}
      <Who
        eyebrow={t`Montage`}
        lower={!pictured}
        title={passengerName(group.passenger) || t`No name yet`}
        sub={sub}
      />
      {group.uploaded ? (
        <Delivery group={group} />
      ) : (
        <Starts
          files={group.files}
          onShift={
            frozen.has(group.id) || busy
              ? undefined
              : (anchorEpoch) =>
                  void board.send({ intent: 'shift-group-time', groupId: group.id, anchorEpoch })
          }
        />
      )}
      {!group.freed && <WhoItIsFor group={group} />}
      {group.freed && !group.uploaded && (
        <Part>
          <Lock>{t`Freed from this machine — it is on the storage only now.`}</Lock>
        </Part>
      )}
      {group.uploaded && (
        <div className='mt-auto px-6 pt-4 pb-6'>
          {group.freed ? (
            <p className='m-0 text-small text-ink-3'>
              {t`Bring back fetches one file onto this machine again. Nothing is deleted from the storage.`}
            </p>
          ) : (
            <Mini
              disabled={busy || heldOf(group) !== null}
              title={t`Zip the photos and the rushes, then send the film and the photos to the montage’s folder`}
              onClick={() => model.askUpload(group)}>
              {t`Upload again…`}
            </Mini>
          )}
        </div>
      )}
      {named && !group.uploaded && <WaysBack who={passengerName(group.passenger)} />}
    </>
  )
}

export { MontagePanel }
