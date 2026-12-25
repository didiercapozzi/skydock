import { jsonText } from '@skydock/scripts/client'
import type { FilmEdit } from '@skydock/scripts/client'
import { z } from 'zod'
import { musicStretches, stackClusters } from '../helpers/filmTimeline'
import type { Selected } from '../helpers/filmTimeline'
import { remembered } from './remembered'

const LANES = ['text', 'images', 'music'] as const
type Lane = (typeof LANES)[number]
type FoldedLanes = Record<Lane, boolean>

const LANE_OF = { clip: null, text: 'text', layer: 'images', music: 'music' } as const

const NONE: FoldedLanes = { text: false, images: false, music: false }

/* the lanes begin folded: each stack of items is one bar, opened when it is wanted */
const ALL: FoldedLanes = { text: true, images: true, music: true }

const isFolded = z.boolean().catch(false)
const storedLanes = jsonText.pipe(z.object({ text: isFolded, images: isFolded, music: isFolded }))

const folded = remembered<FoldedLanes>({
  key: 'skydock.foldedLanes',
  fallback: ALL,
  from: (stored) => storedLanes.safeParse(stored).data ?? null,
  to: JSON.stringify
})

const useFoldedLanes = folded.use
const setFoldedLanes = folded.set
const foldLane = (lane: Lane, on: boolean) => setFoldedLanes({ ...folded.read(), [lane]: on })

const openLanesOf = (edit: FilmEdit, items: Selected[]) => {
  const stretches = { text: edit.texts, images: edit.layers ?? [], music: musicStretches(edit) }
  for (const lane of LANES) {
    const own = items.filter(({ kind }) => LANE_OF[kind] === lane).map(({ id }) => id)
    const stacked = stackClusters(stretches[lane]).filter(({ ids }) => ids.length > 1)
    if (folded.read()[lane] && stacked.some(({ ids }) => own.some((id) => ids.includes(id))))
      foldLane(lane, false)
  }
}

export { foldLane, NONE as NO_FOLDED_LANES, openLanesOf, setFoldedLanes, useFoldedLanes }
export type { Lane }
