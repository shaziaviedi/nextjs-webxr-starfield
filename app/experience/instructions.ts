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
    availability: 'Planetary gravity turns your view. Exit VR is always available in the upper right.',
  },
} as const;
