import { BIOLUMINESCENCE } from './bioluminescence';
import { QUEST_PARTICLES } from './questParticles';

export const FIELD_QUALITY = {
  low: { streams: 1, dust: 1 },
  quest: { streams: QUEST_PARTICLES.densityMultiplier, dust: 1 },
  balanced: { streams: 2, dust: 1.25 },
  high: { streams: 3, dust: 1.75 },
} as const;
export type FieldQuality = keyof typeof FIELD_QUALITY;
export type QualitySelection = FieldQuality | 'auto';

export function particleCount(config: { id?: string; count: number; referenceCount?: number }, kind: 'streams' | 'dust', quality: FieldQuality) {
  const density = quality === 'quest' ? Math.min(1, BIOLUMINESCENCE.densityMultiplier) * (kind === 'streams' ? QUEST_PARTICLES.streamDensity[config.id ?? ''] ?? 1 : 1)
    : quality === 'low' ? Math.min(1, BIOLUMINESCENCE.densityMultiplier)
    : BIOLUMINESCENCE.densityMultiplier * (kind === 'streams' ? BIOLUMINESCENCE.streamDensity[config.id ?? ''] ?? 1 : 1);
  return Math.min(config.count, Math.round((config.referenceCount ?? config.count) * FIELD_QUALITY[quality][kind] * density));
}
