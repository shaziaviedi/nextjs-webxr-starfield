import { Vector3 } from 'three';
import type { Player } from '../player/Player';
import { surfaceRootDistance } from '../player/gravity';
import { sweepCapsule } from '../player/contacts';
import type { GravitySource } from '../player/gravity';

export type ContextualScaleSettings = {
  maximumScale: number;
  surfaceRadius: number;
  startDistance: number;
  transitionSpeed: number;
  recoveryDistance: number;
  maximumSurfaceSpeed: number;
  minimumSeparation: number;
};
type PlayerDimensions = { height: number; collisionRadius: number; landingClearance: number };
const smoothstep = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Local collision/render view; canonical bodies and orbital distances stay untouched.
export function createContextualPlanetScale(
  canonical: readonly GravitySource[], settings: ContextualScaleSettings, dimensions: PlayerDimensions,
) {
  for (const value of Object.values(settings)) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError('Invalid contextual scale setting');
  }
  if (settings.maximumScale < 1) throw new RangeError('Contextual scale must be at least one');
  const states = canonical.map((body) => ({ body, radius: body.radius, departureRadius: body.radius, departing: false }));
  const colliders = states.map((state) => ({ ...state.body, get radius() { return state.radius; } }));
  const byId = new Map(states.map((state) => [state.body.id, state]));
  const normal = new Vector3();
  const shift = new Vector3();
  const zero = new Vector3();
  const minimumClearance = Math.max(dimensions.landingClearance, settings.minimumSeparation);

  return {
    colliders,
    getScale(id: string) {
      const state = byId.get(id);
      return state ? state.radius / state.body.radius : 1;
    },
    step(player: Player, delta: number, enabled: boolean) {
      if (!Number.isFinite(delta) || delta <= 0) return;
      const dt = Math.min(delta, 0.1);
      const blend = -Math.expm1(-settings.transitionSpeed * dt);
      const attachedId = player.support?.kind === 'body' ? player.support.id : null;
      const capturedId = player.movementState === 'PLANET_CAPTURE' ? player.debug.activePlanet : null;
      const activeId = enabled && player.active ? attachedId ?? capturedId : null;
      for (const state of states) {
        const body = state.body;
        const oldRadius = state.radius;
        const distance = player.position.distanceTo(body.position);
        let target = body.radius;
        if (body.id === activeId) {
          state.departing = false;
          let limit = Math.max(body.radius, Math.min(body.radius * settings.maximumScale, settings.surfaceRadius));
          for (const other of colliders) {
            if (other.id === body.id) continue;
            const room = body.position.distanceTo(other.position) - other.radius - dimensions.height - settings.minimumSeparation;
            limit = Math.min(limit, Math.max(body.radius, room));
          }
          const gap = Math.max(0, distance - oldRadius - minimumClearance);
          const approach = attachedId === body.id ? 1 : smoothstep(1 - gap / settings.startDistance);
          target = body.radius + (limit - body.radius) * approach;
        } else if (enabled && oldRadius > body.radius) {
          if (!state.departing) {
            state.departing = true;
            state.departureRadius = oldRadius;
          }
          const away = Math.max(0, distance - state.departureRadius - minimumClearance);
          target = body.radius + (state.departureRadius - body.radius) * (1 - smoothstep(away / settings.recoveryDistance));
        }
        const change = (target - oldRadius) * blend;
        const maximumChange = settings.maximumSurfaceSpeed * dt;
        let next = oldRadius + Math.max(-maximumChange, Math.min(maximumChange, change));
        if (Math.abs(next - body.radius) < 1e-6 && target === body.radius) next = body.radius;
        const riding = attachedId === body.id || capturedId === body.id;
        if (riding && next !== oldRadius) {
          normal.copy(player.position).sub(body.position);
          if (normal.lengthSq() < 1e-12) normal.copy(player.localUp); else normal.normalize();
          const cosine = player.localUp.dot(normal);
          const correction = surfaceRootDistance(next, dimensions.height, minimumClearance, cosine)
            - surfaceRootDistance(oldRadius, dimensions.height, minimumClearance, cosine);
          shift.copy(normal).multiplyScalar(correction);
          const blocked = colliders.some((other) => other.id !== body.id && sweepCapsule(
            player.position, shift, dimensions.collisionRadius, dimensions.height, other, other.position, zero, player.localUp,
          ));
          if (blocked) next = oldRadius;
          else player.position.add(shift);
        } else if (next > oldRadius) {
          // An unbound player must never be engulfed by a recovering body.
          next = Math.min(next, Math.max(oldRadius, distance - dimensions.height - minimumClearance));
        }
        state.radius = next;
        if (attachedId === body.id && player.support) player.support.radius = next;
      }
    },
  };
}
