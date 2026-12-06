import type { FieldQuality } from './fieldQuality';

export const PARTICLE_TRAILS = {
  length: 1,
  brightness: 1.3,
  fadeDuration: 0.9,
  minimumRepulsion: 0.035,
  maximumStreakLength: 1.8,
  historySamples: 10,
  maximumSources: 8,
  quality: {
    low: { stride: 24, samples: 2 },
    quest: { stride: 12, samples: 4 },
    balanced: { stride: 8, samples: 14 },
    high: { stride: 5, samples: 24 },
  } satisfies Record<FieldQuality, { stride: number; samples: number }>,
};
