import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { XR_INTERACTION } from '../app/data/xrInteraction';
import type { XRInteractionSettings } from '../app/data/xrInteraction';
import { createInteractionStore } from '../app/simulation/interactionStore';
import { createXRInteractions } from '../app/simulation/xr/xrInteractions';
import { createParticleTrailHistory } from '../app/simulation/particleTrailHistory';
import type { InteractionSource } from '../app/types/interaction';

function pose(x: number, y = 1.2, z = -1, emulatedPosition = false) {
  return { transform: { position: { x, y, z }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, emulatedPosition } as XRPose;
}
function controller(handedness: XRHandedness): XRInputSource {
  return { handedness, targetRayMode: 'tracked-pointer', gripSpace: {}, targetRaySpace: {} } as XRInputSource;
}
function hand(handedness: XRHandedness): XRInputSource {
  return { handedness, targetRayMode: 'tracked-pointer', hand: new Map([['wrist', {}], ['middle-finger-metacarpal', {}]]) } as unknown as XRInputSource;
}
function setup(settings: XRInteractionSettings = XR_INTERACTION) {
  const registry = createInteractionStore();
  const runtime = createXRInteractions(registry, settings);
  const reference = {} as XRReferenceSpace;
  const origin = new Matrix4();
  const poses = new Map<XRSpace, XRPose | null>();
  let viewer: XRPose | null = pose(0, 1.65, 0);
  const frame = {
    getViewerPose: () => viewer,
    getPose: (space: XRSpace) => poses.get(space) ?? null,
    getJointPose: (space: XRSpace) => poses.get(space) ?? null,
  } as unknown as XRFrame;
  const sources: XRInputSource[] = [];
  const active = () => {
    const result: InteractionSource[] = [];
    registry.forEachActiveSource((source) => result.push({ ...source, position: [...source.position] }));
    return result;
  };
  const step = (delta = 1 / 72, enabled = true) => { runtime.step(frame, reference, origin, sources, delta, enabled); registry.step(delta); };
  const trackController = (source: XRInputSource, value: XRPose | null) => poses.set(source.gripSpace!, value);
  const trackHand = (source: XRInputSource, x: number) => {
    poses.set(source.hand!.get('wrist')!, pose(x, 1, -0.8));
    poses.set(source.hand!.get('middle-finger-metacarpal')!, pose(x, 1.1, -0.9));
  };
  return { registry, runtime, reference, origin, poses, frame, sources, step, active, trackController, trackHand, setViewer(value: XRPose | null) { viewer = value; } };
}

test('tracked headset estimates a torso and composes the existing origin without changing tracked poses', () => {
  const s = setup();
  const viewer = pose(0.3, 1.65, 0.4);
  s.setViewer(viewer);
  const original = JSON.stringify(viewer);
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  s.origin.compose(new Vector3(5, 0, -2), yaw, new Vector3(1, 1, 1));
  s.step();
  const body = s.active()[0];
  const expected = new Vector3(0.3, 1.1, 0.4).applyMatrix4(s.origin);
  assert.ok(new Vector3(...body.position).distanceTo(expected) < 1e-8);
  assert.equal(body.radius, XR_INTERACTION.body.radius);
  assert.ok(s.runtime.getPose('body').orientation.angleTo(yaw) < 1e-8);
  assert.equal(JSON.stringify(viewer), original);
  s.setViewer(pose(0, 0.4, 0));
  s.step(0.3);
  assert.equal(s.runtime.getPose('body').position.y, XR_INTERACTION.minimumTorsoHeight);
});

test('both controller grips exert independent forces together with the body', () => {
  const s = setup();
  const left = controller('left'), right = controller('right');
  s.sources.push(left, right);
  s.trackController(left, pose(-0.8)); s.trackController(right, pose(0.8));
  s.step();
  assert.deepEqual(s.active().map((source) => source.id).sort(), ['xr:local:body', 'xr:local:left', 'xr:local:right']);
  assert.equal(s.runtime.getPose('left').position.x, -0.8);
  assert.equal(s.runtime.getPose('right').position.x, 0.8);
  assert.equal(s.runtime.getStatus().inputs.filter((input) => input.selected).length, 2);
  const data = s.registry.uniforms.uInteractionTexture.value.image.data as Float32Array;
  assert.equal(s.registry.uniforms.uInteractionCount.value, 3);
  assert.ok(data[4] > 0 && data[12] > 0 && data[20] > 0, 'all three reach the shared shader texture');
  s.trackController(left, pose(-0.9)); s.step();
  assert.ok(s.runtime.getPose('left').speed > 0);
  assert.equal(s.runtime.getPose('right').speed, 0);
});

test('palm joints work without a pinch and missing joints release only that side', () => {
  const s = setup();
  const left = hand('left'), right = hand('right');
  s.sources.push(left, right);
  s.trackHand(left, -0.5); s.trackHand(right, 0.5);
  s.step();
  assert.equal(s.runtime.getPose('left').kind, 'hand');
  assert.ok(Math.abs(s.runtime.getPose('left').position.y - 1.065) < 1e-8);
  assert.equal(s.active().length, 3);
  s.poses.set(left.hand!.get('wrist')!, null);
  s.step();
  assert.equal(s.runtime.getPose('left').tracked, false);
  assert.equal(s.runtime.getPose('right').tracked, true);
  assert.equal(s.active().length, 2);
  assert.ok(s.runtime.getStatus().inputs.some((input) => input.side === 'left' && !input.tracked));
});

test('hands win duplicate sides, switch back to controllers without ghost forces, and reuse slots', () => {
  const s = setup();
  const grip = controller('left'), palm = hand('left');
  s.sources.push(grip, palm);
  s.trackController(grip, pose(-1)); s.trackHand(palm, -0.4);
  for (let i = 0; i < 120; i++) {
    if (i % 2) s.poses.set(palm.hand!.get('wrist')!, null);
    else s.trackHand(palm, -0.4);
    s.step();
    assert.equal(s.active().length, 2);
    assert.equal(s.runtime.getStatus().inputs.filter((input) => input.selected).length, 1);
    assert.equal(s.runtime.getPose('left').position.x, i % 2 ? -1 : -0.4);
    assert.equal(s.runtime.getPose('left').speed, 0, 'switching poses does not count as hand motion');
    assert.equal(s.registry.uniforms.uInteractionCount.value, 2);
  }
  assert.equal(s.registry.uniforms.uInteractionTextureSize.value.x, 16, 'repeated switching never grows storage');
  s.sources.length = 0; s.step();
  assert.equal(s.active().length, 1);
  assert.deepEqual(s.runtime.getStatus().inputs, []);
});

test('tracking loss, hidden sessions, reset, bad frames and session exit clear all XR force texels', () => {
  const s = setup();
  const left = controller('left'); s.sources.push(left); s.trackController(left, pose(-0.5));
  for (const stop of [() => s.step(1 / 72, false), () => { s.setViewer(null); s.step(); }, () => s.runtime.reset(),
    () => s.runtime.step(undefined, s.reference, s.origin, s.sources, 1 / 72),
    () => s.runtime.step(s.frame, undefined, s.origin, s.sources, 1 / 72)]) {
    s.setViewer(pose(0, 1.65, 0)); s.step();
    assert.equal(s.active().length, 2);
    stop();
    assert.equal(s.active().length, 0);
    const data = s.registry.uniforms.uInteractionTexture.value.image.data as Float32Array;
    assert.ok(data.every((value) => value === 0));
  }
  s.setViewer(null); s.step();
  assert.equal(s.runtime.getStatus().inputs.length, 1, 'monitor still lists connected but untracked devices');
});

test('origin locomotion adds no artificial tracked speed and room-scale movement still changes body position', () => {
  const s = setup();
  const right = controller('right'); s.sources.push(right); s.trackController(right, pose(0.5));
  s.step();
  s.origin.makeTranslation(100, 0, 0); s.step();
  assert.equal(s.runtime.getPose('right').speed, 0);
  assert.equal(s.runtime.getPose('body').speed, 0);
  assert.equal(s.runtime.getPose('right').position.x, 100.5);
  s.setViewer(pose(0.05, 1.65, 0)); s.step();
  assert.ok(s.runtime.getPose('body').position.x > 100);
  assert.ok(s.runtime.getPose('body').speed > 0);
  assert.equal(s.runtime.getPose('right').speed, 0);
});

test('noise is smoothed, speed/strength are capped, and tracking jumps or long gaps reseed safely', () => {
  const s = setup(); const right = controller('right'); s.sources.push(right);
  s.trackController(right, pose(0)); s.step();
  s.trackController(right, pose(0.1)); s.step();
  assert.ok(s.runtime.getPose('right').position.x > 0 && s.runtime.getPose('right').position.x < 0.1);
  for (let i = 0; i < 30; i++) { s.trackController(right, pose(i % 2 ? 0 : 0.6)); s.step(); }
  assert.ok(s.runtime.getPose('right').speed <= XR_INTERACTION.controller.maximumSpeed);
  assert.ok(s.active().find((source) => source.id.endsWith('right'))!.strength <= XR_INTERACTION.controller.maximumStrength);
  s.trackController(right, pose(10)); s.step();
  assert.equal(s.runtime.getPose('right').speed, 0);
  assert.equal(s.runtime.getPose('right').position.x, 10);
  s.trackController(right, pose(10.1)); s.step(1);
  assert.equal(s.runtime.getPose('right').speed, 0);
  s.trackController(right, pose(10.2)); s.step();
  assert.ok(s.runtime.getPose('right').speed > 0);
});

test('null, emulated and invalid grip poses stop forces and recover without velocity spikes', () => {
  const s = setup(); const left = controller('left'); s.sources.push(left);
  for (const invalid of [null, pose(0, 1, 0, true), pose(NaN), pose(Infinity)]) {
    s.trackController(left, pose(-1)); s.step();
    s.trackController(left, invalid); s.step();
    assert.equal(s.runtime.getPose('left').tracked, false);
    s.trackController(left, pose(-0.3)); s.step();
    assert.equal(s.runtime.getPose('left').speed, 0);
  }
});

test('unsupported hand joints and poses are inactive, while desktop sources remain unchanged', () => {
  const s = setup();
  s.registry.upsert({ id: 'pointer', type: 'pointer', active: true, position: [5, 1, 0], radius: 3, strength: 2 });
  const left = hand('left'), right = controller('right'); s.sources.push(left, right);
  s.trackHand(left, -0.5); s.trackController(right, pose(0.5));
  const noJoints = { getViewerPose: s.frame.getViewerPose, getPose: s.frame.getPose } as XRFrame;
  s.runtime.step(noJoints, s.reference, s.origin, s.sources, 1 / 72);
  assert.equal(s.runtime.getPose('left').tracked, false);
  assert.equal(s.runtime.getPose('right').tracked, true);
  s.runtime.reset();
  assert.deepEqual(s.active().map((source) => source.id), ['pointer']);
  s.registry.step(1);
  const data = s.registry.uniforms.uInteractionTexture.value.image.data as Float32Array;
  assert.ok(Math.abs(data[4] - 2 * (1 - Math.exp(-6))) < 0.00001, 'desktop still uses its original response rate');
});

test('tracked input orientations compose origin rotation and reset-frame errors cannot leave active forces', () => {
  const s = setup(); const right = controller('right'); s.sources.push(right);
  const value = pose(0.5);
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.4);
  Object.assign(value.transform.orientation, { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w });
  s.trackController(right, value);
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7);
  s.origin.makeRotationFromQuaternion(yaw); s.step();
  assert.ok(s.runtime.getPose('right').orientation.angleTo(yaw.clone().multiply(rotation)) < 1e-7);
  const invalidFrame = { getViewerPose: () => { throw new Error('reference reset'); } } as unknown as XRFrame;
  s.runtime.step(invalidFrame, s.reference, s.origin, s.sources, 1 / 72);
  assert.equal(s.active().length, 0);
  s.step();
  assert.equal(s.runtime.getPose('right').tracked, true);
  assert.equal(s.runtime.getPose('right').speed, 0);
});

