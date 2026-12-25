import { lastSegment, uploadedFiles } from '@skydock/scripts/client'
import { plural, t } from '@lingui/core/macro'
import { Danger, Mini } from './buttons'
import { Line, Modal, Section, Spacer } from './modal'
import { formatFilmSize } from './utils'
import type { ManifestGroup } from '@skydock/scripts'
import { Note } from './blurbs'

const sizeOfAll = (files: { path: string; size: number }[]) =>
  [...new Map(files.map(({ path, size }) => [path, size])).values()].reduce(
    (n, size) => n + size,
    0
  )

const FreeDialog = ({
  who,
  group,
  onClose,
  onConfirm
}: {
  who: string
  group: ManifestGroup
  onClose: () => void
  onConfirm: () => void
}) => {
  const { files, uploaded } = group
  const sent = uploadedFiles(uploaded)
  const here = [
    ...sent.map(({ localPath, size }) => ({ path: localPath, size })),
    ...files.flatMap(({ processed }) => processed ?? []),
    ...files
  ]
  const about = formatFilmSize(sizeOfAll(here))
  const more = sent.length - 3
  const count = files.length
  const originalsSize = formatFilmSize(sizeOfAll(files))

  return (
    <Modal
      label={t`Free up space`}
      title={t`Free up space — ${who}`}
      onClose={onClose}
      footer={
        <>
          <Spacer />
          <Mini onClick={onClose}>{t`Cancel`}</Mini>
          <Danger onClick={onConfirm}>{t`Check and free about ${about}`}</Danger>
        </>
      }>
      <Section title={t`Proved first`}>
        {sent.length > 0 && (
          <Line mark='✓'>
            {t`each file that went up is hashed here and by the storage, and both must match what was sent:`}{' '}
            <code className='font-mono text-micro'>
              {sent
                .slice(0, 3)
                .map((f) => lastSegment(f.remotePath))
                .join(', ')}
              {more > 0 ? t` and ${more} more` : ''}
            </code>
          </Line>
        )}
        <Line mark='✓'>{t`the originals are exactly what the backup holds`}</Line>
        <Line mark='✓'>{t`nothing about the montage changed since it was uploaded`}</Line>
      </Section>

      <Section title={t`Then deleted from this machine`}>
        <Line mark='✕'>
          {t`${plural(count, { one: 'the # original', other: 'the # originals' })} (${originalsSize})`}
        </Line>
        <Line mark='✕'>{t`the processed copies and the working copies made for the editor`}</Line>
        <Line mark='✕'>{t`the film and the zips`}</Line>
      </Section>

      <Section title={t`Kept`}>
        <Line mark='✓'>{t`the edit, and the record of what went where`}</Line>
      </Section>

      <Note>
        {t`After this the montage lives on the storage only: it cannot be processed, edited or uploaded again from here, and a rescan leaves it as it is. If any check fails, nothing at all is deleted, and it says which.`}
      </Note>
    </Modal>
  )
}

export { FreeDialog }
