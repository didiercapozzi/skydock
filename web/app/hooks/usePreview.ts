import { isVideoFile } from '@skydock/scripts/client'
import type { ReframeKey } from '@skydock/scripts/client'
import type { FrameCrop, Rotation } from '@skydock/scripts'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import type { VideoRef } from '../components/preview-drawer'
import type { ManifestFile, ManifestGroup } from '../components/types'
import { placeHref } from '../helpers/places'
import type { Place } from '../helpers/places'
import { openFile } from '../helpers/previewWindow'
import type { BoardView } from '../helpers/view'

type CropRange = { cropStart: number | null; cropEnd: number | null }

type Draft = CropRange & {
  zoom: number
  currentTime: number
  duration: number
  frame: FrameCrop | null
  rotation: Rotation
  snapshots: ReframeKey[]
  follow: ManifestFile['follow']
}

const asItStands = (file: ManifestFile): Draft => ({
  cropStart: file.cropStart ?? null,
  cropEnd: file.cropEnd ?? null,
  zoom: 1,
  currentTime: file.cropStart ?? 0,
  duration: 0,
  frame: file.frame ?? null,
  rotation: file.rotation ?? 0,
  snapshots: file.reframe?.keys ?? [],
  follow: file.follow ?? null
})

const reframeOf = (keys: ReframeKey[]) => (keys.length > 0 ? { keys } : null)

const usePreview = ({
  groups,
  looseFiles,
  place,
  fileId,
  view,
  editFiles
}: {
  groups: ManifestGroup[]
  looseFiles: ManifestFile[]
  place: Place
  fileId: string | undefined
  view: BoardView
  editFiles: (files: ManifestFile[]) => Promise<unknown>
}) => {
  const goTo = useNavigate()
  const [drafted, setDrafted] = useState<{ id: string } & Partial<Draft>>()
  const video = useRef<VideoRef | null>(null)

  const has = ({ id }: ManifestFile) => id === fileId
  const jump = groups.find(({ files }) => files.some(has))
  const files = jump?.files ?? looseFiles.filter(has)
  const index = files.findIndex(has)
  const file = files[index]
  if (!file) return null

  const { id } = file
  const draft = { ...asItStands(file), ...(drafted?.id === id ? drafted : {}) }
  const { frame, rotation } = draft
  const edit = (next: Partial<Draft>) =>
    setDrafted((now) => ({ ...(now?.id === id ? now : {}), ...next, id }))

  const windowed = view.window === 'preview'
  const step = (by: number) => () => {
    const next = files[index + by]
    if (next) openFile(goTo, place, next.id, view)
  }

  return {
    windowed,
    jump,
    files,
    index,
    file,
    cropStart: draft.cropStart,
    cropEnd: draft.cropEnd,
    zoom: draft.zoom,
    currentTime: draft.currentTime,
    duration: draft.duration,
    frame,
    rotation,
    snapshots: draft.snapshots,
    follow: draft.follow,
    onCropChange: (range: CropRange) => edit(range),
    onZoomChange: (zoom: number) => edit({ zoom }),
    onDurationChange: (duration: number) => edit({ duration }),
    onFrameChange: (next: FrameCrop | null) => edit({ frame: next }),
    onRotate: (next: Rotation) => edit({ rotation: next }),
    onTime: (time: number) => {
      if (draft.currentTime !== time) edit({ currentTime: time })
    },
    onSeek: (time: number) => {
      edit({ currentTime: time })
      video.current?.seek(time)
    },
    onVideoRef: (ref: VideoRef) => {
      video.current = ref
    },
    onApply: async (range: CropRange) => {
      const saved = await editFiles([
        { ...file, ...range, frame, rotation, reframe: reframeOf(draft.snapshots) }
      ])
      return saved !== null
    },
    onSnapshotsChange: (snapshots: ReframeKey[]) => {
      edit({ snapshots })
      void editFiles([{ ...file, reframe: reframeOf(snapshots) }])
    },
    onFollowChange: (follow: Draft['follow']) => {
      edit({ follow })
      void editFiles([{ ...file, follow }])
    },
    onFrameApplyToJump:
      jump &&
      (() =>
        void editFiles(
          files.filter(({ path }) => isVideoFile(path)).map((one) => ({ ...one, frame }))
        )),
    onRotationApplyToJump:
      jump &&
      (() =>
        void editFiles(
          files
            .filter(({ path }) => isVideoFile(path) === isVideoFile(file.path))
            .map((one) => ({ ...one, rotation }))
        )),
    onPrevious: step(-1),
    onNext: step(1),
    onClose: () => {
      if (windowed) window.close()
      else goTo(placeHref(place, view))
    }
  }
}

export { usePreview }
