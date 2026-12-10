export type StreamMotionPreset = 'calm' | 'reduced' | 'dynamic';
export type StreamPace = 'slow' | 'medium' | 'fast' | 'surge';

export const STREAM_MOTION = {
  presets: {
    calm: { speed: 0.2, streaks: 0, surge: 0 },
    reduced: { speed: 0.55, streaks: 0.3, surge: 0 },
    dynamic: { speed: 1, streaks: 0.8, surge: 1 },
  },
  pace: { slow: 1, medium: 3, fast: 9, surge: 18 },
  particleSpeedVariation: 0.16,
  streakExposure: 0.065,
  maximumStreakLength: 0.55,
  maximumSpriteExpansion: 2.2,
  streakBrightness: 0.22,
  surgePeriod: 32,
  surgeDuration: 7,
} as const;

export const nextStreamMotion = (preset: StreamMotionPreset): StreamMotionPreset =>
  preset === 'dynamic' ? 'reduced' : preset === 'reduced' ? 'calm' : 'dynamic';

// Changing speed rebases the clock instead of multiplying the elapsed scene time.
export function createStreamClock() {
  const state = { rate: 1, offset: 0 };
  return {
    sample(time: number, nextRate: number) {
      if (nextRate !== state.rate) { state.offset += time * (state.rate - nextRate); state.rate = nextRate; }
      return state;
    },
  };
}
