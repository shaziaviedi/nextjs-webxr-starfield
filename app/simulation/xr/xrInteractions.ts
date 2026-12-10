import { Matrix4, Quaternion, Vector3 } from 'three';
import { AVATAR_FINGERTIPS, PLAYER_AVATAR } from '../../data/playerAvatar';
import { XR_INTERACTION } from '../../data/xrInteraction';
import type { XRInteractionSettings } from '../../data/xrInteraction';
import type { createInteractionStore } from '../interactionStore';

type Kind = 'body' | 'controller' | 'hand';
type Side = 'body' | 'left' | 'right';
export type XRInputStatus = { side: XRHandedness; kind: 'controller' | 'hand'; tracked: boolean; selected: boolean };
export type XRInteractionStatus = { bodyTracked: boolean; inputs: XRInputStatus[]; sourceCount: number };
type Registry = Pick<ReturnType<typeof createInteractionStore>, 'upsert' | 'remove' | 'forEachActiveSource'>;
const sides = ['body', 'left', 'right'] as const;

function createSlot(side: Side) {
  return {
    id: `xr:local:${side}`, tracked: false, kind: 'body' as Kind,
    input: undefined as XRInputSource | undefined,
    tips: Array.from({ length: side === 'body' ? 0 : 5 }, () => ({ tracked: false, position: new Vector3() })),
    previous: new Vector3(), filtered: new Vector3(), position: new Vector3(), orientation: new Quaternion(), speed: 0,
  };
}

