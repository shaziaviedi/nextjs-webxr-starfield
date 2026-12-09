import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { FIELD_BODIES, MOTION_NODES } from '../app/data/fieldBodies';
import { BODY_INTERACTION } from '../app/data/bodyInteraction';
import { CONTEXTUAL_SCALE } from '../app/data/contextualScale';
import { PLANET_GRAVITY, PLAYER_SETTINGS as settings } from '../app/data/player';
import { PALETTE } from '../app/data/palette';
import { createBodyColliders } from '../app/simulation/bodies/bodyColliders';
import { createKinematicModel } from '../app/simulation/bodies/kinematicModel';
import { createContextualPlanetScale } from '../app/simulation/bodies/contextualScale';
import { createGravitySources } from '../app/simulation/player/gravity';
import { createPlayerLocomotion } from '../app/simulation/player/locomotion';
import { Player } from '../app/simulation/player/Player';

const additions = ['prism-rise', 'blue-lantern', 'quiet-tide', 'low-prism', 'echo', 'umbra'];

test('six surrounding bodies reuse the palette and economical components with solid walking surfaces', () => {
  const model = createKinematicModel(MOTION_NODES);
  const bodies = createBodyColliders(FIELD_BODIES, model);
  assert.equal(FIELD_BODIES.length, 19);
  assert.equal(new Set(MOTION_NODES.map(({ id }) => id)).size, MOTION_NODES.length);
  const spawn = new Vector3(...settings.spawn);
  const colors = new Set<string>(Object.values(PALETTE));
  for (const id of additions) {
    const config = FIELD_BODIES.find((body) => body.id === id)!;
    const body = bodies.find((body) => body.id === id)!;
    assert.ok(body && body.radius >= 1.3);
    assert.equal(config.light, undefined);
    assert.ok((config.particles?.count ?? 0) <= 32);
    assert.ok((config.shells?.length ?? 0) <= 2);
    for (const part of [...config.shells ?? [], ...config.rings ?? [], ...config.core ? [config.core] : []]) assert.ok(colors.has(part.color));
    assert.ok((body.position.distanceTo(spawn) - body.radius) / settings.floatSpeed < 8, `${id} is within a short direct flight, excluding acceleration and obstacles`);
  }
  assert.ok(bodies.find((body) => body.id === 'prism-rise')!.position.y > 10);
  assert.ok(bodies.find((body) => body.id === 'quiet-tide')!.position.y < -8);
  assert.ok(bodies.find((body) => body.id === 'blue-lantern')!.position.x < -10);
  assert.ok(bodies.find((body) => body.id === 'echo')!.position.z > 12);
});

test('new surfaces stay spacious and live capture zones adapt throughout an hour of motion', () => {
  const model = createKinematicModel(MOTION_NODES);
  const sources = createGravitySources(createBodyColliders(FIELD_BODIES, model), settings, PLANET_GRAVITY);
  const previous = new Map(sources.map((body) => [body.id, body.position.clone()]));
  for (let time = 0; time <= 3600; time += 0.25) {
    model.step(time, 0);
    for (const body of sources) {
      if (!additions.includes(body.id)) continue;
      if (time > 0) assert.ok(body.position.distanceTo(previous.get(body.id)!) / 0.25 < 0.25, `${body.id} moves predictably`);
      previous.get(body.id)!.copy(body.position);
      assert.ok(body.captureDistance > 0 && body.captureDistance <= body.authoredCaptureDistance, `${body.id} stays reachable at ${time}s`);
      for (const other of sources) {
        if (body === other) continue;
        const gap = body.position.distanceTo(other.position) - body.radius - other.radius;
        assert.ok(gap - 2 * BODY_INTERACTION.maxOffset > settings.height, `${body.id}/${other.id} retain physical walking clearance at ${time}s`);
        if (other.captureDistance > 0) assert.ok(gap - body.captureDistance - other.captureDistance >= settings.captureZoneGap - 1e-8,
          `${body.id}/${other.id} live entry zones remain separate at ${time}s`);
      }
    }
  }
});

for (const contextual of [false, true]) test(`each new body supports moving capture, full spherical walking and escape (${contextual ? 'contextual desktop' : 'canonical XR radii'})`, () => {
  for (const [index, id] of additions.entries()) {
    const model = createKinematicModel(MOTION_NODES);
    let time = 75 + index * 37;
    model.step(time, 0);
    const canonical = createGravitySources(createBodyColliders(FIELD_BODIES, model), settings, PLANET_GRAVITY);
    const scale = createContextualPlanetScale(canonical, CONTEXTUAL_SCALE, settings);
    const sources = createGravitySources(scale.colliders, settings);
    const body = sources.find((body) => body.id === id)!;
    const sim = createPlayerLocomotion(settings, scale.colliders, []);
    const player = new Player({ id: 'visitor', ownership: 'local', movementState: 'FLOATING',
      position: body.position.clone().add(new Vector3(0, body.radius + 1, 0)) });
    const dt = 1 / 60;
    const step = () => {
      model.step(time += dt, dt);
      scale.step(player, dt, contextual);
      sim.step(player, dt);
      assert.ok(player.position.toArray().every(Number.isFinite));
    };
    for (let i = 0; i < 600 && !player.grounded; i++) step();
    assert.equal(player.support?.id, id, `${id} captures from its own live entry region`);
    const start = body.position.clone();
    let angle = 0, lowest = 1, highest = -1;
    const lastNormal = player.support!.normal.clone(), axis = new Vector3(1, 0, 0);
    for (let i = 0; i < 18000 && angle < Math.PI * 2 + 0.1; i++) {
      player.desiredVelocity.crossVectors(axis, player.support!.normal).normalize().multiplyScalar(settings.planetSpeed);
      step();
      assert.equal(player.support?.id, id);
      const normal = player.support!.normal;
      angle += lastNormal.angleTo(normal);
      lowest = Math.min(lowest, normal.y); highest = Math.max(highest, normal.y);
      lastNormal.copy(normal);
      assert.ok(player.localUp.dot(normal) > 0.999);
      assert.ok(Math.abs(player.position.distanceTo(body.position) - body.radius - settings.landingClearance) < 1e-6);
    }
    assert.ok(angle > Math.PI * 2 && lowest < -0.95 && highest > 0.95, `${id} covers poles, sides and underside`);
    if (contextual) assert.ok(body.radius >= scale.getWalkingRadius(id) - 0.01, `${id} reaches the full walking scale`);
    assert.ok(body.position.distanceTo(start) > 0.001, 'attachment followed actual autonomous motion');
    if (contextual) assert.ok(body.radius > canonical.find((body) => body.id === id)!.radius);
    const outward = player.support!.normal.clone();
    player.desiredVelocity.set(0, 0, 0);
    player.detachRequested = true; step();
    assert.equal(player.movementState, 'DETACHING');
    assert.ok(player.velocity.dot(outward) > 5);
    player.desiredVelocity.copy(outward).multiplyScalar(settings.floatSpeed);
    for (let i = 0; i < 600 && player.debug.captureImmune; i++) step();
    assert.equal(player.movementState, 'FLOATING', `${id} returns to free space without another anchor`);
    assert.equal(player.debug.captureImmune, false, `${id} can clear its departure region through ordinary flight`);
    assert.equal(player.support, null);
    assert.equal(player.debug.activePlanet, null);
    assert.ok(player.debug.escapeDistance >= settings.minimumEscapeDistance);
    for (const other of sources) if (body !== other) assert.ok(body.position.distanceTo(other.position) - body.radius - other.radius > settings.height);
  }
});
