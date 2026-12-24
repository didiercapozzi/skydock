import {
  clipLength,
  fadeInto,
  filmLength,
  heardSpans,
  musicCrossfadeOf,
  speedOf,
  timelineEnd
} from '@skydock/scripts/client'
import type {
  EditClip,
  EditLayer,
  EditMarker,
  EditMusic,
  EditSource,
  EditText,
  ReframeKey,
  FilmEdit
} from '@skydock/scripts/client'
import type { FrameCrop, Rotation } from '@skydock/scripts'

const SHORTEST = 0.5
const SHORTEST_MUSIC = 1
const HAIR = 1e-6
const TILE_LOOP = 4
const FADE = { default: 1, least: 0.2, most: 3, shortest: 0.4 }

type Item = EditClip | EditMusic | EditText | EditLayer
type Selected = { kind: 'clip' | 'music' | 'text' | 'layer'; id: string }
type Grouped = { kind: 'text' | 'layer'; id: string }
type FadeKind = 'clips' | 'music' | 'texts' | 'layers'

type Placed = { clip: EditClip; index: number; from: number; to: number }

const isGrouped = (one: Selected): one is Grouped => one.kind === 'text' || one.kind === 'layer'

const sameItem = (a: Selected, b: Selected) => a.kind === b.kind && a.id === b.id

const hasItem = (items: Selected[], one: Selected) => items.some((other) => sameItem(other, one))

const itemsOf = (edit: FilmEdit) => [
  ...edit.clips.map((item) => ({ kind: 'clip' as const, id: item.id, item })),
  ...edit.music.map((item) => ({ kind: 'music' as const, id: item.id, item })),
  ...edit.texts.map((item) => ({ kind: 'text' as const, id: item.id, item })),
  ...(edit.layers ?? []).map((item) => ({ kind: 'layer' as const, id: item.id, item }))
]

const itemOf = (edit: FilmEdit, wanted: Selected): Item | undefined =>
  itemsOf(edit).find((one) => sameItem(one, wanted))?.item

const newItems = (before: FilmEdit, after: FilmEdit): Selected[] => {
  const had = itemsOf(before)
  return itemsOf(after)
    .filter((one) => !hasItem(had, one))
    .map(({ kind, id }) => ({ kind, id }))
}

const mapItems = (
  edit: FilmEdit,
  change: <T extends Item>(one: T, kind: Selected['kind']) => T
): FilmEdit => ({
  ...edit,
  clips: edit.clips.map((one) => change(one, 'clip')),
  music: edit.music.map((one) => change(one, 'music')),
  texts: edit.texts.map((one) => change(one, 'text')),
  ...(edit.layers ? { layers: edit.layers.map((one) => change(one, 'layer')) } : {})
})

const changeItems = (
  edit: FilmEdit,
  items: Selected[],
  change: <T extends Item>(one: T) => T
): FilmEdit =>
  mapItems(edit, (one, kind) => (hasItem(items, { kind, id: one.id }) ? change(one) : one))

const lengthOf = (one: Item) => ('seconds' in one ? one.seconds : clipLength(one))

const placed = (edit: FilmEdit) => {
  let at = 0
  return edit.clips.map((clip, index) => {
    at += (clip.gap ?? 0) - fadeInto(edit.clips, index)
    const from = at
    at += clipLength(clip)
    return { clip, index, from, to: at } satisfies Placed
  })
}

const newestAt = (all: Placed[], t: number) =>
  all.filter((one) => t >= one.from && t < one.to).at(-1)

const clipAt = (edit: FilmEdit, t: number) => {
  const all = placed(edit)
  const last = all.at(-1)
  return newestAt(all, t) ?? (last && t === last.to ? last : null)
}

const fadeAt = (edit: FilmEdit, t: number) => {
  const all = placed(edit)
  const into = newestAt(all, t)
  const out = into && all[into.index - 1]
  return into && out && t < out.to
    ? { out, into, mix: (t - into.from) / (out.to - into.from) }
    : null
}

const offsetOf = (clip: EditClip) => (clip.gap ?? 0) - (clip.fade ?? 0)

const joined = (clip: EditClip, offset: number): EditClip => {
  const { gap: _, fade: __, ...bare } = clip
  return offset > 0 ? { ...bare, gap: offset } : offset < 0 ? { ...bare, fade: -offset } : bare
}

