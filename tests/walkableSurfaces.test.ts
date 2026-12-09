import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { IcosahedronGeometry, Vector3 } from 'three';
import { FIELD_BODIES, MOTION_NODES } from '../app/data/fieldBodies';
import { CONTEXTUAL_SCALE } from '../app/data/contextualScale';
import { PLAYER_SETTINGS as settings } from '../app/data/player';
import { createBodyColliders, getWalkableRadius } from '../app/simulation/bodies/bodyColliders';
import { createContextualPlanetScale } from '../app/simulation/bodies/contextualScale';
import { createKinematicModel } from '../app/simulation/bodies/kinematicModel';
import { createGravitySources } from '../app/simulation/player/gravity';
import { createPlayerLocomotion } from '../app/simulation/player/locomotion';
import { Player } from '../app/simulation/player/Player';

const corrected = {
  mass: 3.2, 'mass-moon-outer': 0.3, lantern: 0.95, ember: 0.26,
  'violet-cloud': 0.55, cage: 1, shard: 0.58, 'low-body': 1,
  'distant-veil': 3.8, 'prism-rise': 2.1, 'low-prism': 1.85, echo: 1.75,
};

test('all structural shells contribute independently of transparency; decorative effects stay non-solid', () => {
  const model = createKinematicModel(MOTION_NODES);
  const colliders = createBodyColliders(FIELD_BODIES, model);
  assert.equal(colliders.length, FIELD_BODIES.length);
  for (const [id, radius] of Object.entries(corrected)) assert.equal(colliders.find((body) => body.id === id)!.radius, radius, id);
  assert.equal(getWalkableRadius(FIELD_BODIES.find((body) => body.id === 'seed')!), 0.025, 'particle cloud and halo are excluded');
  assert.equal(getWalkableRadius(FIELD_BODIES.find((body) => body.id === 'companion')!), 0.3, 'orbital ring is excluded');
  const body = FIELD_BODIES.find((body) => body.id === 'lantern')!;
  assert.equal(getWalkableRadius({ ...body, shells: [...body.shells!, { geometry: 'sphere', radius: 10, color: 'white', walkable: false }] }), 0.95);
  assert.equal(getWalkableRadius({ ...body, core: undefined, shells: [] }), 0);
});

test('geometric collision bounds enclose all shell vertices at every used detail level', () => {
  for (const body of FIELD_BODIES) for (const shell of body.shells ?? []) {
    if (shell.geometry !== 'icosahedron') continue;
    const geometry = new IcosahedronGeometry(shell.radius, shell.detail ?? 1);
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      assert.ok(new Vector3().fromBufferAttribute(positions, i).length() <= getWalkableRadius(body) + 1e-6);
    }
    geometry.dispose();
  }
});

for (const contextual of [false, true]) test(`outer surfaces support capture, poles/underside walking, moving attachment and detach (${contextual ? 'scaled' : 'canonical'})`, () => {
  for (const id of [...Object.keys(corrected), 'companion', 'blue-lantern']) {
    const model = createKinematicModel(MOTION_NODES);
    let time = 23;
    model.step(time, 0);
    const canonical = createBodyColliders(FIELD_BODIES, model).filter((body) => body.id === id);
    const scale = createContextualPlanetScale(createGravitySources(canonical, settings), CONTEXTUAL_SCALE, settings);
    const source = scale.colliders[0];
    const sim = createPlayerLocomotion(settings, scale.colliders, []);
    const player = new Player({ id: 'test', ownership: 'local', movementState: 'FLOATING',
      position: source.position.clone().add(new Vector3(0, source.radius + 1, 0)) });
    const step = () => {
      model.step(time += 1 / 60, 1 / 60);
      scale.step(player, 1 / 60, contextual);
      sim.step(player, 1 / 60);
      assert.ok(player.position.toArray().every(Number.isFinite), id);
      assert.ok(player.position.distanceTo(source.position) >= source.radius + settings.landingClearance - 1e-6, `${id} never enters outer surface`);
    };
    for (let i = 0; i < 1200 && !player.grounded; i++) step();
    assert.equal(player.support?.id, id);
    const start = source.position.clone();
    const previous = player.support!.normal.clone();
    const axis = new Vector3(previous.z, 0, -previous.x);
    if (axis.lengthSq() < 1e-10) axis.set(1, 0, 0); else axis.normalize();
    let angle = 0, lowest = 1;
    for (let i = 0; i < 18000 && angle < 2 * Math.PI + 0.1; i++) {
      player.desiredVelocity.crossVectors(axis, player.support!.normal).normalize().multiplyScalar(settings.planetSpeed);
      step();
      assert.equal(player.support?.id, id);
      assert.equal(player.support!.radius, source.radius);
      assert.ok(player.localUp.dot(player.support!.normal) > 0.999, id);
      assert.ok(Math.abs(player.position.distanceTo(source.position) - source.radius - settings.landingClearance) < 1e-6, id);
      const eyes = player.position.clone().addScaledVector(player.localUp, settings.eyeHeight);
      assert.ok(Math.abs(eyes.distanceTo(source.position) - source.radius - settings.landingClearance - settings.eyeHeight) < 0.003, id);
      angle += previous.angleTo(player.support!.normal);
      previous.copy(player.support!.normal);
      lowest = Math.min(lowest, previous.y);
    }
    assert.ok(angle > 2 * Math.PI && lowest < -0.95, id);
    assert.ok(source.position.distanceTo(start) > 0.001, 'live moving attachment');
    assert.ok(Math.abs(source.radius - canonical[0].radius * scale.getScale(id)) < 1e-9, 'render scale matches surface');
    const outward = player.support!.normal.clone();
    player.detachRequested = true;
    step();
    assert.equal(player.movementState, 'DETACHING');
    player.desiredVelocity.copy(outward).multiplyScalar(settings.floatSpeed);
    for (let i = 0; i < 600 && player.debug.captureImmune; i++) step();
    assert.equal(player.movementState, 'FLOATING');
    assert.equal(player.support, null);
    assert.equal(player.debug.captureImmune, false);
  }
});
