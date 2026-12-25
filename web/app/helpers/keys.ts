const typingInField = ({ target }: KeyboardEvent) =>
  target instanceof HTMLElement && target.matches('textarea, select, input:not([type=range])')

const withModifier = ({ ctrlKey, metaKey, altKey }: KeyboardEvent) => ctrlKey || metaKey || altKey

export { typingInField, withModifier }
