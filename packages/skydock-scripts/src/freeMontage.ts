import { readdir } from 'node:fs/promises'
import * as path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { readContents } from './archive'
import { binFolder } from './bin'
import { handedOver } from './boardChange'
import { isMediaName } from './constants'
import { computeFileId } from './fileId'
import { copiesOwed } from './fileStatus'
import {
  markFreed,
  problemsOf,
  refuseUnproved,
  removeUnder,
  takeOffThisMachine,
  wrongOnStorage
} from './freeing'
import { uploadedFiles } from './gone'
import { nowSeconds } from './lib/clock'
import { moveFile, pathExists, statOrNull } from './lib/fs'
import { inJob } from './live'
import type { RunningJob } from './live'
import { statProcessedOutputs } from './manifest'
import { isNamedMontage, sharingFolder } from './montageArtifacts'
import { EDIT_ENDING } from './montageNames'
import type { NasSession } from './nas'
import { lastSegment } from './paths'
import { getGroupProcessedDir } from './process'
import { sendItems, slugOf } from './sending'
import type { Manifest, ManifestFile, ManifestGroup, SendPart } from './types'
import { getTrashDir, isVideoFile, mapWithLimit } from './utils'
import { passengerName } from './workspace'

type Uploaded = NonNullable<ManifestGroup['uploaded']>

type Montage = {
  group: ManifestGroup
  uploaded: Uploaded
  outputDir: string
  session: NasSession
  freeing: RunningJob
}

const wasFreed = async ({ files, uploaded }: ManifestGroup) => {
  const originals = new Set(files.map((f) => f.path))
  const made = [
    ...uploadedFiles(uploaded).map((f) => f.localPath),
    ...files.flatMap((f) => (f.processed ? [f.processed.path] : []))
  ].filter((where) => !originals.has(where))
  if (made.length === 0) return files.some((f) => f.freed)
  return !(await Promise.all(made.map(pathExists))).includes(true)
}

const wrongWithWhatCameBack = async ({ group, uploaded, session, freeing }: Montage) => {
  const present = await Promise.all(group.files.map((f) => pathExists(f.path)))
  const here = group.files.filter((f, i) => !f.freed && present[i])
  if (here.length === 0) return ['nothing of it is here to free']
  const files = uploadedFiles(uploaded)
  const inside = (uploaded.sent ?? []).flatMap(({ contents = [] }) => contents)
  const names = new Set([...files.map((f) => f.localPath), ...inside].map(lastSegment))
  const wentUp = ({ filename, id, processed }: ManifestFile) =>
    names.has(filename) || (processed?.source.id === id && processed.at <= uploaded.at)
  const strangers = await mapWithLimit(here, 4, async (file) => {
    if (!wentUp(file)) return `${file.filename} is not in what was uploaded`
    const isSame = (await computeFileId(file.path)) === file.id
    return isSame ? null : `${file.filename} is not the file that was uploaded`
  })
  return [...(await problemsOf(files, session, freeing, wrongOnStorage)), ...strangers]
}

const namesInZip = async (group: ManifestGroup, outputDir: string, parts: SendPart[]) => {
  const items = await sendItems(group, outputDir, [{ ending: 'check', parts }])
  return items.flatMap((item) => (item.zip ? item.entries.map(({ name }) => name) : []))
}

const changedSince = async (zip: string, files: ManifestFile[]) => {
  const made = (await statOrNull(zip))?.mtimeMs ?? -Infinity
  const stats = await mapWithLimit(files, 16, (file) => statOrNull(handedOver(file).path))
  return files.filter((_, i) => (stats[i]?.mtimeMs ?? Infinity) > made)
}

const VIDEOS = {
  loose: 'not every original is in the backup',
  zip: 'the backup zip',
  held: 'these originals'
}
const PHOTOS = {
  loose: 'the photos were never uploaded',
  zip: 'the photos zip',
  held: 'these photos'
}

