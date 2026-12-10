import { Quaternion, Vector3 } from 'three';
import { PLAYER_AVATAR } from '../../data/playerAvatar';
import { PLAYER_SETTINGS } from '../../data/player';
import type { Player } from './Player';

export const avatarTime = () => performance.now() / 1000;
export type AvatarPoseInput = {
  tracked: boolean;
  position: Vector3;
  orientation: Quaternion;
  kind?: 'body' | 'controller' | 'hand';
  tips?: readonly { tracked: boolean; position: Vector3 }[];
};
type SnapshotPose = { tracked: boolean; position: number[]; orientation: number[]; kind: 'body' | 'controller' | 'hand'; tips: { tracked: boolean; position: number[] }[] };
export type AvatarSnapshot = { sequence: number; body: SnapshotPose; left: SnapshotPose; right: SnapshotPose };
const makePose = (hand = false) => ({ tracked: false, visible: false, position: new Vector3(), orientation: new Quaternion(), kind: 'body' as 'body' | 'controller' | 'hand',
  tips: Array.from({ length: hand ? 5 : 0 }, () => ({ tracked: false, position: new Vector3() })) });
const makeFrame = () => ({ body: makePose(), left: makePose(true), right: makePose(true) });
const sides = ['body', 'left', 'right'] as const;
const validVector = (values: readonly number[], length: number) => Array.isArray(values) && values.length === length && values.every((v) => Number.isFinite(v) && Math.abs(v) <= 1_000_000);

export function createPlayerAvatar() {
  const target = makeFrame(), display = makeFrame();
  const contact = { kind: 'player' as const, id: '', position: display.body.position, radius: PLAYER_SETTINGS.collisionRadius, active: false };
  const fallback = new Vector3();
  let receivedAt = -Infinity, sequence = -1, framed = false;
  const reset = () => {
    receivedAt = -Infinity;
    for (const side of sides) {
      target[side].tracked = display[side].tracked = display[side].visible = false;
      for (const tip of target[side].tips) tip.tracked = false;
      for (const tip of display[side].tips) tip.tracked = false;
    }
    contact.active = false;
  };
  const copy = (side: typeof sides[number], source: AvatarPoseInput) => {
    const pose = target[side];
    pose.tracked = source.tracked;
    pose.kind = source.kind ?? (side === 'body' ? 'body' : 'controller');
    if (source.tracked) { pose.position.copy(source.position); pose.orientation.copy(source.orientation); }
    for (let i = 0; i < pose.tips.length; i++) {
      const tip = source.tips?.[i];
      pose.tips[i].tracked = Boolean(source.tracked && pose.kind === 'hand' && tip?.tracked);
      if (pose.tips[i].tracked) pose.tips[i].position.copy(tip!.position);
    }
  };
  return {
    display, contact,
    reset,
    writeTrackedFrame(body: AvatarPoseInput, left: AvatarPoseInput, right: AvatarPoseInput, now = avatarTime()) {
      copy('body', body); copy('left', left); copy('right', right);
      framed = true; receivedAt = now; sequence++;
    },
    getSnapshot(): AvatarSnapshot {
      const snapshot = (side: typeof sides[number]): SnapshotPose => {
        const pose = target[side];
        return { tracked: pose.tracked, position: pose.position.toArray(), orientation: pose.orientation.toArray(), kind: pose.kind,
          tips: pose.tips.map((tip) => ({ tracked: tip.tracked, position: tip.position.toArray() })) };
      };
      return { sequence, body: snapshot('body'), left: snapshot('left'), right: snapshot('right') };
    },
    applySnapshot(frame: AvatarSnapshot, now = avatarTime()) {
      if (!frame || !Number.isSafeInteger(frame.sequence) || frame.sequence <= sequence || !Number.isFinite(now)) return false;
      for (const side of sides) {
        const pose = frame[side];
        if (!pose || !['body', 'controller', 'hand'].includes(pose.kind) || !validVector(pose.position, 3) || !validVector(pose.orientation, 4)
          || pose.orientation.reduce((sum, v) => sum + v * v, 0) < 0.001 || !Array.isArray(pose.tips) || pose.tips.length > 5
          || pose.tips.some((tip) => !tip || !validVector(tip.position, 3))) return false;
      }
      for (const side of sides) {
        const pose = frame[side], to = target[side];
        to.tracked = Boolean(pose.tracked); to.kind = pose.kind;
        to.position.fromArray(pose.position); to.orientation.fromArray(pose.orientation).normalize();
        for (let i = 0; i < to.tips.length; i++) {
          const tip = pose.tips[i];
          to.tips[i].tracked = Boolean(to.tracked && to.kind === 'hand' && tip?.tracked);
          if (to.tips[i].tracked) to.tips[i].position.fromArray(tip.position);
        }
      }
      framed = true; receivedAt = now; sequence = frame.sequence;
      return true;
    },
    step(player: Player, delta: number, now: number, local: boolean, xrActive: boolean) {
      contact.id = player.id;
      const fresh = now - receivedAt <= PLAYER_AVATAR.poseTimeout && now >= receivedAt;
      const dt = Number.isFinite(delta) ? Math.max(0, Math.min(delta, 0.1)) : 0;
      const blend = local ? 1 : -Math.expm1(-PLAYER_AVATAR.remoteSmoothing * dt);
      for (const side of sides) {
        const from = target[side], to = display[side];
        const fallbackBody = side === 'body' && !framed && !local && now >= player.poseUpdatedAt && now - player.poseUpdatedAt <= PLAYER_AVATAR.poseTimeout;
        const tracked = player.active && (fallbackBody || (fresh && from.tracked && (!local || xrActive)));
        if (fallbackBody) {
          fallback.copy(player.position).addScaledVector(player.localUp, PLAYER_SETTINGS.eyeHeight - 0.55);
          from.position.copy(fallback); from.orientation.copy(player.orientation);
        }
        if (tracked) {
          const snap = !to.tracked || to.kind !== from.kind || to.position.distanceToSquared(from.position) > PLAYER_AVATAR.teleportDistance ** 2;
          to.position.lerp(from.position, snap ? 1 : blend); to.orientation.slerp(from.orientation, snap ? 1 : blend);
          for (let i = 0; i < to.tips.length; i++) {
            const tip = from.tips[i], rendered = to.tips[i];
            if (tip.tracked) rendered.position.lerp(tip.position, snap || !rendered.tracked ? 1 : blend);
            rendered.tracked = tip.tracked;
          }
        } else for (const tip of to.tips) tip.tracked = false;
        to.kind = from.kind; to.tracked = tracked;
        to.visible = tracked && !(local && side === 'body');
      }
      contact.active = display.body.tracked;
    },
  };
}
