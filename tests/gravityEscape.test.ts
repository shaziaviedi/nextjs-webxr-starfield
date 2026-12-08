import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { FIELD_BODIES, MOTION_NODES } from '../app/data/fieldBodies';
import { PLANET_GRAVITY, PLAYER_SETTINGS as settings } from '../app/data/player';
import { createBodyColliders } from '../app/simulation/bodies/bodyColliders';
import { createKinematicModel } from '../app/simulation/bodies/kinematicModel';
import { createGravitySources } from '../app/simulation/player/gravity';
import { createPlayerLocomotion } from '../app/simulation/player/locomotion';
import { Player } from '../app/simulation/player/Player';

type Sim = ReturnType<typeof createPlayerLocomotion>;
const advance = (sim: Sim, player: Player, seconds: number, fps = 60) => {
  for (let i = 0; i < Math.round(seconds * fps); i++) sim.step(player, 1 / fps);
};
const land = (radius = 1, secondDistance = 4) => {
  const a = { id: 'a', radius, position: new Vector3(0, 10, 0) };
  const b = { id: 'b', radius: 1, position: new Vector3(secondDistance, 10, 0) };
  const bodies = radius === 1 ? [a, b] : [a];
  const player = new Player({ id: 'local', ownership: 'local', movementState: 'FLOATING', position: a.position.clone().add(new Vector3(0, radius + 0.2, 0)) });
  const sim = createPlayerLocomotion(settings, bodies, []);
  advance(sim, player, 3);
  assert.equal(player.support?.id, 'a');
  return { a, b, player, sim };
};

test('detachment immunity spans the whole cluster, outlasts cooldown inside a zone, and permits intentional re-entry after escape', () => {
  for (const fps of [30, 60, 120]) {
    const { a, b, player, sim } = land();
    const transitions: string[] = []; player.subscribeState(() => transitions.push(player.movementState));
    player.detachRequested = true; sim.step(player, 1 / fps);
    assert.equal(player.movementState, 'DETACHING');
    assert.ok(player.velocity.dot(new Vector3(0, 1, 0)) > 4.5);
    advance(sim, player, 0.3, fps);
    assert.equal(player.movementState, 'FLOATING');
    player.position.copy(b.position).add(new Vector3(0, 1.4, 0)); player.velocity.set(0, 0, 0);
    advance(sim, player, 4, fps);
    assert.equal(player.movementState, 'FLOATING');
    assert.equal(player.debug.captureImmune, true);
    assert.equal(player.debug.cooldown, 0);
    assert.ok(player.debug.escapeZones.includes(a.id) && player.debug.escapeZones.includes(b.id));
    assert.equal(sim.beginLanding(player, { kind: 'body', id: b.id, point: b.position.clone().add(new Vector3(0, 1, 0)), normal: new Vector3(0, 1, 0) }), false);
    assert.deepEqual(transitions, ['DETACHING', 'FLOATING'], 'neither proximity nor collision contacts can start another capture');
    player.position.set(20, 25, 20); sim.step(player, 1 / fps);
    assert.equal(player.debug.captureImmune, false);
    player.position.copy(b.position).add(new Vector3(0, 1.4, 0)); player.velocity.set(0, 0, 0);
    sim.step(player, 1 / fps);
    assert.equal(player.movementState, 'FLOATING', 'capture requires a fresh stable entry');
    advance(sim, player, 3, fps);
    assert.equal(player.support?.id, b.id);
    player.detachRequested = true; sim.step(player, 1 / fps);
    assert.equal(player.debug.captureImmune, true, 'subsequent planets use the same escape mechanism');
  }
});

test('crossing clear space before the cooldown expires does not immediately re-arm capture', () => {
  const { player, sim } = land();
  player.detachRequested = true; sim.step(player, 1 / 60);
  player.position.set(20, 30, 20); player.velocity.set(0, 0, 0);
  advance(sim, player, 0.3);
  assert.equal(player.debug.captureImmune, true);
  assert.ok(player.debug.escapeDistance > settings.minimumEscapeDistance);
  advance(sim, player, 2);
  assert.equal(player.debug.captureImmune, false);
});

test('moving capture zones join the escape region and cannot re-arm until the moving cluster is clear', () => {
  const { b, player, sim } = land();
  player.detachRequested = true; sim.step(player, 1 / 60);
  player.position.set(0, 20, 0); player.velocity.set(0, 0, 0);
  b.position.set(3.5, 20, 0);
  advance(sim, player, 4);
  assert.equal(player.movementState, 'FLOATING');
  assert.equal(player.debug.captureImmune, true);
  assert.ok(player.debug.escapeZones.includes(b.id));
  for (let i = 0; i < 120; i++) { b.position.y += 0.1; sim.step(player, 1 / 60); }
  assert.equal(player.debug.captureImmune, false);
});

