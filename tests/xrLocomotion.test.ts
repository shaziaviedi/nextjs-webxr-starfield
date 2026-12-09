import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Object3D, Quaternion, Vector3 } from 'three';
import { XR_LOCOMOTION } from '../app/data/xrLocomotion';
import { PLAYER_SETTINGS } from '../app/data/player';
import { Player } from '../app/simulation/player/Player';
import { createPlayerLocomotion } from '../app/simulation/player/locomotion';
import { createInteractionStore } from '../app/simulation/interactionStore';
import { createXRInteractions } from '../app/simulation/xr/xrInteractions';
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
function setup(bodies: { id: string; radius: number; position: Vector3 }[] = [], regions: { id: string; radius: number; points: Vector3[] }[] = []) {
  const player = new Player({ id: 'local', ownership: 'local', position: new Vector3(0, 0, 4) });
  const simulation = createPlayerLocomotion(PLAYER_SETTINGS, bodies, regions);
  const adapter = createXRLocomotion(player, XR_LOCOMOTION, false, bodies, true);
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

function land() {
  const body = { id: 'planet', radius: 2, position: new Vector3(0, 5, 0) };
  const s = setup([body]);
  s.player.position.set(4, 5, 0); s.player.movementState = 'FLOATING';
  const transitions: string[] = []; s.player.subscribeState(() => transitions.push(s.player.movementState));
  for (let i = 0; i < 1000 && s.player.getMovementSnapshot() !== 'WALKING_PLANET'; i++) s.step();
  assert.equal(s.player.movementState, 'WALKING_PLANET');
  assert.deepEqual(transitions, ['PLANET_CAPTURE', 'WALKING_PLANET']);
  return { ...s, body };
}

test('planetary capture, tangent walking and moving attachment enforce the surface normal on the actual XR origin', () => {
  const s = land();
  const initial = s.player.support!.normal.clone();
  s.stick.yAxis = -1;
  for (let i = 0; i < 144; i++) {
    s.body.position.x += 0.002;
    s.step();
    assert.ok(Math.abs(s.player.position.distanceTo(s.body.position) - (s.body.radius + PLAYER_SETTINGS.landingClearance)) < 1e-7);
    assert.ok(s.player.localUp.dot(s.player.support!.normal) > 0.999);
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(s.origin.quaternion).distanceTo(s.player.support!.normal) < 1e-8);
    const eye = new Vector3(0, 1.65, 0).applyMatrix4(s.origin.matrixWorld);
    assert.ok(eye.distanceTo(s.player.position.clone().addScaledVector(s.player.support!.normal, 1.65)) < 1e-8);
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

test('mandatory surface alignment traverses sides and underside without changing tracked poses', () => {
  const s = land(); const normal = s.player.support!.normal.clone();
  const physicalHead = head(0, 1.65, 0, 0.3); const original = JSON.stringify(physicalHead); s.setHead(physicalHead);
  s.stick.yAxis = -1;
  let underside = false, returned = false;
  for (let i = 0; i < 700; i++) {
    s.step();
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(s.origin.quaternion).dot(s.player.support!.normal) > 1 - 1e-8);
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

test('resolved right-controller profile indices determine A/B even when cached component states differ', () => {
  const source = controller('right');
  source.layout.components['a-button'] = { gamepadIndices: { button: 4 } } as ControllerSample['layout']['components'][string];
  source.layout.components['b-button'] = { gamepadIndices: { button: 5 } } as ControllerSample['layout']['components'][string];
  const buttons = Array.from({ length: 6 }, () => ({ pressed: false, touched: false, value: 0 }));
  Object.assign(source.inputSource.gamepad!, { buttons });
  buttons[4].pressed = true;
  source.gamepad['b-button']!.state = 'pressed';
  assert.deepEqual(readXRController(source), { x: 0, y: 0, a: true, b: false });
  buttons[4].pressed = false; buttons[5].pressed = true;
  assert.deepEqual(readXRController(source), { x: 0, y: 0, a: false, b: true });
  const left = controller('left');
  left.gamepad['a-button']!.state = 'pressed'; left.gamepad['b-button']!.state = 'pressed';
  assert.deepEqual(readXRController(left), { x: 0, y: 0, a: false, b: false });
});

test('actual tracked camera inherits planetary rig rotation exactly once and preserves local head pose and IPD', () => {
  const s = land();
  const parent = new Object3D();
  parent.position.set(12, -3, 8);
  parent.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), 0.4);
  parent.add(s.origin);
  const tracked = head(0.2, 1.62, -0.1);
  const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.3)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7));
  Object.assign(tracked.transform.orientation, { x: q.x, y: q.y, z: q.z, w: q.w });
  const original = JSON.stringify(tracked);
  const camera = new Object3D();
  camera.matrixAutoUpdate = false;
  camera.matrix.compose(new Vector3(0.2, 1.62, -0.1), q, new Vector3(1, 1, 1));
  const leftEye = new Object3D(), rightEye = new Object3D();
  leftEye.position.x = -0.032; rightEye.position.x = 0.032;
  camera.add(leftEye, rightEye);
  s.origin.add(camera);
  s.setHead(tracked);
  s.step();
  const world = s.origin.getWorldQuaternion(new Quaternion());
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(world).distanceTo(s.player.support!.normal) < 1e-8);
  assert.ok(camera.getWorldQuaternion(new Quaternion()).angleTo(world.clone().multiply(q)) < 1e-7);
  const eyePosition = camera.getWorldPosition(new Vector3());
  assert.ok(eyePosition.distanceTo(s.player.position.clone().addScaledVector(s.player.support!.normal, 1.62)) < 1e-8);
  assert.ok(Math.abs(leftEye.getWorldPosition(new Vector3()).distanceTo(rightEye.getWorldPosition(new Vector3())) - 0.064) < 1e-8);
  assert.deepEqual(s.origin.scale.toArray(), [1, 1, 1]);
  assert.equal(JSON.stringify(tracked), original);
  assert.ok(s.adapter.diagnostics!.headsetQuaternion.angleTo(camera.getWorldQuaternion(new Quaternion())) < 1e-7);
});

