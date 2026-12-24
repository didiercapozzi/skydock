import { t } from '@lingui/core/macro'
import { jobsUnderWay } from '@skydock/scripts'
import { isTakenUpAgain } from '@skydock/scripts/client'

const SAID: Record<string, (label: string) => string> = {
  upload: (label) => t`An upload is running (${label})`,
  process: () => t`Something is being processed`,
  render: (label) => t`${label}’s film is being rendered`,
  'camera-copy': (label) => t`${label} is being copied`,
  import: (label) => t`${label} is being copied in`,
  scan: () => t`A scan is running`,
  free: (label) => t`${label} is being freed`,
  'free-place': (label) => t`${label} is being freed`,
  bring: () => t`A file is being brought back`,
  'copy-back': () => t`Files are being copied back`,
  bin: () => t`Files are being brought back from the bin`,
  trash: () => t`Files are being put in the bin`,
  'camera-delete': () => t`Files are being deleted off a camera`
}

const IF_STOPPED: Record<string, () => string> = {
  upload: () =>
    t`The files already sent stay on the storage and are passed over next time; the one being sent is sent again from its start.`,
  process: () => t`The files already processed stay; the rest is left to process again.`,
  render: () => t`The film is as it was before; it has to be rendered again from its start.`,
  'camera-copy': () =>
    t`The files already copied stay; the rest is copied the next time the card is plugged in.`
}

const loader = () => {
  const work = jobsUnderWay().filter((job) => !isTakenUpAgain(job))
  const said = new Set(work.map(({ type, label }) => SAID[type]?.(label) ?? t`SkyDock is working`))
  const ifStopped = new Set(work.flatMap(({ type }) => IF_STOPPED[type]?.() ?? []))
  return Response.json({
    running: said.size > 0 ? [...said].join(' · ') : null,
    ifStopped: [...ifStopped]
  })
}

export { loader }
