import { useFrame } from '@react-three/fiber';
import { useEffect } from 'react';
import { particleTrailHistory } from '../../simulation/particleTrailHistory';
import { interactionStore } from '../../simulation/interactionStore';

export function InteractionRuntime() {
  useEffect(() => {
    particleTrailHistory.reset();
    return () => particleTrailHistory.reset();
  }, []);
  // after input/player updates, before particle uniforms; leave XR rendering to R3F
  useFrame((state, delta) => {
    interactionStore.step(delta);
    particleTrailHistory.step(state.clock.elapsedTime, interactionStore.uniforms);
  }, -0.25);
  return null;
}