for (const fps of [30, 72, 120]) test(`capture rotates the rig smoothly and completes at landing; detachment eases out (${fps} Hz)`, () => {
  for (const radius of [0.3, 90]) for (const arrival of [new Vector3(1, 0, 0), new Vector3(0, -1, 0)]) {
    const body = { id: 'planet', radius, position: new Vector3(0, radius + 10, 0) };
    const player = new Player({ id: 'local', ownership: 'local', movementState: 'FLOATING', position: body.position.clone().addScaledVector(arrival, radius + 2.2), velocity: arrival.clone().multiplyScalar(-0.6) });
    const sim = createPlayerLocomotion(PLAYER_SETTINGS, [body], []);
    const adapter = createXRLocomotion(player, XR_LOCOMOTION, false, [body], true);
    const origin = new Object3D();
    const left = controller('left'), right = controller('right');
    const physicalHead = head();
    let sawCaptureRotation = false;
    const advance = () => {
      const previous = origin.quaternion.clone();
      adapter.beforeStep(physicalHead, left, right, 1 / fps, true);
      sim.step(player, 1 / fps);
      adapter.afterStep(origin);
      assert.ok(previous.angleTo(origin.quaternion) < 0.5, `no instantaneous half-turn: radius=${radius} arrival=${arrival.toArray()} state=${player.movementState} angle=${previous.angleTo(origin.quaternion)}`);
      const up = new Vector3(0, 1, 0).applyQuaternion(origin.quaternion);
      if (player.movementState === 'PLANET_CAPTURE' && up.dot(new Vector3(0, 1, 0)) < 0.99) sawCaptureRotation = true;
      if (player.support) assert.ok(up.distanceTo(player.support.normal) < 1e-7);
      assert.ok(Math.abs(new Vector3(0, 1.65, 0).applyMatrix4(origin.matrixWorld).distanceTo(player.position) - 1.65) < 1e-7);
    };
    for (let i = 0; i < fps * 5 && !player.grounded; i++) advance();
    assert.equal(player.support?.id, body.id);
    assert.ok(sawCaptureRotation, `radius=${radius} arrival=${arrival.toArray()} state=${player.movementState}`);
    const before = origin.quaternion.clone();
    right.gamepad['a-button']!.state = 'pressed'; advance();
    assert.equal(player.movementState, 'DETACHING');
    assert.ok(before.angleTo(origin.quaternion) < 0.05, 'detachment does not reset the rig immediately');
    assert.ok(player.velocity.dot(arrival) > 4.5);
    for (let i = 0; i < fps * (XR_LOCOMOTION.releaseRotationDuration + 0.2); i++) advance();
    assert.equal(player.movementState, 'FLOATING');
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(origin.quaternion).distanceTo(new Vector3(0, 1, 0)) < 1e-7);
    assert.equal(player.support, null);
    assert.ok(Math.abs(player.desiredVelocity.y) < 1e-8, 'held detach A cannot ascend');
  }
});