const fitFades = (edit: FilmEdit, before: FilmEdit | undefined, ripple: boolean) => {
  const was = new Map(before?.clips.map((clip, index) => [clip.id, before.clips[index - 1]?.id]))
  const fitted = {
    ...edit,
    clips: edit.clips.map((clip, index) => {
      if (!clip.fade) return clip
      const kept = !before || was.get(clip.id) === edit.clips[index - 1]?.id
      const fade = kept ? fadeInto(edit.clips, index) : 0
      return fade === clip.fade ? clip : joined(clip, -fade)
    })
  }
  return placed(edit).reduceRight((all, one) => {
    const index = before ? before.clips.findIndex((clip) => clip.id === one.clip.id) : -1
    const had = fadeInto(index < 0 ? edit.clips : before!.clips, index < 0 ? one.index : index)
    return rippleBy(all, one.from, had - fadeInto(all.clips, one.index), ripple)
  }, fitted)
}

const setItemFade = (
  edit: FilmEdit,
  kind: FadeKind,
  id: string,
  side: 'fadeIn' | 'fadeOut',
  seconds: number
): FilmEdit => {
  const items: Item[] = edit[kind] ?? []
  const one = items.find((item) => item.id === id)
  if (!one) return edit
  const value = Math.min(Math.max(0, Math.round(seconds * 10) / 10), lengthOf(one) / 2)
  return {
    ...edit,
    [kind]: items.map((item) => (item.id === id ? { ...item, [side]: value } : item))
  }
}

const fadesTooLong = (one: Item) => Math.max(one.fadeIn ?? 0, one.fadeOut ?? 0) > lengthOf(one) / 2

const heldToHalf = <T extends Item>(one: T): T => {
  const half = lengthOf(one) / 2
  return {
    ...one,
    ...(one.fadeIn === undefined ? {} : { fadeIn: Math.min(one.fadeIn, half) }),
    ...(one.fadeOut === undefined ? {} : { fadeOut: Math.min(one.fadeOut, half) })
  }
}

const fitItemFades = (edit: FilmEdit): FilmEdit =>
  itemsOf(edit).some(({ item }) => fadesTooLong(item))
    ? mapItems(edit, (one) => (fadesTooLong(one) ? heldToHalf(one) : one))
    : edit

const setClipFrame = (
  edit: FilmEdit,
  id: string,
  frame: FrameCrop | null,
  rotation: Rotation,
  reframe: ReframeKey[] | null = null
): FilmEdit => ({
  ...edit,
  clips: edit.clips.map((clip) => {
    if (clip.id !== id) return clip
    const { frame: _frame, rotation: _rotation, reframe: _reframe, follow, ...bare } = clip
    return {
      ...bare,
      ...(frame ? { frame } : {}),
      ...(rotation ? { rotation } : {}),
      ...(reframe ? { reframe: { keys: reframe }, ...(follow ? { follow } : {}) } : {})
    }
  })
})

const unturnedFrame = (frame: FrameCrop, rotation: Rotation) => {
  const { x, y, width, height } = frame
  return rotation === 90
    ? { x: y, y: 1 - x - width, width: height, height: width }
    : rotation === 180
      ? { x: 1 - x - width, y: 1 - y - height, width, height }
      : rotation === 270
        ? { x: 1 - y - height, y: x, width: height, height: width }
        : { x, y, width, height }
}

const lookGeometry = (
  source: { width: number; height: number },
  rotation: Rotation,
  frame: FrameCrop | null,
  stage: { width: number; height: number }
) => {
  const turned = rotation % 180 !== 0 ? { width: source.height, height: source.width } : source
  const box = frame ?? { x: 0, y: 0, width: 1, height: 1 }
  const scale = Math.min(
    stage.width / (box.width * turned.width),
    stage.height / (box.height * turned.height)
  )
  return {
    width: source.width * scale,
    height: source.height * scale,
    dx: -(box.x + box.width / 2 - 0.5) * turned.width * scale,
    dy: -(box.y + box.height / 2 - 0.5) * turned.height * scale
  }
}

type MarkKind = 'clips' | 'music'

