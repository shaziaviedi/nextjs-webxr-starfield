import { PALETTE } from '../data/palette';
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
  fadeIn: 320,
  visibleDuration: 3400,
  fadeOut: 700,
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
  width: 1.76,
  height: 0.264,
  opacity: 0.95,
  backingOpacity: 0.22,
  glowColor: PALETTE.paleViolet,
  glowOpacity: 0.16,
  textColor: '#eee9f7',
  fontSize: 56,
  canvasWidth: 1280,
  canvasHeight: 192,
};
