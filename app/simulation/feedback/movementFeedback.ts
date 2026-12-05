import { Vector3 } from 'three';
import type { MovementState, Player } from '../player/Player';

export type MovementCue = 'launch' | 'land' | 'detach';

export const movementFeedbackUniforms = {
  uLaunchOrigin: { value: new Vector3() },
  uLaunchPulse: { value: 0 },
  uCaptureOrigin: { value: new Vector3() },
  uCaptureGlow: { value: 0 },
};

export function createMovementFeedback(player: Player, cue: (kind: MovementCue) => void) {
  let previous: MovementState = player.movementState;
  let launchAge = Infinity;
  let landingAge = Infinity;
  let captureRange = 0;
  let enabled = false;
  const landingPosition = new Vector3();
  const landingNormal = new Vector3(0, 1, 0);
  const sample = { grounded: true, speed: 0, capture: 0, floating: false, landing: 0, landingPosition, landingNormal };
  const reset = () => {
    previous = player.movementState;
    launchAge = landingAge = Infinity;
    captureRange = 0;
    movementFeedbackUniforms.uLaunchPulse.value = 0;
    movementFeedbackUniforms.uCaptureGlow.value = 0;
    sample.landing = sample.capture = 0;
  };
  const unsubscribe = player.subscribeState(() => {
    const next = player.movementState;
    if (enabled) {
      if (next === 'LAUNCHING') {
        launchAge = 0;
        movementFeedbackUniforms.uLaunchOrigin.value.copy(player.position).addScaledVector(player.localUp, 0.8);
        cue('launch');
      }
      if (next === 'PLANET_CAPTURE') captureRange = 0;
      if ((next === 'WALKING_PLANET' || next === 'WALKING_GROUND') && previous !== 'WALKING_GROUND' && previous !== 'WALKING_PLANET') {
        landingAge = 0;
        cue('land');
      }
      if (next === 'DETACHING') cue('detach');
    }
    previous = next;
  });
  return {
    setEnabled(value: boolean) {
      if (value !== enabled) { enabled = value; reset(); }
    },
    step(delta: number) {
      if (!enabled) return sample;
      const dt = Math.min(0.1, Math.max(0, delta));
      launchAge += dt;
      landingAge += dt;
      movementFeedbackUniforms.uLaunchPulse.value = launchAge < 0.85 ? Math.sin(Math.PI * launchAge / 0.85) : 0;
      let capture = 0;
      if (player.movementState === 'PLANET_CAPTURE') {
        const distance = player.position.distanceTo(player.debug.landingTarget);
        captureRange = Math.max(captureRange, distance, 0.01);
        capture = 0.15 + 0.85 * (1 - Math.min(1, distance / captureRange));
        movementFeedbackUniforms.uCaptureOrigin.value.copy(player.debug.landingTarget);
      }
      sample.capture += (capture - sample.capture) * -Math.expm1(-6 * dt);
      movementFeedbackUniforms.uCaptureGlow.value = sample.capture;
      sample.grounded = player.grounded;
      // Intent excludes the orbital velocity of a moving support body.
      sample.speed = player.grounded ? Math.min(1, player.desiredVelocity.length() / 3) : 0;
      sample.floating = player.movementState === 'FLOATING' || player.movementState === 'DETACHING';
      sample.landing = landingAge < 0.65 && player.grounded ? Math.sin(Math.PI * landingAge / 0.65) : 0;
      landingNormal.copy(player.support?.normal ?? player.localUp);
      landingPosition.copy(player.position).addScaledVector(landingNormal, 0.025);
      return sample;
    },
    dispose() { unsubscribe(); reset(); },
  };
}
