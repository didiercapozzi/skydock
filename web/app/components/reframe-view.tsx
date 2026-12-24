import { clampPitch, lookingAt, wrapped } from '@skydock/scripts/client'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { clamp } from '../helpers/zoomView'

type Look = { yaw: number; pitch: number; roll: number; fov: number }

type Point = { x: number; y: number }

const RAD = Math.PI / 180

const [WIDEST, NARROWEST] = [150, 20]

const NOTCH = 1.08

const A_CLICK = 8

const VERTEX = 'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}'

const FRAGMENT = `precision highp float;
varying vec2 v;
uniform sampler2D film;
uniform vec4 turn;
uniform vec2 reach;
void main(){
  vec3 d=vec3(v.x*reach.x,v.y*reach.y,1.);
  d.xy=vec2(d.x*cos(turn.z)-d.y*sin(turn.z),d.x*sin(turn.z)+d.y*cos(turn.z));
  d.yz=vec2(d.y*cos(turn.y)+d.z*sin(turn.y),-d.y*sin(turn.y)+d.z*cos(turn.y));
  d.xz=vec2(d.x*cos(turn.x)+d.z*sin(turn.x),-d.x*sin(turn.x)+d.z*cos(turn.x));
  float lon=atan(d.x,d.z);
  float lat=atan(d.y,length(d.xz));
  gl_FragColor=texture2D(film,vec2(lon/6.2831853+.5,.5-lat/3.1415927));
}`

const sphereOn = (canvas: HTMLCanvasElement) => {
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true })
  if (!gl) return null
  const program = gl.createProgram()
  gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const turn = gl.getUniformLocation(program, 'turn')
  const reach = gl.getUniformLocation(program, 'reach')
  return {
    draw: (film: HTMLVideoElement, { yaw, pitch, roll, fov }: Look, aspect: number) => {
      const box = canvas.getBoundingClientRect()
      const [w, h] = [Math.max(1, Math.round(box.width)), Math.max(1, Math.round(box.height))]
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
      gl.viewport(0, 0, w, h)
      const across = Math.tan((fov / 2) * RAD)
      gl.uniform4f(turn, yaw * RAD, pitch * RAD, -roll * RAD, 0)
      gl.uniform2f(reach, across, across / aspect)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, film)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
    forget: () => {
      gl.deleteTexture(texture)
      gl.deleteProgram(program)
    }
  }
}

let lookable: boolean | undefined

const canLookAround = () =>
  (lookable ??=
    typeof document !== 'undefined' &&
    document.createElement('canvas').getContext('webgl') !== null)

const shader = (gl: WebGLRenderingContext, type: number, source: string) => {
  const one = gl.createShader(type)!
  gl.shaderSource(one, source)
  gl.compileShader(one)
  return one
}

const ReframeView = ({
  video,
  look,
  lookAt,
  aspect,
  onLook,
  onZoom,
  selecting = false,
  onSelect,
  reticle,
  className
}: {
  video: React.RefObject<HTMLVideoElement | null>
  look: Look
  lookAt?: (seconds: number, paused: boolean) => Look
  aspect: number
  onLook?: (yaw: number, pitch: number) => void
  onZoom?: (fov: number) => void
  selecting?: boolean
  reticle?: { size: number; x?: number; y?: number }
  onSelect?: (target: { yaw: number; pitch: number; size: number }) => void
  className?: string
}) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  const held = useRef<(Point & { yaw: number; pitch: number }) | null>(null)
  const [box, setBox] = useState<{ from: Point; to: Point } | null>(null)

  const wheel = useEffectEvent((e: WheelEvent) => {
    if (!onZoom) return
    e.preventDefault()
    onZoom(clamp(look.fov * (e.deltaY > 0 ? NOTCH : 1 / NOTCH), NARROWEST, WIDEST))
  })
  useEffect(() => {
    const target = canvas.current
    target?.addEventListener('wheel', wheel, { passive: false })
    return () => target?.removeEventListener('wheel', wheel)
  }, [])

  const show = useEffectEvent((draw: NonNullable<ReturnType<typeof sphereOn>>['draw']) => {
    const film = video.current
    if (!film || film.readyState < 2) return
    draw(film, lookAt ? lookAt(film.currentTime, film.paused) : look, aspect)
  })
  useEffect(() => {
    const sphere = canvas.current && sphereOn(canvas.current)
    if (!sphere) return
    let frame = 0
    const next = () => {
      frame = requestAnimationFrame(next)
      show(sphere.draw)
    }
    next()
    return () => {
      cancelAnimationFrame(frame)
      sphere.forget()
    }
  }, [])

  const pointOf = (e: React.PointerEvent) => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - left, y: e.clientY - top, width, height }
  }
  const select = (from: Point, { width, height, ...to }: ReturnType<typeof pointOf>) => {
    const across = Math.abs(to.x - from.x)
    const { lon, lat } = lookingAt(
      (from.x + to.x) / width - 1,
      1 - (from.y + to.y) / height,
      look,
      aspect
    )
    onSelect?.({
      yaw: lon,
      pitch: clampPitch(lat),
      size: across < A_CLICK ? 12 : clamp((across / width) * look.fov, 3, 60)
    })
  }
  const letGo = () => {
    held.current = null
    setBox(null)
  }

  return (
    <>
      <canvas
        ref={canvas}
        onPointerDown={(e) => {
          if (!selecting && !onLook) return
          e.currentTarget.setPointerCapture(e.pointerId)
          held.current = { ...pointOf(e), yaw: look.yaw, pitch: look.pitch }
        }}
        onPointerMove={(e) => {
          const from = held.current
          if (!from) return
          const to = pointOf(e)
          if (selecting) return setBox({ from, to })
          const perPixel = look.fov / to.width
          onLook?.(
            wrapped(from.yaw - (to.x - from.x) * perPixel),
            clamp(from.pitch + (to.y - from.y) * perPixel, -90, 90)
          )
        }}
        onPointerUp={(e) => {
          const from = held.current
          letGo()
          if (from && selecting) select(from, pointOf(e))
        }}
        onPointerCancel={letGo}
        className={`${className ?? ''} ${selecting ? 'cursor-crosshair touch-none' : onLook ? 'cursor-grab touch-none' : ''}`}
      />
      {reticle && (
        <div
          data-reticle=''
          style={{
            left: `${((reticle.x ?? 0) + 1) * 50}%`,
            top: `${(1 - (reticle.y ?? 0)) * 50}%`,
            width: `${clamp((reticle.size / look.fov) * 100, 4, 80)}%`,
            aspectRatio: '1',
            transform: 'translate(-50%, -50%)'
          }}
          className='pointer-events-none absolute z-20 rounded-corner border-2 border-pick shadow-lift'
        />
      )}
      {box && (
        <div
          data-selection=''
          style={{
            left: Math.min(box.from.x, box.to.x),
            top: Math.min(box.from.y, box.to.y),
            width: Math.abs(box.to.x - box.from.x),
            height: Math.abs(box.to.y - box.from.y)
          }}
          className='pointer-events-none absolute z-20 border-2 border-pick bg-pick/20'
        />
      )}
    </>
  )
}

export { canLookAround, ReframeView }
export type { Look }
