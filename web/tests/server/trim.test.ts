// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { endingAt, startingAt, WHOLE } from '../../app/helpers/trim'

describe('a trim set at the playhead', () => {
  it('keeps half a second when its start is set where the clip ends', () => {
    expect(startingAt(60, WHOLE, 60)).toEqual({ cropStart: 59.5, cropEnd: null })
    expect(startingAt(60, { cropStart: 5, cropEnd: 60 }, 60)).toEqual({
      cropStart: 59.5,
      cropEnd: null
    })
  })

  it('keeps half a second when its end is set where the clip begins', () => {
    expect(endingAt(0, WHOLE, 60)).toEqual({ cropStart: null, cropEnd: 0.5 })
    expect(endingAt(0, { cropStart: 0, cropEnd: 20 }, 60)).toEqual({
      cropStart: null,
      cropEnd: 0.5
    })
  })

  it('takes off the other end when it comes after it, and leaves it alone otherwise', () => {
    const trim = { cropStart: 5, cropEnd: 20 }
    expect(startingAt(25, trim, 60)).toEqual({ cropStart: 25, cropEnd: null })
    expect(endingAt(3, trim, 60)).toEqual({ cropStart: null, cropEnd: 3 })
    expect(startingAt(10, trim, 60)).toEqual({ cropStart: 10, cropEnd: 20 })
    expect(endingAt(10, trim, 60)).toEqual({ cropStart: 5, cropEnd: 10 })
  })
})
