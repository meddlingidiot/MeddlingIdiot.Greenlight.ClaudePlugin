import type { ClientSurface } from 'claude-code'

import type { Light } from '../types'
import { LAMPS } from './stoplight'

type Props = { light: Light; isBuilding: boolean }

/**
 * The little stoplight beside the message box. It breathes while something is building, on its own
 * clock, so that nothing has to be sent here once a second; pressing it asks for the pane.
 */
export default function Lamp({ light, isBuilding }: Props, surface: ClientSurface<{ isBuilding: boolean; isLow: boolean }>) {
  const { Box, Text } = surface.elements
  if (surface.state === undefined) {
    surface.every(900, () => {
      if (surface.state?.isBuilding) surface.setState({ isBuilding: true, isLow: !surface.state.isLow })
    })
    surface.onPointer(event => {
      if (event.type === 'down') surface.post('open')
    })
  }
  // The clock sees the state, not these props, and has nothing to redraw while nothing is building.
  if (surface.state?.isBuilding !== isBuilding) surface.setState({ isBuilding, isLow: false })

  const isLow = isBuilding && !surface.isMotionReduced && surface.state?.isLow === true
  return (
    <Box flexDirection="column">
      {LAMPS.map(lamp => (
        <Text key={lamp.light} color={lamp.light === light && !isLow ? lamp.lit : lamp.unlit}>●</Text>
      ))}
    </Box>
  )
}
