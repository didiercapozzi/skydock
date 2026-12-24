const NAMED = /^(VID_(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)_)([01])(0_\d+\.insv)$/i

const otherLensOf = (name: string) => {
  const found = NAMED.exec(name)
  return found ? `${found[1]}${found[8] === '0' ? '1' : '0'}${found[9]}` : null
}

const isSecondLens = (name: string) => NAMED.exec(name)?.[8] === '1'

const clockIn = (name: string) => {
  const found = NAMED.exec(name)
  if (!found) return null
  const [, , year, month, day, hour, minute, second] = found
  return `${year}-${month}-${day}T${hour}:${minute}:${second}`
}

export { clockIn, isSecondLens, otherLensOf }
