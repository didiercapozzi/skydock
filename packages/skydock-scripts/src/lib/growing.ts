import { statOrNull } from './fs'
import { every } from './watching'

const watchGrowth = (
  files: string[],
  total: number,
  onPart: (part: number) => void,
  everyMs = 250
) =>
  total <= 0
    ? () => {}
    : every(everyMs, async () => {
        for (const file of files) {
          const stats = await statOrNull(file)
          if (stats) return onPart(Math.min(1, stats.size / total))
        }
      })

export { watchGrowth }
