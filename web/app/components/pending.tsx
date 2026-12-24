import { i18n } from '@lingui/core'
import type { MessageDescriptor } from '@lingui/core'
import { msg, t } from '@lingui/core/macro'
import type { Doing } from '../hooks/useBoardState'

const Spinner = ({ large = false, label }: { large?: boolean; label?: string }) => (
  <span
    role={label ? 'status' : undefined}
    aria-label={label}
    className={`flex-none animate-spin rounded-full border-line-strong border-t-accent ${
      large ? 'size-12 border-5' : 'size-2.5 border-2'
    }`}
  />
)

const PendingLine = ({ active }: { active: boolean }) =>
  active && (
    <span
      role='progressbar'
      aria-label={t`Working`}
      className='pending-line pointer-events-none absolute inset-x-0 top-0 z-40'
    />
  )

const DOING: Partial<Record<Doing['intent'], MessageDescriptor>> = {
  'move-files': msg`Moving files…`,
  'copy-files': msg`Copying files…`,
  'trash-unsorted': msg`Putting files in the bin…`,
  'delete-jump': msg`Deleting the jump…`,
  'regroup-loose': msg`Grouping the loose files…`,
  'reset-fresh': msg`Putting Fresh files back…`,
  'merge-groups': msg`Joining the jumps…`,
  'shift-group-time': msg`Moving the time…`,
  'retime-file': msg`Correcting the time…`,
  'gather-files-time': msg`Correcting the time…`,
  'reset-montage': msg`Taking files back…`,
  'delete-montage': msg`Taking files back…`,
  'mark-emailed': msg`Noting the email…`,
  'copy-back': msg`Copying files back…`,
  'from-bin': msg`Bringing files back…`,
  'bring-back': msg`Bringing files back…`,
  'make-montage': msg`Making…`,
  'set-moment': msg`Saving the moment…`,
  'redo-moments': msg`Saving the moment…`,
  'reset-moments': msg`Saving the moment…`,
  'cancel-process': msg`Stopping…`,
  'free-montage': msg`Freeing space…`,
  'free-dropzone': msg`Freeing space…`,
  'remove-destination': msg`Removing…`,
  'montage-link': msg`Making the link…`,
  'destination-link': msg`Making the link…`,
  'play-file': msg`Opening the player…`
}

const doingOf = (doing: Doing | null) => {
  const said = doing && DOING[doing.intent]
  return said ? i18n._(said) : null
}

export { PendingLine, Spinner, doingOf }
