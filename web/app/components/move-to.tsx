import { t } from '@lingui/core/macro'
import { placeKey } from '../helpers/places'
import type { Place } from '../helpers/places'
import { Menu, MenuItem } from './settings-menu'

const MoveTo = ({
  here,
  destinations,
  montages,
  onMove
}: {
  here: Place | null
  destinations: string[]
  montages: string[]
  onMove: (to: Place) => void
}) => {
  const choices: [Place, string][] = [
    [{ kind: 'sort' }, t`Fresh files`],
    ...destinations.map((name): [Place, string] => [{ kind: 'dz', name }, name]),
    ...montages.map((name): [Place, string] => [{ kind: 'pax', name }, t`${name}’s montage`]),
    [{ kind: 'montages' }, t`A new montage…`]
  ]
  return (
    <Menu
      label={t`Move to…`}
      lead='moveTo'
      side='left'>
      <span className='flex flex-col'>
        {choices
          .filter(([to]) => !here || placeKey(to) !== placeKey(here))
          .map(([to, name]) => (
            <MenuItem
              key={placeKey(to)}
              onClick={() => onMove(to)}>
              {name}
            </MenuItem>
          ))}
      </span>
    </Menu>
  )
}

export { MoveTo }
