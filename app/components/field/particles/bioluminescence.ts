import { BIOLUMINESCENCE, glowStrength } from '../../../data/bioluminescence';
import type { GlowSelection } from '../../../data/bioluminescence';
import type { FieldQuality } from '../../../data/fieldQuality';

export function createBioluminescenceUniforms(quality: FieldQuality, selection: GlowSelection) {
  return {
    uAmbientBrightness: { value: BIOLUMINESCENCE.ambientBrightness },
    uInteractionBrightness: { value: BIOLUMINESCENCE.interactionBrightnessMultiplier },
    uGlowFalloff: { value: BIOLUMINESCENCE.glowFalloff },
    uGlowPropagation: { value: BIOLUMINESCENCE.propagationRadius },
    uPropagationDuration: { value: BIOLUMINESCENCE.propagationDuration },
    uMaximumEmission: { value: BIOLUMINESCENCE.maximumEmission },
    uTrailGlowMultiplier: { value: BIOLUMINESCENCE.trailBrightnessMultiplier },
    uBloomStrength: { value: glowStrength(quality, selection) },
    uBloomThreshold: { value: BIOLUMINESCENCE.bloomThreshold },
    uHaloSize: { value: BIOLUMINESCENCE.particleHaloSize },
  };
}

export const bioluminescenceGLSL = /* glsl */ `
  uniform float uAmbientBrightness;
  uniform float uInteractionBrightness;
  uniform float uGlowFalloff;
  uniform float uGlowPropagation;
  uniform float uPropagationDuration;
  uniform float uMaximumEmission;
  uniform float uTrailGlowMultiplier;
  uniform float uBloomStrength;
  uniform float uBloomThreshold;
  uniform float uHaloSize;

  float sourceGlow(float strength, float distanceToSource, float radius, float age) {
    float spread = mix(1.0, uGlowPropagation, smoothstep(0.0, uPropagationDuration, age));
    float envelope = 1.0 - smoothstep(0.0, radius * spread, distanceToSource);
    return strength * pow(envelope, uGlowFalloff);
  }
  float glowResponse(float activation) {
    return 1.0 + (uInteractionBrightness - 1.0) * (1.0 - exp(-max(0.0, activation)));
  }
`;
