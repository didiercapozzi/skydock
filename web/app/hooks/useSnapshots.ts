import { cameraWith, wrapped } from '@skydock/scripts/client'
import type { ReframeKey } from '@skydock/scripts/client'
import { useEffect, useEffectEvent } from 'react'
import type { ManifestFile } from '../components/types'
import type { Look } from '../components/reframe-view'
import { typingInField, withModifier } from '../helpers/keys'
import { useStateOf } from './useStateOf'

type Follow = NonNullable<ManifestFile['follow']>

const AHEAD: Look = { yaw: 0, pitch: 0, roll: 0, fov: 90 }

const SAME_MOMENT = 0.25

const TILT_STEP = 2

const useSnapshots = ({
  of,
  keys,
  onKeys,
  at,
  listening,
  follow
}: {
  of?: string
  keys: ReframeKey[]
  onKeys: (keys: ReframeKey[]) => void
  at: number
  listening: boolean
  follow?: Follow | null
}) => {
  const [aimed, setAimed] = useStateOf<{ at: number; look: Look } | null>(of, null)
  const draft = aimed?.at === at ? aimed.look : null
  const kept = (seconds: number) => (keys.length > 0 ? cameraWith({ keys }, follow, seconds) : null)
  const look = draft ?? kept(at) ?? AHEAD
  const near = (one: ReframeKey, seconds: number) => Math.abs(one.at - seconds) <= SAME_MOMENT / 2
  const here = keys.find((one) => near(one, at))

  const aim = (change: Partial<Look>) => setAimed({ at, look: { ...look, ...change } })
  const tilt = (by: number) => aim({ roll: wrapped(look.roll + by) })
  const snap = () => {
    onKeys([...keys.filter((one) => one !== here), { at: here?.at ?? at, ...look }])
    setAimed(null)
  }
  const remove = (gone: ReframeKey) => onKeys(keys.filter((one) => one !== gone))

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (withModifier(e) || typingInField(e)) return
    const key = e.key.toLowerCase()
    if (key === 'q') tilt(-TILT_STEP)
    else if (key === 'e') tilt(TILT_STEP)
    else if (key === 's') {
      if (!here || draft) snap()
    } else if ((key === 'delete' || key === 'backspace') && here) remove(here)
    else return
    e.preventDefault()
  })
  useEffect(() => {
    if (!listening) return
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [listening])

  return {
    keys,
    look,
    lookAt: (seconds: number, paused: boolean) => (paused && draft) || (kept(seconds) ?? look),
    here,
    draft,
    aim,
    move: (from: number, to: number) =>
      onKeys(
        keys.flatMap((one) => (one.at === from ? { ...one, at: to } : near(one, to) ? [] : one))
      ),
    snap,
    forget: () => setAimed(null),
    remove,
    clear: () => {
      onKeys([])
      setAimed(null)
    }
  }
}

type Snapshots = ReturnType<typeof useSnapshots>

export { useSnapshots }
export type { Follow, Snapshots }