const withMarkers = (
  edit: FilmEdit,
  kind: MarkKind,
  id: string,
  markers: EditMarker[]
): FilmEdit => ({
  ...edit,
  [kind]: (edit[kind] as Array<EditClip | EditMusic>).map((one) => {
    if (one.id !== id) return one
    const { markers: _, ...rest } = one
    return markers.length > 0 ? { ...rest, markers } : rest
  })
})

const markersWithin = (one: { start: number; end: number; markers?: EditMarker[] | undefined }) =>
  (one.markers ?? []).filter((mark) => mark.at >= one.start && mark.at <= one.end)

const markersOf = (edit: FilmEdit, kind: MarkKind, id: string) =>
  (edit[kind] as Array<EditClip | EditMusic>).find((one) => one.id === id)?.markers ?? []

const addMarkers = (
  edit: FilmEdit,
  kind: MarkKind,
  id: string,
  fresh: Array<{ label: string; at: number }>
) =>
  withMarkers(
    edit,
    kind,
    id,
    fresh
      .reduce(
        (taken, one) => [...taken, { id: nextId('mark', taken), ...one }],
        markersOf(edit, kind, id)
      )
      .sort((a, b) => a.at - b.at)
  )

const addMarkerAt = (
  edit: FilmEdit,
  picked: { kind: string; id: string } | null,
  at: number,
  label: string
): FilmEdit | null => {
  if (picked?.kind === 'music') {
    const piece = edit.music.find((one) => one.id === picked.id)
    return piece && at >= piece.at && at <= piece.at + clipLength(piece)
      ? addMarkers(edit, 'music', piece.id, [{ label, at: piece.start + at - piece.at }])
      : null
  }
  const here =
    picked?.kind === 'clip'
      ? placed(edit).find((one) => one.clip.id === picked.id)
      : clipAt(edit, at)
  if (!here || at < here.from - HAIR || at > here.to + HAIR) return null
  const { id, start, end } = here.clip
  const local = Math.min(end, Math.max(start, start + (at - here.from) * speedOf(here.clip)))
  return addMarkers(edit, 'clips', id, [{ label, at: local }])
}

const markersNear = (edit: FilmEdit, picked: Selected | undefined) => {
  const own = picked && itemOf(edit, picked)
  const near = own && 'start' in own ? [own] : edit.clips
  return near.flatMap((one) => one.markers ?? [])
}

const renameMarker = (edit: FilmEdit, kind: MarkKind, id: string, markId: string, label: string) =>
  withMarkers(
    edit,
    kind,
    id,
    markersOf(edit, kind, id).map((mark) => (mark.id === markId ? { ...mark, label } : mark))
  )

const removeMarker = (edit: FilmEdit, kind: MarkKind, id: string, markId: string) =>
  withMarkers(
    edit,
    kind,
    id,
    markersOf(edit, kind, id).filter((mark) => mark.id !== markId)
  )

const IMPORTED_APART = 0.05

const importMarkers = (
  edit: FilmEdit,
  sources: Map<string, EditSource>,
  id: string | null,
  name: (which: EditSource['marks'][number]['which']) => string
) =>
  edit.clips.reduce((all, clip) => {
    if (id !== null && clip.id !== id) return all
    const have = markersOf(all, 'clips', clip.id)
    const fresh = (sources.get(clip.name)?.marks ?? [])
      .filter(
        (mark) =>
          mark.at >= clip.start &&
          mark.at <= clip.end &&
          !have.some((one) => Math.abs(one.at - mark.at) < IMPORTED_APART)
      )
      .map((mark) => ({ label: name(mark.which), at: mark.at }))
    return fresh.length === 0 ? all : addMarkers(all, 'clips', clip.id, fresh)
  }, edit)

const markerTimes = (edit: FilmEdit, skip?: string) => [
  ...placed(edit)
    .filter(({ clip }) => clip.id !== skip)
    .flatMap(({ clip, from }) =>
      markersWithin(clip).map((mark) => from + (mark.at - clip.start) / speedOf(clip))
    ),
  ...edit.music
    .filter((piece) => piece.id !== skip)
    .flatMap((piece) => markersWithin(piece).map((mark) => piece.at + mark.at - piece.start))
]

const groupedItems = (edit: FilmEdit) =>
  itemsOf(edit).flatMap((one) =>
    one.kind === 'text' || one.kind === 'layer'
      ? [{ kind: one.kind, id: one.id, group: one.item.group }]
      : []
  )

