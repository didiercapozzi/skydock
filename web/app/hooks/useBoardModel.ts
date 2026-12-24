import { plural, t } from '@lingui/core/macro'
import {
  FREED_LOCKED,
  freeablePlace,
  idsOf,
  isMontage,
  isVideoFile,
  jumpTrim,
  passengerName,
  passengerOf
} from '@skydock/scripts/client'
import type { BusyScope, MontageStep, SendPlan } from '@skydock/scripts'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useNavigate, useOutletContext, useParams } from 'react-router'
import type { BoardDialog } from '../components/dialog-host'
import { lockReason } from '../components/file-list'
import type { Passenger } from '../components/montage-card'
import type { Destination, ManifestFile, ManifestGroup } from '../components/types'
import { setOutputRoot } from '../components/utils'
import { boardFacts } from '../helpers/boardFacts'
import {
  editHref,
  groupsIn,
  looseIn,
  placeFromParams,
  placeHref,
  placeKey,
  placeLabel,
  placeNameProblem
} from '../helpers/places'
import type { Place } from '../helpers/places'
import { openFile } from '../helpers/previewWindow'
import { useSafeSearchParams } from '../helpers/routing'
import { boardViewSchema } from '../helpers/view'
import { useBoardState } from './useBoardState'
import { useDragAndDrop } from './useDragAndDrop'
import type { Move } from './useDragAndDrop'
import { useFileView } from './useFileView'
import { useNas } from './useNas'
import { setSendPlan, useSendPlan } from './useSendPlan'

const FLASH_MS = 1800

