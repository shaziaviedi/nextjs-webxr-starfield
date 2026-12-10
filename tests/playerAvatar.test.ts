import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { PLAYER_AVATAR, AVATAR_FINGERTIPS } from '../app/data/playerAvatar';
import { PLAYER_SETTINGS } from '../app/data/player';
import { XR_SESSION_OPTIONS } from '../app/data/xrSession';
import { Player } from '../app/simulation/player/Player';
import { PlayerRegistry } from '../app/simulation/player/PlayerRegistry';
import { createInteractionStore } from '../app/simulation/interactionStore';
import { createXRInteractions } from '../app/simulation/xr/xrInteractions';

const pose = (x = 0, tracked = true, kind: 'body' | 'hand' | 'controller' = 'body') => ({ tracked, kind, position: new Vector3(x, 1.1, -2), orientation: new Quaternion(),
  tips: Array.from({ length: kind === 'hand' ? 5 : 0 }, (_, i) => ({ tracked: true, position: new Vector3(x + i * 0.01, 1.1, -2.1) })) });
const frame = (player: Player, time = 0) => player.avatar.writeTrackedFrame(pose(), pose(-0.3, true, 'hand'), pose(0.3, true, 'controller'), time);

test('local body stays hidden while its solid contact sphere shares the visible pose and capsule radius', () => {
  const player = new Player({ id: 'local', ownership: 'local' });
  frame(player);
  player.avatar.step(player, 1 / 72, 0, true, true);
  const { display, contact } = player.avatar;
  assert.equal(display.body.visible, false);
  assert.ok(contact.active);
  assert.equal(contact.id, player.id);
  assert.equal(contact.radius, PLAYER_SETTINGS.collisionRadius);
  assert.equal(contact.position, display.body.position);
  assert.ok(contact.position.equals(pose().position));
  assert.ok(display.left.visible && display.right.visible);
  assert.equal(display.left.tips.filter((tip) => tip.tracked).length, 5);
  assert.equal(display.right.tips.filter((tip) => tip.tracked).length, 0);
  assert.ok(PLAYER_AVATAR.glowScale > 1);
  player.avatar.reset(); player.avatar.step(player, 1 / 72, 0.1, true, false);
  assert.equal(contact.active, false);
  assert.equal(display.left.visible || display.right.visible, false);
});

test('remote frames interpolate, snap safely after large moves, hide stale hands and reject out-of-order packets', () => {
  const local = new Player({ id: 'local', ownership: 'local' }), remote = new Player({ id: 'remote', ownership: 'remote' });
  frame(local); assert.ok(remote.avatar.applySnapshot(local.avatar.getSnapshot(), 0));
  remote.avatar.step(remote, 1 / 72, 0, false, true);
  assert.ok(remote.avatar.display.body.visible);
  local.avatar.writeTrackedFrame(pose(1), pose(-0.2, true, 'hand'), pose(0.4, false, 'controller'), 0.1);
  assert.ok(remote.avatar.applySnapshot(local.avatar.getSnapshot(), 0.1));
  remote.avatar.step(remote, 1 / 72, 0.1, false, true);
  assert.ok(remote.avatar.display.body.position.x > 0 && remote.avatar.display.body.position.x < 1);
  assert.equal(remote.avatar.display.right.visible, false);
  assert.equal(remote.avatar.applySnapshot(local.avatar.getSnapshot(), 0.2), false);
  local.avatar.writeTrackedFrame(pose(10), pose(), pose(), 0.3);
  remote.avatar.applySnapshot(local.avatar.getSnapshot(), 0.3); remote.avatar.step(remote, 1 / 72, 0.3, false, true);
  assert.equal(remote.avatar.display.body.position.x, 10);
  remote.avatar.step(remote, 1 / 72, 0.3 + PLAYER_AVATAR.poseTimeout + 0.01, false, true);
  assert.equal(remote.avatar.contact.active, false);
  assert.ok(Object.values(remote.avatar.display).every((part) => !part.visible));
});