const groupOf = (edit: FilmEdit, item: Grouped): Grouped[] => {
  const all = groupedItems(edit)
  const group = all.find((one) => sameItem(one, item))?.group
  return group === undefined
    ? [item]
    : all.filter((one) => one.group === group).map(({ kind, id }) => ({ kind, id }))
}

const withGroups = <T extends Selected>(edit: FilmEdit, items: T[]) =>
  items
    .flatMap((one): Array<T | Grouped> => (isGrouped(one) ? groupOf(edit, one) : [one]))
    .filter((one, at, all) => all.findIndex((other) => sameItem(other, one)) === at)

const groupItems = (edit: FilmEdit, items: Grouped[]): FilmEdit => {
  const members = withGroups(edit, items)
  if (members.length < 2) return edit
  const taken = groupedItems(edit).flatMap((one) => (one.group ? [{ id: one.group }] : []))
  const group = nextId('group', taken)
  return changeItems(edit, members, (one) => ({ ...one, group }))
}

const ungroup = (edit: FilmEdit, item: Grouped): FilmEdit => {
  const members = groupOf(edit, item)
  const alone = <T extends EditText | EditLayer>(kind: Grouped['kind'], ones: T[]) =>
    ones.map((one) => {
      if (!hasItem(members, { kind, id: one.id })) return one
      const { group: _, ...rest } = one
      return rest
    })
  return {
    ...edit,
    texts: alone('text', edit.texts),
    ...(edit.layers ? { layers: alone('layer', edit.layers) } : {})
  }
}

const shiftItems = (edit: FilmEdit, items: Grouped[], seconds: number): FilmEdit => {
  const starts = items.flatMap((item) => {
    const one = itemOf(edit, item)
    return one && 'at' in one ? [one.at] : []
  })
  const by = Math.max(seconds, -Math.min(...starts))
  return changeItems(edit, items, (one) => ('at' in one ? { ...one, at: one.at + by } : one))
}

const share = (value: number) => Math.min(1, Math.max(0, value))

const moveLook = (edit: FilmEdit, item: Grouped, x: number, y: number): FilmEdit => {
  const moved = itemOf(edit, item)
  if (!moved || !('x' in moved)) return edit
  const [dx, dy] = [x - moved.x, y - moved.y]
  return changeItems(edit, groupOf(edit, item), (one) =>
    'x' in one ? { ...one, x: share(one.x + dx), y: share(one.y + dy) } : one
  )
}

const patchItems = (edit: FilmEdit, items: Selected[], patch: Record<string, unknown>): FilmEdit =>
  changeItems(edit, items, (one) => ({ ...one, ...patch }))

const OWN = new Set(['text', 'name', 'at', 'seconds', 'x', 'y'])

const likeThese = (edit: FilmEdit, items: Selected[]) =>
  withGroups(edit, items).filter((one) => items.some((item) => item.kind === one.kind))

const changeLike = (
  edit: FilmEdit,
  item: Grouped,
  change: Record<string, unknown>,
  also: Selected[]
): FilmEdit => {
  const likes = likeThese(edit, [item, ...also]).filter((one) => one.kind === item.kind)
  const shared = Object.fromEntries(Object.entries(change).filter(([key]) => !OWN.has(key)))
  return patchItems(patchItems(edit, likes, shared), [item], change)
}

const withoutItems = (edit: FilmEdit, items: Selected[]): FilmEdit => {
  const { layers = [], ...rest } = edit
  const staying = <T extends Item>(kind: Selected['kind'], ones: T[]) =>
    ones.filter(({ id }) => !hasItem(items, { kind, id }))
  const kept = staying('layer', layers)
  return {
    ...rest,
    music: staying('music', edit.music),
    texts: staying('text', edit.texts),
    ...(kept.length > 0 ? { layers: kept } : {})
  }
}

const heardIn = (edit: FilmEdit, sources: Map<string, EditSource>) =>
  heardSpans(edit, (clip) => sources.get(clip.name)?.sound === true)

const layerRows = (layers: Stretch[]) => {
  const ends: number[] = []
  const rows = new Map<string, number>()
  for (const layer of [...layers].sort((a, b) => a.at - b.at)) {
    const free = ends.findIndex((end) => end <= layer.at + HAIR)
    const row = free < 0 ? ends.length : free
    ends[row] = layer.at + layer.seconds
    rows.set(layer.id, row)
  }
  return rows
}

