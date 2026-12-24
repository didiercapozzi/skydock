import { partFileNames } from '@skydock/scripts/client'
import type { PartFile, SendPart } from '@skydock/scripts'
import { i18n } from '@lingui/core'
import { msg, plural, t } from '@lingui/core/macro'
import { Icon } from './icons'
import type { IconName } from './icons'

type Parts = Record<SendPart, PartFile[]>

const NAMES = {
  videos: msg`Original videos`,
  photos: msg`Original photos`,
  film: msg`The montage`,
  project: msg`The edit`
}

const PART_ICONS: Record<SendPart, IconName> = {
  videos: 'play',
  photos: 'photo',
  film: 'montage',
  project: 'project'
}

const HELD = 'flex flex-none flex-col gap-3.5 px-6.5 pt-5.5 pb-3.5'
const SCROLL = 'flex min-h-0 flex-1 flex-col gap-3.5 overflow-auto px-6.5 pt-px pb-5.5'
const NOTE = 'text-micro leading-normal text-ink-3'
const INSIDE =
  'flex flex-col rounded-corner border-2 border-dashed border-ink-3 bg-well px-3 py-1.5 text-ink-2'
const VALUE = 'h-9 rounded-corner border-0 bg-well px-3 font-mono text-body tracking-title text-ink'
const LANDING = 'border border-dashed border-pick bg-pick-soft'
const CLOSE =
  'inline-flex flex-none items-center justify-center rounded-corner text-ink-3 hover:bg-well hover:text-ink'

const SHOWN = 3

const partName = (part: SendPart) => i18n._(NAMES[part])

const countOf = (part: 'videos' | 'photos', files: PartFile[]) =>
  part === 'videos'
    ? plural(files.length, { one: '# clip', other: '# clips' })
    : plural(files.length, { one: '# photo', other: '# photos' })

const firstNames = (files: PartFile[]) => {
  const names = files.slice(0, SHOWN).map(({ name }) => name)
  const more = files.length - names.length
  return more > 0 ? `${names.join(', ')} ${t`+ ${more} more`}` : names.join(', ')
}

const Heading = ({ n, children }: { n: string; children: React.ReactNode }) => (
  <span className='flex items-center gap-2.5'>
    <span className='grid size-6.5 flex-none place-items-center self-center rounded-corner bg-accent text-small font-bold text-on-accent'>
      {n}
    </span>
    <h3 className='font-display m-0 text-subhead font-bold tracking-display'>{children}</h3>
  </span>
)

const Leave = ({
  label,
  small = false,
  onClick
}: {
  label: string
  small?: boolean
  onClick: () => void
}) => (
  <button
    type='button'
    aria-label={label}
    title={label}
    onClick={onClick}
    className={`${CLOSE} ${small ? 'size-chip' : 'size-7'}`}>
    <Icon
      name='close'
      size={small ? 12 : 14}
    />
  </button>
)

const PartLine = ({
  part,
  files,
  stem,
  children
}: {
  part: SendPart
  files: PartFile[]
  stem: string
  children?: React.ReactNode
}) => {
  const folder = part === 'videos' || part === 'photos' ? part : null
  return (
    <span
      title={folder ? firstNames(files) : undefined}
      className='flex h-control-sm items-center gap-2.5 font-medium'>
      <span className='flex min-w-0 flex-1 items-center gap-2.5'>
        <Icon
          name={PART_ICONS[part]}
          size={15}
        />
        <code className='font-mono text-small font-medium tracking-title break-all text-ink'>
          {folder ? `${folder}/` : partFileNames(part, files, stem).join(' + ')}
        </code>
        {folder && <span>{countOf(folder, files)}</span>}
      </span>
      {children}
    </span>
  )
}

export {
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
}
export type { Parts }
