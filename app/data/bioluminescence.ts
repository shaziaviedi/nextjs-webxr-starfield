import type { FieldQuality } from './fieldQuality';

export type GlowSelection = 'off' | 'soft' | 'rich';
export const BIOLUMINESCENCE = {
  ambientBrightness: 0.82,
  interactionBrightnessMultiplier: 3.2,
  glowFalloff: 1.6,
  glowRecoveryDuration: 1.4,
  glowActivationSpeed: 5,
  propagationRadius: 1.35,
  propagationDuration: 0.6,
  maximumEmission: 2.8,
  densityMultiplier: 1,
  streamDensity: { crossing: 1.7, 'mass-wake': 1.8, 'standing-loop': 1.55 } as Readonly<Record<string, number>>,
  cloudConcentration: 0.7,
  cloudSpread: 0.6,
  trailBrightnessMultiplier: 0.85,
  bloomStrength: 0.65,
  bloomThreshold: 1.05,
  particleHaloSize: 2.4,
  quality: { low: 0.25, quest: 0.5, balanced: 0.8, high: 1 } satisfies Record<FieldQuality, number>,
};

export function glowStrength(quality: FieldQuality, selection: GlowSelection) {
  return BIOLUMINESCENCE.bloomStrength * BIOLUMINESCENCE.quality[quality] * (selection === 'off' ? 0 : selection === 'soft' ? 0.6 : 1);
}
