import * as fs from 'node:fs'
import * as path from 'node:path'
import { mapOfTheBoard } from '../packages/skydock-scripts/src/boardMap'
import { asMarkdown } from '../packages/skydock-scripts/src/boardMapPage'
import { UPLOADED_LOCKED } from '../packages/skydock-scripts/src/fileStatus'
import { FREED_LOCKED } from '../packages/skydock-scripts/src/montageNames'

const repo = path.join(import.meta.dirname, '..')
const read = (file: string) => fs.readFileSync(path.join(repo, file), 'utf-8')

const map = mapOfTheBoard({
  args: read('web/app/routes/manifest/args.ts'),
  api: read('web/app/routes/api.manifest.ts'),
  sourceOf: (file) => {
    try {
      return read(file)
    } catch {
      return null
    }
  },
  known: { FREED_LOCKED, UPLOADED_LOCKED }
})

const page = asMarkdown(map)
const at = path.join(repo, 'docs', 'the-board-from-the-inside.md')

if (process.argv.includes('--check')) {
  const there = fs.existsSync(at) ? fs.readFileSync(at, 'utf-8') : ''
  if (there === page) console.log(`[map] ${path.relative(repo, at)} says what the code says`)
  else {
    console.error(`[map] ${path.relative(repo, at)} is out of date — run it without --check`)
    process.exit(1)
  }
} else {
  fs.mkdirSync(path.dirname(at), { recursive: true })
  fs.writeFileSync(at, page)
  console.log(
    `[map] ${map.intents.length} intents written to ${path.relative(repo, at)}${
      map.trouble.length > 0 ? `, and ${map.trouble.length} thing(s) that do not add up` : ''
    }`
  )
  for (const trouble of map.trouble) console.log(`      ${trouble}`)
}