type Overlap = {
  kind: 'clips' | 'music'
  /* the item that comes in over the other: it is the one picked to change the transition */
  id: string
  beforeId: string
  at: number
  seconds: number
  /* faded one into the other, or — music only — both heard as they are */
  crossfade: boolean
}

/* Where two items of a track are on at the same moment, whatever the track draws them as: two clips share
   only what they crossfade over, on one row; two pieces of music share all they overlap, on two rows, and are
   crossfaded over it or mixed as they are. Every one is the same thing to the person — a stretch where one
   item gives way to another, or does not — so each is said by the same band. */
const overlapsOf = (edit: FilmEdit): Overlap[] => {
  const found: Overlap[] = []
  placed(edit).forEach(({ clip, index, from }) => {
    const seconds = fadeInto(edit.clips, index)
    const before = edit.clips[index - 1]
    if (seconds > 0 && before)
      found.push({
        kind: 'clips',
        id: clip.id,
        beforeId: before.id,
        at: from,
        seconds,
        crossfade: true
      })
  })
  const sorted = [...edit.music].sort((a, b) => a.at - b.at)
  sorted.forEach((piece, index) => {
    const before = sorted[index - 1]
    if (!before) return
    const shared = Math.min(
      before.at + (before.end - before.start) - piece.at,
      piece.end - piece.start
    )
    if (shared <= 0.001) return
    const into = musicCrossfadeOf(piece, edit.music).into
    found.push({
      kind: 'music',
      id: piece.id,
      beforeId: before.id,
      at: piece.at,
      seconds: into > 0 ? into : shared,
      crossfade: into > 0
    })
  })
  return found
}

type Stretch = { id: string; at: number; seconds: number }

/* The items that overlap one another, gathered into stacks: each is what the items of a track that are on at the
   same moment, one after the other, make up, with the time it starts and the time it ends. An item that
   overlaps nothing is a stack of its own. */
const stackClusters = (items: Stretch[]) => {
  const stacks: Array<{ ids: string[]; at: number; until: number }> = []
  for (const item of [...items].sort((a, b) => a.at - b.at)) {
    const last = stacks.at(-1)
    if (last && item.at < last.until - HAIR) {
      last.ids.push(item.id)
      last.until = Math.max(last.until, item.at + item.seconds)
    } else stacks.push({ ids: [item.id], at: item.at, until: item.at + item.seconds })
  }
  return stacks
}

const fadeBlock = (edit: FilmEdit, id: string) => {
  const index = edit.clips.findIndex((clip) => clip.id === id)
  const clip = edit.clips[index]
  const before = edit.clips[index - 1]
  return !clip || !before
    ? 'first'
    : clip.gap
      ? 'gap'
      : Math.min(clipLength(clip), clipLength(before)) < FADE.shortest
        ? 'short'
        : null
}

const fadeMost = (edit: FilmEdit, id: string) => {
  const index = edit.clips.findIndex((clip) => clip.id === id)
  return Math.min(
    FADE.most,
    clipLength(edit.clips[index]!) / 2,
    clipLength(edit.clips[index - 1]!) / 2
  )
}

const setFade = (edit: FilmEdit, id: string, seconds: number, ripple: boolean) => {
  if (fadeBlock(edit, id)) return edit
  const here = placed(edit).find((one) => one.clip.id === id)!
  const fade =
    seconds < FADE.least ? 0 : Math.min(Math.round(seconds * 1000) / 1000, fadeMost(edit, id))
  const was = fadeInto(edit.clips, here.index)
  if (fade === was) return edit
  const clips = edit.clips.map((one) => (one.id === id ? joined(one, -fade) : one))
  return rippleBy({ ...edit, clips }, here.from, was - fade, ripple)
}

const zoomAround = (scrollLeft: number, anchor: number, from: number, to: number) =>
  ((scrollLeft + anchor) * to) / from - anchor

const boundaries = (edit: FilmEdit) => [0, ...placed(edit).map((one) => one.to)]

const nearestBoundary = (edit: FilmEdit, t: number) =>
  boundaries(edit).reduce(
    (best, at, index) => (Math.abs(at - t) < Math.abs(best.at - t) ? { at, index } : best),
    { at: 0, index: 0 }
  )

