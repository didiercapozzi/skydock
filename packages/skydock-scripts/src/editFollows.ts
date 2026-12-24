import { editPathOf, readOrSetAside, saveEdit } from './filmEdit'
import { pathExists } from './lib/fs'
import { montageClips } from './montageClips'
import { getGroupProcessedDir } from './process'
import { renamedAs, renameEditedMontage } from './renameMontage'
import { sharingFolder } from './resetMontage'
import { isNamedMontage } from './montageArtifacts'
import type { Manifest, ManifestGroup } from './types'

/* A time corrected on a montage that has an edit changes the names the montage goes by: its folder and its
   edit go to the new ones, and the edit calls each clip by what the montage calls it now. */
const editsFollow = async ({
  outputDir,
  were,
  manifest
}: {
  outputDir: string
  were: ManifestGroup[]
  manifest: Manifest
}) => {
  for (const after of manifest.groups) {
    const before = were.find((group) => group.id === after.id)
    if (!before || !isNamedMontage(after)) continue
    if (!(await pathExists(editPathOf(outputDir, before)))) continue
    const called = montageClips(before, outputDir)
    const sharing = sharingFolder({ ...manifest, groups: were }, outputDir, before)
    const files = [
      ...manifest.files,
      ...manifest.groups.filter((g) => sharing.some((s) => s.id === g.id)).flatMap((g) => g.files)
    ]
    const refused = await renameEditedMontage({ outputDir, before, after, sharing, files })
    if (refused) return refused
    const from = getGroupProcessedDir(outputDir, before).baseName
    const to = getGroupProcessedDir(outputDir, after).baseName
    const calls = new Map(montageClips(after, outputDir).map((clip) => [clip.key, clip.name]))
    const names = new Map(
      called.map((clip) => [renamedAs(clip.name, from, to), calls.get(clip.key)])
    )
    const where = editPathOf(outputDir, after)
    const { edit } = await readOrSetAside(outputDir, where)
    if (edit)
      await saveEdit(where, {
        ...edit,
        clips: edit.clips.map((clip) => ({ ...clip, name: names.get(clip.name) ?? clip.name }))
      })
  }
  return null
}

export { editsFollow }
