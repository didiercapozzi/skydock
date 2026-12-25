import { clipLength, speedOf } from '@skydock/scripts/client'
import type { EditMusic, EditSource, FilmEdit } from '@skydock/scripts/client'
import {
  groupOf,
  hasItem,
  markersWithin,
  moveClip,
  patchItems,
  placeClip,
  placed,
  sameItem,
  setItemFade,
  shiftItems,
  SHORTEST,
  SHORTEST_MUSIC,
  snapBlock,
  snapPoints,
  snapTo,
  trimClip,
  trimMusicStart
} from '../helpers/filmTimeline'
import type { Grouped, Placed, Selected } from '../helpers/filmTimeline'
import type { TimelineView } from './useTimelineView'

const MOVED_FROM = 6
const SNAP_REACH = 8
const LONGEST = { text: 60, layer: 600 }
const LISTS = { clip: 'clips', music: 'music', text: 'texts', layer: 'layers' } as const

type Press = React.PointerEvent<HTMLElement>
type Changed = { edit: FilmEdit; to?: number | null }
type Side = 'fadeIn' | 'fadeOut'

const useTimelineHands = ({
  edit,
  sources,
  pps,
  at,
  picks,
  snap,
  ripple,
  view,
  onPick,
  onChange
}: {
  edit: FilmEdit
  sources: Map<string, EditSource>
  pps: number
  at: number
  picks: Selected[]
  snap: boolean
  ripple: boolean
  view: TimelineView
  onPick: (picks: Selected[]) => void
  onChange: (edit: FilmEdit) => void
}) => {
  const reach = SNAP_REACH / pps
  const pointsFor = (id: string) => snapPoints(edit, sources, at, id)
  const edgeAt = (value: number, points: number[]) => {
    const near = snap ? snapTo(points, value, reach) : value
    return { value: near, to: near === value ? null : near }
  }
  const blockAt = (id: string, start: number, length: number, marks: number[] = []) =>
    snap ? snapBlock(pointsFor(id), start, [0, length, ...marks], reach) : { start, to: null }

  const drag = (e: Press, change: (seconds: number) => Changed) =>
    view.drag(
      e,
      (seconds) => {
        const { edit: next, to } = change(seconds)
        onChange(next)
        return to
      },
      () => onChange(edit)
    )

  const grab = (e: Press, item: Selected, change: (seconds: number) => Changed) => {
    onPick([item])
    drag(e, change)
  }

  const press = (e: Press, item: Selected, change: (seconds: number) => Changed) => {
    if (!e.shiftKey) return grab(e, item, change)
    e.preventDefault()
    e.stopPropagation()
    onPick(hasItem(picks, item) ? picks.filter((one) => !sameItem(one, item)) : [...picks, item])
  }

  return {
    grab,
    moveClip: (e: Press, { clip, index, from }: Placed) => {
      const marks = markersWithin(clip).map((mark) => (mark.at - clip.start) / speedOf(clip))
      let moved = false
      e.currentTarget.focus({ preventScroll: true })
      press(e, { kind: 'clip', id: clip.id }, (seconds) => {
        moved ||= Math.abs(seconds * pps) >= MOVED_FROM
        if (!moved) return { edit }
        const { start, to } = blockAt(clip.id, from + seconds, clipLength(clip), marks)
        const passed = placed(edit).filter(
          (one) => one.index < index && (one.from + one.to) / 2 > start
        ).length
        return {
          edit:
            passed > 0
              ? moveClip(edit, clip.id, index - passed)
              : placeClip(edit, clip.id, start, ripple),
          to
        }
      })
    },
    trimClip: (e: Press, { clip }: Placed, side: 'start' | 'end') => {
      const source = sources.get(clip.name)
      const marks = (source?.marks ?? []).map((mark) => mark.at)
      grab(e, { kind: 'clip', id: clip.id }, (seconds) => {
        if (!source) return { edit }
        const { value, to } = edgeAt(clip[side] + seconds * speedOf(clip), marks)
        return { edit: trimClip(edit, clip.id, side, value, source.seconds, ripple), to }
      })
    },
    moveBlock: (e: Press, item: Grouped, one: { at: number; seconds: number }) =>
      press(e, item, (seconds) => {
        const { start, to } = blockAt(item.id, one.at + seconds, one.seconds)
        return { edit: shiftItems(edit, groupOf(edit, item), Math.max(0, start) - one.at), to }
      }),
    stretchBlock: (e: Press, item: Grouped, one: { at: number; seconds: number }) =>
      grab(e, item, (seconds) => {
        const { value, to } = edgeAt(one.at + one.seconds + seconds, pointsFor(item.id))
        const length = Math.min(LONGEST[item.kind], Math.max(SHORTEST, value - one.at))
        return { edit: patchItems(edit, [item], { seconds: length }), to }
      }),
    moveMusic: (e: Press, piece: EditMusic) => {
      const item = { kind: 'music', id: piece.id } as const
      const marks = markersWithin(piece).map((mark) => mark.at - piece.start)
      press(e, item, (seconds) => {
        const { start, to } = blockAt(piece.id, piece.at + seconds, clipLength(piece), marks)
        return { edit: patchItems(edit, [item], { at: Math.max(0, start) }), to }
      })
    },
    trimMusic: (e: Press, piece: EditMusic, side: 'start' | 'end', longest: number) => {
      const item = { kind: 'music', id: piece.id } as const
      const edge = side === 'start' ? piece.at : piece.at + clipLength(piece)
      grab(e, item, (seconds) => {
        const { value, to } = edgeAt(edge + seconds, pointsFor(piece.id))
        if (side === 'start') return { edit: trimMusicStart(edit, piece.id, value), to }
        const end = Math.max(piece.start + SHORTEST_MUSIC, value - piece.at + piece.start)
        return { edit: patchItems(edit, [item], { end: Math.min(longest, end) }), to }
      })
    },
    fade: (item: Selected, side: Side, now: number) => {
      const set = (seconds: number) =>
        setItemFade(edit, LISTS[item.kind], item.id, side, now + seconds)
      return {
        onGrab: (e: Press) =>
          grab(e, item, (seconds) => ({ edit: set(side === 'fadeIn' ? seconds : -seconds) })),
        onNudge: (seconds: number) => onChange(set(seconds))
      }
    }
  }
}

type TimelineHands = ReturnType<typeof useTimelineHands>

export { useTimelineHands }
export type { TimelineHands }
