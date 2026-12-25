import { isMontage, passengerOf } from '@skydock/scripts/client'
import { t } from '@lingui/core/macro'
import { useState } from 'react'
import type { Dropped } from '../helpers/import'
import type { ManifestFile, ManifestGroup, ManifestPassenger } from '@skydock/scripts'
import { droppedIn, fromComputer } from '../helpers/import'
import { placeKey, placeLabel, placeOfGroup, placeOfLoose, takenInto } from '../helpers/places'
import type { Place } from '../helpers/places'

type Move = {
  destination?: string | null
  targetGroupId?: string
  newGroup?: boolean
  startsAt?: number
  copy?: boolean
}

type Carried = { files: string[] } | { jump: string }

const copying = (e: React.DragEvent) => e.altKey || e.ctrlKey

const showCarried = (e: React.DragEvent | undefined, said: string) => {
  if (!e) return
  e.dataTransfer.setData('text/plain', said)
  e.dataTransfer.effectAllowed = 'copyMove'
  const chip = document.createElement('div')
  chip.className =
    'fixed -top-96 -left-96 flex max-w-72 items-center gap-2 rounded-control bg-pane/90 p-1.5 pr-3 text-body font-semibold text-ink shadow-float'
  const shown = e.currentTarget instanceof Element ? e.currentTarget.querySelector('img') : null
  if (shown) {
    const picture = shown.cloneNode() as HTMLImageElement
    picture.className = 'size-10 flex-none rounded-control object-cover'
    chip.appendChild(picture)
  }
  const name = document.createElement('span')
  name.className = 'truncate'
  name.textContent = said
  chip.appendChild(name)
  document.body.appendChild(chip)
  e.dataTransfer.setDragImage(chip, -12, -12)
  setTimeout(() => chip.remove(), 0)
}

const useDragAndDrop = ({
  groups,
  loose,
  labels,
  frozen,
  moveFiles,
  assign,
  toMontage,
  importDropped,
  askMontageName,
  askRemove,
  onFiled
}: {
  groups: ManifestGroup[]
  loose: ManifestFile[]
  labels: Map<string, string>
  frozen: Set<string>
  moveFiles: (ids: string[], where: Move) => unknown
  assign: (ids: string[], destination: string | null) => unknown
  toMontage: (ids: string[], passenger: ManifestPassenger) => unknown
  askMontageName: (what: { groupId: string } | { fileIds: string[] }) => void
  askRemove: (fileIds: string[]) => void
  importDropped: (list: Dropped[], target: string, where: string) => unknown
  onFiled: (destination: string) => void
}) => {
  const [carried, setCarried] = useState<Carried | null>(null)
  const [overTarget, setOverTarget] = useState<string | null>(null)
  const carriesFiles = carried !== null && 'files' in carried

  const startJumpDrag = (jump: string, e?: React.DragEvent) => {
    showCarried(e, labels.get(jump) ?? t`a jump`)
    setCarried({ jump })
  }

  const startFileDrag = (file: ManifestFile, picked: string[], e?: React.DragEvent) => {
    e?.stopPropagation()
    const files = picked.includes(file.id) ? picked : [file.id]
    const count = files.length
    showCarried(e, count > 1 ? t`${count} files` : file.filename)
    setCarried({ files })
  }

  const endDrag = () => {
    setOverTarget(null)
    setCarried(null)
  }

  const dropOn = (
    key: string,
    {
      takes,
      copies,
      incoming,
      land
    }: {
      takes: boolean
      copies: boolean
      incoming: { target: string; where: string } | null
      land: (what: Carried, copy: boolean) => void
    }
  ) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!takes && !(incoming && fromComputer(e))) return
      e.preventDefault()
      e.stopPropagation()
      if (copies && carriesFiles) e.dataTransfer.dropEffect = copying(e) ? 'copy' : 'move'
      setOverTarget(key)
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
      setOverTarget((current) => (current === key ? null : current))
    },
    onDrop: (e: React.DragEvent) => {
      endDrag()
      const dropped = incoming && fromComputer(e) ? droppedIn(e) : []
      if (dropped.length === 0 && !takes) return
      e.preventDefault()
      e.stopPropagation()
      if (incoming && dropped.length > 0)
        void importDropped(dropped, incoming.target, incoming.where)
      else if (carried) land(carried, copying(e))
    }
  })

  const groupDropTarget = (groupId: string) =>
    frozen.has(groupId)
      ? {}
      : dropOn(`group:${groupId}`, {
          takes: carriesFiles,
          copies: true,
          incoming: { target: `group:${groupId}`, where: labels.get(groupId) ?? t`this jump` },
          land: (what, copy) => {
            if ('files' in what) moveFiles(what.files, { targetGroupId: groupId, copy })
          }
        })

  const montageAt = (place: Place) =>
    place.kind === 'pax'
      ? groups.find((g) => isMontage(g) && passengerOf(g) === place.name)
      : undefined

  const moveTo = (place: Place, what: Carried, copy = false) => {
    const montage = montageAt(place)
    const destination = place.kind === 'dz' ? place.name : null
    const unmade = !destination && place.kind !== 'sort'
    if ('files' in what) {
      if (place.kind === 'bin') askRemove(what.files)
      else if (montage) moveFiles(what.files, { targetGroupId: montage.id, copy })
      else if (unmade) askMontageName({ fileIds: what.files })
      else moveFiles(what.files, { destination })
    } else if (montage?.passenger) toMontage([what.jump], montage.passenger)
    else if (unmade) askMontageName({ groupId: what.jump })
    else assign([what.jump], destination)
    if (destination) onFiled(destination)
  }

  const placesOf = (what: Carried) =>
    'files' in what
      ? what.files.map((id) => {
          const jump = groups.find(({ files }) => files.some((file) => file.id === id))
          const file = loose.find((one) => one.id === id)
          return jump ? placeOfGroup(jump) : file && placeOfLoose(file)
        })
      : groups.filter(({ id }) => id === what.jump).map(placeOfGroup)

  const placeDrop = (place: Place) => {
    const key = placeKey(place)
    const montage = montageAt(place)
    const target = takenInto(place, montage)
    const stays = carried && placesOf(carried).every((at) => at && placeKey(at) === key)
    const onlyFiles = place.kind === 'sort' || place.kind === 'bin'
    const closed = place.kind === 'camera' || stays || (montage && frozen.has(montage.id))
    return {
      ...(closed
        ? {}
        : dropOn(key, {
            takes: carriesFiles || (carried !== null && !onlyFiles),
            copies: montage !== undefined,
            incoming: target ? { target, where: placeLabel(place) } : null,
            land: (what, copy) => moveTo(place, what, copy)
          })),
      'data-place': key
    }
  }

  return {
    overTarget,
    startJumpDrag,
    startFileDrag,
    endDrag,
    groupDropTarget,
    placeDrop,
    moveTo
  }
}

export { useDragAndDrop }
export type { Carried, Move }
