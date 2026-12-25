import { isWholeFrame, sameFrame } from './frameCrop'
import { lastSegment } from './paths'
import type { FileEdits, ManifestFile } from './types'

/* A clip or a photo that the board trimmed, framed or turned is not the file the camera made any more: that
   is its origin now, and what is handed over is its copy. One the board left alone is its own origin. */
const changedOnBoard = (file: FileEdits) =>
  file.cropStart != null ||
  file.cropEnd != null ||
  !isWholeFrame(file.frame) ||
  Boolean(file.rotation)

const reshapedOnBoard = (file: FileEdits) => changedOnBoard(file) || Boolean(file.reframe)

/* Everything the board keeps about how a file is to come out, absent and empty said the same way. */
const editsOf = (file: FileEdits) => ({
  cropStart: file.cropStart ?? undefined,
  cropEnd: file.cropEnd ?? undefined,
  frame: file.frame ?? undefined,
  rotation: file.rotation || undefined,
  reframe: file.reframe ?? undefined,
  follow: file.follow ?? undefined
})

const NO_EDITS = editsOf({})

const sameEdits = (one: FileEdits, other: FileEdits) => {
  const unframed = (file: FileEdits) => JSON.stringify({ ...editsOf(file), frame: undefined })
  return sameFrame(one.frame, other.frame) && unframed(one) === unframed(other)
}

/* What a montage hands over of a file is its origin: the file as it came off the camera, or, when the board
   trimmed, framed or turned it, the copy made of it. */
const handedOver = (file: ManifestFile) =>
  reshapedOnBoard(file) && file.processed
    ? {
        path: file.processed.path,
        filename: lastSegment(file.processed.path),
        size: file.processed.size
      }
    : { path: file.path, filename: file.filename, size: file.size }

export { changedOnBoard, editsOf, handedOver, NO_EDITS, reshapedOnBoard, sameEdits }
