type Camera = { yaw: number; pitch: number; roll: number; fov: number }

const RAD = Math.PI / 180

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

export { lookingAt }
export type { Camera }