const useBoardModel = ({
  outputDir,
  ...loaded
}: Parameters<typeof useBoardState>[0] & { outputDir: string }) => {
  setOutputRoot(outputDir)
  const [dialog, setDialog] = useState<BoardDialog>(null)
  const [transfersShown, setTransfersShown] = useState(0)
  const [picksGone, setPicksGone] = useState(0)
  const [flashPlace, setFlashPlace] = useState<string | null>(null)
  const board = useBoardState(loaded)
  const { groups, looseFiles, destinations, uploading, setNote, setProblem, save, send } = board
  const nas = useNas(board, board.hearStorage)
  const sendPlan = useSendPlan()
  const view = useFileView()
  const place = placeFromParams(useParams())
  const goTo = useNavigate()
  const { searchParams: looking } = useSafeSearchParams(boardViewSchema)
  const facts = boardFacts(board)
  const { filesNamed, folderFor, frozen, frozenFiles, inUnsorted, montagesOf, statusContext } =
    facts

  const here = placeKey(place)
  const opened = useRef(here)
  const checkOpened = useEffectEvent(() => {
    if (nas.connected) void nas.checkRemote()
  })
  useEffect(() => {
    if (opened.current === here) return
    opened.current = here
    checkOpened()
  }, [here])

  const clearSelection = () => setPicksGone((n) => n + 1)
  const pickPlace = (next: Place) => {
    clearSelection()
    goTo(placeHref(next, { kind: looking.kind }))
  }
  const flash = (target: Place) => {
    const key = placeKey(target)
    setFlashPlace(key)
    setTimeout(() => setFlashPlace((current) => (current === key ? null : current)), FLASH_MS)
  }
  const findAnything = (query: string) =>
    facts.find(query).map(({ at, fileId, ...found }) => ({
      ...found,
      go: () => {
        if (!fileId) return pickPlace(at)
        clearSelection()
        openFile(goTo, at, fileId, { kind: looking.kind })
      }
    }))

  const editJumps = (
    ids: string[],
    change: Partial<ManifestGroup>,
    places: Destination[] = destinations
  ) =>
    save({
      groups: groups
        .filter(({ id }) => ids.includes(id))
        .map((group) => ({ ...group, ...change, files: [] })),
      ...(places === destinations ? {} : { destinations: places })
    })
  const editFiles = (files: ManifestFile[]) => save({ fileUpdates: files })

  const withPlace = (name: string) =>
    destinations.some((place) => place.name === name) ? destinations : [...destinations, { name }]
  const assign = (ids: string[], destination: string | null) =>
    editJumps(
      ids,
      { destination: destination ?? undefined, montageJump: undefined, passenger: undefined },
      destination ? withPlace(destination) : destinations
    )
  const toMontage = (ids: string[], passenger: Passenger) =>
    editJumps(ids, { destination: undefined, montageJump: true, passenger })
  const setPassenger = (groupId: string, firstname: string, lastname: string) => {
    if (frozen.has(groupId)) return setProblem(FREED_LOCKED)
    void editJumps([groupId], {
      passenger: firstname || lastname ? { firstname, lastname } : undefined
    })
  }
  const renameJump = (groupId: string, name: string) => {
    if (!frozen.has(groupId)) void editJumps([groupId], { name: name.trim() || undefined })
  }
  const trimToJump = (group: ManifestGroup) => {
    if (frozen.has(group.id)) return setProblem(FREED_LOCKED)
    const clips = group.files.filter((file) => isVideoFile(file.path))
    const trimmed = clips.flatMap((file) =>
      file.moments && !lockReason(file, statusContext(file))
        ? [{ ...file, ...jumpTrim(file.moments, isMontage(group), file.cropEnd ?? null) }]
        : []
    )
    if (trimmed.length === 0)
      return setProblem(t`No clip in this jump has an exit found — trim them by hand.`)
    void editFiles(trimmed)
    const left = clips.length - trimmed.length
    setNote(
      left > 0
        ? t`${plural(trimmed.length, { one: '# clip', other: '# clips' })} trimmed to the jump — ${plural(left, { one: '# clip has', other: '# clips have' })} no exit found, and kept its trim.`
        : t`${plural(trimmed.length, { one: '# clip', other: '# clips' })} trimmed to the jump.`
    )
  }

  const addPlace = (name: string) => {
    const trimmed = name.trim()
    const places = withPlace(trimmed)
    if (!trimmed || places === destinations) return
    const problem = placeNameProblem(trimmed)
    if (problem) setProblem(problem)
    else void save({ destinations: places })
  }
  const chooseFolder = (path: string, destination: string, back: BoardDialog = null) => {
    void save({
      destinations: withPlace(destination).map((place) =>
        place.name === destination ? { ...place, path } : place
      )
    })
    setDialog(back)
  }

  const leaveIfEmptied = (gone: string[]) => {
    const emptied =
      place.kind === 'pax' &&
      montagesOf(place.name).every(({ files }) => files.every(({ id }) => gone.includes(id)))
    if (emptied && opened.current === here) pickPlace({ kind: 'sort' })
  }
  const deleteJump = (group: ManifestGroup, sure = false) => {
    if (!sure && group.files.some(({ processed }) => processed))
      return setDialog({ kind: 'delete-jump', groupId: group.id })
    clearSelection()
    void send({ intent: 'delete-jump', groupId: group.id })
  }
  const copyFiles = async (ids: string[], targetGroupId: string) => {
    const fileIds = idsOf(filesNamed(ids).filter(({ freed }) => !freed))
    if (fileIds.length === 0)
      setProblem(t`Freed from this machine — there is no file here to copy.`)
    else if (frozen.has(targetGroupId)) setProblem(FREED_LOCKED)
    else return send({ intent: 'copy-files', fileIds, targetGroupId })
    return null
  }
  const moveFiles = async (ids: string[], where: Move) => {
    if (ids.length === 0) return null
    const { targetGroupId, destination, newGroup, startsAt } = where
    clearSelection()
    if (where.copy && targetGroupId) return copyFiles(ids, targetGroupId)
    const unlocked = ids.filter((id) => !frozenFiles.has(id))
    const fileIds = idsOf(
      filesNamed(unlocked).filter((file) => !lockReason(file, statusContext(file)))
    )
    if (unlocked.length === ids.length && fileIds.length === 0)
      setProblem(
        t`On the storage already, so it cannot move — hold alt while dropping to copy it instead.`
      )
    else if (fileIds.length === 0 && targetGroupId)
      setProblem(
        `${FREED_LOCKED} ${t`Hold alt while dropping to copy it into the other jump instead.`}`
      )
    else if (fileIds.length === 0 || (targetGroupId && frozen.has(targetGroupId)))
      setProblem(FREED_LOCKED)
    else {
      const answer = await send({
        intent: 'move-files',
        fileIds,
        targetGroupId,
        destination: destination ?? undefined,
        newGroup,
        anchorEpoch: startsAt
      })
      if (answer && fileIds.length < ids.length)
        setProblem(`${FREED_LOCKED} ${t`Its files stayed where they were.`}`)
      if (answer && !destination && !targetGroupId) leaveIfEmptied(fileIds)
      return answer
    }
    return null
  }
  const sendBack = (files: ManifestFile[]) => {
    if (files.length === 0) return
    if (files.every(({ copyOf }) => copyOf)) void moveFiles(idsOf(files), { destination: null })
    else setDialog({ kind: 'remove-files', fileIds: idsOf(files) })
  }
  const removeTo = async (to: 'fresh' | 'bin', fileIds: string[]) => {
    if (to === 'fresh') return moveFiles(fileIds, { destination: null })
    clearSelection()
    if (await send({ intent: 'trash-unsorted', fileIds })) leaveIfEmptied(fileIds)
  }

  const freedMontageOf = (who: string) => {
    const held = montagesOf(who).some(({ freed }) => freed)
    if (held)
      setProblem(
        t`${who}’s montage was freed from this machine — give this one another name, such as “${who} 2”.`
      )
    return held
  }
  const sayMade = (who: string, { joining = false, copied = false, follow = true }) => {
    const made = joining ? t`Joined ${who}’s montage` : t`Made ${who}’s montage`
    setNote(copied ? `${made} — ${t`copied, the destination keeps its own`}` : made)
    flash({ kind: 'pax', name: who })
    if (follow) goTo(placeHref({ kind: 'pax', name: who }))
  }
  const nameMontage = (groupId: string, passenger: Passenger, follow = true) => {
    const who = passengerName(passenger)
    if (freedMontageOf(who)) return
    void toMontage([groupId], passenger)
    sayMade(who, { joining: montagesOf(who).some(({ id }) => id !== groupId), follow })
  }
  const montageOf = async (files: ManifestFile[], passenger: Passenger, follow = true) => {
    const who = passengerName(passenger)
    if (files.length === 0 || freedMontageOf(who)) return
    clearSelection()
    const made = await send({ intent: 'make-montage', fileIds: idsOf(files), name: who })
    if (!made) return
    sayMade(who, {
      joining: montagesOf(who).length > 0,
      copied: !files.every(inUnsorted),
      follow
    })
  }
  const nameDropped = (what: { groupId?: string; fileIds?: string[] }, passenger: Passenger) =>
    what.groupId
      ? nameMontage(what.groupId, passenger, false)
      : void montageOf(filesNamed(what.fileIds ?? []), passenger, false)
  const keptHere = (files: ManifestFile[]) =>
    files.every(inUnsorted) ? undefined : placeLabel(place)
  const montageOffer = (files: ManifestFile[]) => ({
    passengers: facts.passengers,
    keeps: keptHere(files),
    onMake: (passenger: Passenger) => void montageOf(files, passenger)
  })

  const drag = useDragAndDrop({
    groups,
    loose: looseFiles,
    labels: facts.labels,
    frozen,
    moveFiles,
    assign,
    toMontage,
    importDropped: board.importDropped,
    askRemove: (ids) => sendBack(filesNamed(ids)),
    askMontageName: (what) => setDialog({ kind: 'name-montage', ...what }),
    onFiled: (name) => flash({ kind: 'dz', name })
  })

  const openConnect = () => setDialog({ kind: 'connect' })
  const connect = async (login: Parameters<typeof nas.connect>[0]) => {
    const refused = await nas.connect(login)
    if (!refused) setDialog(null)
    return refused
  }
  const canUpload = () => {
    if (!uploading && !nas.connected) openConnect()
    return !uploading && nas.connected
  }
  const uploadPlace = (destination: string) => {
    if (!canUpload()) return
    if (folderFor(destination)) void send({ intent: 'upload-group', destination })
    else setDialog({ kind: 'folder', destination })
  }
  const askUpload = (group: ManifestGroup) => {
    if (canUpload()) setDialog({ kind: 'upload', groupId: group.id })
  }
  const askSend = (files: ManifestFile[]) => {
    if (canUpload()) setDialog({ kind: 'send', fileIds: idsOf(files) })
  }
  const confirmUpload = (group: ManifestGroup, plan: SendPlan) => {
    setDialog(null)
    void send({ intent: 'upload-montage', groupId: group.id, plan })
  }
  const confirmSend = (files: ManifestFile[], plan: SendPlan) => {
    setDialog(null)
    void send({
      intent: 'send-files',
      fileIds: idsOf(files),
      name: plan.folder || 'files',
      plan
    })
  }

  const openEditor = (group: ManifestGroup) => goTo(editHref(group.id))
  const takeStep = (group: ManifestGroup, step: MontageStep) => {
    if (step === 'Edited' || step === 'Rendered') openEditor(group)
    if (step === 'Uploaded') askUpload(group)
    if (step === 'Emailed') setDialog({ kind: 'email', groupId: group.id })
  }
  const freeMontage = async (group: ManifestGroup) => {
    setDialog(null)
    const answer = await send({ intent: 'free-montage', groupId: group.id })
    if (!answer?.freed) return
    setDialog({ kind: 'email', groupId: group.id })
    const who = passengerOf(group)
    const left = answer.groups.some((g) => isMontage(g) && passengerOf(g) === who && !g.freed)
    if (!left && opened.current === placeKey({ kind: 'pax', name: who }))
      goTo(placeHref({ kind: 'delivered' }, { kind: looking.kind }))
  }
  const cancelProcess = (scope?: BusyScope) =>
    void send({
      intent: 'cancel-process',
      jobId: (scope && board.processingOf(scope)) ?? undefined
    })

  const scopeOfPlace = (name: string) => ({
    destination: name,
    groupIds: idsOf(groupsIn({ kind: 'dz', name }, groups))
  })
  const placeHeld = (name: string) => board.busyWith(scopeOfPlace(name))
  const heldOf = (group: ManifestGroup) =>
    board.busyWith({
      groupIds: isMontage(group) ? idsOf(montagesOf(passengerOf(group))) : [group.id]
    })
  const freeableOf = (name: string) =>
    freeablePlace(
      groupsIn({ kind: 'dz', name }, groups),
      looseIn({ kind: 'dz', name }, looseFiles),
      (file) => facts.statusOf(file) === 'uploaded'
    )

  return {
    ...facts,
    board,
    nas,
    view,
    sendPlan,
    setSendPlan,
    dialog,
    setDialog,
    transfers: {
      shown: transfersShown,
      show: () => setTransfersShown((n) => n + 1),
      close: () => setTransfersShown(0)
    },
    picksGone,
    clearSelection,
    flashPlace,
    findAnything,
    pickPlace,
    drag,
    editFiles,
    trimToJump,
    setPassenger,
    renameJump,
    addPlace,
    chooseFolder,
    deleteJump,
    moveFiles,
    sendBack,
    removeTo,
    nameMontage,
    montageOf,
    nameDropped,
    montageOffer,
    keptHere,
    openConnect,
    connect,
    uploadPlace,
    askUpload,
    confirmUpload,
    askSend,
    confirmSend,
    openEditor,
    takeStep,
    freeMontage,
    cancelProcess,
    scopeOfPlace,
    placeHeld,
    heldOf,
    freeableOf
  }
}

type BoardModel = ReturnType<typeof useBoardModel>

const useBoard = () => useOutletContext<BoardModel>()

export { useBoard, useBoardModel }
export type { BoardModel }
