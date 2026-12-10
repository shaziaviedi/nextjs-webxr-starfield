import type { FieldQuality } from './fieldQuality';

export const PARTICLE_DETAIL = {
  quality: { low: 0, quest: 1, balanced: 2, high: 3 } satisfies Record<FieldQuality, number>,
  brightnessVariation: 0.16,
  membraneStrength: 0.11,
  filamentStrength: 0.09,
  reactiveCoreGain: 0.18,
  trailCoreStrength: 0.24,
  trailMotionGain: 0.35,
  trailMinimumLengthFraction: 0.35,
};

export function particleDetailDefines(quality: FieldQuality) {
  return { PARTICLE_DETAIL: PARTICLE_DETAIL.quality[quality] };
}
