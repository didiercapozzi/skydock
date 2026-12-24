import { i18n } from '@lingui/core'
import type { MessageDescriptor } from '@lingui/core'
import { msg, t } from '@lingui/core/macro'
import { fileChanged, fileStatus } from '@skydock/scripts/client'
import type { FileStatus, ManifestFile, StatusContext } from '@skydock/scripts'
import { whyUploaded } from '../helpers/closed'
import { State } from './file-row'

type ShownStatus = FileStatus | 'changed'

const LABELS: Record<ShownStatus, MessageDescriptor> = {
  local: msg`local`,
  changed: msg`changed`,
  processed: msg`processed`,
  uploaded: msg`uploaded`
}

const TITLES: Record<ShownStatus, MessageDescriptor> = {
  local: msg`Not processed yet`,
  changed: msg`Processed once and changed since — it needs processing again before it can go anywhere`,
  processed: msg`Processed, not on the storage yet`,
  uploaded: msg`On the storage`
}

const TONE: Record<ShownStatus, string> = {
  local: 'text-local',
  changed: 'text-changed',
  processed: 'text-proc',
  uploaded: 'text-up'
}

const FREED = msg`Freed from this machine — it is on the storage only now.`

const lockReason = (file: ManifestFile, context: StatusContext) =>
  file.freed ? i18n._(FREED) : fileStatus(file, context) === 'uploaded' ? whyUploaded() : null

const shownStatus = (file: ManifestFile, context: StatusContext): ShownStatus =>
  fileChanged(file, context) ? 'changed' : fileStatus(file, context)

const statusName = (status: ShownStatus) => i18n._(LABELS[status])

const StatusChip = ({
  status,
  prepared = false,
  bare = false
}: {
  status: ShownStatus
  prepared?: boolean
  bare?: boolean
}) =>
  prepared && status === 'processed' ? (
    <State
      tone='text-up'
      dot={false}
      bare={bare}
      title={i18n._(TITLES[status])}>
      {t`prepared`}
    </State>
  ) : (
    <State
      tone={TONE[status]}
      bare={bare}
      ring={status === 'changed'}
      title={i18n._(TITLES[status])}>
      {i18n._(LABELS[status])}
    </State>
  )

export { lockReason, shownStatus, StatusChip, statusName }
export type { ShownStatus }
