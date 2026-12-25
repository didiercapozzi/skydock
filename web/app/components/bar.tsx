const Bar = ({
  part,
  label,
  title,
  tone = 'bg-accent',
  className = 'h-1 bg-line'
}: {
  part: number
  label?: string
  title?: string
  tone?: string
  className?: string
}) => {
  const percent = Math.round(Math.min(1, Math.max(0, part)) * 100)
  return (
    <span
      title={title}
      className={`block flex-none overflow-hidden rounded-full ${className}`}
      {...(label && {
        role: 'progressbar',
        'aria-label': label,
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': percent
      })}>
      <span
        className={`block h-full rounded-full transition-[width] duration-200 ${tone}`}
        style={{ width: `${percent}%` }}
      />
    </span>
  )
}

export { Bar }
