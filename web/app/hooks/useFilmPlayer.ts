import { clipLevelAt, speedOf, timelineEnd } from '@skydock/scripts/client'
import type { EditClip, EditSource, FilmEdit } from '@skydock/scripts/client'
import { useEffect, useEffectEvent, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { getFileUrl } from '../components/utils'
import { clipAt, fadeAt, lookGeometry, placed, unturnedFrame } from '../helpers/filmTimeline'
import type { Placed } from '../helpers/filmTimeline'

const DRIFT = 0.3
const SEEK_EPS = 0.001
const CUE_WITHIN = 5
const NEAR_END = 0.05
const FULL_HD = { videoWidth: 1920, videoHeight: 1080 }

const share = (value: number) => Math.min(1, Math.max(0, value))

const usePhotos = (urls: string[]) => {
  const [seen, setSeen] = useState<Record<string, { upright: boolean }>>({})
  const missing = urls.filter((url) => !seen[url])
  const decode = useEffectEvent(() => {
    for (const url of missing) {
      const photo = new Image()
      photo.src = url
      const done = () => {
        const upright = photo.naturalHeight > photo.naturalWidth
        setSeen((now) => ({ ...now, [url]: { upright } }))
      }
      photo.decode().then(done, done)
    }
  })
  const wanted = missing.join()
  useEffect(() => decode(), [wanted])
  return seen
}

const lookOf = (player: HTMLVideoElement, { frame, rotation = 0 }: EditClip) => {
  const stage = player.parentElement
  const box = frame && unturnedFrame(frame, rotation)
  const { videoWidth, videoHeight } = player.videoWidth ? player : FULL_HD
  const { width, height, dx, dy } = lookGeometry(
    { width: videoWidth, height: videoHeight },
    rotation,
    frame ?? null,
    { width: stage?.clientWidth ?? 0, height: stage?.clientHeight ?? 0 }
  )
  return {
    inset: 'auto',
    top: '50%',
    left: '50%',
    width: `${width}px`,
    height: `${height}px`,
    maxWidth: 'none',
    maxHeight: 'none',
    clipPath: box
      ? `inset(${box.y * 100}% ${(1 - box.x - box.width) * 100}% ${(1 - box.y - box.height) * 100}% ${box.x * 100}%)`
      : '',
    transform: `translate(${dx}px, ${dy}px) translate(-50%, -50%) rotate(${rotation}deg)`
  }
}

const WHOLE = {
  inset: '',
  top: '',
  left: '',
  width: '',
  height: '',
  maxWidth: '',
  maxHeight: '',
  clipPath: '',
  transform: ''
}

const useFilmPlayer = (edit: FilmEdit, sources: Map<string, EditSource>) => {
  const [head, setHead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [front, setFront] = useState(0)
  const [stirred, stir] = useReducer((times: number) => times + 1, 0)
  const under = useRef<HTMLVideoElement>(null)
  const over = useRef<HTMLVideoElement>(null)
  const decks = [under, over]
  const waits = useRef<number | null>(null)

  const total = timelineEnd(edit)
  const at = Math.min(head, total)
  const all = placed(edit)
  const lead = clipAt(edit, at)
  const blend = fadeAt(edit, at)
  const next = blend ? undefined : all.find((one) => one.from > at && one.from - at < CUE_WITHIN)
  const sourceOf = (one: Placed | null | undefined) => one && sources.get(one.clip.name)
  const photos = usePhotos(
    [all[0], lead, next].flatMap((one) => {
      const source = sourceOf(one)
      return source?.still ? [getFileUrl(source.play)] : []
    })
  )
  const first = sourceOf(all[0])
  const upright = first?.upright ?? (first && photos[getFileUrl(first.play)]?.upright) ?? false
  const level = blend?.mix ?? (lead ? clipLevelAt(edit.clips, lead.index, at - lead.from) : 1)

  const hasFrame = (player: HTMLVideoElement | null | undefined) => {
    if (!player?.dataset.src) {
      const photo = player?.getAttribute('poster')
      return !photo || photos[photo] !== undefined
    }
    return player.error !== null || (player.readyState >= 2 && !player.seeking)
  }

  const show = (
    player: HTMLVideoElement,
    { clip }: Placed,
    source: EditSource,
    { want, loud, rolling }: { want: number; loud: number; rolling: boolean }
  ) => {
    const url = getFileUrl(source.play)
    if (source.still) {
      Object.assign(player.style, WHOLE)
      if (player.getAttribute('poster') !== url) player.poster = url
      if (player.dataset.src) {
        delete player.dataset.src
        player.removeAttribute('src')
        player.load()
      }
      return player.pause()
    }
    player.removeAttribute('poster')
    if (player.dataset.src !== url) {
      player.dataset.src = url
      player.src = url
    }
    Object.assign(player.style, clip.frame || clip.rotation ? lookOf(player, clip) : WHOLE)
    player.playbackRate = speedOf(clip)
    if (Math.abs(player.currentTime - want) > (rolling ? DRIFT : SEEK_EPS))
      player.currentTime = want
    player.muted = !(clip.sound && source.sound)
    player.volume = share(loud)
    if (!rolling) player.pause()
    else if (player.paused) void player.play().catch(() => undefined)
  }

  const showNow = useEffectEvent(() => {
    const free = new Map(decks.map((one, deck) => [deck, one.current]))
    const put = (one: Placed, t: number, loud: number, rolling: boolean) => {
      const source = sources.get(one.clip.name)
      if (!source) return null
      const url = getFileUrl(source.play)
      const want = one.clip.start + (Math.min(t, one.to) - one.from) * speedOf(one.clip)
      const off = (deck: number) => Math.abs((free.get(deck)?.currentTime ?? 0) - want)
      const open = [...free.keys()]
      const holding = open
        .filter((deck) => {
          const player = free.get(deck)
          return player?.dataset.src === url || player?.getAttribute('poster') === url
        })
        .sort((a, b) => off(a) - off(b))
      const deck = holding[0] ?? open.find((one) => one !== front) ?? open[0]!
      const player = free.get(deck)
      free.delete(deck)
      if (player) show(player, one, source, { want, loud, rolling })
      return deck
    }
    const deck = lead ? put(lead, at, level, playing) : null
    if (blend) put(blend.out, at, 1 - blend.mix, playing)
    waits.current = deck === null || hasFrame(decks[deck]?.current) ? null : deck
    if (deck !== null && (blend || waits.current === null)) setFront(deck)
    if (next && waits.current === null) put(next, next.from, 0, false)
    for (const player of free.values()) player?.pause()
  })
  useLayoutEffect(() => showNow(), [edit, sources, at, playing, photos, stirred])

  useEffect(() => {
    const stage = under.current?.parentElement
    if (!stage) return
    const watch = new ResizeObserver(() => stir())
    watch.observe(stage)
    return () => watch.disconnect()
  }, [under])

  const roll = useEffectEvent((seconds: number) => {
    setHead((was) => Math.min(total, was + seconds))
    if (at + seconds >= total) setPlaying(false)
  })
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let frame = 0
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      roll((now - last) / 1000)
      last = now
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  return {
    at,
    total,
    playing,
    lead,
    blend,
    front,
    level,
    upright,
    decks,
    seek: (t: number) => setHead(Math.min(total, Math.max(0, t))),
    toggle: () => {
      if (!playing && at >= total - NEAR_END) setHead(0)
      setPlaying(!playing)
    },
    pause: () => setPlaying(false),
    onFrame: () => {
      if (waits.current !== null && hasFrame(decks[waits.current]?.current)) stir()
    },
    onSize: () => stir()
  }
}

type FilmPlayer = ReturnType<typeof useFilmPlayer>

export { useFilmPlayer }
export type { FilmPlayer }
