import { PARTS, partFileNames, slugOf, zipNameOf } from '@skydock/scripts/client'
import type { SendPart, SendPlan } from '@skydock/scripts'
import { plural, t } from '@lingui/core/macro'
import { inZip, outOfZip, typedInto, withNewZip, withoutZip } from '../helpers/sendPlan'
import type { Typing } from '../helpers/sendPlan'
import { carry, useDropZone } from '../hooks/useDropZone'
import { Icon } from './icons'
import { INPUT } from './modal'
import {
  countOf,
  Heading,
  HELD,
  INSIDE,
  LANDING,
  Leave,
  NOTE,
  PART_ICONS,
  PartLine,
  partName,
  SCROLL,
  VALUE
} from './upload-parts'
import type { Parts } from './upload-parts'
import { formatFilmSize } from './utils'

type Zip = SendPlan['zips'][number]

const sizeOf = (parts: Parts, held: SendPart[]) =>
  held.flatMap((part) => parts[part]).reduce((sum, { size }) => sum + size, 0)

const aboutPart = (part: SendPart, parts: Parts, stem: string) => {
  const size = sizeOf(parts, [part])
  return [
    part === 'videos' || part === 'photos'
      ? countOf(part, parts[part])
      : partFileNames(part, parts[part], stem).join(' + '),
    ...(size > 0 ? [formatFilmSize(size)] : [])
  ].join(' · ')
}

const partNamed = (what: string) => PARTS.find((part) => part === what)

const PartButton = ({
  part,
  about,
  zips,
  onZip
}: {
  part: SendPart
  about: string
  zips: number
  onZip: () => void
}) => (
  <div
    draggable
    onDragStart={(e) => carry(e, part)}
    role='button'
    tabIndex={0}
    onClick={onZip}
    onKeyDown={(e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      onZip()
    }}
    aria-label={partName(part)}
    title={`${about} — ${t`press to put it in a new zip`}`}
    className={`flex h-9 cursor-grab items-center gap-2 rounded-corner px-3.5 font-bold ${
      zips > 0 ? 'bg-up-soft text-up' : 'bg-well text-ink hover:bg-line'
    }`}>
    <Icon name={PART_ICONS[part]} />
    {partName(part)}
    {zips === 1 && (
      <Icon
        name='check'
        size={14}
      />
    )}
    {zips > 1 && (
      <span className='text-small font-semibold'>
        {plural(zips, { one: 'in # zip', other: 'in # zips' })}
      </span>
    )}
  </div>
)

const ZipCard = ({
  zip,
  typed,
  parts,
  stem,
  onType,
  onTyped,
  onPut,
  onTakeOut,
  onRemove
}: {
  zip: Zip
  typed?: string
  parts: Parts
  stem: string
  onType: (text: string) => void
  onTyped: () => void
  onPut: (part: SendPart) => void
  onTakeOut: (part: SendPart) => void
  onRemove: () => void
}) => {
  const { over, zone } = useDropZone((what) => {
    const part = partNamed(what)
    if (part) onPut(part)
  })
  const name = zipNameOf(stem, zip.ending)
  const inside = PARTS.filter((part) => zip.parts.includes(part) && parts[part].length > 0)
  const size = sizeOf(parts, inside)
  return (
    <section
      aria-label={name}
      {...zone}
      className={`flex flex-none flex-col gap-2.5 rounded-corner px-4 py-3.5 ${over ? LANDING : 'bg-pane shadow-hairline'}`}>
      <span
        draggable
        onDragStart={(e) => carry(e, `zip:${zip.ending}`)}
        aria-label={t`Send ${name}`}
        className='flex cursor-grab items-center gap-2.5'>
        <Icon
          name='zip'
          size={20}
          className='text-accent'
        />
        <code className='min-w-0 flex-1 font-mono text-body tracking-title break-all'>
          {stem}
          {zip.ending && (
            <>
              .<b className='font-medium text-accent'>{zip.ending}</b>
            </>
          )}
          .zip
        </code>
        {size > 0 && <span className='font-semibold text-ink-3'>{formatFilmSize(size)}</span>}
        <Leave
          label={t`Remove ${name}`}
          onClick={onRemove}
        />
      </span>
      <label className='flex items-center gap-2.5 font-semibold text-ink-3'>
        {t`Ends with`}
        <input
          aria-label={t`Name ends with`}
          title={t`Name ends with`}
          value={typed ?? zip.ending}
          onChange={(e) => onType(slugOf(e.target.value, true))}
          onBlur={onTyped}
          className={`${INPUT} ${VALUE} w-30`}
        />
      </label>
      <div className={INSIDE}>
        {inside.map((part) => (
          <PartLine
            key={part}
            part={part}
            files={parts[part]}
            stem={stem}>
            <Leave
              small
              label={t`Take ${partName(part)} out of ${name}`}
              onClick={() => onTakeOut(part)}
            />
          </PartLine>
        ))}
        {inside.length === 0 && <span className={NOTE}>{t`nothing this montage has`}</span>}
      </div>
    </section>
  )
}

