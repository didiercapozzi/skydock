import { t } from '@lingui/core/macro'
import { clipFrom, clipLength, filmLength, timelineEnd } from '@skydock/scripts/client'
import type {
  EditLayer,
  EditSource,
  EditText,
  FilmEdit,
  MusicSource
} from '@skydock/scripts/client'
import {
  groupItems,
  hasItem,
  insertClip,
  isGrouped,
  itemsOf,
  newItems,
  nextId
} from './filmTimeline'
import type { Selected } from './filmTimeline'

type Words = Omit<EditText, 'id' | 'at'>

const LAYER_SECONDS = 5
const LEAST_MUSIC = 5
const MUSIC_VOLUME = 0.8

const addClip = (edit: FilmEdit, source: EditSource, index: number, ripple: boolean) =>
  insertClip(edit, index, clipFrom(source, nextId('clip', edit.clips)), ripple)

const addPhotos = (edit: FilmEdit, sources: EditSource[], ripple: boolean) => {
  const used = new Set(edit.clips.map((one) => one.name))
  return sources
    .filter((one) => one.still && !used.has(one.name))
    .reduce((all, one) => addClip(all, one, all.clips.length, ripple), edit)
}

const addMusic = (edit: FilmEdit, { name, seconds }: MusicSource): FilmEdit => {
  const at = Math.max(0, ...edit.music.map((one) => one.at + clipLength(one)))
  const end = Math.min(seconds, Math.max(LEAST_MUSIC, filmLength(edit) - at))
  const id = nextId('music', edit.music)
  return {
    ...edit,
    music: [...edit.music, { id, name, at, start: 0, end, volume: MUSIC_VOLUME }]
  }
}

const addLayer = (
  edit: FilmEdit,
  at: number,
  look: Pick<EditLayer, 'name' | 'colour' | 'width'>
): FilmEdit => {
  const layers = edit.layers ?? []
  const id = nextId('layer', layers)
  return {
    ...edit,
    layers: [...layers, { id, at, seconds: LAYER_SECONDS, x: 0.5, y: 0.5, ...look }]
  }
}

const titleText = (title: string): Words => ({
  text: title,
  effect: 'fade',
  font: 'bold',
  x: 0.5,
  y: 0.5,
  size: 0.09,
  seconds: 4,
  colour: '#ffffff'
})

const textPresets = (title: string): Array<{ name: string; look: Words }> => {
  const look = { ...titleText(title), text: t`Your text` }
  return [
    { name: t`Title`, look: titleText(title) },
    {
      name: t`Subtitle`,
      look: { ...look, effect: 'rise', font: 'clean', y: 0.62, size: 0.05, seconds: 3 }
    },
    {
      name: t`Lower third`,
      look: { ...look, effect: 'lower-third', font: 'clean', x: 0.3, y: 0.85, size: 0.045 }
    },
    { name: t`Big moment`, look: { ...look, effect: 'pop', y: 0.45, size: 0.12, seconds: 2.5 } },
    { name: t`Signature`, look: { ...look, font: 'hand', x: 0.72, y: 0.82, size: 0.07 } }
  ]
}

const addText = (edit: FilmEdit, at: number, text: Words): FilmEdit => ({
  ...edit,
  texts: [
    ...edit.texts,
    {
      ...text,
      id: nextId('text', edit.texts),
      at: Math.min(at, Math.max(0, timelineEnd(edit) - text.seconds))
    }
  ]
})

type Copied = ReturnType<typeof itemsOf>

const copyItems = (edit: FilmEdit, picks: Selected[]): Copied =>
  itemsOf(edit).filter((one) => hasItem(picks, one))

const pasteOne = (
  edit: FilmEdit,
  { kind, item }: Copied[number],
  by: number,
  ripple: boolean
): FilmEdit => {
  if (kind === 'clip') {
    const { gap: _, fade: __, ...clip } = item
    const id = nextId('clip', edit.clips)
    return insertClip(edit, edit.clips.length, { ...clip, id }, ripple)
  }
  const at = item.at + by
  if (kind === 'music') {
    const { fade: _, ...piece } = item
    return { ...edit, music: [...edit.music, { ...piece, at, id: nextId('music', edit.music) }] }
  }
  if (kind === 'text') {
    const { group: _, ...text } = item
    return { ...edit, texts: [...edit.texts, { ...text, at, id: nextId('text', edit.texts) }] }
  }
  const { group: _, ...layer } = item
  const layers = edit.layers ?? []
  return { ...edit, layers: [...layers, { ...layer, at, id: nextId('layer', layers) }] }
}

const groupIn = ({ item }: Copied[number]) => ('group' in item ? item.group : undefined)

const pasteItems = (edit: FilmEdit, copied: Copied, at: number, ripple: boolean) => {
  const starts = copied.flatMap(({ item }) => ('at' in item ? [item.at] : []))
  const by = at - Math.min(...starts)
  const pasted = copied.reduce((all, one) => pasteOne(all, one, by, ripple), edit)
  const copies = newItems(edit, pasted)
  return [...new Set(copied.map(groupIn))].reduce((all, group) => {
    const members = copies.filter((_, index) => group && groupIn(copied[index]!) === group)
    return groupItems(all, members.filter(isGrouped))
  }, pasted)
}

export {
  addClip,
  addLayer,
  addMusic,
  addPhotos,
  addText,
  copyItems,
  pasteItems,
  textPresets,
  titleText
}
export type { Copied }
