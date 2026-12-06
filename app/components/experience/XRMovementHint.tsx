import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { Mesh, MeshBasicMaterial } from 'three';
import { MOVEMENT_HINT_DURATION } from '../../experience/instructions';
import type { MovementHint } from '../../experience/movementHints';
import { placeWorldPanel } from '../../experience/xrPanel';
import { useWorldText } from './useWorldText';

export function XRMovementHint({ hint }: { hint: MovementHint }) {
  const { gl } = useThree();
  const mesh = useRef<Mesh>(null);
  const born = useRef<number | null>(null);
  const texture = useWorldText(hint.detail ? [hint.label, hint.detail] : [hint.label]);
  useFrame((state) => {
    if (!mesh.current || !gl.xr.isPresenting) return;
    if (born.current === null) {
      placeWorldPanel(mesh.current, gl.xr.getCamera(), 2, -0.32);
      born.current = state.clock.elapsedTime;
    }
    const age = state.clock.elapsedTime - born.current;
    (mesh.current.material as MeshBasicMaterial).opacity = Math.max(0, Math.min(0.85, age / 0.25, (MOVEMENT_HINT_DURATION / 1000 - age) / 0.6));
  });
  return <mesh ref={mesh} raycast={() => {}}><planeGeometry args={[1.15, hint.detail ? 0.28 : 0.18]} /><meshBasicMaterial map={texture} transparent opacity={0} depthWrite={false} toneMapped={false} /></mesh>;
}
