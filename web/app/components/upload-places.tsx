import { slugOf } from '@skydock/scripts/client'
import type { Destination, SendItem, SendPlan } from '@skydock/scripts'
import { t } from '@lingui/core/macro'
import { useState } from 'react'
import { placedIn, placesOf, straightIn, takenOutOf, withoutPlace } from '../helpers/sendPlan'
import { useDropZone } from '../hooks/useDropZone'
import { Mini, Seg } from './buttons'
import { Icon } from './icons'
import { Spacer } from './modal'
import {
  Heading,
  HELD,
  INSIDE,
  LANDING,
  Leave,
  NOTE,
  PART_ICONS,
  PartLine,
  SCROLL,
  VALUE
} from './upload-parts'
import type { Parts } from './upload-parts'

const iconOf = ({ holds, zip }: SendItem) => (zip ? 'zip' : PART_ICONS[holds[0]!])

const PlaceCard = ({
  place: { name, path },
  items,
  parts,
  stem,
  straight,
  projectFolder,
  onStraight,
  onDrop,
  onTakeOut,
  onLeave,
  onPickFolder
}: {
  place: Destination
  items: SendItem[]
  parts: Parts
  stem: string
  straight: boolean
  projectFolder: string
  onStraight: (straight: boolean) => void
  onDrop: (key: string) => void
  onTakeOut: (key: string) => void
  onLeave: () => void
  onPickFolder: () => void
}) => {
  const { over, zone } = useDropZone(onDrop)
  const shared = items.some(({ holds }) => holds.includes('film'))
  return (
    <section
      aria-label={name}
      {...zone}
      className={`flex flex-none flex-col overflow-hidden rounded-corner ${over ? LANDING : 'shadow-hairline'}`}>
      <span className='flex flex-wrap items-center gap-2.5 bg-well px-3.5 py-2.75'>
        <Icon
          name='place'
          size={18}
          className={shared ? 'text-accent' : 'text-ink-3'}
        />
        <b className='font-bold'>{name}</b>
        {shared && (
          <span className='inline-flex items-center gap-1 text-small font-bold text-accent'>
            <Icon
              name='link'
              size={13}
            />
            {t`share link`}
          </span>
        )}
        <Spacer />
        <Seg
          label={t`Where in ${name}`}
          value={straight ? 'root' : 'folder'}
          options={[
            ['root', t`Straight in`],
            ['folder', t`In the project folder`]
          ]}
          onPick={(where) => onStraight(where === 'root')}
        />
        <Leave
          label={t`Leave ${name} out of this upload`}
          onClick={onLeave}
        />
      </span>
      <div className='flex flex-col gap-1.5 px-4 py-3'>
        {!path && (
          <span>
            <Mini onClick={onPickFolder}>{t`choose its folder on the storage`}</Mini>
          </span>
        )}
        {(path || !straight) && (
          <code className='font-mono text-small tracking-title text-ink-2'>
            {path && `${path}/`}
            {!straight && <b className='font-bold text-ink'>{`${projectFolder || '…'}/`}</b>}
          </code>
        )}
        {items.map((item) => {
          const film = item.holds[0] === 'film'
          return (
            <div
              key={item.key}
              aria-label={item.zip ? t`Inside ${item.name}` : undefined}
              className='flex flex-col gap-1.5'>
              <span
                className={`flex items-center gap-2.5 rounded-corner px-2.5 py-1.5 ${film ? 'bg-accent-soft' : ''}`}>
                <Icon
                  name={iconOf(item)}
                  size={16}
                  className={item.zip || film ? 'text-accent' : 'text-ink-3'}
                />
                <code className='min-w-0 flex-1 font-mono text-body tracking-title break-all text-ink'>
                  {item.name}
                </code>
                {film && !item.zip && (
                  <span
                    title={t`share link`}
                    className='text-accent'>
                    <Icon
                      name='link'
                      size={14}
                    />
                  </span>
                )}
                <Leave
                  small
                  label={t`Take ${item.name} out of ${name}`}
                  onClick={() => onTakeOut(item.key)}
                />
              </span>
              {item.zip && (
                <div className={`ml-6.5 ${INSIDE}`}>
                  {item.holds.map((part) => (
                    <PartLine
                      key={part}
                      part={part}
                      files={parts[part]}
                      stem={stem}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
        {items.length === 0 && <span className={`${NOTE} py-1 text-center`}>{t`drop here`}</span>}
      </div>
    </section>
  )
}

const PlacesStep = ({
  plan,
  items,
  parts,
  stem,
  places,
  folder,
  onFolder,
  onPlan,
  onPickFolder
}: {
  plan: SendPlan
  items: SendItem[]
  parts: Parts
  stem: string
  places: Destination[]
  folder: string
  onFolder: (folder: string) => void
  onPlan: (plan: SendPlan) => void
  onPickFolder: (destination: string) => void
}) => {
  const [added, setAdded] = useState<string[]>([])
  const inPlace = (name: string) => items.filter(({ key }) => placesOf(plan, key).includes(name))
  const isShown = ({ name }: Destination) => added.includes(name) || inPlace(name).length > 0
  const shown = places.filter(isShown)
  const hidden = places.filter((place) => !isShown(place))
  return (
    <>
      <div className={HELD}>
        <span className='flex flex-wrap items-center gap-3'>
          <Heading n='2'>{t`Where it goes`}</Heading>
          <Spacer />
          <label className='flex items-center gap-2.5 font-semibold text-ink-3'>
            {t`Project folder`}
            <input
              aria-label={t`Project folder`}
              title={t`lowercase letters, digits and - only`}
              value={folder}
              onChange={(e) => onFolder(slugOf(e.target.value, true))}
              onBlur={() => onFolder(slugOf(folder))}
              className={`${VALUE} w-42.5`}
            />
          </label>
        </span>
      </div>
      <div className={SCROLL}>
        {shown.length === 0 && (
          <div className='flex flex-none flex-col items-center gap-1 rounded-corner border-2 border-dashed border-ink-3 px-4 py-10 text-center text-body text-ink-3'>
            <Icon
              name='place'
              size={22}
            />
            {t`Add a destination, then drag what should go there onto it.`}
          </div>
        )}
        {shown.map((place) => {
          const { name } = place
          return (
            <PlaceCard
              key={name}
              place={place}
              items={inPlace(name)}
              parts={parts}
              stem={stem}
              straight={plan.inRoot?.includes(name) ?? false}
              projectFolder={slugOf(folder)}
              onStraight={(straight) => onPlan(straightIn(plan, name, straight))}
              onDrop={(key) => {
                if (items.some((item) => item.key === key)) onPlan(placedIn(plan, key, name))
              }}
              onTakeOut={(key) => onPlan(takenOutOf(plan, key, name))}
              onLeave={() => {
                setAdded(added.filter((one) => one !== name))
                onPlan(withoutPlace(plan, name))
              }}
              onPickFolder={() => onPickFolder(name)}
            />
          )
        })}
        {hidden.length > 0 && (
          <span className='relative inline-flex h-7 flex-none items-center self-start rounded-corner text-lead font-bold whitespace-nowrap text-ink-2 hover:bg-well hover:text-ink'>
            <Icon
              name='plus'
              className='pointer-events-none absolute left-2.25'
            />
            <select
              aria-label={t`Add a destination`}
              value=''
              onChange={(e) => e.target.value && setAdded([...added, e.target.value])}
              className='h-7 cursor-pointer appearance-none rounded-corner bg-transparent pr-2.25 pl-7.25 font-bold text-ink-2 [&>option]:bg-pane'>
              <option value=''>{t`Add a destination`}</option>
              {hidden.map(({ name }) => (
                <option
                  key={name}
                  value={name}>
                  {name}
                </option>
              ))}
            </select>
          </span>
        )}
        {places.length === 0 && <span className={NOTE}>{t`No destination yet.`}</span>}
      </div>
    </>
  )
}

export { PlacesStep }
