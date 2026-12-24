import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createScrub } from '../helpers/scrub'
import type { Size } from '../helpers/shapes'
import { useStateOf } from './useStateOf'

const playOrPause = (el: HTMLVideoElement | null) => {
  if (el?.paused) void el.play().catch(() => undefined)
  else el?.pause()
}

const usePlayer = ({
  of,
  small,
  full,
  currentTime,
  onSeek,
  onTime,
  onDurationChange
}: {
  of: string
  small: string
  full: string
  currentTime: number
  onSeek: (time: number) => void
  onTime?: (time: number) => void
  onDurationChange: (duration: number) => void
}) => {
  const video = useRef<HTMLVideoElement>(null)
  const photo = useRef<HTMLImageElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const held = useRef<{ of: string; time: number; playing: boolean }>(undefined)
  const [scrub] = useState(createScrub)
  const [size, setSize] = useStateOf<Size>(of, { width: 16, height: 9 })
  const [broken, setBroken] = useState<string[]>([])
  const [original, setOriginal] = useState(false)
  const [big, setBig] = useState(false)

  const srcOf = (whole: boolean) => (whole && !broken.includes(full) ? full : small)
  const src = srcOf(original)
  const back = () => (held.current?.of === of ? held.current : undefined)

  const play = (whole: boolean) => {
    const el = video.current
    if (el && srcOf(whole) !== src && !back())
      held.current = { of, time: el.currentTime, playing: !el.paused }
    setOriginal(whole)
  }
  const showBig = () => {
    play(false)
    setBig(true)
    void stage.current?.requestFullscreen?.().catch(() => undefined)
  }
  const leaveBig = () => {
    play(false)
    setBig(false)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
  }
  const onFullscreen = useEffectEvent(({ target }: Event) => {
    if (target === stage.current && big !== Boolean(document.fullscreenElement)) leaveBig()
  })
  useEffect(() => {
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => document.removeEventListener('fullscreenchange', onFullscreen)
  }, [])

  useEffect(() => {
    if (video.current?.error) video.current.dispatchEvent(new Event('error'))
    else if (video.current?.readyState) video.current.dispatchEvent(new Event('loadedmetadata'))
    if (photo.current?.complete) photo.current.dispatchEvent(new Event('load'))
  }, [])

  return {
    video,
    photo,
    stage,
    size,
    src,
    big,
    original,
    twoCopies: small !== full,
    shrunk: original && src !== full,
    unplayable: broken.includes(src),
    play,
    showBig,
    leaveBig,
    toggle: () => playOrPause(video.current),
    seek: (time: number) => {
      const waiting = back()
      if (waiting) waiting.time = time
      else if (video.current) scrub.seek(video.current, time)
      onSeek(time)
    },
    onLoad: ({ currentTarget: el }: React.SyntheticEvent<HTMLImageElement>) => {
      if (el.naturalWidth) setSize({ width: el.naturalWidth, height: el.naturalHeight })
    },
    clip: {
      onError: () => setBroken((were) => [...were, src]),
      onSeeked: (e: React.SyntheticEvent<HTMLVideoElement>) => scrub.seeked(e.currentTarget),
      onTimeUpdate: (e: React.SyntheticEvent<HTMLVideoElement>) => {
        if (!back()) onTime?.(e.currentTarget.currentTime)
      },
      onLoadedMetadata: ({ currentTarget: el }: React.SyntheticEvent<HTMLVideoElement>) => {
        const { time, playing } = back() ?? { time: currentTime, playing: false }
        held.current = undefined
        if (Number.isFinite(el.duration)) onDurationChange(el.duration)
        if (Math.abs(el.currentTime - time) > 0.05) scrub.seek(el, time)
        if (playing) void el.play().catch(() => undefined)
        if (el.videoWidth) setSize({ width: el.videoWidth, height: el.videoHeight })
        else setBroken((were) => [...were, src])
      }
    }
  }
}

type Player = ReturnType<typeof usePlayer>

export { playOrPause, usePlayer }
export type { Player }
