async function* linesOf(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let held = ''
  for (;;) {
    const { value, done } = await reader.read()
    const lines = (held + decoder.decode(value, { stream: !done })).split('\n')
    held = done ? '' : (lines.pop() ?? '')
    yield* lines.filter(Boolean)
    if (done) return
  }
}

export { linesOf }
