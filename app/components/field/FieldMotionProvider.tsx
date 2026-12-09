// one model moves every body. bodies register their group here and
// each frame we step the model and copy positions over

import { useFrame } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import type { RefObject } from 'react';
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BODY_INTERACTION } from '../../data/bodyInteraction';
import { CONTEXTUAL_SCALE } from '../../data/contextualScale';
import { FIELD_BODIES } from '../../data/fieldBodies';
import { PLANET_GRAVITY, PLAYER_SETTINGS } from '../../data/player';
import { createContextualPlanetScale } from '../../simulation/bodies/contextualScale';
import { createGravitySources } from '../../simulation/player/gravity';
import { usePlayers } from '../player/PlayerProvider';
import { createBodyColliders } from '../../simulation/bodies/bodyColliders';
import { createKinematicModel } from '../../simulation/bodies/kinematicModel';
import { createResponsiveMotionModel } from '../../simulation/bodies/responsiveMotionModel';
import { interactionStore } from '../../simulation/interactionStore';
import type { FieldMotionContextValue, FieldMotionProviderProps } from '../../types/field';

const FieldMotionContext = createContext<FieldMotionContextValue | null>(null);

export function FieldMotionProvider({ nodes, children }: FieldMotionProviderProps) {
  // rendering, collisions and surface anchors share these positions
  const model = useMemo(() => {
    const base = createKinematicModel(nodes);
    const radii = new Map(createBodyColliders(FIELD_BODIES, base).map((body) => [body.id, body.radius]));
    return createResponsiveMotionModel(base, nodes, interactionStore, BODY_INTERACTION, radii);
  }, [nodes]);
  const { localPlayer, mode, registry } = usePlayers();
  const session = useXR((state) => state.session);
  const contextual = useMemo(() => createContextualPlanetScale(
    createGravitySources(createBodyColliders(FIELD_BODIES, model), PLAYER_SETTINGS, PLANET_GRAVITY),
    CONTEXTUAL_SCALE, PLAYER_SETTINGS,
  ), [model]);
  const bodies = useRef(new Map<string, THREE.Group>());

  const registerBody = useCallback(
    (id: string, object: THREE.Group) => {
      bodies.current.set(id, object);
      const start = model.getPosition(id);
      if (start) object.position.copy(start);
      return () => {
        bodies.current.delete(id);
      };
    },
    [model],
  );

  useFrame((state, delta) => {
    model.step(state.clock.elapsedTime, delta);
    bodies.current.forEach((object, id) => {
      const position = model.getPosition(id);
      if (position) object.position.copy(position);
    });
  }, -2);

  useFrame((_, delta) => {
    // Shared worlds must replace local decisions with authoritative scale snapshots.
    contextual.step(localPlayer, delta, (mode === 'firstPerson' || Boolean(session)) && registry.size === 1);
    bodies.current.forEach((object, id) => {
      object.scale.setScalar(contextual.getScale(id));
      const position = contextual.getPosition(id);
      if (position) object.position.copy(position);
    });
  }, -1);

  const value = useMemo(() => ({ model, registerBody, colliders: contextual.colliders }), [model, registerBody, contextual]);

  return <FieldMotionContext.Provider value={value}>{children}</FieldMotionContext.Provider>;
}

export function useFieldBody(id: string, ref: RefObject<THREE.Group | null>) {
  const context = useContext(FieldMotionContext);

  // layout effect so it's placed before the first frame draws
  useLayoutEffect(() => {
    if (!context || !ref.current) return;
    return context.registerBody(id, ref.current);
  }, [context, id, ref]);
}

export function useFieldMotionModel() {
  const context = useContext(FieldMotionContext);
  if (!context) throw new Error('useFieldMotionModel requires FieldMotionProvider');
  return context.model;
}

export function useFieldColliders() {
  const context = useContext(FieldMotionContext);
  if (!context) throw new Error('useFieldColliders requires FieldMotionProvider');
  return context.colliders;
}
