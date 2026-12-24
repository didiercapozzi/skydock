const MOMENTS = ['exit', 'opening', 'canopy', 'landing'] as const

type Moment = (typeof MOMENTS)[number]

export { MOMENTS }
export type { Moment }
