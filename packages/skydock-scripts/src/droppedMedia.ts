import * as path from 'node:path'
import { isDroppable } from './constants'
import { statOrNull, walkFiles } from './lib/fs'
import { sizeOf } from './utils'

const insideOf = async (where: string) => {
  const said = await statOrNull(where)
  if (said?.isDirectory()) return walkFiles(where)
  return said?.isFile() ? [where] : []
}

const mediaUnder = async (dropped: string[]) => {
  const found = new Set((await Promise.all(dropped.map(insideOf))).flat())
  return Promise.all(
    [...found]
      .filter((file) => isDroppable(path.basename(file)))
      .sort()
      .map(async (file) => ({ path: file, name: path.basename(file), size: await sizeOf(file) }))
  )
}

export { mediaUnder }
