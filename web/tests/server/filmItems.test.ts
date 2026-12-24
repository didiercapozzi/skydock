// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { EditSource, FilmEdit } from '@skydock/scripts/client'
import { addClip, addText, copyItems, pasteItems, titleText } from '../../app/helpers/filmItems'
import { groupItems, setClipFrame } from '../../app/helpers/filmTimeline'

const follow = {
  id: 'follow-1',
  start: 1,
  end: 4,
  keys: [
    { at: 1, yaw: 0, pitch: 0, size: 0.2 },
    { at: 4, yaw: 60, pitch: 0, size: 0.2 }
  ]
}
const reframe = { keys: [{ at: 0, yaw: 0, pitch: 0, roll: 0, fov: 90 }] }

const sphere = {
  name: 'a.360.mp4',
  path: '/o/a.360.mp4',
  play: '/o/a.360.mp4',
  seconds: 10,
  sound: true,
  marks: [],
  reframe,
  follow
} as unknown as EditSource

const empty: FilmEdit = { version: 1, clips: [], music: [], texts: [], underSound: 0.15 }
const withClip = addClip(empty, sphere, 0, true)

describe('a 360 clip put in the film from the library', () => {
  it('keeps the view that was set and the part that is followed', () => {
    expect(withClip.clips[0]).toMatchObject({ name: 'a.360.mp4', reframe, follow })
  })

  it('has neither once it is shown flat again', () => {
    const [flat] = setClipFrame(withClip, withClip.clips[0]!.id, null, 0, null).clips

    expect(flat).not.toHaveProperty('reframe')
    expect(flat).not.toHaveProperty('follow')
  })
})

describe('a copy of grouped texts', () => {
  const look = { ...titleText('Luc'), seconds: 2 }
  const long = addClip(empty, { ...sphere, seconds: 60 }, 0, true)
  const texts = addText(addText(long, 1, look), 5, { ...look, text: 'Favre' })
  const picks = texts.texts.map(({ id }) => ({ kind: 'text', id }) as const)
  const grouped = groupItems(texts, picks)
  const groups = (edit: FilmEdit) => edit.texts.map((one) => one.group)

  it('is a group of its own', () => {
    const pasted = pasteItems(grouped, copyItems(grouped, picks), 20, true)

    const [first, second, third, fourth] = groups(pasted)
    expect(first).toBeDefined()
    expect(second).toBe(first)
    expect(third).toBeDefined()
    expect(third).not.toBe(first)
    expect(fourth).toBe(third)
    expect(pasted.texts.map((one) => one.at)).toEqual([1, 5, 20, 24])
  })

  it('stands alone when only one of them was copied', () => {
    const pasted = pasteItems(grouped, copyItems(grouped, picks.slice(0, 1)), 20, true)

    expect(groups(pasted).at(-1)).toBeUndefined()
  })
})