const wrongWithOriginals = async (
  { group, uploaded, outputDir }: Montage,
  files: ManifestFile[],
  zip: Uploaded['rushes'],
  said: typeof VIDEOS
) => {
  if (files.length === 0) return null
  const names = files.map((file) => handedOver(file).filename)
  if (!zip) {
    const sent = new Set(uploadedFiles(uploaded).map((f) => path.basename(f.localPath)))
    return names.every((name) => sent.has(name)) ? null : said.loose
  }
  const held = (await readContents(zip.localPath)) ?? []
  const expected = zip.holds
    ? await namesInZip(group, outputDir, zip.holds)
    : [...names, ...held.filter((name) => !isMediaName(name))]
  if (!isDeepStrictEqual(held, expected)) return `${said.zip} does not hold exactly ${said.held}`
  const changed = (await changedSince(zip.localPath, files)).map((file) => file.filename)
  return changed.length > 0
    ? `${changed.join(', ')} changed since ${said.zip} was made — upload again`
    : null
}

const wrongWithMontage = async (montage: Montage) => {
  const { group, uploaded, session, freeing } = montage
  const { film, photos: photosZip, rushes } = uploaded
  const videos = group.files.filter((f) => isVideoFile(f.path))
  const photos = group.files.filter((f) => !isVideoFile(f.path))
  const filmWentUp = film ?? [rushes, photosZip].find((zip) => zip?.holds?.includes('film'))
  return [
    videos.length > 0 && !filmWentUp ? 'the film was never uploaded' : null,
    ...(await problemsOf(uploadedFiles(uploaded), session, freeing)),
    await wrongWithOriginals(montage, videos, rushes, VIDEOS),
    await wrongWithOriginals(montage, photos, photosZip, PHOTOS)
  ]
}

const theMontage = (manifest: Manifest, outputDir: string, groupId: string) => {
  const group = manifest.groups.find((g) => g.id === groupId)
  if (!group) throw new Error('Montage not found.')
  if (!isNamedMontage(group)) throw new Error('Only a montage can be freed.')
  if (group.freed) throw new Error('This montage is already freed from this machine.')
  const { uploaded } = group
  if (!uploaded) throw new Error('Upload this montage first — nothing of it is on the storage yet.')
  if (sharingFolder(manifest, outputDir, group).length > 1)
    throw new Error(
      'This montage has more than one jump in the same folder — only a single-jump montage can be freed.'
    )
  return { group, uploaded }
}

const refuseChanged = async (manifest: Manifest, group: ManifestGroup) => {
  const outputs = await statProcessedOutputs(manifest)
  const { length } = copiesOwed(group.files, (file) => ({ output: outputs[file.id] }))
  if (length > 0)
    throw new Error(`${length} file${length === 1 ? '' : 's'} changed since it was uploaded.`)
}

const keepEditsInBin = async (dir: string, bin: string) => {
  for (const name of await readdir(dir).catch(() => []))
    if (name.endsWith(EDIT_ENDING)) await moveFile(path.join(dir, name), path.join(bin, name))
}

const freeMontage = async ({
  manifest,
  outputDir,
  groupId,
  session,
  trashDir = getTrashDir()
}: {
  manifest: Manifest
  outputDir: string
  groupId: string
  session: NasSession
  trashDir?: string
}) => {
  const { group, uploaded } = theMontage(manifest, outputDir, groupId)
  const { files } = group
  const { dir } = getGroupProcessedDir(outputDir, group)
  const label = passengerName(group.passenger)
  const total = uploadedFiles(uploaded).length + files.length + 1
  const groupIds = [group.id]
  return inJob({ type: 'free', label, total }, async (freeing) => {
    const montage = { group, uploaded, outputDir, session, freeing }
    if (await wasFreed(group)) refuseUnproved(await wrongWithWhatCameBack(montage))
    else {
      await refuseChanged(manifest, group)
      refuseUnproved(await wrongWithMontage(montage))
    }

    const gone = await takeOffThisMachine({ manifest, outputDir, files, groupIds, freeing })
    freeing.working(lastSegment(dir))
    await keepEditsInBin(dir, binFolder(`montage-${slugOf(label) || 'montage'}`, trashDir))
    const bytes = gone.bytes + (await removeUnder(path.join(outputDir, 'processed'), dir))
    const result = { ...gone, bytes, groupIds, freed: { at: nowSeconds(), bytes } }
    markFreed(manifest, result)
    return result
  })
}

export { freeMontage }
