const PickFiles = ({
  accept,
  label,
  title,
  one = false,
  disabled,
  className,
  children,
  onFiles
}: {
  accept: string
  label?: string
  title?: string
  one?: boolean
  disabled?: boolean
  className: string
  children: React.ReactNode
  onFiles: (files: File[]) => void
}) => (
  <label
    title={title}
    className={`relative cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-accent has-disabled:cursor-default has-disabled:opacity-45 ${className}`}>
    {children}
    <input
      type='file'
      multiple={!one}
      accept={accept}
      aria-label={label}
      disabled={disabled}
      className='sr-only'
      onChange={({ target }) => {
        const files = [...(target.files ?? [])]
        target.value = ''
        if (files.length > 0) onFiles(files)
      }}
    />
  </label>
)

export { PickFiles }
