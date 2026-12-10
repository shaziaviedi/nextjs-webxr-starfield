import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { xrFrameBudget } from '../app/simulation/xr/frameBudget';
import { createQualityGovernor } from '../app/simulation/qualityGovernor';
import { XR_SESSION_OPTIONS } from '../app/data/xrSession';
import { FIELD_STREAMS, DUST_VOLUMES } from '../app/data/fieldParticles';
import { particleCount } from '../app/data/fieldQuality';
import { PARTICLE_TRAILS } from '../app/data/particleTrails';
import { createStreamParticles } from '../app/utils/fieldParticles';
import { createParticleTrailGeometry } from '../app/utils/particleTrailGeometry';
import { streamTrailVertexShader } from '../app/components/field/particles/trailShaders';
import { Matrix4, Vector3 } from 'three';
import { createInteractionStore } from '../app/simulation/interactionStore';
import { createXRInteractions } from '../app/simulation/xr/xrInteractions';
import { createXRLocomotion } from '../app/simulation/xr/xrLocomotion';
import { Player } from '../app/simulation/player/Player';

test('native XR frame budgets use reported refresh rates and never assume Quest capabilities', () => {
  for (const rate of [72, 80, 90, 120]) assert.equal(xrFrameBudget(rate)?.targetMs, 1000 / rate);
  for (const rate of [undefined, NaN, Infinity, 0, -72]) assert.equal(xrFrameBudget(rate), null);
});

test('XR governor responds to native deadlines, with sustained pressure, cooldown and recovery to Quest', () => {
  for (const rate of [72, 90, 120]) {
    const governor = createQualityGovernor(); const deadline = 1000 / rate;
    assert.equal(governor.sample('quest', deadline, deadline * 1.02, deadline, 'quest'), 'quest');
    assert.equal(governor.sample('quest', deadline * 1.5, deadline * 1.7, deadline, 'quest'), 'quest');
    assert.equal(governor.sample('quest', deadline * 1.5, deadline * 1.7, deadline, 'quest'), 'quest');
    assert.equal(governor.sample('quest', deadline * 1.5, deadline * 1.7, deadline, 'quest'), 'low');
    for (let i = 0; i < 4; i++) assert.equal(governor.sample('low', deadline, deadline * 1.02, deadline, 'quest'), 'low');
    assert.equal(governor.sample('low', deadline, deadline * 1.02, deadline, 'quest'), 'quest');
  }
});

test('Quest expands stream density with bounded ribbon cost; Low retains all original particles', () => {
  let count = 0, questVertices = 0, lowVertices = 0;
  for (const [kind, configs] of [['streams', FIELD_STREAMS], ['dust', DUST_VOLUMES]] as const) {
    for (const config of configs) {
      const amount = particleCount(config, kind, 'quest');
      const lowAmount = particleCount(config, kind, 'low');
      assert.ok(amount >= config.referenceCount! && amount <= config.count);
      assert.equal(lowAmount, config.referenceCount);
      if (kind === 'dust') assert.equal(amount, lowAmount);
      else assert.ok(amount > lowAmount);
      count += amount;
      const q = PARTICLE_TRAILS.quality.quest, l = PARTICLE_TRAILS.quality.low;
      const strideMultiplier = 'trailStrideMultiplier' in config ? config.trailStrideMultiplier ?? 1 : 1;
      questVertices += Math.ceil(amount / (q.stride * strideMultiplier)) * (q.samples - 1) * 6;
      lowVertices += Math.ceil(lowAmount / (l.stride * strideMultiplier)) * (l.samples - 1) * 6;
    }
  }
  assert.equal(count, 29493);
  assert.equal(questVertices, 20232);
  assert.ok(questVertices < 21000, 'secondary currents use sparser interaction ribbons');
  assert.equal(lowVertices, 3828);
  const particles = createStreamParticles(FIELD_STREAMS[0]);
  const geometry = createParticleTrailGeometry(particles, PARTICLE_TRAILS.quality.low.stride, PARTICLE_TRAILS.quality.low.samples);
  assert.equal(geometry.getAttribute('position').count, 6);
  geometry.dispose();
  assert.ok(streamTrailVertexShader.includes('#ifdef TRAIL_LINEAR'));
});

test('session requests only floor tracking plus optional hands and leaves native refresh rate unchanged', () => {
  assert.equal(XR_SESSION_OPTIONS.handTracking, true);
  assert.equal(XR_SESSION_OPTIONS.frameRate, false);
  for (const key of ['bodyTracking', 'anchors', 'meshDetection', 'planeDetection', 'depthSensing', 'hitTest', 'domOverlay', 'layers', 'offerSession', 'enterGrantedSession'] as const) assert.equal(XR_SESSION_OPTIONS[key], false);
});

test('synthetic-position acceptance is explicit and native tracking-loss guards stay enabled by default', () => {
  const pose = { transform: { position: { x: 0, y: 1.6, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, emulatedPosition: true } as XRPose;
  const reference = {} as XRReferenceSpace;
  const frame = { getViewerPose: () => pose } as unknown as XRFrame;
  for (const allow of [false, true]) {
    const registry = createInteractionStore();
    const interactions = createXRInteractions(registry, undefined, allow);
    interactions.step(frame, reference, new Matrix4(), [], 1 / 72);
    assert.equal(interactions.getStatus().bodyTracked, allow);
    const player = new Player({ id: 'test', ownership: 'local', position: new Vector3() });
    const locomotion = createXRLocomotion(player, undefined, allow);
    assert.equal(locomotion.beforeStep(pose, undefined, undefined, 1 / 72, true), allow);
    assert.equal(player.input.suspended, !allow);
  }
});
