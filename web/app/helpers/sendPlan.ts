import { slugOf } from '@skydock/scripts/client'
import type { SendPart, SendPlan } from '@skydock/scripts'

type Typing = { at: number; text: string; before: SendPlan }

const BACKUP = 'Backup'

const zipKey = (ending: string) => `zip:${ending}`

const settledPlan = (kept: SendPlan, places: string[]): SendPlan => {
  const placed = Object.entries(kept.placed)
  const first = places.includes(BACKUP)
    ? kept.zips.map(({ ending }): [string, string[]] => [zipKey(ending), [BACKUP]])
    : []
  return {
    ...kept,
    placed: Object.fromEntries(
      placed.length > 0
        ? placed.map(([key, to]) => [key, to.filter((name) => places.includes(name))])
        : first
    )
  }
}

const placesOf = (plan: SendPlan, key: string) => plan.placed[key] ?? []

const withPlaces = (plan: SendPlan, key: string, to: string[]): SendPlan => ({
  ...plan,
  placed: { ...plan.placed, [key]: to }
})

const placedIn = (plan: SendPlan, key: string, place: string) =>
  withPlaces(plan, key, [...new Set([...placesOf(plan, key), place])])

const takenOutOf = (plan: SendPlan, key: string, place: string) =>
  withPlaces(
    plan,
    key,
    placesOf(plan, key).filter((name) => name !== place)
  )

const withoutPlace = (plan: SendPlan, place: string) =>
  Object.keys(plan.placed).reduce((next, key) => takenOutOf(next, key, place), plan)

const straightIn = (plan: SendPlan, place: string, straight: boolean): SendPlan => {
  const others = (plan.inRoot ?? []).filter((name) => name !== place)
  return { ...plan, inRoot: straight ? [...others, place] : others }
}

const freeEnding = (part: SendPart, taken: string[], n = 1): string => {
  const first = part === 'film' ? 'montage' : part
  const ending = n === 1 ? first : `${first}-${n}`
  return taken.includes(ending) ? freeEnding(part, taken, n + 1) : ending
}

const withNewZip = (plan: SendPlan, part: SendPart): SendPlan => ({
  ...plan,
  zips: [
    ...plan.zips,
    {
      ending: freeEnding(
        part,
        plan.zips.map(({ ending }) => ending)
      ),
      parts: [part]
    }
  ]
})

const inZip = (plan: SendPlan, zipped: string, part: SendPart): SendPlan => ({
  ...plan,
  zips: plan.zips.map((zip) =>
    zip.ending === zipped ? { ...zip, parts: [...new Set([...zip.parts, part])] } : zip
  )
})

const outOfZip = (plan: SendPlan, zipped: string, part: SendPart): SendPlan => ({
  ...plan,
  zips: plan.zips
    .map((zip) =>
      zip.ending === zipped ? { ...zip, parts: zip.parts.filter((one) => one !== part) } : zip
    )
    .filter(({ parts }) => parts.length > 0)
})

const withoutZip = (plan: SendPlan, zipped: string): SendPlan => ({
  ...plan,
  zips: plan.zips.filter(({ ending }) => ending !== zipped)
})

const typedInto = ({ at, text, before }: Typing): SendPlan | null => {
  const ending = slugOf(text)
  const was = before.zips[at]?.ending
  if (was === undefined || was === ending) return before
  if (before.zips.some((zip) => zip.ending === ending)) return null
  const { [zipKey(was)]: to, ...placed } = before.placed
  return {
    ...before,
    zips: before.zips.map((zip) => (zip.ending === was ? { ...zip, ending } : zip)),
    placed: to ? { ...placed, [zipKey(ending)]: to } : placed
  }
}

export {
  inZip,
  outOfZip,
  placedIn,
  placesOf,
  settledPlan,
  straightIn,
  takenOutOf,
  typedInto,
  withNewZip,
  withoutPlace,
  withoutZip
}
export type { Typing }
