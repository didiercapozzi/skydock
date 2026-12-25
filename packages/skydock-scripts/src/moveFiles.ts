import { unlink } from 'node:fs/promises'
import { dropFiles, filesAmong, idsInJumps, takeFromJumps } from './boardFiles'
import { groupFromFiles, shiftGroupTo } from './clustering'
import { shotTimes } from './scan'
import type { Manifest, ManifestFile, ManifestPassenger } from './types'
import { idsOf } from './lib/words'
import { sortFilesByMtime } from './utils'
import { mergeGroups } from './workspace'

type MoveTo = {
  targetGroupId?: string
  newGroup?: boolean
  destination?: string | null
  name?: string
  startsAt?: number
  montage?: boolean
  passenger?: ManifestPassenger
}

const backToSort = (to: MoveTo) => !to.targetGroupId && !to.newGroup && !to.destination

const removeMade = ({ processed }: ManifestFile) =>
  processed && unlink(processed.path).catch(() => undefined)

const jumpCalled = (manifest: Manifest, id: string) => {
  const jump = manifest.groups.find((g) => g.id === id)
  if (!jump) throw new Error('Target jump not found.')
  return jump
}

const moveFiles = async (manifest: Manifest, ids: Set<string>, to: MoveTo) => {
  const target = to.targetGroupId ? jumpCalled(manifest, to.targetGroupId) : undefined
  const asked = filesAmong(manifest, ids)
  const ends = (file: ManifestFile) => backToSort(to) && file.copyOf !== undefined
  const moving = asked.filter((f) => !ends(f))
  if (to.newGroup && moving.length === 0)
    throw new Error('Those files are no longer in the manifest.')

  if (backToSort(to)) {
    const times = await shotTimes(moving.map((f) => f.path))
    for (const file of moving) file.mtime = times.get(file.path) || file.mtime
  }
  await Promise.all(asked.map(removeMade))
  dropFiles(manifest, new Set(idsOf(asked.filter(ends))))
  takeFromJumps(manifest, new Set(idsOf(moving)), (group) => group === target)
  for (const file of moving) {
    delete file.processed
    delete file.uploaded
    file.destination = target || to.newGroup ? undefined : (to.destination ?? undefined)
  }

  if (target) target.files = sortFilesByMtime([...target.files, ...moving])
  if (to.newGroup) {
    const group = groupFromFiles(manifest, moving, to.destination ?? undefined)!
    if (to.montage) group.montageJump = true
    if (to.passenger) group.passenger = to.passenger
    else if (to.name?.trim()) group.name = to.name.trim()
    if (to.startsAt !== undefined) shiftGroupTo(manifest, group, to.startsAt)
  }
}

const copiesOf = (manifest: Manifest, ids: Set<string>, held: Set<string>) => {
  const taken = new Set(idsOf(manifest.files))
  const asked = filesAmong(manifest, ids)
  const here = asked.filter((f) => !f.freed)
  const copies: ManifestFile[] = []
  for (const source of here) {
    if (held.has(source.path)) continue
    held.add(source.path)
    const original = source.copyOf ?? source.id
    let n = 1
    while (taken.has(`${original}~${n}`)) n++
    const id = `${original}~${n}`
    taken.add(id)
    const { processed: _p, uploaded: _u, destination: _d, ...kept } = source
    copies.push({ ...kept, id, copyOf: original })
  }
  manifest.files.push(...copies)
  return {
    copies,
    passedOver: here.length - copies.length,
    freed: asked.length - here.length
  }
}

const copyFiles = (manifest: Manifest, ids: Set<string>, targetGroupId: string) => {
  const target = jumpCalled(manifest, targetGroupId)
  const held = new Set(target.files.map((f) => f.path))
  const { copies, ...said } = copiesOf(manifest, ids, held)
  target.files = sortFilesByMtime([...target.files, ...copies])
  return { copied: copies.length, ...said }
}

const copyIntoMontage = (manifest: Manifest, ids: Set<string>, passenger: ManifestPassenger) => {
  const { copies, ...said } = copiesOf(manifest, ids, new Set())
  const group = groupFromFiles(manifest, copies)
  if (group) Object.assign(group, { montageJump: true, passenger })
  return { copied: copies.length, ...said, groupId: group?.id }
}

const deleteJump = async (manifest: Manifest, groupId: string) => {
  const group = manifest.groups.find((g) => g.id === groupId)
  if (!group) throw new Error('That jump is no longer on the board.')
  const ids = new Set(idsOf(group.files))
  await moveFiles(manifest, ids, { destination: null })
  manifest.groups = manifest.groups.filter((g) => g !== group)
  return ids.size
}

const mergeJumps = (manifest: Manifest, leftId: string, rightId: string) => {
  const before = idsInJumps(manifest)
  manifest.groups = mergeGroups(manifest.groups, leftId, rightId)
  const after = idsInJumps(manifest)
  dropFiles(manifest, new Set([...before].filter((id) => !after.has(id))))
}

export { copyFiles, copyIntoMontage, deleteJump, mergeJumps, moveFiles }
