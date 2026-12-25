const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

const idsOf = (files: { id: string }[]) => files.map((f) => f.id)

export { idsOf, messageOf }
