import { plural } from '@lingui/core/macro'
import { lanesOf, newestFirst } from '../components/file-list'
import type { ManifestFile } from '../components/types'
import { formatSize } from '../components/utils'
import { groupsIn, holdsItsOwn, looseIn, stillHere } from '../helpers/places'
import type { Place } from '../helpers/places'
import { useSafeSearchParams } from '../helpers/routing'
import { cardsOf, daysOf } from '../helpers/sections'
import { boardViewSchema } from '../helpers/view'
import { useBoard } from './useBoardModel'

const useFolder = (place: Place) => {
  const { board, asOnStorage, deliveredName, labels, listed } = useBoard()
  const { searchParams: looking, setSearchParams: look } = useSafeSearchParams(boardViewSchema)
  const { by = 'day', card, find: query = '', kind = 'all' } = looking

  const groups = groupsIn(place, place.kind === 'pax' ? board.groups : listed)
    .map(asOnStorage)
    .map((group) => ({ ...group, files: stillHere(place, group.files) }))
    .filter((group) => group.files.length > 0 || !holdsItsOwn(place))
  const loose = stillHere(place, looseIn(place, board.looseFiles))
  const files = [...groups.flatMap((group) => group.files), ...loose]

  const needle = query.trim().toLowerCase()
  const matches = (file: ManifestFile) =>
    [file.filename, deliveredName(file)].some((name) => name?.toLowerCase().includes(needle))
  const narrowed = <T extends { files: ManifestFile[] }>(lists: T[]) =>
    needle
      ? lists
          .map((list) => ({ ...list, files: list.files.filter(matches) }))
          .filter((list) => list.files.length > 0)
      : lists

  const fresh = place.kind === 'sort'
  const byDay = place.kind === 'dz' || (fresh && by === 'day')
  const days = byDay ? narrowed(daysOf(groups, loose)) : []
  const cards = byDay ? [] : narrowed(cardsOf(groups, loose, labels))
  const open =
    cards.find(({ key }) => key === card) ?? cards.find((one) => !fresh || one.kind === 'loose')
  const described = fresh && byDay ? card : open?.key
  const jump = groups.find(({ id }) => `jump:${id}` === described)

  const lists = open ? [open] : days
  const order = lists
    .flatMap((list) => lanesOf(list.files, kind, newestFirst).flat())
    .filter(({ freed }) => !freed)

  const jumps = place.kind === 'dz' ? 0 : groups.length
  const summary = [
    jumps > 0 ? plural(jumps, { one: '# jump', other: '# jumps' }) : null,
    plural(files.length, { one: '# file', other: '# files' }),
    formatSize(files.reduce((n, f) => n + f.size, 0))
  ]
    .filter(Boolean)
    .join(' · ')

  return {
    by,
    cards,
    days,
    files,
    groups,
    jump,
    kind,
    look,
    looking,
    loose,
    open,
    order,
    query,
    summary
  }
}

type Folder = ReturnType<typeof useFolder>

export { useFolder }
export type { Folder }
