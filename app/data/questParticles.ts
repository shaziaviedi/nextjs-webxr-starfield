export const QUEST_PARTICLES = {
  densityMultiplier: 1.65,
  streamDensity: { crossing: 1.45, 'mass-wake': 1.35, 'standing-loop': 1.5 } as Readonly<Record<string, number>>,
  sizeMultiplier: 1.12,
  minimumPointSize: 1.25,
  minimumVisibleBrightness: 0.35,
  maximumPointSize: 32,
  reactiveGlowIntensity: 0.9,
  low: { sizeMultiplier: 1.05, minimumPointSize: 1, minimumVisibleBrightness: 0.2, maximumPointSize: 24 },
};