test('registered body-only players follow existing world pose; inactivity and disconnect hide avatars', () => {
  const registry = new PlayerRegistry();
  const remote = new Player({ id: 'remote', ownership: 'remote', position: new Vector3(4, 0, 2) });
  remote.poseUpdatedAt = 0;
  const unregister = registry.register(remote);
  remote.avatar.step(remote, 1 / 72, 0, false, false);
  assert.ok(remote.avatar.display.body.visible);
  assert.equal(remote.avatar.display.left.visible, false);
  assert.equal(remote.avatar.contact.position.x, 4);
  assert.equal(registry.getContactSphere(remote.id)?.position, remote.avatar.display.body.position);
  assert.equal(registry.getContactSphere(remote.id)?.radius, PLAYER_SETTINGS.collisionRadius);
  remote.active = false; remote.avatar.step(remote, 1 / 72, 0.1, false, false);
  assert.equal(remote.avatar.display.body.visible, false);
  assert.equal(registry.getContactSphere(remote.id), undefined);
  unregister(); assert.equal(registry.getAll().length, 0);
  assert.equal(registry.getContactSphere(remote.id), undefined);
});

test('avatar snapshots are owned copies and cannot inject invalid or unbounded transforms', () => {
  const player = new Player({ id: 'local', ownership: 'local' }), remote = new Player({ id: 'remote', ownership: 'remote' });
  frame(player); const snapshot = player.avatar.getSnapshot(); snapshot.left.position[0] = 99;
  assert.equal(player.avatar.getSnapshot().left.position[0], -0.3);
  snapshot.body.position[1] = NaN;
  assert.equal(remote.avatar.applySnapshot(snapshot, 0), false);
  snapshot.body.position[1] = 1.1; snapshot.body.orientation.fill(0);
  assert.equal(remote.avatar.applySnapshot(snapshot, 0), false);
  snapshot.body.orientation[3] = 1; snapshot.left.position[0] = 1_000_001;
  assert.equal(remote.avatar.applySnapshot(snapshot, 0), false);
});

test('hand tips use the same planetary origin as palm repulsion and disappear on loss or controller switching', () => {
  const interactions = createInteractionStore(), runtime = createXRInteractions(interactions);
  const wrist = {} as XRJointSpace, middle = {} as XRJointSpace;
  const joints = AVATAR_FINGERTIPS.map(() => ({} as XRJointSpace));
  const hand = { handedness: 'left', targetRayMode: 'tracked-pointer', hand: new Map([['wrist', wrist], ['middle-finger-metacarpal', middle], ...AVATAR_FINGERTIPS.map((name, i) => [name, joints[i]] as const)]) } as unknown as XRInputSource;
  const source = { handedness: 'left', targetRayMode: 'tracked-pointer', gripSpace: {} } as XRInputSource;
  let tips = true;
  const tracked = (x: number, y = 1.1) => ({ transform: { position: { x, y, z: -0.4 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, emulatedPosition: false }) as XRPose;
  const xrFrame = { getViewerPose: () => tracked(0, 1.65), getPose: () => tracked(-0.3),
    getJointPose: (joint: XRJointSpace) => joints.includes(joint) ? tips ? tracked(-0.3, 1.2) : null : tracked(-0.3) } as unknown as XRFrame;
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI);
  const origin = new Matrix4().compose(new Vector3(8, 4, 0), rotation, new Vector3(1, 1, 1));
  const reference = {} as XRReferenceSpace;
  runtime.step(xrFrame, reference, origin, [hand, source], 1 / 72);
  const palm = runtime.getPose('left'); assert.equal(palm.kind, 'hand');
  assert.ok(palm.tips.every((tip) => tip.tracked));
  assert.ok(palm.tips[0].position.distanceTo(new Vector3(-0.3, 1.2, -0.4).applyMatrix4(origin)) < 1e-8);
  assert.equal(runtime.getStatus().sourceCount, 2);
  tips = false; runtime.step(xrFrame, reference, origin, [hand], 1 / 72);
  assert.ok(palm.tracked && palm.tips.every((tip) => !tip.tracked));
  runtime.step(xrFrame, reference, origin, [source], 1 / 72);
  assert.equal(palm.kind, 'controller'); assert.ok(palm.tips.every((tip) => !tip.tracked));
  runtime.reset(); assert.equal(palm.tracked, false);
  assert.equal(XR_SESSION_OPTIONS.controller.model, false);
  assert.equal(XR_SESSION_OPTIONS.hand.model, false);
});
