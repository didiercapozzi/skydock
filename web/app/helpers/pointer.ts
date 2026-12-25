const followPointer = (
  { currentTarget, pointerId }: React.PointerEvent,
  move: (event: PointerEvent) => void,
  end?: (event: PointerEvent) => void
) => {
  const following = new AbortController()
  const { signal } = following
  const mine = (hear: (event: PointerEvent) => void) => (event: PointerEvent) => {
    if (event.pointerId === pointerId) hear(event)
  }
  const over = mine((event) => {
    following.abort()
    end?.(event)
  })
  try {
    currentTarget.setPointerCapture(pointerId)
  } catch {}
  window.addEventListener('pointermove', mine(move), { signal })
  window.addEventListener('pointerup', over, { signal })
  window.addEventListener('pointercancel', over, { signal })
  return () => following.abort()
}

export { followPointer }
