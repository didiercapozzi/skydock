// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { mediaUnder } from '../src/droppedMedia'
import { createTmpDir } from './fixtures'

let dir: string

const put = (where: string) => {
  const full = path.join(dir, where)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, 'x')
  return full
}

const namesOf = async (dropped: string[]) => (await mediaUnder(dropped)).map((file) => file.name)

beforeEach(() => {
  dir = createTmpDir('skydock-dropped-')
})

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('a folder dropped on the board', () => {
  it('brings the videos and photos inside it', async () => {
    put('card/GX010001.MP4')
    put('card/GX010002.MP4')
    put('card/DSC_0001.JPG')
    expect(await namesOf([path.join(dir, 'card')])).toEqual([
      'DSC_0001.JPG',
      'GX010001.MP4',
      'GX010002.MP4'
    ])
  })

  it('brings what is in the folders inside it', async () => {
    put('card/DCIM/100GOPRO/GX010001.MP4')
    put('card/DCIM/101GOPRO/GX010002.MP4')
    expect(await namesOf([path.join(dir, 'card')])).toEqual(['GX010001.MP4', 'GX010002.MP4'])
  })

  it('leaves everything that is not a video or a photo where it is', async () => {
    put('card/GX010001.MP4')
    put('card/notes.txt')
    put('card/.DS_Store')
    put('card/._GX010001.MP4')
    expect(await namesOf([path.join(dir, 'card')])).toEqual(['GX010001.MP4'])
  })

  it('brings the 360 films inside it, a GoPro’s and an Insta360’s, and leaves their small copies', async () => {
    put('card/GS010001.360')
    put('card/GS010001.LRV')
    put('card/VID_20260801_103000_00_001.insv')
    put('card/VID_20260801_103000_10_001.insv')
    put('card/LRV_20260801_103000_11_001.insv')
    expect(await namesOf([path.join(dir, 'card')])).toEqual([
      'GS010001.360',
      'VID_20260801_103000_00_001.insv',
      'VID_20260801_103000_10_001.insv'
    ])
  })

  it('counts a file once when the folder it is in was dropped as well', async () => {
    const clip = put('card/GX010001.MP4')
    expect(await namesOf([path.join(dir, 'card'), clip])).toEqual(['GX010001.MP4'])
  })

  it('says how big each one is, so the board can say what is coming', async () => {
    put('card/GX010001.MP4')
    expect(await mediaUnder([path.join(dir, 'card')])).toEqual([
      { path: path.join(dir, 'card', 'GX010001.MP4'), name: 'GX010001.MP4', size: 1 }
    ])
  })
})

describe('a file dropped on the board', () => {
  it('is itself', async () => {
    const clip = put('GX010001.MP4')
    expect(await namesOf([clip])).toEqual(['GX010001.MP4'])
  })

  it('is passed over when it is not a video or a photo', async () => {
    expect(await namesOf([put('notes.txt')])).toEqual([])
  })

  it('is passed over when it is not there at all', async () => {
    expect(await namesOf([path.join(dir, 'gone.mp4')])).toEqual([])
  })
})
