import { i18n } from '@lingui/core'
import { t } from '@lingui/core/macro'
import { seenAt } from '@skydock/scripts/client'
import type { FrameCrop, JumpMoments, ProxyFact, Rotation } from '@skydock/scripts'
import { useState } from 'react'
import { pictureStyle } from '../helpers/shapes'
import { percent } from '../helpers/sizes'
import type { Following } from '../hooks/useFollowing'
import type { Framing } from '../hooks/useFraming'
import type { Player } from '../hooks/usePlayer'
import type { Snapshots } from '../hooks/useSnapshots'
import { Key, Mini } from './buttons'
import { FrameCropper } from './frame-cropper'
import { phaseAt } from './jump-graph'
import { ReframeView } from './reframe-view'
import { clock } from './utils'

const STAGE_LEAST = 240

const TAG =
  'pointer-events-none absolute z-10 rounded-corner bg-white px-2 py-0.75 font-mono text-micro leading-text whitespace-nowrap text-stage-ink tabular-nums'

const CHIP = 'rounded-full bg-black/55 px-2.5 py-0.75 text-micro font-semibold text-white'

const playsProxies = () =>
  document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"') !== ''

const whyBlank = (proxy?: ProxyFact) => {
  const proxyFailure = proxy?.reason
  if (!playsProxies())
    return t`This browser cannot play H.264 video — the format every proxy is made in — so no clip can be shown here. Open the board in Chrome, Edge or Safari, or in Firefox with its video codecs installed, and the clips play.`
  if (proxy?.state !== 'none')
    return t`The browser cannot show this clip’s picture. It is copied, processed and uploaded all the same.`
  return proxyFailure
    ? t`The browser cannot show this clip’s picture, and its proxy could not be made: ${proxyFailure}. It is copied, processed and uploaded all the same.`
    : t`The browser cannot show this clip’s picture — it is in a format only the editor reads, such as 4K HEVC. Its proxy is being made, and the preview plays it as soon as it is ready.`
}

const Quality = ({ player: { original, shrunk, play } }: { player: Player }) => {
  const copies = [
    { whole: false, name: t`Proxy`, hint: t`The small copy, which plays at once` },
    { whole: true, name: t`Original`, hint: t`The file itself, at the quality it was shot in` }
  ]
  return (
    <>
      {shrunk && (
        <span className='rounded-corner bg-black/70 px-2 py-1 text-micro text-white/80'>
          {t`This browser has no decoder for the clip itself — the small copy is playing`}
        </span>
      )}
      <span
        role='group'
        aria-label={t`Quality`}
        className='inline-flex h-8 gap-0.5 rounded-corner bg-black/70 p-0.75 text-small font-semibold text-white/80'>
        {copies.map(({ whole, name, hint }) => (
          <button
            key={name}
            type='button'
            aria-pressed={original === whole}
            title={hint}
            onClick={() => play(whole)}
            className={`rounded-corner px-2.5 ${original === whole ? 'bg-white text-stage-ink' : 'hover:text-white'}`}>
            {name}
          </button>
        ))}
      </span>
    </>
  )
}

const Rectangle = ({ cut, shape }: { cut: FrameCrop; shape: string }) => {
  const above = cut.y > 0.08
  return (
    <>
      <span
        aria-hidden='true'
        style={{
          left: `${cut.x * 100}%`,
          top: `calc(${cut.y * 100}% ${above ? '- 26px' : '+ 8px'})`,
          marginLeft: above ? 0 : 8
        }}
        className={TAG}>
        {percent(cut.width)} × {percent(cut.height)}
      </span>
      <span
        aria-hidden='true'
        style={{
          right: `calc(${(1 - cut.x - cut.width) * 100}% + 8px)`,
          bottom: `calc(${(1 - cut.y - cut.height) * 100}% + 8px)`
        }}
        className={TAG}>
        {t`keeps ${percent(cut.width * cut.height)} of the picture`}
        {shape.includes(':') && ` · ${shape}`}
      </span>
    </>
  )
}