const moveBlocks = (edit: FilmEdit, to: (at: number) => number) =>
  mapItems(edit, (one) => ('at' in one ? { ...one, at: to(one.at) } : one))

const rippleBy = (edit: FilmEdit, after: number, by: number, ripple: boolean) =>
  ripple ? moveBlocks(edit, (at) => (at >= after - 0.001 ? Math.max(0, at + by) : at)) : edit

const insertClip = (edit: FilmEdit, index: number, clip: EditClip, ripple: boolean) => {
  const at = boundaries(edit)[index] ?? filmLength(edit)
  const clips = [...edit.clips]
  clips.splice(index, 0, clip)
  return fitFades(rippleBy({ ...edit, clips }, at, clipLength(clip), ripple), edit, ripple)
}

const removeClip = (edit: FilmEdit, id: string, ripple: boolean) => {
  const gone = placed(edit).find((one) => one.clip.id === id)
  if (!gone) return edit
  const before = gone.from - (gone.clip.gap ?? 0) + (gone.clip.fade ?? 0)
  const gathered = ripple
    ? moveBlocks(edit, (at) => (at > before && at < gone.to - 0.001 ? before : at))
    : edit
  const clips = edit.clips.filter((clip) => clip.id !== id)
  const next = clips[gone.index]
  if (!ripple && next) clips[gone.index] = joined(next, offsetOf(next) + gone.to - before)
  return fitFades(rippleBy({ ...gathered, clips }, gone.to, before - gone.to, ripple), edit, ripple)
}

const removeItems = (edit: FilmEdit, items: Selected[], ripple: boolean) => {
  const gone = withGroups(edit, items)
  return withoutItems(
    gone.reduce((all, one) => (one.kind === 'clip' ? removeClip(all, one.id, ripple) : all), edit),
    gone
  )
}

const splitClip = (edit: FilmEdit, at: number) => {
  const here = newestAt(placed(edit), at)
  if (!here || at < here.from + SHORTEST - HAIR || at > here.to - SHORTEST + HAIR) return null
  const cut = here.clip.start + (at - here.from) * speedOf(here.clip)
  const { fadeIn: _, ...second } = here.clip
  const { fadeOut: __, ...first } = here.clip
  const clips = [...edit.clips]
  clips.splice(
    here.index,
    1,
    { ...first, end: cut },
    joined({ ...second, id: nextId('clip', edit.clips), start: cut }, 0)
  )
  return fitFades({ ...edit, clips }, undefined, false)
}

const splitMusic = (edit: FilmEdit, id: string, at: number): FilmEdit | null => {
  const index = edit.music.findIndex((one) => one.id === id)
  const piece = edit.music[index]
  if (!piece) return null
  const into = at - piece.at
  if (into < SHORTEST_MUSIC || into > piece.end - piece.start - SHORTEST_MUSIC) return null
  const cut = piece.start + into
  const { fadeIn: _in, ...second } = piece
  const { fadeOut: _out, ...first } = piece
  const music = [...edit.music]
  music.splice(
    index,
    1,
    { ...first, end: cut },
    { ...second, id: nextId('music', edit.music), at, start: cut }
  )
  return { ...edit, music }
}

const musicStretches = ({ music }: FilmEdit) =>
  music.map((piece) => {
    const into = piece.fade === undefined ? 0 : musicCrossfadeOf(piece, music).into
    return { id: piece.id, at: piece.at + into, seconds: clipLength(piece) - into }
  })

const musicBefore = (edit: FilmEdit, id: string) => {
  const sorted = [...edit.music].sort((a, b) => a.at - b.at)
  const here = sorted.findIndex((one) => one.id === id)
  return here > 0 ? sorted[here - 1] : undefined
}

const musicFadeBlock = (edit: FilmEdit, id: string) =>
  musicBefore(edit, id) ? null : ('first' as const)

const setMusicFade = (edit: FilmEdit, id: string, seconds: number): FilmEdit => {
  const before = musicBefore(edit, id)
  const piece = edit.music.find((one) => one.id === id)
  if (!before || !piece) return edit
  const ends = before.at + before.end - before.start
  const length = Math.min(seconds, (before.end - before.start) / 2, (piece.end - piece.start) / 2)
  const { fade: _gone, ...plain } = piece
  const next =
    seconds > 0
      ? { ...plain, at: Math.max(0, ends - length), fade: length }
      : { ...plain, at: Math.max(piece.at, ends) }
  if (seconds <= 0 && piece.fade === undefined) return edit
  return { ...edit, music: edit.music.map((one) => (one.id === id ? next : one)) }
}

