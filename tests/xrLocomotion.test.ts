import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Object3D, Quaternion, Vector3 } from 'three';
import { XR_LOCOMOTION } from '../app/data/xrLocomotion';
import { PLAYER_SETTINGS } from '../app/data/player';
import { Player } from '../app/simulation/player/Player';
import { createPlayerLocomotion } from '../app/simulation/player/locomotion';
import { createXRLocomotion, readXRController } from '../app/simulation/xr/xrLocomotion';
import type { ControllerSample } from '../app/simulation/xr/xrLocomotion';

function controller(side: XRHandedness): ControllerSample {
  return {
    inputSource: { handedness: side, gamepad: { mapping: 'xr-standard' } } as XRInputSource,
    layout: { gamepadMapping: 'xr-standard', components: {} } as ControllerSample['layout'],
    gamepad: { 'xr-standard-thumbstick': { state: 'default', xAxis: 0, yAxis: 0 }, 'a-button': { state: 'default' }, 'b-button': { state: 'default' } },
  };
}
function head(x = 0, y = 1.65, z = 0, yaw = 0) {
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  return { transform: { position: { x, y, z }, orientation: { x: q.x, y: q.y, z: q.z, w: q.w } }, emulatedPosition: false } as XRPose;
}
function setup(bodies: { id: string; radius: number; position: Vector3 }[] = [], regions: { id: string; radius: number; points: Vector3[] }[] = [], comfortMode: 'upright' | 'surface' = 'upright') {
  const player = new Player({ id: 'local', ownership: 'local', position: new Vector3(0, 0, 4) });
  const simulation = createPlayerLocomotion(PLAYER_SETTINGS, bodies, regions);
  const adapter = createXRLocomotion(player, { ...XR_LOCOMOTION, comfortMode });
  const origin = new Object3D();
  const left = controller('left'), right = controller('right');
  const stick = left.gamepad['xr-standard-thumbstick']!;
  const turn = right.gamepad['xr-standard-thumbstick']!;
  let pose = head();
  const step = (count = 1, enabled = true) => {
    for (let i = 0; i < count; i++) {
      adapter.beforeStep(pose, left, right, 1 / 72, enabled);
      simulation.step(player, 1 / 72);
      adapter.afterStep(origin);
    }
  };
  step();
  return { player, simulation, adapter, origin, left, right, stick, turn, step, setHead(value: XRPose) { pose = value; } };
}

test('named profile components are required; missing, unsupported and invalid gamepad input is neutral', () => {
  const right = controller('right');
  right.gamepad['a-button']!.state = 'pressed';
  right.gamepad['xr-standard-thumbstick']!.xAxis = NaN;
  assert.deepEqual(readXRController(right), { x: 0, y: 0, a: true, b: false });
  const source = right.inputSource as unknown as { gamepad: { mapping: string } };
  source.gamepad.mapping = 'standard';
  assert.deepEqual(readXRController(right), { x: 0, y: 0, a: false, b: false });
  assert.deepEqual(readXRController(undefined), { x: 0, y: 0, a: false, b: false });
});

test('joystick ground walking follows headset yaw, ignores dead-zone noise, and uses shared smooth acceleration', () => {
  const s = setup();
  s.stick.xAxis = 0.1; s.stick.yAxis = 0.1; s.step(72);
  assert.equal(s.player.position.z, 4);
  s.setHead(head(0, 1.65, 0, Math.PI / 2));
  s.stick.xAxis = 0; s.stick.yAxis = -1; s.step();
  assert.ok(s.player.velocity.length() > 0 && s.player.velocity.length() < PLAYER_SETTINGS.speed);
  s.step(72);
  assert.ok(s.player.position.x < -1);
  assert.ok(Math.abs(s.player.position.z - 4) < 1e-8);
  assert.equal(s.player.position.y, 0);
  s.stick.yAxis = 0; s.step(240);
  assert.ok(s.player.velocity.length() < 0.001);
});

