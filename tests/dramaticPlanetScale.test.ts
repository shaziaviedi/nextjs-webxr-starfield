import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Object3D, Vector3 } from 'three';
import { FIELD_BODIES, MOTION_NODES } from '../app/data/fieldBodies';
import { CONTEXTUAL_SCALE as config } from '../app/data/contextualScale';
import { PLANET_GRAVITY, PLAYER_SETTINGS as settings } from '../app/data/player';
import { createBodyColliders } from '../app/simulation/bodies/bodyColliders';
import { createContextualPlanetScale } from '../app/simulation/bodies/contextualScale';
import { createKinematicModel } from '../app/simulation/bodies/kinematicModel';
import { createGravitySources } from '../app/simulation/player/gravity';
import { createPlayerLocomotion } from '../app/simulation/player/locomotion';
import { Player } from '../app/simulation/player/Player';
import { createXRLocomotion } from '../app/simulation/xr/xrLocomotion';

const setup = (id = 'seed') => {
  const model = createKinematicModel(MOTION_NODES);
  model.step(0, 0);
  const canonical = createGravitySources(createBodyColliders(FIELD_BODIES, model), settings, PLANET_GRAVITY);
  const scale = createContextualPlanetScale(canonical, config, settings);
  const body = scale.colliders.find((body) => body.id === id)!;
  const player = new Player({ id: 'local', ownership: 'local', movementState: 'FLOATING',
    position: body.position.clone().add(new Vector3(0, body.radius + 0.3, 0)) });
  const sim = createPlayerLocomotion(settings, scale.colliders, []);
  let time = 0;
  const step = () => {
    model.step(time += 1 / 60, 1 / 60);
    scale.step(player, 1 / 60, true);
    sim.step(player, 1 / 60);
  };
  return { model, canonical, scale, body, player, sim, step };
};

test('every planet has an enormous height-relative target; the smallest reaches it in the complete world', () => {
  const { canonical, scale, body, player, step } = setup();
  for (const source of canonical) assert.ok(scale.getWalkingRadius(source.id) >= settings.height * config.minimumRadiusInPlayerHeights);
  const initial = canonical.map((source) => source.radius);
  let minimumGapChange = Infinity;
  for (let i = 0; i < 1800; i++) {
    step();
    if (i % 30) continue;
    for (let a = 0; a < canonical.length; a++) for (let b = a + 1; b < canonical.length; b++) {
      const original = canonical[a].position.distanceTo(canonical[b].position) - canonical[a].radius - canonical[b].radius;
      const liveA = scale.colliders[a], liveB = scale.colliders[b];
      const liveGap = liveA.position.distanceTo(liveB.position) - liveA.radius - liveB.radius;
      minimumGapChange = Math.min(minimumGapChange, liveGap - original);
      assert.ok(liveGap >= original - 1e-7, `${liveA.id}/${liveB.id} never gain a surface overlap`);
    }
  }
  assert.equal(player.support?.id, 'seed');
  assert.ok(body.radius >= 89.99);
  assert.ok(scale.getScale('seed') > 3500);
  assert.ok(minimumGapChange >= -1e-7);
  assert.deepEqual(canonical.map((source) => source.radius), initial);
  assert.ok(Math.abs(player.position.distanceTo(body.position) - body.radius - settings.landingClearance) < 1e-6);
});

test('growth stays anchored near arrival and never turns deformation into outward or inward velocity', () => {
  const canonical = createGravitySources([{ id: 'small', radius: 0.025, position: new Vector3(0, 10, 0) }], settings);
  const scale = createContextualPlanetScale(canonical, config, settings);
  const body = scale.colliders[0];
  const player = new Player({ id: 'local', ownership: 'local', movementState: 'FLOATING', position: new Vector3(0, 10.15, 0) });
  const sim = createPlayerLocomotion(settings, scale.colliders, []);
  let landedAt: Vector3 | undefined;
  for (let i = 0; i < 1500; i++) {
    const previous = player.position.clone(), velocity = player.velocity.clone();
    scale.step(player, 1 / 60, true);
    if (player.grounded) assert.ok(player.position.distanceTo(previous) < 1e-6, 'growth does not move a stationary visitor');
    assert.ok(player.velocity.equals(velocity));
    sim.step(player, 1 / 60);
    if (player.grounded && !landedAt) landedAt = player.position.clone();
  }
  assert.ok(body.radius > 89.99);
  assert.ok(player.position.distanceTo(landedAt!) < 1e-6);
  player.detachRequested = true;
  sim.step(player, 1 / 60);
  assert.equal(player.movementState, 'DETACHING');
  assert.ok(player.velocity.dot(player.localUp) > 5);
  assert.ok(player.velocity.length() < settings.detachmentImpulse + 0.1);
});

