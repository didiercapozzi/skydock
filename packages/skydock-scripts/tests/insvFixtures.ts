import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'

type Seen = { fov: number; right?: number; down?: number }

const SIDE = 720

const MAGIC = '8db42d694ccc418790edff439fe026bf'

const SPHERE = 'testsrc2=s=2048x1024:d=0.4:r=5'

const X264 = ['-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p']

const lens = (yaw: number, { fov, right = 0, down = 0 }: Seen) =>
  `v360=input=e:output=fisheye:h_fov=${fov}:v_fov=${fov}:yaw=${yaw}:w=${SIDE}:h=${SIDE}:interp=cubic,` +
  `pad=${SIDE + 80}:${SIDE + 80}:${40 + right}:${40 + down},crop=${SIDE}:${SIDE}:40:40`

const trailer = (model: string, parameters: string) => {
  const field = (tag: number, value: string) =>
    Buffer.concat([Buffer.from([tag, Buffer.byteLength(value)]), Buffer.from(value)])
  const record = Buffer.concat([
    field(0x0a, 'IXSE00000000'),
    field(0x12, model),
    field(0x1a, 'v1.0.0'),
    field(0x2a, parameters)
  ])
  const footer = Buffer.alloc(78)
  footer.writeUInt16LE(0x101, 0)
  footer.writeUInt32LE(record.length, 2)
  footer.writeUInt32LE(record.length + footer.length, 38)
  footer.write(MAGIC, 46, 'ascii')
  return Buffer.concat([record, footer])
}

const ffmpeg = (args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args])

const makeInsv = (
  dir: string,
  name: string,
  {
    layout,
    first = { fov: 204 },
    second = { fov: 204 },
    written
  }: {
    layout: 'tracks' | 'halves' | 'files'
    first?: Seen
    second?: Seen
    written?: { model: string; parameters: string }
  }
) => {
  const film = path.join(dir, name)
  const other = path.join(dir, name.replace('_00_', '_10_'))
  const lenses = `[0:v]split[s][t];[s]${lens(0, first)}[a];[t]${lens(180, second)}[b]`
  const sources = ['-f', 'lavfi', '-i', SPHERE, '-f', 'lavfi', '-i', 'sine=d=0.4']
  const made = ['-metadata', 'creation_time=2026-08-01T08:30:00Z', '-f', 'mp4']
  if (layout === 'halves')
    ffmpeg([
      ...sources,
      '-filter_complex',
      `${lenses};[a][b]hstack[both]`,
      ...['-map', '[both]', '-map', '1', ...X264, '-c:a', 'aac', ...made, film]
    ])
  else
    ffmpeg([
      ...[...sources, '-filter_complex', lenses, '-map', '[a]'],
      ...(layout === 'tracks' ? ['-map', '[b]'] : []),
      ...['-map', '1', ...X264, '-c:a', 'aac', ...made, film],
      ...(layout === 'files' ? ['-map', '[b]', ...X264, ...made, other] : [])
    ])
  if (written) fs.appendFileSync(film, trailer(written.model, written.parameters))
  return layout === 'files' ? [film, other] : [film]
}

const likenessToSphere = (film: string) => {
  const said = execFileSync(
    'ffmpeg',
    [
      ...['-hide_banner', '-i', film, '-f', 'lavfi', '-i', SPHERE],
      ...['-lavfi', '[0:v]scale=2048:1024[x];[x][1:v]psnr=stats_file=-', '-f', 'null', '-']
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] }
  ).toString()
  return Number(/psnr_avg:([\d.]+)/.exec(said)?.[1])
}

export { likenessToSphere, makeInsv, SIDE }
