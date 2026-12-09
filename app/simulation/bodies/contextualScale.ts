import { Vector3 } from 'three';
import type { Player } from '../player/Player';
import { surfaceRootDistance } from '../player/gravity';
import { sweepCapsule } from '../player/contacts';
import type { GravitySource } from '../player/gravity';

export type ContextualScaleSettings = {
  minimumRadiusInPlayerHeights: number;
  scaleFactor: number;
  startDistance: number;
  transitionSpeed: number;
  recoveryDistance: number;
  maximumSurfaceSpeed: number;
  maximumRecoverySpeed: number;
  maximumViewerSpeed: number;
  minimumSeparation: number;
};
export type PlanetScaleSnapshot = {
  sequence: number;
  bodies: { id: string; radius: number; position: [number, number, number]; deformationTranslation: [number, number, number];
    entryNormal: [number, number, number]; departing: boolean; departureRadius: number; recoveryProgress: number }[];
};
type PlayerDimensions = { height: number; collisionRadius: number; landingClearance: number };
const smoothstep = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// One transform for the whole scene; canonical definitions and tracked XR units stay unchanged.
export function createContextualPlanetScale(
  canonical: readonly GravitySource[], settings: ContextualScaleSettings, dimensions: PlayerDimensions,
  authority: 'standalone' | 'replica' = 'standalone',
) {
  for (const value of Object.values(settings)) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError('Invalid contextual scale setting');
  }
  if (settings.scaleFactor < 1) throw new RangeError('Contextual scale must be at least one');
  const states = canonical.map((body) => ({
    body, radius: body.radius, nextRadius: body.radius, position: body.position.clone(),
    basePosition: new Vector3(), candidatePosition: new Vector3(), entryNormal: new Vector3(),
    departureRadius: body.radius, departing: false, recoveryProgress: 0,
    deformation: { translation: new Vector3(), growth: 0 },
  }));
  const colliders = states.map((state) => ({ ...state.body, position: state.position,
    deformation: state.deformation, get radius() { return state.radius; } }));
  const byId = new Map(states.map((state) => [state.body.id, state]));
  const normal = new Vector3();
  const shift = new Vector3();
  const bodyShift = new Vector3();
  const relativeShift = new Vector3();
  const commonOffset = new Vector3();
  const zero = new Vector3();
  const collisionProbe = { id: 'scale-probe', position: zero, radius: 0 };
  let sequence = 0;
  let receivedSnapshot = false;
  let incoming: PlanetScaleSnapshot | undefined;
  const minimumClearance = Math.max(dimensions.landingClearance, settings.minimumSeparation);

  const layout = (candidate: boolean) => {
    commonOffset.set(0, 0, 0);
    for (const state of states) commonOffset.addScaledVector(state.entryNormal,
      -(candidate ? state.nextRadius : state.radius) + state.body.radius);
    for (const state of states) {
      const position = candidate ? state.candidatePosition : state.basePosition;
      position.copy(state.body.position).add(commonOffset);
      for (const other of states) {
        if (state === other) continue;
        const growth = (candidate ? other.nextRadius : other.radius) - other.body.radius;
        if (growth <= 0) continue;
        const distance = state.body.position.distanceTo(other.body.position);
        if (distance < 1e-8) continue;
        // Radial padding preserves every pair's original surface gap, including multiple growing bodies.
        position.addScaledVector(relativeShift.copy(state.body.position).sub(other.body.position), growth / distance);
      }
    }
  };
  const updateViewerShift = (riding: (typeof states)[number] | undefined) => {
    shift.set(0, 0, 0);
    if (!riding) return;
    const cosine = playerUpDotNormal;
    const correction = surfaceRootDistance(riding.nextRadius, dimensions.height, minimumClearance, cosine)
      - surfaceRootDistance(riding.radius, dimensions.height, minimumClearance, cosine);
    shift.copy(riding.candidatePosition).sub(riding.basePosition).addScaledVector(normal, correction);
  };
  let playerUpDotNormal = 1;

  return {
    colliders,
    getScale(id: string) {
      const state = byId.get(id);
      return state ? state.radius / state.body.radius : 1;
    },
    getPosition(id: string) { return byId.get(id)?.position; },
    getWalkingRadius(id: string) {
      const body = byId.get(id)?.body;
      return body ? Math.max(body.radius * settings.scaleFactor, dimensions.height * settings.minimumRadiusInPlayerHeights) : 0;
    },
    getSnapshot(): PlanetScaleSnapshot {
      return { sequence, bodies: states.map((state) => ({ id: state.body.id, radius: state.radius,
        position: state.position.toArray(), deformationTranslation: state.deformation.translation.toArray(),
        entryNormal: state.entryNormal.toArray(), departing: state.departing,
        departureRadius: state.departureRadius, recoveryProgress: state.recoveryProgress })) };
    },
    applySnapshot(snapshot: PlanetScaleSnapshot) {
      if (authority !== 'replica') throw new Error('Only replicas accept authoritative scale snapshots');
      if (!Number.isSafeInteger(snapshot.sequence) || snapshot.sequence < 0 || snapshot.bodies.length !== states.length) throw new RangeError('Invalid scale snapshot');
      const ids = new Set<string>();
      for (const body of snapshot.bodies) {
        const state = byId.get(body.id);
        if (!state || ids.has(body.id) || body.position.length !== 3 || body.deformationTranslation.length !== 3 || body.entryNormal.length !== 3
          || ![body.radius, body.departureRadius, body.recoveryProgress, ...body.entryNormal, ...body.position, ...body.deformationTranslation].every(Number.isFinite)
          || body.radius < state.body.radius || body.departureRadius < state.body.radius
          || body.radius > Math.max(state.body.radius * settings.scaleFactor, dimensions.height * settings.minimumRadiusInPlayerHeights) + 1e-6
          || body.departureRadius > Math.max(state.body.radius * settings.scaleFactor, dimensions.height * settings.minimumRadiusInPlayerHeights) + 1e-6
          || body.recoveryProgress < 0 || body.recoveryProgress > 1
          || (body.radius > state.body.radius && Math.abs(Math.hypot(...body.entryNormal) - 1) > 1e-6)) throw new RangeError('Invalid scale snapshot body');
        ids.add(body.id);
      }
      if ((receivedSnapshot && snapshot.sequence <= sequence) || (incoming && snapshot.sequence <= incoming.sequence)) return;
      incoming = { sequence: snapshot.sequence, bodies: snapshot.bodies.map((body) => ({ ...body, entryNormal: [...body.entryNormal],
        position: [...body.position], deformationTranslation: [...body.deformationTranslation] })) };
    },
    step(player: Player, delta: number, enabled: boolean) {
      if (!Number.isFinite(delta) || delta <= 0) return;
      const dt = Math.min(delta, 0.1);
      const blend = -Math.expm1(-settings.transitionSpeed * dt);
      const attachedId = player.support?.kind === 'body' ? player.support.id : null;
      const capturedId = player.movementState === 'PLANET_CAPTURE' ? player.debug.activePlanet : null;
      const ridingId = attachedId ?? capturedId;
      const activeId = enabled && player.active ? ridingId : null;
      const riding = ridingId ? byId.get(ridingId) : undefined;
      if (riding) {
        normal.copy(player.position).sub(riding.position);
        if (normal.lengthSq() < 1e-12) normal.copy(player.localUp); else normal.normalize();
        playerUpDotNormal = player.localUp.dot(normal);
      }
      layout(false);
      for (const state of states) {
        if (authority === 'replica') { state.nextRadius = state.radius; continue; }
        const body = state.body;
        const distance = player.position.distanceTo(state.position);
        let target = body.radius;
        if (body.id === activeId) {
          state.departing = false;
          state.recoveryProgress = 0;
          if (state.radius === body.radius) state.entryNormal.copy(normal);
          const limit = Math.max(dimensions.height * settings.minimumRadiusInPlayerHeights, body.radius * settings.scaleFactor);
          const gap = Math.max(0, distance - state.radius - minimumClearance);
          const approach = attachedId === body.id ? 1 : smoothstep(1 - gap / settings.startDistance);
          target = body.radius + (limit - body.radius) * approach;
        } else if (enabled && state.radius > body.radius) {
          if (!state.departing) {
            state.departing = true;
            state.departureRadius = state.radius;
          }
          const gap = Math.max(0, distance - state.radius - minimumClearance);
          state.recoveryProgress = Math.max(state.recoveryProgress, smoothstep(gap / settings.recoveryDistance));
          target = body.radius + (state.departureRadius - body.radius) * (1 - state.recoveryProgress);
        }
        const change = (target - state.radius) * blend;
        const maximumChange = (change < 0 ? settings.maximumRecoverySpeed : settings.maximumSurfaceSpeed) * dt;
        state.nextRadius = state.radius + Math.max(-maximumChange, Math.min(maximumChange, change));
        if (Math.abs(state.nextRadius - body.radius) < 1e-4 && target === body.radius) state.nextRadius = body.radius;
      }
      if (incoming) {
        for (const body of incoming.bodies) {
          const state = byId.get(body.id)!;
          state.nextRadius = body.radius;
          state.entryNormal.fromArray(body.entryNormal);
          state.departing = body.departing;
          state.departureRadius = body.departureRadius;
          state.recoveryProgress = body.recoveryProgress;
          state.candidatePosition.fromArray(body.position);
          state.basePosition.copy(state.candidatePosition).sub(relativeShift.fromArray(body.deformationTranslation).sub(state.deformation.translation));
        }
        sequence = incoming.sequence;
        receivedSnapshot = true;
        incoming = undefined;
      } else if (authority === 'standalone') sequence++;
      else for (const state of states) { state.basePosition.copy(state.position); state.candidatePosition.copy(state.position); }
      if (authority === 'standalone') layout(true);
      updateViewerShift(riding);
      if (riding && authority === 'standalone') {
        for (let attempt = 0; attempt < 3 && shift.length() > settings.maximumViewerSpeed * dt; attempt++) {
          const fraction = 0.999 * settings.maximumViewerSpeed * dt / shift.length();
          for (const state of states) state.nextRadius = state.radius + (state.nextRadius - state.radius) * fraction;
          layout(true);
          updateViewerShift(riding);
        }
        if (shift.length() > settings.maximumViewerSpeed * dt + 1e-8) {
          for (const state of states) state.nextRadius = state.radius;
          layout(true);
          updateViewerShift(riding);
        }
      }
      // Pause deformation if recovery would sweep another body through the visitor.
      const blocked = authority === 'standalone' && states.some((state) => {
        if (state === riding) return false;
        bodyShift.copy(state.candidatePosition).sub(state.basePosition);
        relativeShift.copy(shift).sub(bodyShift);
        if (relativeShift.lengthSq() < 1e-16 && state.nextRadius === state.radius) return false;
        collisionProbe.radius = Math.max(state.radius, state.nextRadius);
        if (player.position.distanceTo(state.position) > collisionProbe.radius + dimensions.height + relativeShift.length()) return false;
        return sweepCapsule(player.position, relativeShift, dimensions.collisionRadius, dimensions.height,
          collisionProbe, state.position, zero, player.localUp);
      });
      if (blocked) {
        for (const state of states) { state.nextRadius = state.radius; state.candidatePosition.copy(state.basePosition); }
        shift.set(0, 0, 0);
      }
      if (riding) player.position.add(shift);
      for (const state of states) {
        state.deformation.translation.add(bodyShift.copy(state.candidatePosition).sub(state.basePosition));
        state.radius = state.nextRadius;
        state.deformation.growth = state.radius - state.body.radius;
        state.position.copy(state.candidatePosition);
        if (state.radius === state.body.radius) state.entryNormal.set(0, 0, 0);
        if (attachedId === state.body.id && player.support) player.support.radius = state.radius;
      }
    },
  };
}
