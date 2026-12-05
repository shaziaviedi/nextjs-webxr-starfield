import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { PARTICLE_TRAILS } from '../app/data/particleTrails';
import { createInteractionStore } from '../app/simulation/interactionStore';
import { createParticleTrailHistory } from '../app/simulation/particleTrailHistory';
import { createParticleTrailGeometry } from '../app/utils/particleTrailGeometry';
import { createStreamParticles } from '../app/utils/fieldParticles';
import { FIELD_STREAMS } from '../app/data/fieldParticles';

const source = (id = 'pointer', strength = 2) => ({ id, position: [0, 2, -2] as [number, number, number], radius: 3, strength, active: true });
const contents = (history: ReturnType<typeof createParticleTrailHistory>) => history.uniforms.uTrailHistory.value.image.data as Float32Array;

test('idle history is invisible, movement retains independent past source positions, release fades completely', () => {
  const interactions = createInteractionStore();
  const history = createParticleTrailHistory();
  history.step(0, interactions.uniforms);
  assert.equal(history.active, false);
  interactions.upsert(source());
  interactions.step(0.2);
  history.step(0.2, interactions.uniforms);
  const row = history.uniforms.uTrailHead.value;
  const before = contents(history).slice(row * 17 * 4, (row + 1) * 17 * 4);
  interactions.upsert({ ...source(), position: [2, 2, -2] });
  interactions.step(0.2);
  history.step(0.4, interactions.uniforms);
  assert.ok(history.active);
  assert.deepEqual(contents(history).slice(row * 17 * 4, (row + 1) * 17 * 4), before);
  assert.equal(before[4], 0);
  const current = history.uniforms.uTrailHead.value * 17 * 4;
  assert.ok(contents(history)[current + 4] > 0);
  interactions.remove('pointer');
  for (let i = 1; i < 300; i++) {
    interactions.step(1 / 60);
    history.step(0.4 + i / 60, interactions.uniforms);
  }
  assert.equal(history.active, false);
  history.dispose();
});

test('history remains bounded, chooses the strongest sources and never limits original repulsion', () => {
  const interactions = createInteractionStore();
  const history = createParticleTrailHistory();
  for (let i = 0; i < 100; i++) interactions.upsert(source(String(i), i + 1));
  interactions.step(1);
  const texture = history.uniforms.uTrailHistory.value;
  const buffer = contents(history);
  for (let i = 0; i < 500; i++) history.step(i / 60, interactions.uniforms);
  assert.equal(history.uniforms.uTrailHistory.value, texture);
  assert.equal(contents(history), buffer);
  assert.equal(buffer.length, 17 * 10 * 4);
  assert.equal(history.uniforms.uTrailValidRows.value, 10);
  assert.equal(interactions.uniforms.uInteractionCount.value, 100);
  const offset = history.uniforms.uTrailHead.value * 17 * 4;
  assert.equal(buffer[offset + 1], 8);
  assert.ok(buffer[offset + 8] > 99, 'strongest source is first');
  assert.ok(buffer[offset + 4 + 7 * 8 + 4] > 92);
  history.step(100, interactions.uniforms);
  assert.equal(history.uniforms.uTrailValidRows.value, 1, 'tab-resume gap invalidates old traces');
  history.reset();
  assert.equal(history.active, false);
  assert.ok(buffer.every((value) => value === 0));
  history.dispose();
});

test('repeated interactions reuse fixed history storage and retiring slots leave no permanent traces', () => {
  const interactions = createInteractionStore();
  const history = createParticleTrailHistory();
  const buffer = contents(history);
  let time = 0;
  for (let cycle = 0; cycle < 100; cycle++) {
    interactions.upsert(source(String(cycle)));
    interactions.step(0.1);
    history.step(time += 0.1, interactions.uniforms);
    interactions.clear();
    for (let i = 0; i < 40; i++) {
      interactions.step(0.1);
      history.step(time += 0.1, interactions.uniforms);
    }
    assert.equal(history.active, false);
    assert.equal(contents(history), buffer);
  }
  history.dispose();
});

test('ribbons preserve original seeded attributes, budget density, and dispose on quality replacement', () => {
  const particles = createStreamParticles(FIELD_STREAMS[0]);
  const original = particles.positions.slice();
  let previousCount = 0;
  for (const { stride, samples } of Object.values(PARTICLE_TRAILS.quality)) {
    const geometry = createParticleTrailGeometry(particles, stride, samples);
    assert.equal(geometry.instanceCount, Math.ceil(particles.sizes.length / stride));
    assert.ok(geometry.instanceCount > previousCount);
    previousCount = geometry.instanceCount;
    assert.equal(geometry.getAttribute('position').count, (samples - 1) * 6);
    const colors = geometry.getAttribute('aColor');
    assert.equal(colors.getX(1), particles.colors[stride * 3]);
    assert.equal(colors.getY(1), particles.colors[stride * 3 + 1]);
    assert.equal(geometry.getAttribute('aProgress').getX(1), particles.progress[stride]);
    let disposed = false;
    geometry.addEventListener('dispose', () => { disposed = true; });
    geometry.dispose();
    assert.ok(disposed);
  }
  assert.deepEqual(particles.positions, original);
  assert.throws(() => createParticleTrailGeometry(particles, 0, 4), RangeError);
});