test('replicas use the authoritative whole-scene snapshot regardless of their local capture state', () => {
  const { scale, player, step } = setup();
  const replicaModel = createKinematicModel(MOTION_NODES);
  replicaModel.step(123, 0);
  const replicaBodies = createGravitySources(createBodyColliders(FIELD_BODIES, replicaModel), settings, PLANET_GRAVITY);
  const replica = createContextualPlanetScale(replicaBodies, config, settings, 'replica');
  const observer = new Player({ id: 'remote-client', ownership: 'local', movementState: 'FLOATING', position: new Vector3(300, 200, 300) });
  for (let i = 0; i < 900; i++) {
    step();
    const snapshot = scale.getSnapshot();
    replica.applySnapshot(snapshot);
    replica.step(observer, 1 / 60, false);
    scale.colliders.forEach((body, index) => {
      assert.equal(replica.colliders[index].radius, body.radius);
      assert.ok(replica.colliders[index].position.distanceTo(body.position) < 1e-7);
    });
  }
  assert.equal(player.support?.id, 'seed');
  const frozen = replica.colliders.map((body) => body.position.clone());
  replicaModel.step(200, 0);
  replica.step(observer, 1 / 60, true);
  replica.colliders.forEach((body, index) => assert.ok(body.position.equals(frozen[index]), 'replicas cannot invent local layout changes'));
  assert.throws(() => scale.applySnapshot(scale.getSnapshot()));
  const invalid = scale.getSnapshot(); invalid.bodies[0].radius = -1;
  assert.throws(() => replica.applySnapshot(invalid), RangeError);
});

test('walking during enlargement bounds deformation of the viewer without changing input velocity', () => {
  const canonical = createGravitySources([{ id: 'world', radius: 0.03, position: new Vector3(0, 10, 0) }], settings);
  const scale = createContextualPlanetScale(canonical, config, settings);
  const sim = createPlayerLocomotion(settings, scale.colliders, []);
  const player = new Player({ id: 'local', ownership: 'local', movementState: 'FLOATING', position: new Vector3(0, 10.2, 0) });
  const axis = new Vector3(1, 0, 0);
  for (let i = 0; i < 3600; i++) {
    if (player.support) player.desiredVelocity.crossVectors(axis, player.support.normal).normalize().multiplyScalar(settings.planetSpeed);
    const before = player.position.clone(), velocity = player.velocity.clone();
    scale.step(player, 1 / 60, true);
    assert.ok(player.position.distanceTo(before) <= config.maximumViewerSpeed / 60 + 1e-8);
    assert.ok(player.velocity.equals(velocity));
    sim.step(player, 1 / 60);
  }
  assert.ok(scale.colliders[0].radius > 89.99);
});

test('ordinary departure clears immunity and restores every planet without dragging the visitor', () => {
  const { canonical, scale, body, player, step } = setup();
  for (let i = 0; i < 1500; i++) step();
  const outward = player.support!.normal.clone();
  player.detachRequested = true;
  step();
  assert.equal(player.movementState, 'DETACHING');
  player.desiredVelocity.copy(outward).multiplyScalar(settings.floatSpeed);
  for (let i = 0; i < 600; i++) {
    step();
    assert.equal(player.support, null);
    assert.ok(player.position.distanceTo(body.position) > body.radius);
  }
  assert.equal(player.movementState, 'FLOATING');
  assert.equal(player.debug.captureImmune, false);
  player.desiredVelocity.set(0, 0, 0);
  for (let i = 0; i < 1800; i++) step();
  scale.colliders.forEach((source, index) => {
    assert.equal(source.radius, canonical[index].radius);
    assert.ok(source.position.distanceTo(canonical[index].position) < 1e-8);
  });
  assert.equal(player.support, null);
});

test('XR origin remains unit scale and tracked eye/controller distances stay in metres on a huge world', () => {
  const { body, player, step } = setup();
  for (let i = 0; i < 1500; i++) step();
  assert.ok(body.radius > 89.99);
  const adapter = createXRLocomotion(player);
  const origin = new Object3D();
  const pose = { transform: { position: { x: 0.1, y: 1.65, z: 0.2 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, emulatedPosition: false } as XRPose;
  adapter.beforeStep(pose, undefined, undefined, 1 / 72, true);
  adapter.afterStep(origin);
  assert.deepEqual(origin.scale.toArray(), [1, 1, 1]);
  const eyes = new Vector3(0.1, 1.65, 0.2).applyMatrix4(origin.matrixWorld);
  const controller = new Vector3(0.4, 1.65, 0.2).applyMatrix4(origin.matrixWorld);
  assert.ok(Math.abs(eyes.distanceTo(controller) - 0.3) < 1e-8);
  assert.ok(Math.abs(eyes.distanceTo(player.position) - 1.65) < 1e-8);
});
