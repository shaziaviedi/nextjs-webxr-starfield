import type { MovementState } from '../simulation/player/Player';

export const INSTRUCTIONS = {
  overview: {
    title: 'Overview',
    controls: [
      ['Left click + hold / drag', 'Repel the starfield'],
      ['Right drag', 'Rotate the view'],
      ['Scroll', 'Zoom'],
      ['First person', 'Enter the world'],
    ],
  },
  firstPerson: {
    title: 'First person',
    controls: [
      ['WASD', 'Move; walk around a planet while grounded'],
      ['Click the scene, then move the mouse', 'Look around; drag if mouse lock is unavailable'],
      ['Touch an active starfield', 'Launch into floating'],
      ['Space / Shift while floating', 'Ascend / descend'],
      ['Approach a planet', 'Gravitational capture'],
      ['Space on a planet', 'Detach into floating'],
      ['Esc', 'Release the mouse'],
    ],
  },
  vr: {
    title: 'In VR',
    controls: [
      ['Left thumbstick', 'Left stick: move / walk on planetary surfaces'],
      ['Right thumbstick', 'Right stick: snap turn; center before turning again'],
      ['A / B', 'Floating: A to ascend · B to descend'],
      ['A on a planet', 'On a planet: press A to detach, then release'],
      ['Body / planets', 'Touch an active field to launch; approach a planet for capture'],
      ['Proximity', 'Move your body, controllers or palms through the field'],
      ['Controller ray', 'Point at a control; press and release the trigger'],
      ['Hand ray', 'Point and pinch when hand tracking is available'],
      ['Instructions', 'Select to dismiss or reopen this panel'],
      ['Exit VR', 'Select Exit VR or use the headset system menu'],
    ],
    availability: 'Upright view: steep planetary surfaces can appear tilted or inverted.',
  },
} as const;

export const MOVEMENT_HINT_DURATION = 4500;

export const MOVEMENT_MESSAGES: Record<MovementState, { label: string; desktop?: string; vr?: string }> = {
  WALKING_GROUND: { label: 'Walking', desktop: 'Touch an active starfield to launch', vr: 'Left stick to walk · Touch an active field to launch' },
  LAUNCHING: { label: 'Launching', desktop: 'Leaving the ground' },
  FLOATING: { label: 'Floating', desktop: 'Space / Shift to ascend / descend', vr: 'A / B to ascend / descend' },
  PLANET_CAPTURE: { label: 'Gravitational capture', desktop: 'Planetary gravity is drawing you in' },
  WALKING_PLANET: { label: 'Planetary surface', desktop: 'WASD to walk · Press Space to detach', vr: 'Left stick to walk · Press A to detach' },
  DETACHING: { label: 'Floating', desktop: 'Leaving the planetary surface' },
};
