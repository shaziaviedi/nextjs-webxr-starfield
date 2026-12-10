import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { FIELD_STREAMS } from '../app/data/fieldParticles';
import { STREAM_MOTION, createStreamClock, nextStreamMotion } from '../app/data/streamMotion';
import { createStreamParticles } from '../app/utils/fieldParticles';
import { createStreamRegion } from '../app/simulation/player/fieldRegions';

test('new currents extend above, below, forward, behind and to both sides without replacing original loops', () => {
  assert.equal(FIELD_STREAMS.length, 17);
  assert.equal(new Set(FIELD_STREAMS.map((stream) => stream.id)).size, 17);
  const currents = FIELD_STREAMS.slice(7);
  for (const axis of [0, 1, 2]) {
    assert.ok(currents.some((stream) => stream.center[axis] < -10));
    assert.ok(currents.some((stream) => stream.center[axis] > 10));
  }
  assert.ok(currents.some((stream) => Math.max(...stream.radii) < 8));
  assert.ok(currents.some((stream) => Math.max(...stream.radii) > 30));
  for (const stream of currents) {
    const region = createStreamRegion(stream, stream.spread);
    assert.ok(region.points[0].distanceTo(region.points.at(-1)!) < 1e-8, 'analytic paths close without seams');
    assert.ok(stream.spread / Math.min(...stream.radii) < 0.2, 'narrow currents retain negative space');
    assert.deepEqual(createStreamParticles(stream), createStreamParticles(stream));
  }
});

test('motion classes have substantially distinct travel speeds; reduced presets suppress surges and streaks', () => {
  const speeds = FIELD_STREAMS.map((stream) => Math.PI * 2 * Math.max(...stream.radii)
    * STREAM_MOTION.pace[stream.pace ?? 'slow'] / Math.abs(stream.period));
  assert.ok(Math.min(...speeds) < 0.25);
  assert.ok(speeds.filter((speed) => speed > 1 && speed < 5).length >= 4);
  assert.ok(speeds.filter((speed) => speed > 10).length === 2);
  assert.equal(STREAM_MOTION.presets.calm.streaks, 0);
  assert.equal(STREAM_MOTION.presets.calm.surge, 0);
  assert.equal(STREAM_MOTION.presets.reduced.surge, 0);
  assert.ok(STREAM_MOTION.maximumStreakLength < 1);
  assert.ok(STREAM_MOTION.maximumSpriteExpansion < 3);
  assert.equal(nextStreamMotion(nextStreamMotion(nextStreamMotion('dynamic'))), 'dynamic');
});

test('changing motion presets preserves current particle phase and uses constant clock storage', () => {
  const clock = createStreamClock();
  const initial = clock.sample(1000, 1);
  let rate = initial.rate, offset = initial.offset;
  for (let i = 0; i < 300; i++) {
    const time = 1000 + i / 10;
    const before = time * rate + offset;
    const preset = Object.values(STREAM_MOTION.presets)[i % 3];
    const state = clock.sample(time, preset.speed);
    assert.equal(state, initial);
    assert.ok(Math.abs(time * state.rate + state.offset - before) < 1e-9);
    rate = state.rate; offset = state.offset;
    const later = clock.sample(time + 0.05, rate);
    assert.ok(Math.abs((time + 0.05) * later.rate + later.offset - before - 0.05 * preset.speed) < 1e-9);
  }
});
