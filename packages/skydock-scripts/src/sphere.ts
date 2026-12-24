type Camera = { yaw: number; pitch: number; roll: number; fov: number }

const RAD = Math.PI / 180

const wrapped = (angle: number) => (((angle % 360) + 540) % 360) - 180

const clampPitch = (pitch: number) => Math.max(-89, Math.min(89, pitch))

const lookingAt = (x: number, y: number, camera: Camera, aspect: number) => {
  const reach = Math.tan((camera.fov / 2) * RAD)
  const [px, py] = [x * reach, (y * reach) / aspect]
  const [sr, cr] = [Math.sin(-camera.roll * RAD), Math.cos(-camera.roll * RAD)]
  const [sp, cp] = [Math.sin(camera.pitch * RAD), Math.cos(camera.pitch * RAD)]
  const [sy, cy] = [Math.sin(camera.yaw * RAD), Math.cos(camera.yaw * RAD)]
  const [rx, ry] = [px * cr - py * sr, px * sr + py * cr]
  const [qy, qz] = [ry * cp + sp, -ry * sp + cp]
  const [wx, wz] = [rx * cy + qz * sy, -rx * sy + qz * cy]
  return {
    lon: Math.atan2(wx, wz) / RAD,
    lat: Math.atan2(qy, Math.hypot(wx, wz)) / RAD
  }
}

const seenAt = (lon: number, lat: number, camera: Camera, aspect: number) => {
  const reach = Math.tan((camera.fov / 2) * RAD)
  const [sr, cr] = [Math.sin(-camera.roll * RAD), Math.cos(-camera.roll * RAD)]
  const [sp, cp] = [Math.sin(camera.pitch * RAD), Math.cos(camera.pitch * RAD)]
  const [sy, cy] = [Math.sin(camera.yaw * RAD), Math.cos(camera.yaw * RAD)]
  const [wx, wy, wz] = [
    Math.cos(lat * RAD) * Math.sin(lon * RAD),
    Math.sin(lat * RAD),
    Math.cos(lat * RAD) * Math.cos(lon * RAD)
  ]
  const [rx, qz] = [wx * cy - wz * sy, wx * sy + wz * cy]
  const [ry, rz] = [wy * cp - qz * sp, wy * sp + qz * cp]
  if (rz <= 1e-6) return null
  const [ux, uy] = [rx / rz, ry / rz]
  const [px, py] = [ux * cr + uy * sr, -ux * sr + uy * cr]
  return { x: px / reach, y: (py * aspect) / reach }
}

export { clampPitch, lookingAt, seenAt, wrapped }
export type { Camera }
