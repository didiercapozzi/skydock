import { hasCompletePassenger, isVideoFile } from '@skydock/scripts/client'
import type { ReframeKey } from '@skydock/scripts/client'
import type { FrameCrop, JumpMoments, ManifestFile, Moment, Rotation } from '@skydock/scripts'
import { useNavigate, useParams } from 'react-router'
import { lockReason, shownStatus } from '../components/file-status'
import { placeFromParams, placeHref } from '../helpers/places'
import { openFile } from '../helpers/previewWindow'
import { useSafeSearchParams } from '../helpers/routing'
import type { Crop } from '../helpers/trim'
import { boardViewSchema } from '../helpers/view'
import { useBoard } from './useBoardModel'
import type { Follow } from './useSnapshots'
import { useStateOf } from './useStateOf'

type Draft = Crop & {
  frame: FrameCrop | null
  rotation: Rotation
  currentTime: number
  duration: number
  moments: JumpMoments | null
}

const lookOf = (file: ManifestFile) => ({
  frame: file.frame ?? null,
  rotation: file.rotation ?? 0,
  cropStart: file.cropStart ?? null,
  cropEnd: file.cropEnd ?? null
})

const usePreview = () => {
  const { board, editFiles, statusContext } = useBoard()
  const { groups, looseFiles, proxies, send } = board
  const goTo = useNavigate()
  const address = useParams()
  const { searchParams: view } = useSafeSearchParams(boardViewSchema)
  const [draft, setDraft] = useStateOf<Partial<Draft>>(address.fileId, {})
  const edit = (next: Partial<Draft>) => setDraft((now) => ({ ...now, ...next }))

  const has = ({ id }: ManifestFile) => id === address.fileId
  const jump = groups.find(({ files }) => files.some(has))
  const files = jump?.files ?? looseFiles.filter(has)
  const index = files.findIndex(has)
  const file = files[index]
  if (!file) return null

  const { frame, rotation, cropStart, cropEnd } = { ...lookOf(file), ...draft }
  const moments = draft.moments ?? file.moments
  const place = placeFromParams(address)
  const windowed = view.window === 'preview'
  const context = statusContext(file)
  const isVideo = isVideoFile(file.path)
  const fileIds = [file.id]
  const step = (by: number) => () => {
    const next = files[index + by]
    if (next) openFile(goTo, place, next.id, view)
  }
  const giveToJump = (kind: ManifestFile[], change: Partial<ManifestFile>) =>
    void editFiles(kind.map((one) => ({ ...one, ...change })))

  return {
    windowed,
    files: files.map((one) => (one === file ? { ...file, moments } : one)),
    index,
    status: shownStatus(file, context),
    proxy: proxies[file.path],
    locked: lockReason(file, context),
    montage: hasCompletePassenger(jump?.passenger),
    cropStart,
    cropEnd,
    onCropChange: (crop: Crop) => edit(crop),
    frame,
    onFrameChange: (next: FrameCrop | null) => edit({ frame: next }),
    onFrameApplyToJump:
      jump &&
      (() =>
        giveToJump(
          files.filter(({ path }) => isVideoFile(path)),
          { frame }
        )),
    rotation,
    onRotate: (next: Rotation) => edit({ rotation: next }),
    onRotationApplyToJump:
      jump &&
      (() =>
        giveToJump(
          files.filter(({ path }) => isVideoFile(path) === isVideo),
          { rotation }
        )),
    currentTime: draft.currentTime ?? file.cropStart ?? 0,
    duration: draft.duration ?? 0,
    onSeek: (currentTime: number) => edit({ currentTime }),
    onTime: (currentTime: number) => edit({ currentTime }),
    onDurationChange: (duration: number) => edit({ duration }),
    snapshots: file.reframe?.keys,
    onSnapshotsChange: (keys: ReframeKey[]) =>
      void editFiles([{ ...file, reframe: keys.length > 0 ? { keys } : null }]),
    follow: file.follow,
    onFollowChange: (follow: Follow | null) => void editFiles([{ ...file, follow }]),
    onMomentChange: (which: Moment, seconds: number) =>
      moments && edit({ moments: { ...moments, [which]: seconds } }),
    onMomentDrop: async (which: Moment, seconds: number) => {
      await send({ intent: 'set-moment', fileIds, moment: { which, seconds } })
      edit({ moments: undefined })
    },
    onMomentsReset: () => void send({ intent: 'reset-moments', fileIds }),
    onMomentsRedo: () => void send({ intent: 'redo-moments', fileIds }),
    onPlayOutside: file.freed ? undefined : () => void send({ intent: 'play-file', fileIds }),
    onApply: async () =>
      (await editFiles([{ ...file, cropStart, cropEnd, frame, rotation }])) !== null,
    onPrevious: step(-1),
    onNext: step(1),
    onClose: () => {
      if (windowed) window.close()
      else goTo(placeHref(place, view))
    }
  }
}

export { usePreview }