test('shrinking a contextual planet does not discard its larger departure region', () => {
  const { a, player, sim } = land(4);
  player.detachRequested = true; sim.step(player, 1 / 60);
  a.radius = 1;
  player.position.copy(a.position).add(new Vector3(0, 6, 0)); player.velocity.set(0, 0, 0);
  advance(sim, player, 5);
  assert.equal(player.debug.captureImmune, true);
  assert.ok(player.debug.escapeZoneRadii.get(a.id)! >= 4 + settings.captureDistance);
  player.position.copy(a.position).add(new Vector3(0, 9, 0)); sim.step(player, 1 / 60);
  assert.equal(player.debug.captureImmune, false);
});

test('immunity retains swept collision against a neighboring moving planet without changing its anchor', () => {
  const { b, player, sim } = land();
  player.detachRequested = true; sim.step(player, 1 / 60);
  player.position.set(0, 15, 0); player.velocity.set(0, 0, 0);
  b.position.set(0, 14, 0);
  sim.step(player, 0.1);
  assert.equal(player.support, null);
  assert.equal(player.debug.activePlanet, null);
  assert.equal(player.debug.captureImmune, true);
  const bottom = player.position.clone().addScaledVector(player.localUp, settings.collisionRadius);
  assert.ok(bottom.distanceTo(b.position) >= b.radius + settings.collisionRadius - 0.005);
  assert.ok(player.position.toArray().every(Number.isFinite));
});

test('an active capture keeps its anchor through range changes and rejects another submitted anchor', () => {
  const a = { id: 'a', radius: 1, position: new Vector3(0, 10, 0) };
  const b = { id: 'b', radius: 1, position: new Vector3(5, 10, 0) };
  const sim = createPlayerLocomotion(settings, [a, b], []);
  const player = new Player({ id: 'local', ownership: 'local', movementState: 'FLOATING', position: new Vector3(0, 12, 0) });
  advance(sim, player, settings.captureDebounce + 0.02);
  assert.equal(player.debug.activePlanet, a.id);
  assert.equal(sim.beginLanding(player, { kind: 'body', id: b.id, point: b.position.clone().add(new Vector3(0, 1, 0)), normal: new Vector3(0, 1, 0) }), false);
  b.position.x = 2.8;
  player.position.set(0, 12.5, 0); player.velocity.set(0, 0, 0);
  sim.step(player, 1 / 60);
  assert.equal(player.debug.activePlanet, a.id, 'authored exit hysteresis retains the current capture as entry ranges shrink');
  advance(sim, player, 5);
  assert.equal(player.support?.id, a.id);
});

test('all moving-body capture zones remain separated through an hour of authored orbital motion', () => {
  const model = createKinematicModel(MOTION_NODES);
  const sources = createGravitySources(createBodyColliders(FIELD_BODIES, model), settings, PLANET_GRAVITY);
  let minimumSolidGap = Infinity;
  for (let time = 0; time <= 3600; time += 0.5) {
    model.step(time, 0);
    const ranges = sources.map((source) => source.captureDistance);
    for (let i = 0; i < sources.length; i++) for (let j = i + 1; j < sources.length; j++) {
      const a = sources[i], b = sources[j];
      const solidGap = a.position.distanceTo(b.position) - a.radius - b.radius;
      minimumSolidGap = Math.min(minimumSolidGap, solidGap);
      if (ranges[i] > 0 && ranges[j] > 0) assert.ok(solidGap - ranges[i] - ranges[j] >= settings.captureZoneGap - 1e-8, `${a.id}/${b.id} at ${time}s`);
    }
  }
  assert.ok(minimumSolidGap >= 2.4 - 1e-8, `tightest canonical solid gap: ${minimumSolidGap}`);
});

test('capture ranges follow live radii and positions without losing authored values in contextual wrappers', () => {
  const a = { id: 'a', radius: 1, position: new Vector3() }, b = { id: 'b', radius: 1, position: new Vector3(4, 0, 0) };
  const canonical = createGravitySources([a, b], settings);
  const wrapped = createGravitySources(canonical, settings);
  assert.equal(wrapped[0].authoredCaptureDistance, settings.captureDistance);
  assert.ok(wrapped[0].captureDistance < settings.captureDistance);
  b.position.x = 20;
  assert.equal(wrapped[0].captureDistance, settings.captureDistance);
  b.position.x = 2;
  assert.equal(wrapped[0].captureDistance, 0, 'unsafe overlapping entry regions are disabled');
});
