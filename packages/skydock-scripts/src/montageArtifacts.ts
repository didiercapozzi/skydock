import { editsOf } from './boardChange'
import { readdir } from 'node:fs/promises'
import * as path from 'node:path'
import { getGroupProcessedDir } from './process'
import type { Manifest, ManifestGroup } from './types'
import { mtimeSeconds, statOrNull } from './lib/fs'
import { mediaSeconds } from './lib/media'
import { editNameOf, filmNameOf } from './montageNames'
import { mapWithLimit } from './utils'
import { hasCompletePassenger, isMontage } from './workspace'

const isNamedMontage = (group: ManifestGroup) =>
  isMontage(group) && hasCompletePassenger(group.passenger)

const montageArtifacts = async (outputDir: string, group: ManifestGroup) => {
  const { dir, baseName } = getGroupProcessedDir(outputDir, group)
  const entries: string[] = await readdir(dir).catch(() => [])
  const stat = await statOrNull(path.join(dir, filmNameOf(baseName)))
  return {
    dir,
    baseName,
    edit: entries.includes(editNameOf(baseName)),
    film: stat ? { size: stat.size, mtime: mtimeSeconds(stat) } : null,
    strayFilms: entries.filter((e) => e.endsWith('.mp4') && e !== filmNameOf(baseName))
  }
}

const sharingFolder = (manifest: Manifest, outputDir: string, group: ManifestGroup) => {
  const { dir } = getGroupProcessedDir(outputDir, group)
  return manifest.groups.filter(
    (one) => isNamedMontage(one) && getGroupProcessedDir(outputDir, one).dir === dir
  )
}

type Artifacts = Awaited<ReturnType<typeof montageArtifacts>>

const filmOf = ({ dir, baseName }: Artifacts) => path.join(dir, filmNameOf(baseName))

const lengths = new Map<string, number | null>()

const secondsOf = (found: Artifacts) => {
  if (!found.film) return null
  const key = `${filmOf(found)}\0${found.film.size}\0${found.film.mtime}`
  if (!lengths.has(key)) {
    lengths.set(key, null)
    void mediaSeconds(filmOf(found)).then((exact) => lengths.set(key, exact && Math.round(exact)))
  }
  return lengths.get(key) ?? null
}

const hasEdit = async (outputDir: string, group: ManifestGroup) =>
  isNamedMontage(group) && (await montageArtifacts(outputDir, group)).edit

const LOOKED_AT_ONCE = 16

const editedShape = (group: ManifestGroup) =>
  JSON.stringify({
    label: group.label,
    day: group.day ?? null,
    destination: group.destination ?? null,
    passenger: group.passenger
      ? [group.passenger.firstname.trim(), group.passenger.lastname.trim()]
      : null,
    files: group.files.map((f) => [f.id, f.mtime, editsOf(f)])
  })

const sameEditedGroup = (a: ManifestGroup, b: ManifestGroup) => editedShape(a) === editedShape(b)

const factOf = (found: Artifacts) => ({
  edit: found.edit,
  film: found.film && {
    ...found.film,
    seconds: secondsOf(found),
    path: filmOf(found)
  },
  baseName: found.baseName
})

const statMontageArtifacts = async (manifest: Manifest, outputDir: string) => {
  const named = manifest.groups.filter(isNamedMontage)
  const founds = await mapWithLimit(named, LOOKED_AT_ONCE, (g) => montageArtifacts(outputDir, g))
  return Object.fromEntries(named.map((g, i) => [g.id, factOf(founds[i]!)]))
}

export {
  factOf,
  filmNameOf,
  hasEdit,
  isNamedMontage,
  sameEditedGroup,
  sharingFolder,
  statMontageArtifacts,
  montageArtifacts,
  secondsOf
}
