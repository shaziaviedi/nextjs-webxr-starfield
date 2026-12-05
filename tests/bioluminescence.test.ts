import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { BIOLUMINESCENCE, glowStrength } from '../app/data/bioluminescence';
import { FIELD_STREAMS } from '../app/data/fieldParticles';
import { particleCount } from '../app/data/fieldQuality';
import { createInteractionStore } from '../app/simulation/interactionStore';
import { createParticleTrailHistory } from '../app/simulation/particleTrailHistory';
import { createStreamParticles } from '../app/utils/fieldParticles';

const source = { id: 'player', position: [0, 2, -2] as [number, number, number], radius: 3, strength: 1.8, active: true };
const data = (store: ReturnType<typeof createInteractionStore>) => store.uniforms.uInteractionTexture.value.image.data as Float32Array;

test('glow rises and recovers smoothly without changing the repulsion envelope at 30/60/120 Hz', () => {
  const results: number[] = [];
  for (const fps of [30, 60, 120]) {
    const store = createInteractionStore();
    store.upsert(source);
    assert.equal(data(store)[5], 0);
    for (let i = 0; i < fps; i++) store.step(1 / fps);
    assert.ok(Math.abs(data(store)[4] - source.strength * (1 - Math.exp(-6))) < 1e-5);
    assert.ok(Math.abs(data(store)[5] - source.strength * (1 - Math.exp(-BIOLUMINESCENCE.glowActivationSpeed))) < 1e-5);
    const before = data(store)[5];
    store.remove(source.id);
    let previous = before;
    for (let i = 0; i < fps; i++) {
      store.step(1 / fps);
      assert.ok(data(store)[5] <= previous);
      previous = data(store)[5];
    }
    assert.ok(Math.abs(previous - before * Math.exp(-3 / BIOLUMINESCENCE.glowRecoveryDuration)) < 1e-5);
    results.push(previous);
    store.step(10);
    assert.equal(store.uniforms.uInteractionCount.value, 0);
  }
  assert.ok(Math.max(...results) - Math.min(...results) < 1e-5);
});

test('repeated activation does not accumulate brightness and trail history retains the same glow envelope', () => {
  const store = createInteractionStore();
  const history = createParticleTrailHistory();
  let time = 0;
  for (let i = 0; i < 100; i++) {
    store.upsert(source);
    store.step(0.15);
    history.step(time += 0.15, store.uniforms);
    assert.ok(data(store)[5] <= source.strength + 1e-6);
    const texels = history.uniforms.uTrailHistory.value.image.data as Float32Array;
    const offset = history.uniforms.uTrailHead.value * 17 * 4;
    assert.equal(texels[offset + 9], data(store)[5]);
    store.remove(source.id);
    store.step(0.15);
    history.step(time += 0.15, store.uniforms);
  }
  store.step(10);
  history.step(time + 10, store.uniforms);
  assert.equal(store.uniforms.uInteractionCount.value, 0);
  assert.equal(history.active, false);
  history.dispose();
});

test('new cloud particles preserve every previously allocated particle and stay on existing field structures', () => {
  for (const config of FIELD_STREAMS) {
    const oldCount = config.referenceCount! * 3;
    const particles = createStreamParticles(config);
    const old = createStreamParticles({ ...config, count: oldCount });
    for (const key of Object.keys(old) as (keyof typeof old)[]) {
      assert.deepEqual(particles[key].subarray(0, old[key].length), old[key], `${config.id}: ${key}`);
    }
    if (config.count <= oldCount) continue;
    let clustered = 0;
    for (let i = oldCount; i < config.count; i++) {
      assert.ok(particles.progress[i] >= 0 && particles.progress[i] < 1);
      if ([0.12, 0.42, 0.76].some((centre) => Math.abs(particles.progress[i] - centre) < 0.08)) clustered++;
      assert.ok(Math.abs(particles.offsets[i * 3]) <= config.spread * BIOLUMINESCENCE.cloudSpread);
    }
    assert.ok(clustered / (config.count - oldCount) > 0.7);
    assert.ok(particleCount(config, 'streams', 'balanced') > oldCount, 'balanced preset includes a portion of the new cloud');
    assert.equal(particleCount(config, 'streams', 'low'), config.referenceCount);
  }
});

test('halo settings honor off, softer quality tiers, and stronger desktop quality', () => {
  assert.equal(glowStrength('high', 'off'), 0);
  assert.ok(glowStrength('high', 'soft') < glowStrength('high', 'rich'));
  assert.ok(glowStrength('low', 'rich') < glowStrength('balanced', 'rich'));
  assert.ok(glowStrength('balanced', 'rich') < glowStrength('high', 'rich'));
});
