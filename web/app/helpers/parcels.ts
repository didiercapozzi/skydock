import { i18n } from '@lingui/core'
import { msg, plural, t } from '@lingui/core/macro'
import { isVideoFile, lastSegment, parentOf, stemOf } from '@skydock/scripts/client'
import type { SendPart } from '@skydock/scripts'
import type { StorageFile } from '../../../packages/skydock-scripts/src/storageEntry'
import type { ManifestGroup } from '../components/types'
import { dateLabel, hhmm } from '../components/utils'

type Inside = { kind: 'folder'; name: string; files: string[] } | { kind: 'file'; name: string }

type ParcelItem = {
  path: string
  name: string
  size?: number
  what: string
  dated?: { when: string; about: string }
  inside?: Inside[]
}

type Parcel = {
  key: string
  title: string
  dir: string
  tag: string
  shareUrl?: string
  handed?: boolean
  originals?: boolean
  items: ParcelItem[]
}

type Places = { name: string; path?: string }[]

const destinationNamed = (dir: string, places: Places = []) => {
  const inside = (root: string) => dir === root || dir.startsWith(`${root.replace(/\/$/, '')}/`)
  const found = places
    .filter((place): place is { name: string; path: string } => Boolean(place.path))
    .filter((place) => inside(place.path))
    .sort((a, b) => b.path.length - a.path.length)[0]
  return found ? found.name : lastSegment(dir)
}

const partSaid = (part: SendPart) =>
  part === 'videos'
    ? t`the originals`
    : part === 'photos'
      ? t`the photos`
      : part === 'film'
        ? t`the film`
        : t`the edit`

const whatOf = (holds: SendPart[]) => holds.map(partSaid).join(' · ')

const insideOfEntries = (entries: string[]): Inside[] => {
  const folders = new Map<string, string[]>()
  const top: Inside[] = []
  for (const entry of entries) {
    const slash = entry.indexOf('/')
    if (slash === -1) top.push({ kind: 'file', name: entry })
    else {
      const folder = entry.slice(0, slash + 1)
      folders.set(folder, [...(folders.get(folder) ?? []), entry.slice(slash + 1)])
    }
  }
  return [
    ...[...folders].map(([name, files]) => ({ kind: 'folder' as const, name, files })),
    ...top
  ]
}

const insideOfParts = (holds: SendPart[], group: ManifestGroup): Inside[] => {
  const stem = stemOf(group)
  const videos = group.files.filter((f) => isVideoFile(f.path)).map((f) => f.filename)
  const photos = group.files.flatMap((f) =>
    !isVideoFile(f.path) && f.processed ? [lastSegment(f.processed.path)] : []
  )
  return [
    ...(holds.includes('videos') && videos.length > 0
      ? [{ kind: 'folder' as const, name: 'videos/', files: videos }]
      : []),
    ...(holds.includes('photos') && photos.length > 0
      ? [{ kind: 'folder' as const, name: 'photos/', files: photos }]
      : []),
    ...(holds.includes('film') ? [{ kind: 'file' as const, name: `${stem}.mp4` }] : []),
    ...(holds.includes('project') ? [{ kind: 'file' as const, name: `${stem}.edit.json` }] : [])
  ]
}

type Placed = { dir: string; item: ParcelItem; film?: boolean; originals?: boolean }

const parcelsFrom = (placed: Placed[], shareUrl?: string, places?: Places) => {
  const byDir = new Map<string, Placed[]>()
  for (const entry of placed) byDir.set(entry.dir, [...(byDir.get(entry.dir) ?? []), entry])
  const parcels: Parcel[] = [...byDir].map(([dir, here]) => {
    const handed = here.some((entry) => entry.film)
    return {
      key: dir,
      title: destinationNamed(dir, places),
      dir,
      tag: plural(here.length, { one: '# item', other: '# items' }),
      handed,
      originals: here.some((entry) => entry.originals),
      ...(handed && shareUrl ? { shareUrl } : {}),
      items: here.map((entry) => entry.item)
    }
  })
  return parcels.sort((a, b) => Number(b.handed) - Number(a.handed))
}

const parcelsOfGroup = (group: ManifestGroup, places?: Places): Parcel[] => {
  const record = group.uploaded
  if (!record) return []
  if (record.sent && record.sent.length > 0)
    return parcelsFrom(
      record.sent.flatMap((sent) => {
        const zip = sent.zip ?? sent.name.endsWith('.zip')
        const parts = insideOfParts(sent.holds, group)
        const inside = sent.contents
          ? insideOfEntries(sent.contents)
          : zip
            ? parts
            : parts.filter((line) => line.kind === 'folder')
        return sent.to.map((dir) => ({
          dir,
          film: sent.holds.includes('film') && !zip,
          originals: sent.holds.includes('videos'),
          item: {
            path: `${dir}/${sent.name}`,
            name: sent.name,
            size: sent.size,
            what: whatOf(sent.holds),
            inside
          }
        }))
      }),
      record.shareUrl,
      places
    )
  const { film, photos, rushes, originals = [] } = record
  const put = (
    sent: { remotePath: string; size: number; holds?: SendPart[] },
    what: string,
    more: Partial<Placed> = {}
  ): Placed => ({
    dir: parentOf(sent.remotePath),
    item: {
      path: sent.remotePath,
      name: lastSegment(sent.remotePath),
      size: sent.size,
      what,
      inside: sent.holds && insideOfParts(sent.holds, group)
    },
    ...more
  })
  const filmName = film && lastSegment(film.remotePath)
  return parcelsFrom(
    [
      ...(film ? [put(film, t`the film`, { film: true })] : []),
      ...(photos ? [put(photos, t`the photos`)] : []),
      ...(rushes ? [put(rushes, t`the originals`, { originals: true })] : []),
      ...originals.map((original) =>
        put(
          original,
          lastSegment(original.remotePath) === filmName ? t`a copy of the film` : t`original`
        )
      )
    ],
    record.shareUrl,
    places
  )
}

const KIND = { video: msg`video`, photo: msg`photo`, other: msg`file` }

const dateOf = ({ shot, mtime }: StorageFile) =>
  shot
    ? { when: `${dateLabel(shot)} ${hhmm(shot)}`, about: t`Shot then, as its name says` }
    : mtime
      ? {
          when: dateLabel(mtime),
          about: t`Put on the storage then — its name does not say when it was shot`
        }
      : undefined

const parcelOfFolder = ({
  dir,
  files,
  hereToo
}: {
  dir: string
  files: StorageFile[]
  hereToo?: Set<string>
}): Parcel => {
  const only = hereToo ? files.filter(({ name }) => !hereToo.has(name)).length : 0
  return {
    key: dir,
    title: '',
    dir,
    tag: [
      plural(files.length, { one: '# file', other: '# files' }),
      only > 0 ? t`${only} only there` : null
    ]
      .filter(Boolean)
      .join(' · '),
    items: files.map((file) => {
      const { kind, name, path, size } = file
      const where = hereToo && (hereToo.has(name) ? t`here too` : t`only there`)
      return {
        path,
        name,
        size: size ?? undefined,
        what: [i18n._(KIND[kind]), where].filter(Boolean).join(' · '),
        dated: dateOf(file)
      }
    })
  }
}

export { parcelOfFolder, parcelsOfGroup }
export type { Inside, Parcel, ParcelItem, Places }