const NewZip = ({
  first,
  stem,
  onPut
}: {
  first: boolean
  stem: string
  onPut: (part: SendPart) => void
}) => {
  const { over, zone } = useDropZone((what) => {
    const part = partNamed(what)
    if (part) onPut(part)
  })
  return (
    <div
      {...zone}
      title={t`Named ${stem}.….zip — you choose the end, or none.`}
      className={`flex flex-none flex-col items-center gap-1.5 rounded-corner border-2 border-dashed px-4 text-center font-semibold text-ink-3 ${
        first ? 'py-12' : 'py-4'
      } ${over ? 'border-pick bg-pick-soft' : 'border-ink-3'}`}>
      <Icon
        name='zip'
        size={22}
      />
      <span>{first ? t`Drop here: it makes a zip` : t`Drop here to make another zip`}</span>
    </div>
  )
}

const ZipsStep = ({
  plan,
  parts,
  stem,
  waitingForFilm,
  typing,
  problem,
  onTyping,
  onPlan
}: {
  plan: SendPlan
  parts: Parts
  stem: string
  waitingForFilm: boolean
  typing: Typing | null
  problem: string | null
  onTyping: (typing: Typing | null) => void
  onPlan: (plan: SendPlan) => void
}) => {
  const putInNew = (part: SendPart) => onPlan(withNewZip(plan, part))
  const type = (at: number, text: string) => {
    const typed = { at, text, before: typing?.before ?? plan }
    onTyping(typed)
    onPlan(typedInto(typed) ?? typed.before)
  }
  return (
    <>
      <div className={HELD}>
        <Heading n='1'>{t`Make the zips`}</Heading>
        <span
          className='-mt-1.5 font-medium text-ink-3'
          title={t`The same one can go into several zips.`}>
          {t`Drag onto a zip, or press one to make a new zip.`}
        </span>
        <div className='flex flex-wrap gap-2'>
          {PARTS.filter((part) => parts[part].length > 0).map((part) => (
            <PartButton
              key={part}
              part={part}
              about={aboutPart(part, parts, stem)}
              zips={plan.zips.filter((zip) => zip.parts.includes(part)).length}
              onZip={() => putInNew(part)}
            />
          ))}
        </div>
        {waitingForFilm && (
          <span className='text-body text-local'>{t`No film rendered yet — render it first.`}</span>
        )}
      </div>
      <div className={SCROLL}>
        <div
          aria-label={t`Zips`}
          className='flex flex-col gap-3.5'>
          {plan.zips.map((zip, at) => (
            <ZipCard
              key={at}
              zip={zip}
              typed={typing?.at === at ? typing.text : undefined}
              parts={parts}
              stem={stem}
              onType={(text) => type(at, text)}
              onTyped={() => onTyping(null)}
              onPut={(part) => onPlan(inZip(plan, zip.ending, part))}
              onTakeOut={(part) => onPlan(outOfZip(plan, zip.ending, part))}
              onRemove={() => onPlan(withoutZip(plan, zip.ending))}
            />
          ))}
        </div>
        <NewZip
          first={plan.zips.length === 0}
          stem={stem}
          onPut={putInNew}
        />
        {problem && <span className='text-body text-local'>{problem}</span>}
      </div>
    </>
  )
}

export { ZipsStep }
