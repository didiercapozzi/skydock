import { describe, expect, it } from 'vitest'
import { lastSegment } from '../src/paths'

describe('the name of a file, out of where it is', () => {
  it('is read from a path of the storage and from one of a Windows machine', () => {
    expect(lastSegment('/SkyDock/Yverdon/yverdon_1.mp4')).toBe('yverdon_1.mp4')
    expect(lastSegment('C:\\SkyDock\\processed\\Yverdon\\yverdon_1.mp4')).toBe('yverdon_1.mp4')
    expect(lastSegment('yverdon_1.mp4')).toBe('yverdon_1.mp4')
  })
})
