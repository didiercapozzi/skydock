import { filesOfPlace } from './boardFiles'
import type { Manifest } from './types'

const removeDestination = (manifest: Manifest, name: string) => {
  const jumps = manifest.groups.filter((group) => group.destination === name)
  const loose = manifest.files.filter((file) => file.destination === name)
  for (const file of filesOfPlace(manifest, name)) delete file.processed
  for (const filed of [...jumps, ...loose]) delete filed.destination
  manifest.destinations = (manifest.destinations ?? []).filter(
    (destination) => destination.name !== name
  )
  return { jumps: jumps.length, loose: loose.length }
}

const hasDestination = (manifest: Manifest, name: string) =>
  (manifest.destinations ?? []).some((destination) => destination.name === name) ||
  [...manifest.groups, ...manifest.files].some((filed) => filed.destination === name)

const keepBackupAsPlace = (manifest: Manifest, backupFolder: string) => {
  const places = manifest.destinations ?? []
  if (places.some((place) => place.path === backupFolder)) return false
  let name = 'Backup'
  for (let n = 2; places.some((place) => place.name === name); n++) name = `Backup ${n}`
  manifest.destinations = [...places, { name, path: backupFolder }]
  return true
}

export { hasDestination, keepBackupAsPlace, removeDestination }
