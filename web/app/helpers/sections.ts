import { passengerOf, startOfFiles } from '@skydock/scripts/client'
import type { ManifestFile, ManifestGroup } from '../components/types'
import { dayOf, dayOfFile } from './jumps'

type DayOfFiles = { key: string; files: ManifestFile[] }

type Card =
  | { key: 'loose'; kind: 'loose'; files: ManifestFile[] }
  | { key: string; kind: 'jump'; group: ManifestGroup; label: string; files: ManifestFile[] }

const oldestFirst = (a: ManifestGroup, b: ManifestGroup) =>
  dayOf(a).localeCompare(dayOf(b)) || startOfFiles(a.files) - startOfFiles(b.files)

const jumpLabels = (groups: ManifestGroup[]) =>
  new Map(
    [...groups]
      .sort(oldestFirst)
      .map((g, i) => [g.id, passengerOf(g) || g.name || `Jump ${i + 1}`] as const)
  )

const daysOf = (groups: ManifestGroup[], loose: ManifestFile[]): DayOfFiles[] =>
  [...new Set([...groups.map(dayOf), ...loose.map(dayOfFile)])]
    .sort()
    .reverse()
    .map((day) => ({
      key: day,
      files: [
        ...groups.filter((group) => dayOf(group) === day).flatMap(({ files }) => files),
        ...loose.filter((file) => dayOfFile(file) === day)
      ]
    }))

const cardsOf = (
  groups: ManifestGroup[],
  loose: ManifestFile[],
  labels: Map<string, string>
): Card[] => [
  ...(loose.length > 0 ? [{ key: 'loose', kind: 'loose', files: loose } as const] : []),
  ...[...groups]
    .sort((a, b) => oldestFirst(b, a))
    .map((group) => ({
      key: `jump:${group.id}`,
      kind: 'jump' as const,
      group,
      label: labels.get(group.id) ?? group.label,
      files: group.files
    }))
]

export { cardsOf, daysOf, jumpLabels }
export type { Card, DayOfFiles }
