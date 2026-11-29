type Spot = { yaw: number; pitch: number }

type Camera = Spot & { yawSpeed: number; pitchSpeed: number }

const OMEGA = 12
const SIGMA = 0.3

const wrapped = (angle: number) => ((angle + 540) % 360) - 180

const clampPitch = (pitch: number) => Math.max(-89, Math.min(89, pitch))

const settled = (error: number, speed: number, dt: number) => {
  const fade = Math.exp(-OMEGA * dt)
  const push = speed + OMEGA * error
  return { error: (error + push * dt) * fade, speed: (speed - OMEGA * push * dt) * fade }
}

const springStep = (camera: Camera | null, target: Spot, seconds: number): Camera => {
  if (!camera) return { ...target, yawSpeed: 0, pitchSpeed: 0 }
  const dt = Math.min(1, Math.max(0.001, seconds))
  const yaw = settled(wrapped(camera.yaw - target.yaw), camera.yawSpeed, dt)
  const pitch = settled(camera.pitch - target.pitch, camera.pitchSpeed, dt)
  return {
    yaw: wrapped(target.yaw + yaw.error),
    pitch: clampPitch(target.pitch + pitch.error),
    yawSpeed: yaw.speed,
    pitchSpeed: pitch.speed
  }
}

const smoothPath = <K extends Spot & { at: number }>(path: K[], sigma = SIGMA): K[] => {
  if (path.length < 3) return path
  const yaws: number[] = [path[0]!.yaw]
  for (let i = 1; i < path.length; i++)
    yaws.push(yaws[i - 1]! + wrapped(path[i]!.yaw - path[i - 1]!.yaw))
  return path.map((one, i) => {
    let [total, yaw, pitch] = [0, 0, 0]
    for (let j = i; j >= 0 && one.at - path[j]!.at <= 3 * sigma; j--) {
      const weight = Math.exp(-((one.at - path[j]!.at) ** 2) / (2 * sigma * sigma))
      total += weight
      yaw += yaws[j]! * weight
      pitch += path[j]!.pitch * weight
    }
    for (let j = i + 1; j < path.length && path[j]!.at - one.at <= 3 * sigma; j++) {
      const weight = Math.exp(-((one.at - path[j]!.at) ** 2) / (2 * sigma * sigma))
      total += weight
      yaw += yaws[j]! * weight
      pitch += path[j]!.pitch * weight
    }
    return { ...one, yaw: wrapped(yaw / total), pitch: clampPitch(pitch / total) }
  })
}

export { smoothPath, springStep }
export type { Camera, Spot }
