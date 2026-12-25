import { t } from '@lingui/core/macro'
import { refusalOf } from '../../../packages/ui/forms'
import { placeLabel } from '../helpers/places'
import { routingEngine } from '../helpers/routing'
import type { actionArgs } from '../routes/api.camera'
import { useCameras } from './liveStore'
import { useBoard } from './useBoardModel'
import type { z } from 'zod'

const useCamera = (key: string) => {
  const { board } = useBoard()
  const cameras = useCameras()
  const known = cameras.known.find((camera) => camera.key === key)
  const here = cameras.mounted.find((camera) => camera.key === key)
  const name = known?.name ?? placeLabel({ kind: 'camera', name: key })
  const ask = async (asked: z.input<typeof actionArgs>, otherwise: string, done?: string) => {
    const answer = await routingEngine
      .action({ url: '/api/camera', actionArgs: asked })
      .catch(() => null)
    const refused = refusalOf(answer, otherwise)
    if (refused) board.setProblem(refused)
    else if (done) board.setNote(done)
  }
  return {
    here,
    known,
    name,
    eject: (mount: string) =>
      ask({ eject: mount }, t`${name} could not be ejected.`, t`${name} can be unplugged now.`),
    copyByItself: (on: boolean) => ask({ auto: { key, on } }, t`Request failed`)
  }
}

export { useCamera }
