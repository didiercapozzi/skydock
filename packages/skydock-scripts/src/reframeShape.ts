import { z } from 'zod'

const reframeKeySchema = z.object({
  at: z.number().min(0),
  yaw: z.number().min(-180).max(180),
  pitch: z.number().min(-90).max(90),
  roll: z.number().min(-180).max(180),
  fov: z.number().min(20).max(150)
})

const reframeSchema = z.object({ keys: z.array(reframeKeySchema).min(1).max(300) })

export { reframeKeySchema, reframeSchema }