// Samples reference-space motion separately from the origin's virtual world transform.
export function createXRInteractions(registry: Registry, settings: XRInteractionSettings = XR_INTERACTION, allowEmulatedPosition = false) {
  const slots = { body: createSlot('body'), left: createSlot('left'), right: createSlot('right') };
  const local = new Vector3();
  const rotation = new Quaternion();
  const originRotation = new Quaternion();
  const matrix = new Matrix4();
  const lag = new Vector3();
  const candidates = new Map<XRInputSource, { position: Vector3; orientation: Quaternion; status: XRInputStatus }>();
  let inputs: XRInputStatus[] = [];

  const release = (side: Side) => {
    const slot = slots[side];
    if (slot.tracked) registry.remove(slot.id, true);
    slot.tracked = false;
    slot.input = undefined;
    slot.speed = 0;
    for (const tip of slot.tips) tip.tracked = false;
  };
  const reset = () => { sides.forEach(release); candidates.clear(); inputs = []; };
  const readTransform = (pose: XRPose | null | undefined) => {
    if (!pose || (pose.emulatedPosition && !allowEmulatedPosition)) return false;
    const { position: p, orientation: q } = pose.transform;
    if (![p.x, p.y, p.z, q.x, q.y, q.z, q.w].every(Number.isFinite)) return false;
    local.set(p.x, p.y, p.z);
    rotation.set(q.x, q.y, q.z, q.w);
    if (rotation.lengthSq() < 0.001) return false;
    rotation.normalize();
    return true;
  };
  const publish = (side: Side, kind: Kind, input: XRInputSource | undefined, origin: Matrix4, delta: number) => {
    const slot = slots[side];
    const config = settings[kind];
    const reseed = !slot.tracked || slot.input !== input || slot.kind !== kind
      || delta > settings.maximumFrameGap || slot.previous.distanceTo(local) > settings.trackingJumpDistance;
    if (reseed) {
      release(side);
      slot.filtered.copy(local);
      slot.speed = 0;
    } else {
      const blend = -Math.expm1(-config.smoothing * delta);
      const speed = Math.min(config.maximumSpeed, slot.previous.distanceTo(local) / delta);
      slot.speed += (speed - slot.speed) * blend;
      slot.filtered.lerp(local, blend);
      lag.copy(slot.filtered).sub(local).clampLength(0, config.maximumPositionLag);
      slot.filtered.copy(local).add(lag);
    }
    slot.previous.copy(local);
    slot.position.copy(slot.filtered).applyMatrix4(origin);
    matrix.extractRotation(origin);
    originRotation.setFromRotationMatrix(matrix);
    slot.orientation.copy(originRotation).multiply(rotation).normalize();
    if (!slot.position.toArray().every((value) => Number.isFinite(value) && Math.abs(value) <= 1_000_000)) {
      release(side);
      return;
    }
    slot.kind = kind;
    slot.input = input;
    slot.tracked = true;
    registry.upsert({
      id: slot.id, type: 'xr', active: true, position: [slot.position.x, slot.position.y, slot.position.z],
      radius: config.radius * (side === 'body' ? 1 : settings.sides[side].radiusMultiplier), responseSpeed: config.responseSpeed,
      falloff: config.falloff, localized: true,
      strength: Math.min(config.maximumStrength, (config.strength + slot.speed * config.velocityInfluence) * (side === 'body' ? 1 : settings.sides[side].strengthMultiplier)),
    });
  };

  return {
    reset,
    getPose: (side: Side) => slots[side],
    getStatus(): XRInteractionStatus {
      let sourceCount = 0;
      registry.forEachActiveSource(() => sourceCount++);
      return { bodyTracked: slots.body.tracked, inputs, sourceCount };
    },
    step(frame: XRFrame | undefined, reference: XRReferenceSpace | undefined, origin: Matrix4, sources: Iterable<XRInputSource>, delta: number, enabled = true) {
      inputs = [];
      const connected = new Set<XRInputSource>();
      for (const input of sources) {
        if (input.targetRayMode !== 'tracked-pointer') continue;
        connected.add(input);
        let candidate = candidates.get(input);
        if (!candidate) {
          candidate = { position: new Vector3(), orientation: new Quaternion(), status: { side: input.handedness, kind: input.hand ? 'hand' : 'controller', tracked: false, selected: false } };
          candidates.set(input, candidate);
        }
        const status = candidate.status;
        status.tracked = false;
        status.selected = false;
        inputs.push(status);
      }
      for (const input of candidates.keys()) if (!connected.has(input)) candidates.delete(input);
      if (!enabled || !frame || !reference || !Number.isFinite(delta) || delta <= 0) { sides.forEach(release); return; }
      try {
        if (!readTransform(frame.getViewerPose(reference))) { sides.forEach(release); return; }
        local.y = Math.max(settings.minimumTorsoHeight, local.y - settings.torsoDrop);
        publish('body', 'body', undefined, origin, delta);
        for (const input of connected) {
          const candidate = candidates.get(input)!;
          const status = candidate.status;
          if (input.hand && typeof frame.getJointPose === 'function') {
            const wrist = input.hand.get('wrist');
            const middle = input.hand.get('middle-finger-metacarpal');
            if (wrist && middle && readTransform(frame.getJointPose(wrist, reference))) {
              candidate.position.copy(local);
              if (readTransform(frame.getJointPose(middle, reference))) {
                local.lerp(candidate.position, 0.35);
                status.tracked = true;
              }
            }
          } else if (!input.hand && input.gripSpace) {
            status.tracked = readTransform(frame.getPose(input.gripSpace, reference));
          }
          if (status.tracked) {
            candidate.position.copy(local);
            candidate.orientation.copy(rotation);
          }
        }
        for (const side of ['left', 'right'] as const) {
          let selected: XRInputSource | undefined;
          // A valid palm wins over a controller for the same physical side.
          for (const input of connected) {
            const candidate = candidates.get(input)!;
            if (input.handedness !== side || !candidate.status.tracked) continue;
            if (!selected || input.hand) selected = input;
          }
          if (!selected) { release(side); continue; }
          const candidate = candidates.get(selected)!;
          candidate.status.selected = true;
          local.copy(candidate.position);
          rotation.copy(candidate.orientation);
          publish(side, candidate.status.kind, selected, origin, delta);
          const slot = slots[side];
          for (let i = 0; i < slot.tips.length; i++) {
            const tip = slot.tips[i];
            tip.tracked = false;
            const joint = selected.hand?.get(AVATAR_FINGERTIPS[i]);
            if (!slot.tracked || !joint || typeof frame.getJointPose !== 'function') continue;
            try {
              if (!readTransform(frame.getJointPose(joint, reference)) || local.distanceToSquared(candidate.position) > PLAYER_AVATAR.maximumFingerReach ** 2) continue;
              tip.position.copy(local).sub(candidate.position).applyQuaternion(originRotation).add(slot.position);
              tip.tracked = true;
            } catch { /* Optional joints can disappear independently of the palm. */ }
          }
        }
      } catch {
        // A reference-space reset can invalidate poses for a frame.
        sides.forEach(release);
        inputs.forEach((input) => { input.tracked = false; input.selected = false; });
      }
    },
  };
}
