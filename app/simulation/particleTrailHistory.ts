import { DataTexture, FloatType, RGBAFormat, Vector2 } from 'three';
import { PARTICLE_TRAILS } from '../data/particleTrails';

type SourceUniforms = {
  uInteractionCount: { value: number };
  uInteractionTexture: { value: DataTexture };
  uMaxDisplacement: { value: number };
};

export function createParticleTrailHistory(config = PARTICLE_TRAILS) {
  const { historySamples: rows, maximumSources: limit, fadeDuration } = config;
  if (!Number.isInteger(rows) || rows < 2 || !Number.isInteger(limit) || limit < 1 || !Number.isFinite(fadeDuration) || fadeDuration <= 0) {
    throw new RangeError('Invalid particle trail history settings');
  }
  const width = 1 + limit * 2;
  const data = new Float32Array(width * rows * 4);
  const texture = new DataTexture(data, width, rows, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  const uniforms = {
    uTrailHistory: { value: texture },
    uTrailHistorySize: { value: new Vector2(width, rows) },
    uTrailHead: { value: 0 },
    uTrailValidRows: { value: 0 },
    uTrailLength: { value: config.length },
    uTrailBrightness: { value: config.brightness },
    uTrailFadeDuration: { value: fadeDuration },
    uTrailMinimumRepulsion: { value: config.minimumRepulsion },
    uTrailMaximumLength: { value: config.maximumStreakLength },
  };
  let started = -Infinity;
  let lastTime = -Infinity;
  const selected: number[] = [];
  const reset = () => {
    data.fill(0);
    uniforms.uTrailValidRows.value = 0;
    uniforms.uTrailHead.value = 0;
    started = lastTime = -Infinity;
    texture.needsUpdate = true;
  };
  return {
    uniforms,
    get active() {
      for (let row = 0; row < rows; row++) {
        const offset = row * width * 4;
        if (data[offset + 1] > 0 && lastTime - data[offset] < fadeDuration) return true;
      }
      return false;
    },
    step(time: number, source: SourceUniforms) {
      if (!Number.isFinite(time)) return;
      if (time < lastTime || time - lastTime > fadeDuration) reset();
      lastTime = time;
      const advance = time - started >= fadeDuration / (rows - 1);
      if (advance) {
        uniforms.uTrailHead.value = (uniforms.uTrailHead.value + 1) % rows;
        uniforms.uTrailValidRows.value = Math.min(rows, uniforms.uTrailValidRows.value + 1);
        started = time;
      }
      const input = source.uInteractionTexture.value.image.data as Float32Array;
      selected.length = 0;
      // Bound only the extra trail pass; ordinary repulsion keeps all sources.
      for (let i = 0; i < source.uInteractionCount.value; i++) {
        if (input[i * 8 + 4] < config.minimumRepulsion) continue;
        let place = 0;
        while (place < selected.length && input[selected[place] * 8 + 4] >= input[i * 8 + 4]) place++;
        if (place < limit) { selected.splice(place, 0, i); if (selected.length > limit) selected.pop(); }
      }
      const offset = uniforms.uTrailHead.value * width * 4;
      data.fill(0, offset, offset + width * 4);
      data[offset] = time;
      data[offset + 1] = selected.length;
      data[offset + 2] = source.uMaxDisplacement.value;
      for (let i = 0; i < selected.length; i++) {
        const from = selected[i] * 8;
        data.set(input.subarray(from, from + 8), offset + 4 + i * 8);
      }
      texture.needsUpdate = true;
    },
    reset,
    dispose() { reset(); texture.dispose(); },
  };
}

export const particleTrailHistory = createParticleTrailHistory();
