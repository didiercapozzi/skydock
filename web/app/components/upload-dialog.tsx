import {
  handedOver,
  itemsFrom,
  projectFolderOf,
  slugOf,
  stemFor,
  stemOf
} from '@skydock/scripts/client'
import type {
  Destination,
  ManifestFile,
  ManifestGroup,
  MontageFact,
  SendPlan
} from '@skydock/scripts'
import { plural, t } from '@lingui/core/macro'
import { useState } from 'react'
import { placesOf, settledPlan, typedInto } from '../helpers/sendPlan'
import type { Typing } from '../helpers/sendPlan'
import { Go, Mini } from './buttons'
import { Icon } from './icons'
import { Modal, Spacer } from './modal'
import type { Parts } from './upload-parts'
import { PlacesStep } from './upload-places'
import { ZipsStep } from './upload-zips'
import { formatFilmSize, hhmm, isVideoFile } from './utils'

const partsOf = (
  { files }: ManifestGroup,
  facts: MontageFact | undefined,
  asTheyAre: boolean
): Parts => {
  const sent = (file: ManifestFile) => {
    const { path, filename, size } = asTheyAre ? file : handedOver(file)
    return { file: path, name: filename, size }
  }
  const { film, projectFiles = [] } = facts ?? {}
  return {
    videos: files.filter((file) => isVideoFile(file.path)).map(sent),
    photos: files
      .filter((file) => !isVideoFile(file.path))
      .map(sent)
      .sort((a, b) => a.name.localeCompare(b.name)),
    film: film ? [{ file: film.path, name: 'film', size: film.size }] : [],
    project: projectFiles.map((file) => ({ file, name: 'project', size: 0 }))
  }
}

const UploadDialog = ({
  who,
  group,
  facts,
  picked = false,
  places,
  plan: kept,
  onPlan,
  onPickFolder,
  onClose,
  onUpload
}: {
  who: string
  group: ManifestGroup
  facts?: MontageFact
  picked?: boolean
  places: Destination[]
  plan: SendPlan
  onPlan: (plan: SendPlan) => void
  onPickFolder: (destination: string) => void
  onClose: () => void
  onUpload: (plan: SendPlan) => void
}) => {
  const [folder, setFolder] = useState(() => projectFolderOf(group, { zips: [], placed: {} }))
  const [typing, setTyping] = useState<Typing | null>(null)
  const projectFolder = slugOf(folder)
  const plan = settledPlan(
    kept,
    places.map(({ name }) => name)
  )
  const parts = partsOf(group, facts, picked)
  const stem = picked ? stemFor(projectFolder || 'files', group.files) : stemOf(group)
  const items = itemsFrom(parts, stem, plan.zips)
  const sent = items.filter(({ key }) => placesOf(plan, key).length > 0)
  const used = places.filter(({ name }) =>
    sent.some(({ key }) => placesOf(plan, key).includes(name))
  )
  const straight = used.filter(({ name }) => plan.inRoot?.includes(name))
  const linked = used.filter(({ name }) =>
    sent.some(({ holds, key }) => holds.includes('film') && placesOf(plan, key).includes(name))
  )
  const zips = sent.filter(({ zip }) => zip)
  const zipped = zips.flatMap(({ holds }) => holds)
  const staying = items.filter(
    (item) =>
      !sent.includes(item) && (item.zip || !item.holds.some((part) => zipped.includes(part)))
  )
  const toSend = sent.reduce((sum, { key, size }) => sum + size * placesOf(plan, key).length, 0)
  const waitingForFilm = !picked && parts.videos.length > 0 && parts.film.length === 0
  const sameEnding =
    typing && typedInto(typing) === null
      ? t`Two zips end the same way — give each its own ending`
      : null
  const blocked =
    sameEnding ??
    (waitingForFilm
      ? t`Render the film first`
      : used.length === 0
        ? t`Put at least one thing in a destination`
        : used.some(({ path }) => !path)
          ? t`Choose a folder on the storage for every destination used`
          : projectFolder === '' && straight.length < used.length
            ? t`Give the project folder a name`
            : null)
  const { uploaded } = group

  return (
    <Modal
      label={t`Upload`}
      title={t`Upload ${who}`}
      sub={t`nothing is sent until Upload is pressed`}
      aside={
        uploaded && (
          <span className='text-small font-semibold text-up'>
            {t`✓ uploaded ${hhmm(uploaded.at)}`}
          </span>
        )
      }
      full={1240}
      onClose={onClose}
      footer={
        <>
          <span className='font-semibold text-ink-2'>
            {[
              plural(used.length, { one: '# destination', other: '# destinations' }),
              zips.length > 0 &&
                plural(zips.length, { one: '# zip to make', other: '# zips to make' }),
              staying.length > 0 &&
                plural(staying.length, {
                  one: '# item stays on this machine',
                  other: '# items stay on this machine'
                })
            ]
              .filter(Boolean)
              .join(' · ')}
            {toSend > 0 && (
              <>
                {' · '}
                <b className='font-bold text-ink'>{formatFilmSize(toSend)}</b> {t`to send`}
              </>
            )}
            {linked.length > 0 &&
              ` · ${plural(linked.length, { one: 'one share link', other: '# share links' })}`}
          </span>
          <Spacer />
          <Mini onClick={onClose}>{t`Cancel`}</Mini>
          <Go
            disabled={blocked !== null}
            title={blocked ?? t`Build each item once, then send it to every destination it is in`}
            onClick={() =>
              onUpload({
                zips: plan.zips,
                placed: Object.fromEntries(items.map(({ key }) => [key, placesOf(plan, key)])),
                inRoot: straight.map(({ name }) => name),
                folder: projectFolder
              })
            }>
            <Icon
              name='upload'
              size={14}
            />
            {uploaded ? t`Upload again` : t`Upload`}
          </Go>
        </>
      }>
      <div className='grid min-h-0 flex-1 grid-cols-[520px_minmax(0,1fr)] max-roomy:grid-cols-1 max-roomy:overflow-auto'>
        <div className='flex min-h-0 flex-col shadow-divider max-roomy:shadow-none'>
          <ZipsStep
            plan={plan}
            parts={parts}
            stem={stem}
            waitingForFilm={waitingForFilm}
            typing={typing}
            problem={sameEnding}
            onTyping={setTyping}
            onPlan={onPlan}
          />
        </div>
        <div className='flex min-h-0 flex-col'>
          <PlacesStep
            plan={plan}
            items={items}
            parts={parts}
            stem={stem}
            places={places}
            folder={folder}
            onFolder={setFolder}
            onPlan={onPlan}
            onPickFolder={onPickFolder}
          />
        </div>
      </div>
    </Modal>
  )
}

export { UploadDialog }
