import type { FieldQuality } from '../data/fieldQuality';
import { QUEST_PARTICLES } from '../data/questParticles';

const desktop = { sizeMultiplier: 1, minimumPointSize: 1, minimumVisibleBrightness: 0, maximumPointSize: 40 };
const desktopLow = { ...desktop, maximumPointSize: 24 };

export function particleVisibility(immersive: boolean, quality: FieldQuality) {
  if (immersive) return quality === 'low' ? QUEST_PARTICLES.low : QUEST_PARTICLES;
  return quality === 'low' ? desktopLow : desktop;
}

export function particleProjectionScale(height: number, focalScale: number, immersive: boolean) {
  return height * 0.5 * (immersive ? Math.abs(focalScale) : 1);
}