test('XR motion increases shared glow and records bounded, fading trail history without shader changes', () => {
  const s = setup(); const left = controller('left'); s.sources.push(left);
  const history = createParticleTrailHistory();
  s.trackController(left, pose(0));
  for (let i = 0; i < 72; i++) { s.step(); history.step(i / 72, s.registry.uniforms); }
  const input = s.registry.uniforms.uInteractionTexture.value.image.data as Float32Array;
  const idleGlow = input[13];
  const storage = history.uniforms.uTrailHistory.value;
  for (let i = 72; i < 144; i++) {
    s.trackController(left, pose(i % 2 ? 0 : 0.2)); s.step(); history.step(i / 72, s.registry.uniforms);
  }
  assert.ok(input[13] > idleGlow, 'motion strength feeds the existing glow envelope');
  assert.ok(history.active, 'XR repulsion reaches the existing trail history');
  s.runtime.reset(); s.registry.step(1 / 72);
  for (let i = 144; i < 720; i++) history.step(i / 72, s.registry.uniforms);
  assert.equal(history.active, false);
  assert.equal(history.uniforms.uTrailHistory.value, storage, 'history reuses the same bounded texture');
  history.dispose();
});

test('touch sources publish small independent radii, close-range falloff and bounded tracking lag at headset frame rates', () => {
  for (const fps of [30, 72, 90, 120]) {
    const s = setup(), left = controller('left'), right = controller('right');
    s.sources.push(left, right);
    for (let i = 0; i < fps; i++) {
      const x = i * 2 / fps;
      s.trackController(left, pose(x, 1.2, -2));
      s.trackController(right, pose(-x, 1.2, -2));
      s.step(1 / fps);
      const input = s.registry.uniforms.uInteractionTexture.value.image.data as Float32Array;
      for (const [side, target, index] of [['left', x, 1], ['right', -x, 2]] as const) {
        const tracked = s.runtime.getPose(side);
        assert.ok(Math.abs(tracked.position.x - target) <= XR_INTERACTION.controller.maximumPositionLag + 1e-7);
        assert.ok(Math.abs(input[index * 8] - tracked.position.x) < 1e-6, 'the texture adds no second position filter');
        assert.ok(Math.abs(input[index * 8 + 3] - 0.3) < 1e-6);
        assert.equal(input[index * 8 + 7], -2, 'signed falloff confines both live and historical glow');
      }
    }
    assert.equal(s.active().length, 3);
    assert.ok(s.active()[0].strength < XR_INTERACTION.controller.strength, 'body influence stays gentle');
  }
});

