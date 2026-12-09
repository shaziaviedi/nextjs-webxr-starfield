import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { CONTEXTUAL_SCALE as config } from '../app/data/contextualScale';
import { PLAYER_SETTINGS as settings } from '../app/data/player';
import { createContextualPlanetScale } from '../app/simulation/bodies/contextualScale';
import { createGravitySources } from '../app/simulation/player/gravity';
import { createPlayerLocomotion } from '../app/simulation/player/locomotion';
import { Player } from '../app/simulation/player/Player';

const setup = (fps = 60) => {
  const body = { id: 'planet', radius: 1, position: new Vector3(0, 10, 0) };
  const canonical = createGravitySources([body], settings);
  const scale = createContextualPlanetScale(canonical, config, settings);
  const sim = createPlayerLocomotion(settings, scale.colliders, []);
  const player = new Player({ id: 'local', ownership: 'local', position: new Vector3(0, 13, 0), movementState: 'FLOATING' });
  const step = (seconds: number, enabled = true) => {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      scale.step(player, 1 / fps, enabled);
      sim.step(player, 1 / fps);
    }
  };
  return { body, canonical, scale, sim, player, step };
};

test('overview/distant bodies keep canonical size; capture expands smoothly with live gravity radii', () => {
  const { body, canonical, scale, player, sim, step } = setup();
  for (let i = 0; i < 60; i++) scale.step(player, 1 / 60, false);
  assert.equal(scale.getScale(body.id), 1);
  assert.equal(body.radius, 1);
  for (let i = 0; i < 9; i++) sim.step(player, 1 / 60);
  assert.equal(player.movementState, 'PLANET_CAPTURE');
  let previous = scale.colliders[0].radius;
  for (let i = 0; i < 900; i++) {
    const velocity = player.velocity.clone();
    scale.step(player, 1 / 60, true);
    const current = scale.colliders[0].radius;
    assert.ok(Math.abs(current - previous) <= config.maximumSurfaceSpeed / 60 + 1e-10);
    assert.ok(player.velocity.equals(velocity), 'surface deformation never becomes a launch impulse');
    assert.equal(scale.getScale(body.id), current / body.radius);
    sim.step(player, 1 / 60);
    previous = current;
    assert.ok(player.position.toArray().every(Number.isFinite));
  }
  assert.equal(player.movementState, 'WALKING_PLANET');
  assert.ok(previous > settings.height * config.minimumRadiusInPlayerHeights - 0.1);
  assert.equal(player.support?.radius, previous);
  assert.ok(Math.abs(player.position.distanceTo(scale.colliders[0].position) - previous - settings.landingClearance) < 1e-6);
  assert.equal(canonical[0].radius, 1);
  assert.equal(body.radius, 1);
  step(1);
});

test('walking covers a full expanded sphere and follows a translating planet without sliding', () => {
  const { body, scale, player, sim, step } = setup();
  step(18);
  const startNormal = player.support!.normal.clone();
  let angle = 0;
  const tangent = new Vector3(1, 0, 0);
  let lastNormal = startNormal.clone();
  for (let i = 0; i < 16000; i++) {
    body.position.x += 0.003;
    player.desiredVelocity.copy(tangent).projectOnPlane(player.localUp).normalize().multiplyScalar(settings.planetSpeed);
    scale.step(player, 1 / 60, true);
    sim.step(player, 1 / 60);
    assert.equal(player.movementState, 'WALKING_PLANET');
    const normal = player.support!.normal;
    angle += lastNormal.angleTo(normal);
    tangent.copy(player.velocity).add(new Vector3(-0.18, 0, 0)).projectOnPlane(normal).normalize();
    lastNormal = normal.clone();
    assert.ok(player.localUp.dot(normal) > 0.999);
    assert.ok(Math.abs(player.position.distanceTo(scale.colliders[0].position) - scale.colliders[0].radius - settings.landingClearance) < 1e-6);
  }
  assert.ok(angle > Math.PI * 2, 'expanded surface remains fully traversable');
});

