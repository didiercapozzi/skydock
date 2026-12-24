import { t } from '@lingui/core/macro'
import { useState } from 'react'
import type {
  StorageFile,
  StorageFolder as StorageListing
} from '../../../packages/skydock-scripts/src/storageEntry'
import { parcelOfFolder } from '../helpers/parcels'
import { Empty, Problem } from './blurbs'
import { Mini } from './buttons'
import { Icon } from './icons'
import { Modal } from './modal'
import { ParcelCards } from './montage-card'
import type { ItemActions } from './montage-card'
import { Menu, MenuItem } from './settings-menu'
import { copyText } from './share-link'

type OnLink = (path: string, make: boolean) => unknown
type OnBringBack = (file: StorageFile) => void

const COPIED_MS = 1500

const storageFileUrl = (filePath: string) =>
  `/api/storage-file${filePath.split('/').map(encodeURIComponent).join('/')}`

const StoragePlayer = ({ file, onClose }: { file: StorageFile; onClose: () => void }) => (
  <Modal
    label={t`On the storage`}
    title={file.name}
    wide
    onClose={onClose}
    footer={<Mini onClick={onClose}>{t`Close`}</Mini>}>
    {file.kind === 'video' ? (
      <video
        src={storageFileUrl(file.path)}
        controls
        autoPlay
        aria-label={file.name}
        className='max-h-[70vh] w-full rounded-corner bg-black'
      />
    ) : (
      <img
        src={storageFileUrl(file.path)}
        alt={file.name}
        className='max-h-[70vh] w-full rounded-corner bg-black object-contain'
      />
    )}
    <p className='m-0 font-mono text-micro break-all text-ink-3'>{file.path}</p>
  </Modal>
)

const LinkMark = ({ shareUrl }: { shareUrl: string }) => {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    if (!(await copyText(shareUrl))) return
    setCopied(true)
    setTimeout(() => setCopied(false), COPIED_MS)
  }
  return (
    <button
      type='button'
      aria-label={t`Copy the link`}
      title={shareUrl}
      onClick={() => void copy()}
      className='inline-flex size-control-sm cursor-pointer items-center justify-center rounded-corner border-0 bg-transparent p-0 hover:bg-well'>
      <Icon
        name={copied ? 'check' : 'link'}
        size={14}
        className={copied ? 'text-up' : 'text-accent'}
      />
    </button>
  )
}

const FileButtons = ({
  file,
  onPlay,
  onLink,
  onBringBack
}: {
  file: StorageFile
  onPlay: () => void
  onLink?: OnLink
  onBringBack?: OnBringBack
}) => (
  <>
    {onLink && (
      <span className='flex w-control-sm flex-none justify-center'>
        {file.shareUrl && <LinkMark shareUrl={file.shareUrl} />}
      </span>
    )}
    {file.kind === 'video' ? (
      <Mini
        title={t`Watch it from the storage`}
        onClick={onPlay}>
        <Icon
          name='play'
          size={12}
          className='text-ink-2'
        />
        <span className='sr-only'>{t`Watch`}</span>
      </Mini>
    ) : (
      <span className='w-10 flex-none' />
    )}
    {(onLink || onBringBack) && (
      <Menu
        label={t`More`}
        icon='more'>
        {onBringBack && (
          <MenuItem
            icon='back'
            title={t`Fetch it back onto this machine`}
            onClick={() => onBringBack(file)}>
            {t`Bring back`}
          </MenuItem>
        )}
        {onLink && (
          <MenuItem
            icon='link'
            title={
              file.shareUrl
                ? t`Take the link away — the file stays where it is`
                : t`Give this one file a link — anybody holding it can fetch it, and nothing else in the folder`
            }
            onClick={() => onLink(file.path, !file.shareUrl)}>
            {file.shareUrl ? t`Remove the link` : t`Create a link`}
          </MenuItem>
        )}
      </Menu>
    )}
  </>
)

const StorageFiles = ({
  listing,
  hereToo,
  onLink,
  onBringBack,
  children
}: {
  listing: StorageListing | null
  hereToo?: Set<string>
  onLink?: OnLink
  onBringBack?: OnBringBack
  children: (itemActions: ItemActions) => React.ReactNode
}) => {
  const [playing, setPlaying] = useState<StorageFile | null>(null)
  const files = new Map((listing?.ok ? listing.files : []).map((file) => [file.path, file]))
  return (
    <>
      {children((path) => {
        const file = files.get(path)
        if (!file) return null
        const play = () => setPlaying(file)
        return {
          onPlay: file.kind === 'other' ? undefined : play,
          buttons: (
            <FileButtons
              file={file}
              onPlay={play}
              onLink={onLink}
              onBringBack={hereToo?.has(file.name) === false ? onBringBack : undefined}
            />
          )
        }
      })}
      {playing && (
        <StoragePlayer
          file={playing}
          onClose={() => setPlaying(null)}
        />
      )}
    </>
  )
}

const FolderCard = ({
  listing,
  dsmHost,
  hereToo,
  onAgain,
  onLink,
  onBringBack
}: {
  listing: StorageListing | null
  dsmHost?: string | null
  hereToo?: Set<string>
  onAgain: () => void
  onLink: OnLink
  onBringBack?: OnBringBack
}) => (
  <section aria-label={t`On the storage`}>
    <div className='flex justify-end'>
      <Mini
        onClick={onAgain}
        title={t`Ask the storage again what this folder holds`}>
        {t`Look again`}
      </Mini>
    </div>
    {!listing ? (
      <p className='m-0 py-3 text-body text-ink-3'>{t`Asking the storage…`}</p>
    ) : !listing.ok ? (
      <Problem className='mt-2'>{listing.reason}</Problem>
    ) : (
      <StorageFiles
        listing={listing}
        hereToo={hereToo}
        onLink={onLink}
        onBringBack={onBringBack}>
        {(itemActions) => (
          <ParcelCards
            parcels={[parcelOfFolder({ dir: listing.dir, files: listing.files, hereToo })]}
            dsmHost={dsmHost}
            itemActions={itemActions}
          />
        )}
      </StorageFiles>
    )}
    {listing?.ok && listing.files.length === 0 && (
      <Empty className='mt-2'>
        {t`Nothing up there yet — what is uploaded from here is listed once it is.`}
      </Empty>
    )}
  </section>
)

export { FolderCard, StorageFiles }
