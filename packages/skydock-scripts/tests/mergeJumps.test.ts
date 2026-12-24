import { describe, expect, it } from 'vitest'
import { copyFiles, mergeJumps } from '../src/moveFiles'
import type { Manifest } from '../src/types'
import { manifestFile } from './fixtures'

const AT = Math.floor(new Date(2026, 7, 1, 10, 0, 0).getTime() / 1000)

const board = (): Manifest => {
  const [a, b, c] = [
    manifestFile('a', AT),
    manifestFile('b', AT + 60),
    manifestFile('c', AT + 7200)
  ]
  return {
    version: 1,
    createdAt: 'x',
    files: [a, b, c],
    groups: [
      { id: 'one', label: 'one', day: '01.08.2026', files: [a, b] },
      { id: 'two', label: 'two', day: '01.08.2026', files: [c] }
    ]
  }
}

describe('two jumps made one', () => {
  it.each([
    ['one', 'two'],
    ['two', 'one']
  ])(
    'hold a clip they shared once, and no copy of it is left behind (%s with %s)',
    (left, right) => {
      const manifest = board()
      copyFiles(manifest, new Set(['a']), 'two')

      mergeJumps(manifest, left, right)

      expect(manifest.groups.map((g) => g.files.map((f) => f.id))).toEqual([['a', 'b', 'c']])
      expect(manifest.files.map((f) => f.id).sort()).toEqual(['a', 'b', 'c'])
    }
  )
})
