import * as fs from 'node:fs'
import * as path from 'node:path'
import { describe, expect, test, beforeEach, afterEach } from 'vitest'
import { getOutputDir } from '@skydock/scripts'
import { loader } from '../../app/routes/api.file.$'

const TEST_DIR = path.join(getOutputDir(), 'test-stream')
const TEST_FILE = `${TEST_DIR}/test-video.mp4`

beforeEach(() => {
  fs.mkdirSync(TEST_DIR, { recursive: true })
  fs.writeFileSync(TEST_FILE, Buffer.alloc(1024, 0xab))
})

afterEach(() => {
  fs.rmSync(TEST_DIR, { recursive: true, force: true })
})

const makeRequest = (headers: Record<string, string> = {}) =>
  new Request('http://localhost/api/file/test-stream/test-video.mp4', { headers })

const makeParams = (splat: string) => ({ '*': splat })

describe('playing a file', () => {
  test('says when the file is not there', async () => {
    const res = await loader({
      params: makeParams('test-stream/nope.mp4'),
      request: makeRequest()
    })
    expect(res.status).toBe(404)
  })

  test('says a file outside the work folder is not there', async () => {
    const outside = path.join(getOutputDir(), '..', 'skydock-outside.mp4')
    fs.writeFileSync(outside, 'secret')

    const res = await loader({
      params: makeParams('../skydock-outside.mp4'),
      request: makeRequest()
    })

    fs.rmSync(outside)
    expect(res.status).toBe(404)
  })

  test('plays a file whole', async () => {
    const res = await loader({
      params: makeParams('test-stream/test-video.mp4'),
      request: makeRequest()
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('video/mp4')
    expect(res.headers.get('Content-Length')).toBe('1024')
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
    const body = await res.arrayBuffer()
    expect(body.byteLength).toBe(1024)
  })

  test('plays from the middle of a clip', async () => {
    const res = await loader({
      params: makeParams('test-stream/test-video.mp4'),
      request: makeRequest({ range: 'bytes=0-511' })
    })
    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe('bytes 0-511/1024')
    expect(res.headers.get('Content-Length')).toBe('512')
    const body = await res.arrayBuffer()
    expect(body.byteLength).toBe(512)
  })

  test('knows a picture by its extension, whatever its case', async () => {
    fs.writeFileSync(`${TEST_DIR}/pic.JPG`, 'jpegdata')
    const res = await loader({
      params: makeParams('test-stream/pic.JPG'),
      request: makeRequest()
    })
    expect(res.headers.get('Content-Type')).toBe('image/jpeg')
  })

  test('plays to the end of the clip when the range is open', async () => {
    const res = await loader({
      params: makeParams('test-stream/test-video.mp4'),
      request: makeRequest({ range: 'bytes=1000-' })
    })
    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe('bytes 1000-1023/1024')
    expect((await res.arrayBuffer()).byteLength).toBe(24)
  })

  test('gives the last bytes of a clip when asked for them from its end', async () => {
    const res = await loader({
      params: makeParams('test-stream/test-video.mp4'),
      request: new Request('http://localhost/api/file/x', { headers: { range: 'bytes=-100' } })
    })

    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe('bytes 924-1023/1024')
    expect((await res.arrayBuffer()).byteLength).toBe(100)
  })

  test('stops at the end of the clip when asked for more than there is', async () => {
    const res = await loader({
      params: makeParams('test-stream/test-video.mp4'),
      request: new Request('http://localhost/api/file/x', { headers: { range: 'bytes=1000-5000' } })
    })

    expect(res.headers.get('Content-Range')).toBe('bytes 1000-1023/1024')
    expect((await res.arrayBuffer()).byteLength).toBe(24)
  })

  test('is closed mid-play without harm', async () => {
    const res = await loader({
      params: makeParams('test-stream/test-video.mp4'),
      request: makeRequest()
    })
    const reader = res.body!.getReader()
    const { value } = await reader.read()
    expect(value!.byteLength).toBeGreaterThan(0)
    await reader.cancel()
    await new Promise((r) => setTimeout(r, 50))
  })

  test('is closed mid-seek without harm', async () => {
    const res = await loader({
      params: makeParams('test-stream/test-video.mp4'),
      request: makeRequest({ range: 'bytes=100-1023' })
    })
    expect(res.status).toBe(206)
    const reader = res.body!.getReader()
    await reader.read()
    await reader.cancel()
    await new Promise((r) => setTimeout(r, 50))
  })
})