test('slow touch is subtle, fast motion increases bounded force and glow, and hands keep their smaller radius', () => {
  const s = setup(), left = hand('left'), right = controller('right');
  s.sources.push(left, right);
  s.trackHand(left, -0.4); s.trackController(right, pose(0.4));
  for (let i = 0; i < 90; i++) s.step(1 / 90);
  const idle = s.active().find((source) => source.id.endsWith('right'))!.strength;
  const input = s.registry.uniforms.uInteractionTexture.value.image.data as Float32Array;
  const glow = input[21];
  for (let i = 0; i < 90; i++) { s.trackController(right, pose(0.4 + i * 2 / 90)); s.step(1 / 90); }
  const moving = s.active().find((source) => source.id.endsWith('right'))!;
  assert.ok(moving.strength > idle * 2);
  assert.ok(moving.strength <= XR_INTERACTION.controller.maximumStrength);
  assert.ok(input[21] > glow);
  assert.equal(s.active().find((source) => source.id.endsWith('left'))!.radius, 0.25);
  assert.equal(moving.radius, 0.3);
  for (let i = 0; i < 180; i++) s.step(1 / 90);
  assert.ok(Math.abs(input[20] - idle) < 1e-5, 'force settles promptly rather than leaving a strong moving-hand bubble');
});

