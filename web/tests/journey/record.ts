import * as fs from 'node:fs'
import * as path from 'node:path'
import { z } from 'zod'
import type { World } from './app'

const readJson = (world: World, name: string): unknown =>
  JSON.parse(fs.readFileSync(path.join(world.output, name), 'utf8'))

const momentsSchema = z.looseObject({
  exit: z.number(),
  opening: z.number().optional(),
  canopy: z.number().optional(),
  landing: z.number().optional()
})

const groupSchema = z.looseObject({
  id: z.string(),
  files: z.array(z.object({ id: z.string() })),
  destination: z.string().optional(),
  passenger: z.looseObject({ firstname: z.string(), lastname: z.string() }).optional(),
  day: z.string().optional()
})

const fileSchema = z
  .looseObject({
    id: z.string(),
    path: z.string(),
    mtime: z.number().optional(),
    size: z.number().optional(),
    destination: z.string().nullish(),
    cropStart: z.number().nullish(),
    cropEnd: z.number().nullish(),
    rotation: z.number().nullish(),
    frame: z.looseObject({ width: z.number(), height: z.number() }).nullish(),
    moments: momentsSchema.nullish(),
    foundMoments: z.looseObject({ exit: z.number() }).nullish(),
    processed: z.looseObject({ size: z.number() }).nullish(),
    uploaded: z.looseObject({ remotePath: z.string(), md5: z.string() }).nullish()
  })
  .transform((file) => ({ ...file, filename: path.basename(file.path) }))

const manifestSchema = z.looseObject({
  files: z.array(fileSchema),
  destinations: z.array(z.looseObject({ name: z.string(), path: z.string().nullish() })).default([])
})

const manifestOf = (world: World) => manifestSchema.parse(readJson(world, 'manifest.json'))

const groupsOf = (world: World) => {
  const { files } = manifestOf(world)
  const { groups } = z
    .looseObject({ groups: z.array(groupSchema) })
    .parse(readJson(world, 'groups.json'))
  return groups.map((group) => ({
    ...group,
    files: group.files.flatMap(({ id }) => files.find((file) => file.id === id) ?? [])
  }))
}

const recorded = (world: World, filename: string) => {
  const file = manifestOf(world).files.find((one) => one.filename === filename)
  if (!file) throw new Error(`${filename} is not in the record`)
  return file
}

const recordedUploads = (world: World) =>
  new Map(manifestOf(world).files.map((f) => [f.filename, f.uploaded ?? null]))

const recordedRemotePaths = (world: World) =>
  [...recordedUploads(world).values()].flatMap((u) => (u ? [u.remotePath] : [])).sort()

const idOf = (world: World, filename: string) => {
  const id = manifestOf(world).files.find((f) => f.filename === filename)?.id
  if (!id) throw new Error(`the record has no ${filename}`)
  return id
}

const recordedJumps = (world: World) => groupsOf(world).map((g) => g.id)

const recordedFolders = (world: World) =>
  Object.fromEntries(manifestOf(world).destinations.map((d) => [d.name, d.path ?? null]))

export {
  groupsOf,
  idOf,
  manifestOf,
  readJson,
  recorded,
  recordedFolders,
  recordedJumps,
  recordedRemotePaths,
  recordedUploads
}