test('snap turn requires release and cooldown, pivots around tracked eyes, and retains physical head orientation', () => {
  const s = setup(); s.setHead(head(0.2)); s.step();
  const before = new Vector3(0.2, 1.65, 0).applyMatrix4(s.origin.matrixWorld);
  s.turn.xAxis = 1; s.step();
  assert.ok(Math.abs(s.adapter.yaw + Math.PI / 6) < 1e-9);
  const after = new Vector3(0.2, 1.65, 0).applyMatrix4(s.origin.matrixWorld);
  assert.ok(after.distanceTo(before) < 1e-8);
  s.step(120); assert.ok(Math.abs(s.adapter.yaw + Math.PI / 6) < 1e-9, 'holding a stick cannot repeat turns');
  s.turn.xAxis = 0; s.step(); s.turn.xAxis = 1; s.step();
  assert.ok(Math.abs(s.adapter.yaw + Math.PI / 3) < 1e-9);
  s.turn.xAxis = 0; s.step(); s.turn.xAxis = 1; s.step();
  assert.ok(Math.abs(s.adapter.yaw + Math.PI / 3) < 1e-9, 'centering cannot bypass cooldown');
});

test('body movement launches via the shared field state machine; controller poses are not launch inputs', () => {
  const region = { id: 'active', radius: 0.4, points: [new Vector3(-10, 1, -2), new Vector3(10, 1, -2)] };
  const s = setup([], [region]);
  const transitions: string[] = []; s.player.subscribeState(() => transitions.push(s.player.movementState));
  s.step(72); assert.equal(s.player.movementState, 'WALKING_GROUND');
  s.stick.yAxis = -1;
  for (let i = 0; i < 360 && s.player.getMovementSnapshot() !== 'FLOATING'; i++) s.step();
  assert.deepEqual(transitions, ['LAUNCHING', 'FLOATING']);
  assert.ok(s.player.position.y > 3);
});

test('floating A/B vertical movement is bounded, ground A does nothing, and momentum damps reliably', () => {
  const s = setup();
  s.right.gamepad['a-button']!.state = 'pressed'; s.step(72);
  assert.equal(s.player.position.y, 0);
  s.right.gamepad['a-button']!.state = 'default'; s.step();
  s.player.movementState = 'FLOATING';
  s.right.gamepad['a-button']!.state = 'pressed'; s.step(72);
  assert.ok(s.player.position.y > 1 && s.player.velocity.y > 0);
  const high = s.player.position.y;
  s.right.gamepad['a-button']!.state = 'default'; s.right.gamepad['b-button']!.state = 'pressed'; s.step(144);
  assert.ok(s.player.position.y < high);
  assert.ok(s.player.velocity.length() <= PLAYER_SETTINGS.maxFloatVelocity);
  s.right.gamepad['b-button']!.state = 'default'; s.step(500);
  assert.ok(s.player.velocity.length() < 0.001);
});

function land(comfort: 'upright' | 'surface' = 'upright') {
  const body = { id: 'planet', radius: 2, position: new Vector3(0, 5, 0) };
  const s = setup([body], [], comfort);
  s.player.position.set(4, 5, 0); s.player.movementState = 'FLOATING';
  const transitions: string[] = []; s.player.subscribeState(() => transitions.push(s.player.movementState));
  for (let i = 0; i < 1000 && s.player.getMovementSnapshot() !== 'WALKING_PLANET'; i++) s.step();
  assert.equal(s.player.movementState, 'WALKING_PLANET');
  assert.deepEqual(transitions, ['PLANET_CAPTURE', 'WALKING_PLANET']);
  return { ...s, body };
}

test('planetary capture, tangent walking and moving attachment reuse live sphere physics with an upright view', () => {
  const s = land();
  const initial = s.player.support!.normal.clone();
  s.stick.yAxis = -1;
  for (let i = 0; i < 144; i++) {
    s.body.position.x += 0.002;
    s.step();
    assert.ok(Math.abs(s.player.position.distanceTo(s.body.position) - (s.body.radius + PLAYER_SETTINGS.landingClearance)) < 1e-7);
    assert.ok(s.player.localUp.dot(s.player.support!.normal) > 0.999);
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(s.origin.quaternion).distanceTo(new Vector3(0, 1, 0)) < 1e-8);
    const eye = new Vector3(0, 1.65, 0).applyMatrix4(s.origin.matrixWorld);
    assert.ok(eye.distanceTo(s.player.position.clone().addScaledVector(s.player.localUp, 1.65)) < 1e-8);
  }
  assert.ok(s.player.support!.normal.distanceTo(initial) > 0.5);
});

