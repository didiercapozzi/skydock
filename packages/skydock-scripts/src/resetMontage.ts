import { rm } from 'node:fs/promises'
import * as path from 'node:path'
import { NO_EDITS } from './boardChange'
import { dropFiles, filesAmong } from './boardFiles'
import { getGroupProcessedDir, isFlatGroup } from './process'
import { getCutProxyDir } from './proxy'
import { shotTimes } from './scan'
import { keepEdit } from './projectHistory'
import { isNamedMontage, montageArtifacts } from './montageArtifacts'
import { editNameOf } from './montageNames'
import type { Manifest, ManifestGroup } from './types'
import { idsOf } from './lib/words'

const sharingFolder = (manifest: Manifest, outputDir: string, group: ManifestGroup) => {
  const dir = getGroupProcessedDir(outputDir, group).dir
  return manifest.groups.filter(
    (g) => isNamedMontage(g) && !isFlatGroup(g) && getGroupProcessedDir(outputDir, g).dir === dir
  )
}

const removable = (outputDir: string, dir: string) => {
  const root = path.resolve(outputDir, 'processed')
  const target = path.resolve(dir)
  return target.startsWith(`${root}${path.sep}`) && target !== root
}

const forgetUpload = (jump: ManifestGroup) => {
  delete jump.uploaded
  delete jump.emailed
}

const takeBack = async (
  manifest: Manifest,
  outputDir: string,
  groupId: string,
  forget: boolean
) => {
  const group = manifest.groups.find((g) => g.id === groupId)
  if (!group) throw new Error('Montage not found.')
  if (!isNamedMontage(group)) throw new Error('Only a named montage can be reset or deleted.')
  const jumps = sharingFolder(manifest, outputDir, group)
  if (jumps.some((j) => j.freed))
    throw new Error('This montage lives only on the storage now — there is nothing here to reset.')
  const { dir, baseName } = getGroupProcessedDir(outputDir, group)
  if (!removable(outputDir, dir)) throw new Error(`Refusing to delete ${dir}.`)

  const files = filesAmong(manifest, new Set(jumps.flatMap((j) => idsOf(j.files))))
  const times = forget ? await shotTimes(files.map((f) => f.path)) : null

  await keepEdit(outputDir, dir, baseName)
  await rm(dir, { recursive: true, force: true })
  await Promise.all(
    jumps.map((jump) => rm(getCutProxyDir(outputDir, jump.id), { recursive: true, force: true }))
  )
  for (const file of files) {
    delete file.processed
    delete file.uploaded
    if (times) Object.assign(file, NO_EDITS, { mtime: times.get(file.path) ?? file.mtime })
  }
  if (forget) {
    manifest.groups = manifest.groups.filter((g) => !jumps.includes(g))
    dropFiles(manifest, new Set(idsOf(files.filter((f) => f.copyOf))))
  } else
    for (const jump of jumps) {
      forgetUpload(jump)
      delete jump.done
    }
  return { groupIds: idsOf(jumps) }
}

const startEditAgain = async (manifest: Manifest, outputDir: string, groupId: string) => {
  const group = manifest.groups.find((g) => g.id === groupId)
  if (!group || !isNamedMontage(group)) throw new Error('Montage not found.')
  if (group.freed)
    throw new Error('This montage lives only on the storage now — there is no edit here.')
  const found = await montageArtifacts(outputDir, group)
  if (!found.edit) throw new Error('This montage has no edit to start again.')
  await keepEdit(outputDir, found.dir, found.baseName)
  await rm(path.join(found.dir, editNameOf(found.baseName)), { force: true })
  return { groupIds: [group.id] }
}

const resetMontage = (manifest: Manifest, outputDir: string, groupId: string) =>
  takeBack(manifest, outputDir, groupId, false)

const deleteMontage = (manifest: Manifest, outputDir: string, groupId: string) =>
  takeBack(manifest, outputDir, groupId, true)

export { deleteMontage, forgetUpload, resetMontage, sharingFolder, startEditAgain }
