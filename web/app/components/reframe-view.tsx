import { lookingAt } from '@skydock/scripts/client'
import { useEffect, useRef, useState } from 'react'

type Look = { yaw: number; pitch: number; roll: number; fov: number }

const RAD = Math.PI / 180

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
  const latest = useRef({ look, lookAt, aspect })
  const zoom = useRef(onZoom)
  useEffect(() => {
    latest.current = { look, lookAt, aspect }
    zoom.current = onZoom
  })

  useEffect(() => {
    const target = canvas.current
    const wheel = (e: WheelEvent) => {
      if (!zoom.current) return
      e.preventDefault()
      zoom.current(
        Math.max(20, Math.min(150, latest.current.look.fov * (e.deltaY > 0 ? 1.08 : 1 / 1.08)))
      )
    }
    target?.addEventListener('wheel', wheel, { passive: false })
    return () => target?.removeEventListener('wheel', wheel)
  }, [])

  useEffect(() => {
    const target = canvas.current
    const gl = target?.getContext('webgl', { preserveDrawingBuffer: true })
    if (!target || !gl) return
    const program = gl.createProgram()!
    gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, FRAGMENT))
    gl.linkProgram(program)
    gl['useProgram'](program)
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
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const source = video.current
      if (!source || source.readyState < 2) return
      const box = target.getBoundingClientRect()
      const [w, h] = [Math.max(1, Math.round(box.width)), Math.max(1, Math.round(box.height))]
      if (target.width !== w || target.height !== h) {
        target.width = w
        target.height = h
      }
      gl.viewport(0, 0, w, h)
      const { look: fixed, lookAt: follow, aspect: ratio } = latest.current
      const now = follow ? follow(source.currentTime, source.paused) : fixed
      const across = Math.tan((now.fov / 2) * RAD)
      gl.uniform4f(turn, now.yaw * RAD, now.pitch * RAD, -now.roll * RAD, 0)
      gl.uniform2f(reach, across, across / ratio)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
      gl.deleteTexture(texture)
      gl.deleteProgram(program)
    }
  }, [video])

  const [chosen, setChosen] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(
    null
  )

  const choose = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const box = target.getBoundingClientRect()
    const [x0, y0] = [e.clientX - box.left, e.clientY - box.top]
    let [x1, y1] = [x0, y0]
    const move = (event: PointerEvent) => {
      ;[x1, y1] = [event.clientX - box.left, event.clientY - box.top]
      setChosen({ x0, y0, x1, y1 })
    }
    const done = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', done)
      target.removeEventListener('pointercancel', done)
      setChosen(null)
      const width = Math.abs(x1 - x0)
      const { look: now, aspect: ratio } = latest.current
      const aimed = lookingAt(
        ((x0 + x1) / 2 / box.width) * 2 - 1,
        1 - ((y0 + y1) / 2 / box.height) * 2,
        now,
        ratio
      )
      onSelect?.({
        yaw: aimed.lon,
        pitch: Math.max(-89, Math.min(89, aimed.lat)),
        size: width < 8 ? 12 : Math.max(3, Math.min(60, (width / box.width) * now.fov))
      })
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', done)
    target.addEventListener('pointercancel', done)
  }

  const grab = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (selecting && onSelect) return choose(e)
    if (!onLook) return
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    let [x, y] = [e.clientX, e.clientY]
    const box = target.getBoundingClientRect()
    const move = (event: PointerEvent) => {
      const { look: now } = latest.current
      const perPixel = now.fov / box.width
      const yaw = now.yaw - (event.clientX - x) * perPixel
      const pitch = now.pitch + (event.clientY - y) * perPixel
      ;[x, y] = [event.clientX, event.clientY]
      onLook(((((yaw + 180) % 360) + 360) % 360) - 180, Math.max(-90, Math.min(90, pitch)))
    }
    const done = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', done)
      target.removeEventListener('pointercancel', done)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', done)
    target.addEventListener('pointercancel', done)
  }

  return (
    <>
      <canvas
        ref={canvas}
        onPointerDown={grab}
        className={`${className ?? ''} ${selecting ? 'cursor-crosshair touch-none' : onLook ? 'cursor-grab touch-none' : ''}`}
      />
      {reticle && (
        <div
          data-reticle=''
          style={{
            left: `${((reticle.x ?? 0) + 1) * 50}%`,
            top: `${(1 - (reticle.y ?? 0)) * 50}%`,
            width: `${Math.max(4, Math.min(80, (reticle.size / look.fov) * 100))}%`,
            aspectRatio: '1',
            transform: 'translate(-50%, -50%)'
          }}
          className='pointer-events-none absolute z-20 rounded-corner border-2 border-pick shadow-lift'
        />
      )}
      {chosen && (
        <div
          data-selection=''
          style={{
            left: Math.min(chosen.x0, chosen.x1),
            top: Math.min(chosen.y0, chosen.y1),
            width: Math.abs(chosen.x1 - chosen.x0),
            height: Math.abs(chosen.y1 - chosen.y0)
          }}
          className='pointer-events-none absolute z-20 border-2 border-pick bg-pick/20'
        />
      )}
    </>
  )
}

export { canLookAround, ReframeView }
export type { Look }
