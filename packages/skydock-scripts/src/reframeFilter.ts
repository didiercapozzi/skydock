import { cameraWith, clipLength, speedOf } from './filmEditShape'
import type { EditClip } from './filmEditShape'

const n = (value: number) => String(Math.round(value * 1000) / 1000)

const quoted = (value: string) => `'${value.replaceAll('\\', '/').replaceAll("'", '')}'`

const degrees = (radians: number) => (radians * 180) / Math.PI

const verticalFov = (horizontal: number, width: number, height: number) =>
  degrees(2 * Math.atan(Math.tan((horizontal / 2) * (Math.PI / 180)) * (height / width)))

const camera = (
  { yaw, pitch, roll, fov }: ReturnType<typeof cameraWith>,
  width: number,
  height: number
) =>
  [
    ['yaw', yaw],
    ['pitch', pitch],
    ['roll', roll],
    ['h_fov', fov],
    ['v_fov', verticalFov(fov, width, height)]
  ] as const

const half = (angle: number) => ((angle + 540) % 360) - 180

const reframeCommands = (
  clip: EditClip,
  { fps, width, height }: { fps: number; width: number; height: number }
) =>
  Array.from({ length: Math.round(clipLength(clip) * fps) + 1 }, (_, image) => {
    const at = image / fps
    const now = cameraWith(clip.reframe!, clip.follow, clip.start + (at + 1 / fps) * speedOf(clip))
    const lines = [
      ['yaw', half(now.yaw)],
      ['pitch', now.pitch],
      ['roll', half(now.roll)],
      ['h_fov', now.fov],
      ['v_fov', verticalFov(now.fov, width, height)]
    ] as const
    return `${n(at)} ${lines.map(([name, value]) => `v360 ${name} ${n(value)}`).join(', ')};\n`
  }).join('')

const reframed = (clip: EditClip, file: string, width: number, height: number) => {
  const first = camera(cameraWith(clip.reframe!, clip.follow, clip.start), width, height)
  return [
    `sendcmd=f=${quoted(file)}`,
    `v360=input=e:output=flat:interp=cubic:reset_rot=1:w=${width}:h=${height}:${first.map(([name, value]) => `${name}=${n(value)}`).join(':')}`
  ]
}

export { n, quoted, reframeCommands, reframed }
