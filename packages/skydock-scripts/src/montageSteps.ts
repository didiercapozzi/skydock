import type { MontageFact } from './boardAnswer'
import type { ManifestGroup } from './types'

const MONTAGE_STEPS = ['Edited', 'Rendered', 'Uploaded', 'Emailed'] as const

type MontageStep = (typeof MONTAGE_STEPS)[number]

/* A montage is of use from the moment it has a name: its clips are edited where they are, and nothing is
   made until something is handed over. The steps are what can be done with it, and none is forced. A
   montage is finished when the person says so, or when it has been freed from this machine; until then it
   has a step to take next. */
const montageSteps = ({
  group,
  facts,
  emailed
}: {
  group: ManifestGroup
  facts?: MontageFact
  emailed: boolean
}) => {
  const done: Record<MontageStep, boolean> = {
    Edited: Boolean(facts?.edit || group.freed),
    Rendered: Boolean(facts?.film || group.uploaded || group.freed),
    Uploaded: Boolean(group.uploaded),
    Emailed: emailed
  }
  const steps = MONTAGE_STEPS.map((name) => ({ name, done: done[name] }))
  const kept = group.done !== undefined && !group.freed
  const found = steps.findIndex((step) => !step.done)
  const at = kept || found === -1 ? steps.length : found
  return { steps, at, next: steps[at]?.name ?? null, kept }
}

type MontageProgress = ReturnType<typeof montageSteps>

const furthestBehind = (progress: MontageProgress[]) =>
  progress.reduce<MontageProgress | null>(
    (behind, one) => (behind === null || one.at < behind.at ? one : behind),
    null
  )

export { furthestBehind, montageSteps }
export type { MontageProgress, MontageStep }
