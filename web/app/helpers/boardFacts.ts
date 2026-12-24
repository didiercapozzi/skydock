import { t } from '@lingui/core/macro'
import {
  furthestBehind,
  goneFromStorage,
  hasCompletePassenger,
  idsOf,
  isFiled,
  isMontage,
  montageSteps,
  passengerName,
  passengerOf,
  startOfFiles
} from '@skydock/scripts/client'
import type { Passenger } from '../components/montage-card'
import type { ManifestFile, ManifestGroup } from '@skydock/scripts'
import { shortDate } from '../components/utils'
import { filesOf } from './board'
import type { Board } from './board'
import { folderOnStorage } from './jumps'
import { placeKey, placeLabel, placeOfGroup, placeOfLoose } from './places'
import type { Place } from './places'
import { jumpLabels } from './sections'
import { fileFacts } from './status'

type Found = { key: string; label: string; where: string; at: Place; fileId?: string }

const FOUND_AT_MOST = 12
const SHORTEST_SEARCH = 2

const boardFacts = (board: Board) => {
  const { groups, destinations, montages, outputs, storage } = board
  const remote = board.remote ?? null

  const byId = new Map(filesOf(board).map((file) => [file.id, file]))
  const jumpOf = new Map(groups.flatMap((group) => idsOf(group.files).map((id) => [id, group])))
  const groupOfFile = ({ id }: ManifestFile) => jumpOf.get(id)
  const filesNamed = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? [])
  const inUnsorted = (file: ManifestFile) => {
    const group = groupOfFile(file)
    return !file.destination && !(group && isFiled(group))
  }
  const backLabel = (files: ManifestFile[]) =>
    files.every((f) => f.copyOf)
      ? files.length === 1
        ? t`Remove this copy (⌫)`
        : t`Remove these copies (⌫)`
      : t`Remove… (⌫)`

  const freed = groups.filter((group) => group.freed)
  const edited = groups.filter((group) => !group.freed && montages[group.id]?.edit)

  const montagesOf = (who: string) =>
    groups.filter((group) => isMontage(group) && passengerOf(group) === who)
  const goneOf = ({ uploaded }: ManifestGroup) => goneFromStorage(uploaded, remote)
  const asOnStorage = (group: ManifestGroup) =>
    goneOf(group).length > 0 ? { ...group, uploaded: undefined } : group
  const emailedOn = (group: ManifestGroup) =>
    group.emailed ??
    storage?.montages.find(({ folder }) => folder === folderOnStorage(group))?.emailed ??
    null
  const finished = (group: ManifestGroup) =>
    isMontage(group) && (Boolean(group.freed) || group.done !== undefined)
  const progressOf = (group: ManifestGroup) =>
    isMontage(group)
      ? montageSteps({
          group: asOnStorage(group),
          facts: montages[group.id],
          emailed: Boolean(emailedOn(group))
        })
      : null
  const passengerProgress = (who: string) =>
    furthestBehind(montagesOf(who).flatMap((group) => progressOf(group) ?? []))
  const listed = groups.filter((group) => !finished(group))
  const delivered = new Set(groups.filter(isMontage).map(passengerOf))
  for (const group of listed.filter(isMontage)) delivered.delete(passengerOf(group))

  const numberedWith = (group: ManifestGroup) => {
    const place = placeOfGroup(group)
    return placeKey(place.kind === 'pax' ? { kind: 'montages' } : place)
  }
  const labels = new Map(
    [...new Set(groups.map(numberedWith))].flatMap((there) => [
      ...jumpLabels(groups.filter((group) => numberedWith(group) === there))
    ])
  )
  const labelOf = (group: ManifestGroup) =>
    `${labels.get(group.id) ?? group.label} · ${shortDate(startOfFiles(group.files))}`

  const passengers = [
    ...new Map(
      groups
        .filter(isMontage)
        .flatMap(({ passenger }): [string, Passenger][] =>
          passenger && hasCompletePassenger(passenger)
            ? [[passengerName(passenger), passenger]]
            : []
        )
    ).values()
  ]
  const folderFor = (destination: string) =>
    destinations.find(({ name }) => name === destination)?.path ?? null

  const find = (query: string): Found[] => {
    const q = query.trim().toLowerCase()
    if (q.length < SHORTEST_SEARCH) return []
    const known: Found[] = [
      ...passengers.map(passengerName).map((name) => ({
        key: `pax:${name}`,
        label: name,
        where: t`Montage`,
        at: { kind: 'pax', name } as const
      })),
      ...destinations.map(({ name }) => ({
        key: `dz:${name}`,
        label: name,
        where: t`Destination`,
        at: { kind: 'dz', name } as const
      })),
      ...filesOf(board).map((file) => {
        const group = groupOfFile(file)
        const at = group ? placeOfGroup(group) : placeOfLoose(file)
        const { id: fileId, filename: label } = file
        return { key: `file:${fileId}`, label, where: placeLabel(at), at, fileId }
      })
    ]
    return known.filter(({ label }) => label.toLowerCase().includes(q)).slice(0, FOUND_AT_MOST)
  }

  return {
    ...fileFacts({ outputs, remote }),
    asOnStorage,
    backLabel,
    delivered: delivered.size,
    edited: new Set(idsOf(edited)),
    emailedOn,
    filesNamed,
    find,
    finished,
    folderFor,
    frozen: new Set(idsOf(freed)),
    frozenFiles: new Set(freed.flatMap(({ files }) => idsOf(files))),
    goneOf,
    groupOfFile,
    inUnsorted,
    labelOf,
    labels,
    listed,
    montagesOf,
    passengerProgress,
    passengers,
    progressOf
  }
}

export { SHORTEST_SEARCH, boardFacts }
export type { Found }
