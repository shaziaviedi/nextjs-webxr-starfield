import type { Vector3 } from 'three';
import type { CelestialBodyConfig, FieldMotionModel } from '../../types/field';

export type BodyCollider = {
  id: string;
  position: Vector3;
  radius: number;
  deformation?: { translation: Vector3; growth: number };
};

// Geometric shells use their circumscribed sphere for stable spherical walking.
export function getWalkableRadius(body: CelestialBodyConfig): number {
  return Math.max(body.core?.radius ?? 0, ...(body.shells ?? [])
    .filter((shell) => shell.walkable !== false)
    .map((shell) => shell.radius));
}

// Rings, particle clouds and core halos never contribute to the surface.
export function createBodyColliders(bodies: readonly CelestialBodyConfig[], model: FieldMotionModel): BodyCollider[] {
  return bodies.flatMap((body) => {
    const radius = getWalkableRadius(body);
    const position = model.getPosition(body.id);
    return position && radius > 0 ? [{ id: body.id, position, radius }] : [];
  });
}

