import { t } from '@lingui/core/macro'
import { copyText } from '../helpers/clipboard'
import { Mini } from './buttons'

const LinkButtons = ({
  shareUrl,
  busy = false,
  copy = t`Copy link`,
  onLink
}: {
  shareUrl?: string
  busy?: boolean
  copy?: string
  onLink: (make: boolean) => void
}) =>
  shareUrl ? (
    <span className='flex flex-none items-center gap-1.5'>
      <Mini
        title={t`Copy the link`}
        onClick={() => void copyText(shareUrl)}>
        {copy}
      </Mini>
      <Mini
        disabled={busy}
        title={t`Take the link away — the folder stays where it is`}
        onClick={() => onLink(false)}>
        {t`Remove link`}
      </Mini>
    </span>
  ) : (
    <Mini
      disabled={busy}
      title={t`Make a link to its folder, to send`}
      onClick={() => onLink(true)}>
      {t`Create link`}
    </Mini>
  )

export { LinkButtons }