const PreviewStage = ({
  name,
  isVideo,
  is360,
  proxy,
  moments,
  currentTime,
  duration,
  rotation,
  player,
  framing: { cut, ratio, shape, turned },
  snaps,
  following,
  onFrame
}: {
  name: string
  isVideo: boolean
  is360: boolean
  proxy?: ProxyFact
  moments?: JumpMoments | null
  currentTime: number
  duration: number
  rotation: Rotation
  player: Player
  framing: Framing
  snaps: Snapshots
  following: Following
  onFrame?: (frame: FrameCrop) => void
}) => {
  const [flat, setFlat] = useState(false)
  const { big, clip, leaveBig, photo, showBig, size, src, stage, twoCopies, video } = player
  const aspect = turned.width / turned.height
  const around = is360 && !flat && !cut
  const live = following.tracking?.live
  const look = live ? { ...snaps.look, yaw: live.yaw, pitch: live.pitch } : snaps.look
  const picture = {
    src,
    style: pictureStyle(size, rotation),
    className: `absolute top-1/2 left-1/2 rounded-corner transition-transform duration-150 ${around ? 'invisible' : ''}`
  }
  return (
    <div
      ref={stage}
      onDoubleClick={big ? leaveBig : showBig}
      style={big ? undefined : { containerType: 'size', minHeight: STAGE_LEAST }}
      className={
        big
          ? 'fixed inset-0 z-50 grid place-items-center bg-black'
          : 'no-drag group relative grid flex-1 place-items-center overflow-hidden rounded-corner bg-stage p-3'
      }>
      <span
        className='relative block'
        style={{
          aspectRatio: `${turned.width} / ${turned.height}`,
          width: big
            ? `min(100vw, calc(100vh * ${aspect}))`
            : `min(calc(100cqw - 24px), calc((100cqh - 24px) * ${aspect}))`
        }}>
        {isVideo ? (
          <video
            ref={video}
            controls={big}
            {...clip}
            {...picture}
          />
        ) : (
          <img
            ref={photo}
            alt={name}
            onLoad={player.onLoad}
            {...picture}
          />
        )}
        {around && (
          <ReframeView
            video={video}
            look={look}
            lookAt={live ? undefined : snaps.lookAt}
            reticle={
              live
                ? {
                    size: live.size,
                    ...seenAt(live.target.yaw, live.target.pitch, look, aspect)
                  }
                : undefined
            }
            aspect={aspect}
            onLook={(yaw, pitch) => snaps.aim({ yaw, pitch })}
            onZoom={(fov) => snaps.aim({ fov })}
            selecting={following.choosing}
            onSelect={following.select}
            className={`absolute inset-x-0 top-0 h-full w-full rounded-corner ${big ? 'h-[calc(100%-3rem)]' : ''}`}
          />
        )}
        {is360 && !cut && (
          <button
            type='button'
            aria-pressed={!flat}
            title={t`Look around inside the 360 picture: drag to turn, wheel to zoom`}
            onClick={() => setFlat(!flat)}
            className='absolute top-2 right-2 z-10 rounded-corner bg-scrim px-2.5 py-1 text-small font-semibold text-paper hover:opacity-90'>
            {flat ? t`Flat picture` : t`360° view`}
          </button>
        )}
        {isVideo && player.unplayable && (
          <span
            role='status'
            className='absolute inset-0 grid place-items-center rounded-corner bg-stage p-4 text-center text-body text-white/80'>
            {whyBlank(proxy)}
          </span>
        )}
        {isVideo && cut && !big && (
          <>
            <FrameCropper
              crop={cut}
              ratio={ratio}
              frame={turned}
              onChange={onFrame}
            />
            <Rectangle
              cut={cut}
              shape={shape}
            />
          </>
        )}
      </span>
      {isVideo && !big && (
        <>
          <div className='pointer-events-none absolute top-3.5 left-3.5 flex gap-1.5'>
            {moments && <span className={CHIP}>{i18n._(phaseAt(moments, currentTime).label)}</span>}
            <span className={CHIP}>
              {shape.includes(':') ? t`frame: ${shape}` : t`frame: whole`}
            </span>
          </div>
          {twoCopies && (
            <div className='absolute right-3 bottom-10 flex items-center gap-2'>
              <Quality player={player} />
            </div>
          )}
          <div className='pointer-events-none absolute right-0 bottom-0 left-0 flex items-end justify-between gap-2.5 bg-gradient-to-t from-black/50 to-transparent px-4 pt-6 pb-2.5 text-small text-white'>
            <span className='flex items-baseline gap-1.5 font-mono'>
              <span>{clock(currentTime)}</span>{' '}
              <span className='opacity-65'>/ {clock(duration)}</span>
            </span>
            <span className='opacity-85'>
              <Key>{t`space`}</Key>
            </span>
          </div>
        </>
      )}
      {big && (
        <div className='absolute top-3 right-3 flex items-center gap-2'>
          {twoCopies && <Quality player={player} />}
          <Mini
            title={t`Leave full screen (Esc)`}
            onClick={leaveBig}>
            {t`✕ Leave full screen`}
          </Mini>
        </div>
      )}
    </div>
  )
}

export { PreviewStage }