test('detachment restores canonical scale by distance without dragging or accelerating the player', () => {
  const { body, scale, player, sim, step } = setup();
  step(18);
  const radius = scale.colliders[0].radius;
  player.detachRequested = true;
  sim.step(player, 1 / 60);
  assert.equal(player.movementState, 'DETACHING');
  player.position.copy(body.position).add(new Vector3(0, radius + config.recoveryDistance + 2, 0));
  const position = player.position.clone();
  const velocity = player.velocity.clone();
  for (let i = 0; i < 1800; i++) scale.step(player, 1 / 60, true);
  assert.ok(player.position.equals(position));
  assert.ok(player.velocity.equals(velocity));
  assert.equal(scale.getScale(body.id), 1);
});

test('nearby planets spread apart without limiting the walking radius, then another body can expand', () => {
  const bodies = [
    { id: 'a', radius: 1, position: new Vector3(0, 10, 0) },
    { id: 'b', radius: 1, position: new Vector3(5, 10, 0) },
  ];
  const scale = createContextualPlanetScale(createGravitySources(bodies, settings), config, settings);
  const sim = createPlayerLocomotion(settings, scale.colliders, []);
  const player = new Player({ id: 'local', ownership: 'local', position: new Vector3(0, 12, 0), movementState: 'FLOATING' });
  const advance = () => { for (let i = 0; i < 1200; i++) { scale.step(player, 1 / 60, true); sim.step(player, 1 / 60); } };
  advance();
  assert.equal(player.support?.id, 'a');
  assert.ok(scale.colliders[0].radius > 89.9);
  assert.ok(scale.colliders[0].position.distanceTo(scale.colliders[1].position) - scale.colliders[0].radius - scale.colliders[1].radius >= 3 - 1e-8);
  assert.equal(scale.getScale('b'), 1);
  const relocate = (actor: Player) => {
    actor.support = null;
    actor.movementState = 'FLOATING';
    actor.position.copy(scale.colliders[1].position).add(new Vector3(0, 1.2, 0));
    actor.velocity.set(0, 0, 0);
  };
  relocate(player);
  advance();
  assert.equal(player.support?.id, 'b');
  assert.ok(scale.getScale('b') > 1);
  assert.ok(player.localUp.dot(player.support!.normal) > 0.999);
  assert.deepEqual(bodies.map((body) => body.radius), [1, 1]);
});

test('overview recovery is smooth and keeps the inactive player anchored for resumption', () => {
  const { body, scale, player, step } = setup();
  step(18);
  player.active = false;
  const initial = scale.getScale(body.id);
  scale.step(player, 1 / 60, false);
  assert.ok(scale.getScale(body.id) < initial && scale.getScale(body.id) > 1);
  for (let i = 0; i < 1800; i++) scale.step(player, 1 / 60, false);
  assert.equal(scale.getScale(body.id), 1);
  assert.equal(player.support?.radius, 1);
  assert.ok(Math.abs(player.position.distanceTo(scale.colliders[0].position) - 1 - settings.landingClearance) < 1e-6);
});

test('underside capture and changing surface radius remain stable at 30, 60 and 120 Hz', () => {
  const radii: number[] = [];
  for (const fps of [30, 60, 120]) {
    const { body, scale, player, sim } = setup(fps);
    player.position.copy(body.position).add(new Vector3(0, -3, 0));
    let landed = false;
    for (let i = 0; i < fps * 18; i++) {
      scale.step(player, 1 / fps, true);
      sim.step(player, 1 / fps);
      if (player.grounded) {
        landed = true;
        assert.ok(player.localUp.y < -0.999);
        assert.ok(Math.abs(player.position.distanceTo(scale.colliders[0].position) - scale.colliders[0].radius - settings.landingClearance) < settings.landingTolerance);
      }
    }
    assert.ok(landed);
    assert.ok(Math.abs(player.position.distanceTo(scale.colliders[0].position) - scale.colliders[0].radius - settings.landingClearance) < 1e-6);
    assert.ok(player.velocity.length() < 1e-5);
    radii.push(scale.colliders[0].radius);
  }
  assert.ok(Math.max(...radii) - Math.min(...radii) < 0.01);
});

test('invalid settings are rejected and paused/invalid frames do not change radii', () => {
  const { canonical, player, scale } = setup();
  assert.throws(() => createContextualPlanetScale(canonical, { ...config, scaleFactor: 0.5 }, settings), RangeError);
  assert.throws(() => createContextualPlanetScale(canonical, { ...config, transitionSpeed: NaN }, settings), RangeError);
  for (const delta of [NaN, Infinity, -1, 0]) scale.step(player, delta, true);
  assert.equal(scale.getScale('planet'), 1);
});
