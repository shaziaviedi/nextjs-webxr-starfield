import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { Mesh, MeshBasicMaterial } from 'three';
import { dialogueOpacity, XR_DIALOGUE } from '../../experience/movementDialogue';
import type { MovementHint } from '../../experience/movementHints';
import { placeWorldPanel } from '../../experience/xrPanel';
import { useWorldText } from './useWorldText';

export function XRMovementHint({ hint }: { hint: MovementHint }) {
  const { gl } = useThree();
  const mesh = useRef<Mesh>(null);
  const born = useRef<number | null>(null);
  const leaving = useRef<number | null>(null);
  const texture = useWorldText([hint.text], { backingOpacity: XR_DIALOGUE.backingOpacity });
  useFrame((state) => {
    if (!mesh.current || !gl.xr.isPresenting) return;
    if (born.current === null) {
      placeWorldPanel(mesh.current, gl.xr.getCamera(), XR_DIALOGUE.distance, XR_DIALOGUE.verticalOffset);
      born.current = state.clock.elapsedTime;
    }
    if (hint.phase === 'leaving' && leaving.current === null) leaving.current = state.clock.elapsedTime;
    const age = (state.clock.elapsedTime - (leaving.current ?? born.current)) * 1000;
    (mesh.current.material as MeshBasicMaterial).opacity = XR_DIALOGUE.opacity * dialogueOpacity(hint.phase, age);
  });
  return <mesh ref={mesh} renderOrder={1000} raycast={() => {}}><planeGeometry args={[XR_DIALOGUE.width, XR_DIALOGUE.height]} /><meshBasicMaterial map={texture} transparent opacity={0} depthTest={false} depthWrite={false} toneMapped={false} /></mesh>;
}