test('touch falloff metadata persists in bounded trail history and is cleared on tracking loss', () => {
  const s = setup(), left = controller('left');
  s.sources.push(left); s.trackController(left, pose(-0.5));
  const history = createParticleTrailHistory();
  for (let i = 0; i < 90; i++) { s.step(1 / 90); history.step(i / 90, s.registry.uniforms); }
  const texels = history.uniforms.uTrailHistory.value.image.data as Float32Array;
  const offset = history.uniforms.uTrailHead.value * history.uniforms.uTrailHistorySize.value.x * 4;
  assert.ok(Array.from(texels.subarray(offset + 4, offset + 4 + 16)).filter((_, index) => index % 8 === 7).every((value) => value === -2));
  s.trackController(left, null); s.step(1 / 90);
  const data = s.registry.uniforms.uInteractionTexture.value.image.data as Float32Array;
  assert.ok(data.subarray(8, 16).every((value) => value === 0));
  assert.equal(s.active().length, 1);
  history.dispose();
});

test('left and right touch tuning can vary independently without changing the body source', () => {
  const s = setup({ ...XR_INTERACTION, sides: {
    left: { radiusMultiplier: 0.75, strengthMultiplier: 0.5 },
    right: { radiusMultiplier: 1.1, strengthMultiplier: 0.8 },
  } });
  const left = controller('left'), right = controller('right');
  s.sources.push(left, right);
  s.trackController(left, pose(-0.5)); s.trackController(right, pose(0.5)); s.step();
  const sources = s.active();
  assert.equal(sources[0].radius, XR_INTERACTION.body.radius);
  assert.equal(sources[0].strength, XR_INTERACTION.body.strength);
  assert.equal(sources[1].radius, XR_INTERACTION.controller.radius * 0.75);
  assert.equal(sources[1].strength, XR_INTERACTION.controller.strength * 0.5);
  assert.equal(sources[2].radius, XR_INTERACTION.controller.radius * 1.1);
  assert.equal(sources[2].strength, XR_INTERACTION.controller.strength * 0.8);
});
