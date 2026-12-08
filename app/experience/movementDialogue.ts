import type { MovementState } from '../simulation/player/Player';

export const MOVEMENT_DIALOGUE: Record<MovementState, string> = {
  WALKING_GROUND: "You're grounded.",
  LAUNCHING: 'The field lifts you.',
  FLOATING: "You're drifting freely.",
  PLANET_CAPTURE: 'Something is pulling you closer.',
  WALKING_PLANET: "You've found your footing.",
  DETACHING: 'Back into the open field.',
};

export const DIALOGUE_TIMING = {
  fadeIn: 450,
  visibleDuration: 2400,
  fadeOut: 650,
  minimumVisible: 900,
  repeatCooldown: 8000,
};

export function dialogueOpacity(phase: 'visible' | 'leaving', elapsed: number) {
  const t = Math.max(0, Math.min(1, elapsed / (phase === 'visible' ? DIALOGUE_TIMING.fadeIn : DIALOGUE_TIMING.fadeOut)));
  const eased = t * t * (3 - 2 * t);
  return phase === 'visible' ? eased : 1 - eased;
}

export const XR_DIALOGUE = {
  distance: 2,
  verticalOffset: -0.4,
  width: 1.55,
  height: 0.22,
  opacity: 0.8,
  backingOpacity: 0.08,
};