/* How the piece stands with the one before it: faded into it over a length of its own (it was moved to share
   just that), faded over everything the two share (the way pieces that overlap are by default), or not faded. */
const musicFadeOf = (edit: FilmEdit, id: string) => {
  const before = musicBefore(edit, id)
  const piece = edit.music.find((one) => one.id === id)
  if (!before || !piece) return { on: false, explicit: false, overlaps: false }
  const shares = before.at + before.end - before.start - piece.at > 0.001
  const explicit = piece.fade !== undefined
  return { on: explicit || (shares && piece.crossfade !== false), explicit, overlaps: shares }
}

const setMusicOverlapFade = (edit: FilmEdit, id: string, on: boolean): FilmEdit => ({
  ...edit,
  music: edit.music.map((piece) => {
    if (piece.id !== id) return piece
    const { crossfade: _gone, ...plain } = piece
    return on ? plain : { ...plain, crossfade: false as const }
  })
})

const toggleMusicFade = (edit: FilmEdit, id: string): FilmEdit => {
  const now = musicFadeOf(edit, id)
  if (now.on) return now.explicit ? setMusicFade(edit, id, 0) : setMusicOverlapFade(edit, id, false)
  return now.overlaps ? setMusicOverlapFade(edit, id, true) : setMusicFade(edit, id, FADE.default)
}

const trimMusicStart = (edit: FilmEdit, id: string, to: number): FilmEdit => ({
  ...edit,
  music: edit.music.map((piece) => {
    if (piece.id !== id) return piece
    const least = Math.max(0, piece.at - piece.start)
    const most = piece.at + piece.end - piece.start - SHORTEST_MUSIC
    const at = Math.min(most, Math.max(least, to))
    return { ...piece, at, start: piece.start + at - piece.at }
  })
})

const moveClip = (edit: FilmEdit, id: string, index: number) => {
  const from = edit.clips.findIndex((clip) => clip.id === id)
  if (from < 0) return edit
  const clips = [...edit.clips]
  const [clip] = clips.splice(from, 1)
  clips.splice(index > from ? index - 1 : index, 0, clip!)
  return fitFades(
    {
      ...edit,
      clips: clips.map((one, slot) => {
        const gap = edit.clips[slot]?.gap ?? 0
        return joined(one, gap > 0 ? gap : -(one.fade ?? 0))
      })
    },
    edit,
    false
  )
}

const placeClip = (edit: FilmEdit, id: string, start: number, ripple: boolean) => {
  const here = placed(edit).find((one) => one.clip.id === id)
  if (!here) return edit
  const next = edit.clips[here.index + 1]
  const room = !ripple && next ? (next.gap ?? 0) : Infinity
  const by = Math.min(room, Math.max(-(here.clip.gap ?? 0), start - here.from))
  if (by === 0) return edit
  const clips = edit.clips.map((one) => {
    if (one.id === id) return joined(one, Math.round((offsetOf(one) + by) * 1000) / 1000)
    return !ripple && one.id === next?.id
      ? joined(one, Math.round((offsetOf(next) - by) * 1000) / 1000)
      : one
  })
  return rippleBy({ ...edit, clips }, here.from, by, ripple)
}

const changeLength = (
  edit: FilmEdit,
  id: string,
  ripple: boolean,
  change: (clip: EditClip) => EditClip
) => {
  const here = placed(edit).find((one) => one.clip.id === id)
  if (!here) return edit
  const next = change(here.clip)
  const clips = edit.clips.map((one) => (one.id === id ? next : one))
  const by = clipLength(next) - clipLength(here.clip)
  return fitFades(rippleBy({ ...edit, clips }, here.to, by, ripple), edit, ripple)
}

const trimClip = (
  edit: FilmEdit,
  id: string,
  side: 'start' | 'end',
  value: number,
  seconds: number,
  ripple: boolean
) =>
  changeLength(edit, id, ripple, (clip) => {
    if (side === 'end')
      return { ...clip, end: Math.max(Math.min(seconds, value), clip.start + SHORTEST) }
    const start = Math.min(Math.max(0, value), clip.end - SHORTEST)
    const offset = offsetOf(clip)
    const left = Math.max(Math.min(0, offset), offset + (start - clip.start) / speedOf(clip))
    return joined({ ...clip, start }, ripple ? offset : left)
  })

