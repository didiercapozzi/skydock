import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'

const drawn = vi.fn()

const Part = () => {
  drawn()
  return <p>Part</p>
}

const Page = () => {
  const [presses, setPresses] = useState(0)
  return (
    <>
      <button
        type='button'
        onClick={() => setPresses(presses + 1)}>
        {`Pressed ${presses}`}
      </button>
      <Part />
    </>
  )
}

test('a part of a page is not drawn again when nothing it shows has changed', async () => {
  await render(<Page />)
  drawn.mockClear()

  await userEvent.click(page.getByRole('button', { name: 'Pressed 0' }))

  await expect.element(page.getByRole('button', { name: 'Pressed 1' })).toBeVisible()
  expect(drawn).not.toHaveBeenCalled()
})