test('A detaches along local normal, carries tangential/planet motion, suppresses held ascent and recapture', () => {
  const s = land();
  s.stick.yAxis = -1; s.step(72);
  s.body.position.x += 0.01; s.step();
  const normal = s.player.support!.normal.clone();
  s.right.gamepad['a-button']!.state = 'pressed'; s.step();
  assert.equal(s.player.movementState, 'DETACHING');
  assert.equal(s.player.support, null);
  assert.ok(s.player.velocity.dot(normal) > 3);
  assert.ok(s.player.velocity.clone().projectOnPlane(normal).length() > 0.1);
  assert.equal(s.player.debug.excludedPlanet, 'planet');
  s.step(20); assert.equal(s.player.movementState, 'FLOATING');
  assert.ok(Math.abs(s.player.desiredVelocity.y) < 1e-8, 'held detach A cannot also ascend');
  s.right.gamepad['a-button']!.state = 'default'; s.step();
  s.right.gamepad['a-button']!.state = 'pressed'; s.step();
  assert.ok(s.player.desiredVelocity.y > 0);
});

test('opt-in surface alignment supports full traversal without changing the tracked head quaternion', () => {
  const s = land('surface'); const normal = s.player.support!.normal.clone();
  const physicalHead = head(0, 1.65, 0, 0.3); const original = JSON.stringify(physicalHead); s.setHead(physicalHead);
  s.stick.yAxis = -1;
  let underside = false, returned = false;
  for (let i = 0; i < 700; i++) {
    s.step();
    const dot = normal.dot(s.player.support!.normal);
    if (dot < -0.95) underside = true;
    if (underside && dot > 0.95) returned = true;
  }
  assert.ok(underside && returned, 'spherical movement can traverse the entire surface');
  assert.equal(JSON.stringify(physicalHead), original);
});

test('physical movement is collision-aware, separate from velocity, and reseeds after loss or recentering', () => {
  const body = { id: 'obstacle', radius: 1, position: new Vector3(0, 0.9, 2) };
  const s = setup([body]);
  for (let i = 1; i <= 25; i++) { s.setHead(head(0, 1.65, -i * 0.1)); s.step(); }
  assert.ok(s.player.position.z >= 3.3, 'physical feet cannot pass through the expanded sphere');
  assert.ok(s.player.velocity.length() < 0.001, 'physical displacement never becomes simulated momentum');
  const saved = s.player.position.clone(); s.adapter.suspend();
  s.setHead(head(0, 1.65, 0)); s.step();
  assert.ok(s.player.position.distanceTo(saved) < 1e-8, 'a recentered pose does not teleport the player');
  s.setHead(head(100)); s.step();
  assert.ok(s.player.position.distanceTo(saved) < 1e-8, 'a tracking discontinuity is not physical walking');
});

test('disconnected or held-on-reconnect controllers stay neutral until released; session re-entry keeps player pose', () => {
  const s = setup(); s.stick.yAxis = -1; s.step(72);
  s.adapter.beforeStep(head(), undefined, undefined, 1 / 72, true);
  assert.equal(s.player.desiredVelocity.length(), 0);
  s.adapter.suspend();
  const saved = s.player.position.clone(); s.step();
  assert.equal(s.player.desiredVelocity.length(), 0, 'held stick does not restart movement on reacquisition');
  s.stick.yAxis = 0; s.step(); s.stick.yAxis = -1; s.step(72);
  assert.ok(s.player.position.distanceTo(saved) > 1);
  s.adapter.reset(); const reentry = s.player.position.clone(); s.step();
  assert.ok(s.player.position.distanceTo(reentry) < 1e-8);
  const invalid = { ...head(), emulatedPosition: true } as XRPose;
  s.adapter.beforeStep(invalid, s.left, s.right, 1 / 72, true);
  assert.equal(s.player.input.suspended, true);
  assert.equal(s.player.desiredVelocity.length(), 0);
});