test('planetary rig transforms body, controllers and palms once, including after tracking loss and session re-entry', () => {
  const s = land();
  s.setHead(head(0, 1.65, 0, Math.PI / 2));
  s.stick.yAxis = -1;
  for (let i = 0; i < 1000 && s.player.support!.normal.y > -0.99; i++) s.step();
  s.stick.yAxis = 0; s.step(120);
  assert.ok(s.player.support!.normal.y < -0.5);
  for (const reset of [() => s.adapter.suspend(), () => s.adapter.reset()]) {
    const position = s.player.position.clone();
    reset(); s.step();
    assert.ok(s.player.position.distanceTo(position) < 1e-7);
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(s.origin.quaternion).distanceTo(s.player.support!.normal) < 1e-7);
  }
  const registry = createInteractionStore();
  const interaction = createXRInteractions(registry);
  const reference = {} as XRReferenceSpace;
  const grip = {} as XRSpace, wrist = {} as XRJointSpace, palm = {} as XRJointSpace;
  const trackedGrip = head(-0.3, 1.2, -0.4);
  const wristPose = head(0.3, 1.1, -0.4), palmPose = head(0.3, 1.2, -0.4);
  const poses = new Map<XRSpace, XRPose>([[grip, trackedGrip], [wrist, wristPose], [palm, palmPose]]);
  const sources = [
    { handedness: 'left', gripSpace: grip, targetRayMode: 'tracked-pointer' },
    { handedness: 'right', hand: new Map([['wrist', wrist], ['middle-finger-metacarpal', palm]]), targetRayMode: 'tracked-pointer' },
  ] as XRInputSource[];
  const frame = { getViewerPose: () => head(), getPose: (space: XRSpace) => poses.get(space),
    getJointPose: (space: XRSpace) => poses.get(space) } as unknown as XRFrame;
  s.setHead(head()); s.step();
  interaction.step(frame, reference, s.origin.matrixWorld, sources, 1 / 72, true);
  const expected = new Vector3(-0.3, 1.2, -0.4).applyMatrix4(s.origin.matrixWorld);
  assert.ok(interaction.getPose('left').position.distanceTo(expected) < 1e-7);
  assert.ok(interaction.getPose('right').position.distanceTo(new Vector3(0.3, 1.165, -0.4).applyMatrix4(s.origin.matrixWorld)) < 1e-7);
  assert.ok(interaction.getPose('body').position.distanceTo(new Vector3(0, 1.1, 0).applyMatrix4(s.origin.matrixWorld)) < 1e-7);
  assert.ok(interaction.getPose('left').orientation.angleTo(s.origin.quaternion) < 1e-7);
  interaction.reset(); registry.uniforms.uInteractionTexture.value.dispose();
});
