import { useEffect, useEffectEvent, useRef } from 'react'
import { FILM_ACTIONS, keyNames } from '../helpers/filmKeys'
import type { FilmAction } from '../helpers/filmKeys'
import { useFilmKeys } from './useFilmKeys'

type Tools = Record<FilmAction, { off?: boolean; run: () => void }>

const TYPED_IN = /^(text|number|search|email|url|tel|password)$/
const REPEATING = /^(Arrow\w+|Enter| )$/
const NATIVE = 'button, a[href], input:not([type=range]), summary'
const PRESSED = 'button, input[type=checkbox]'
const ARROWED = '[role=slider], input[type=range]'
const ACROSS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 }

const isTyping = (target: HTMLElement | null) =>
  target instanceof HTMLInputElement
    ? TYPED_IN.test(target.type)
    : Boolean(target?.isContentEditable || target?.matches('textarea, select'))

const useFilmKeyboard = ({
  tools,
  undo,
  copy,
  paste,
  nudge,
  step,
  jump,
  toggle,
  help
}: {
  tools: Tools
  undo: () => void
  copy: () => boolean
  paste: () => boolean
  nudge: (seconds: number) => boolean
  step: (seconds: number) => void
  jump: (to: 'Home' | 'End') => void
  toggle: () => void
  help: () => void
}) => {
  const bound = useFilmKeys()
  const tabbed = useRef(false)

  const taken = (e: KeyboardEvent, target: HTMLElement | null) => {
    const letter = e.key.toLowerCase()
    const free = !e.getModifierState('AltGraph')
    const across = target?.matches(ARROWED) ? 0 : (ACROSS[e.key] ?? 0) * (e.shiftKey ? 1 : 0.1)
    const reached = (which: string) => tabbed.current && Boolean(target?.matches(which))

    if (free && (e.ctrlKey || e.metaKey)) {
      if (e.altKey || e.shiftKey) return false
      if (letter === 'z') {
        undo()
        return true
      }
      if (window.getSelection()?.toString()) return false
      return letter === 'c' ? copy() : letter === 'v' && paste()
    }
    if (free && e.altKey) return across !== 0 && nudge(across)

    if (e.key === ' ' || e.key === 'Enter') {
      if (reached(NATIVE)) return false
      if (!e.repeat) toggle()
      return true
    }
    if (across !== 0) {
      step(across)
      return true
    }
    if (e.key === 'Home' || e.key === 'End') {
      if (target?.matches('input[type=range]')) return false
      jump(e.key)
      return true
    }
    if (e.key === '?') {
      help()
      return true
    }
    if (e.shiftKey && /^\p{L}$/u.test(e.key)) return false

    const names = keyNames(e)
    const action = FILM_ACTIONS.find((one) => bound[one].some((key) => names.includes(key)))
    if (!action || (action === 'delete' && reached(PRESSED))) return false
    if (!tools[action].off) tools[action].run()
    return true
  }

  const hear = useEffectEvent((e: KeyboardEvent) => {
    const target = e.target instanceof HTMLElement ? e.target : null
    if (isTyping(target) || document.querySelector('[aria-modal="true"]')) return
    if (e.repeat && !REPEATING.test(e.key)) return
    if (taken(e, target)) e.preventDefault()
  })

  useEffect(() => {
    const focused = ({ target }: FocusEvent) => {
      tabbed.current = target instanceof Element && target.matches(':focus-visible')
    }
    const left = ({ relatedTarget }: FocusEvent) => {
      if (!relatedTarget) tabbed.current = false
    }
    window.addEventListener('keydown', hear)
    window.addEventListener('focusin', focused)
    window.addEventListener('focusout', left)
    return () => {
      window.removeEventListener('keydown', hear)
      window.removeEventListener('focusin', focused)
      window.removeEventListener('focusout', left)
    }
  }, [])
}

export { useFilmKeyboard }
export type { Tools }