const setPart = (edit: FilmEdit, id: string, start: number, end: number, ripple: boolean) =>
  changeLength(edit, id, ripple, (clip) => ({ ...clip, start, end }))

const setSpeed = (edit: FilmEdit, id: string, speed: number, ripple: boolean) =>
  changeLength(edit, id, ripple, (clip) => {
    const { speed: _, ...plain } = clip
    return speed === 1 ? plain : { ...plain, speed }
  })

const snapTo = (candidates: number[], value: number, reach: number) => {
  const near = candidates.filter((one) => Math.abs(one - value) <= reach)
  return near.reduce(
    (best, one) => (Math.abs(one - value) < Math.abs(best - value) ? one : best),
    near[0] ?? value
  )
}

const snapBlock = (points: number[], start: number, offsets: number[], reach: number) => {
  let best: { start: number; to: number; by: number } | null = null
  for (const offset of offsets) {
    const edge = snapTo(points, start + offset, reach)
    const by = Math.abs(edge - (start + offset))
    if (edge !== start + offset && (best === null || by < best.by))
      best = { start: edge - offset, to: edge, by }
  }
  return best ? { start: best.start, to: best.to } : { start, to: null }
}

const snapPoints = (
  edit: FilmEdit,
  sources: Map<string, EditSource>,
  at: number,
  skip?: string
) => {
  const moving = new Set(
    groupedItems(edit)
      .filter((item) => item.id === skip)
      .flatMap((item) => groupOf(edit, item).map((one) => one.id))
  )
  return [
    0,
    at,
    ...placed(edit)
      .filter(({ clip }) => clip.id !== skip)
      .flatMap(({ clip, from, to }) => [
        to,
        ...(clip.gap || clip.fade ? [from] : []),
        ...(sources.get(clip.name)?.marks ?? [])
          .filter((mark) => mark.at >= clip.start && mark.at <= clip.end)
          .map((mark) => from + (mark.at - clip.start) / speedOf(clip))
      ]),
    ...itemsOf(edit).flatMap(({ id, item }) =>
      'at' in item && id !== skip && !moving.has(id) ? [item.at, item.at + lengthOf(item)] : []
    ),
    ...markerTimes(edit, skip)
  ]
}

const nextId = (prefix: string, taken: Array<{ id: string }>) => {
  const used = new Set(taken.map((one) => one.id))
  let n = taken.length + 1
  while (used.has(`${prefix}-${n}`)) n++
  return `${prefix}-${n}`
}

const clockOf = (t: number) => {
  const whole = Math.max(0, t)
  const minutes = Math.floor(whole / 60)
  const rest = whole - minutes * 60
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`
}

export {
  SHORTEST,
  SHORTEST_MUSIC,
  TILE_LOOP,
  boundaries,
  clipAt,
  clockOf,
  FADE,
  fadeAt,
  fadeBlock,
  fadeMost,
  fitItemFades,
  addMarkerAt,
  markersWithin,
  importMarkers,
  insertClip,
  layerRows,
  overlapsOf,
  stackClusters,
  lookGeometry,
  moveClip,
  nearestBoundary,
  nextId,
  placeClip,
  placed,
  removeClip,
  removeMarker,
  renameMarker,
  rippleBy,
  setFade,
  setClipFrame,
  setItemFade,
  setPart,
  setSpeed,
  snapPoints,
  snapBlock,
  snapTo,
  splitClip,
  splitMusic,
  trimMusicStart,
  musicFadeBlock,
  musicFadeOf,
  setMusicFade,
  toggleMusicFade,
  timelineEnd,
  trimClip,
  unturnedFrame,
  moveLook,
  changeLike,
  patchItems,
  withoutItems,
  withGroups,
  hasItem,
  heardIn,
  isGrouped,
  itemOf,
  itemsOf,
  lengthOf,
  likeThese,
  markersNear,
  newItems,
  musicStretches,
  removeItems,
  sameItem,
  groupItems,
  groupOf,
  shiftItems,
  ungroup,
  zoomAround
}
export type { FadeKind, Grouped, Item, Overlap, Placed, Selected, Stretch }
