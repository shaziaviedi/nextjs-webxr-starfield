import { useFrame, useThree } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import { useRef, useState } from 'react';
import { Group } from 'three';
import { INSTRUCTIONS } from '../../experience/instructions';
import { placeWorldPanel } from '../../experience/xrPanel';
import { usePlayers } from '../player/PlayerProvider';
import { useExperience } from './ExperienceProvider';
import { useWorldText } from './useWorldText';
import { XRMovementHint } from './XRMovementHint';

function MenuButton({ label, x, onSelect }: { label: string; x: number; onSelect: () => void }) {
  const texture = useWorldText([label]);
  const [hovered, setHovered] = useState(false);
  return <mesh position={[x, -0.65, 0]} onPointerOver={() => setHovered(true)} onPointerOut={() => setHovered(false)} onClick={(event) => { event.stopPropagation(); onSelect(); }}>
    <planeGeometry args={[0.46, 0.16]} /><meshBasicMaterial map={texture} color={hovered ? '#ffffff' : '#cbc5d8'} toneMapped={false} />
  </mesh>;
}

function XRMenu() {
  const { instructionsOpen, setInstructionsOpen, exitVR, error, movementHint } = useExperience();
  const { muted, setMuted } = usePlayers();
  const { gl } = useThree();
  const group = useRef<Group>(null);
  const placement = useRef({ placed: false, open: false });
  const help = useWorldText(['StarField', ...INSTRUCTIONS.vr.controls.map(([, action]) => action), INSTRUCTIONS.vr.availability], true);
  const notice = useWorldText([error || '']);
  useFrame(() => {
    if (!group.current || !gl.xr.isPresenting) return;
    if (!placement.current.placed || (instructionsOpen && !placement.current.open)) {
      placeWorldPanel(group.current, gl.xr.getCamera());
      placement.current.placed = true;
    }
    placement.current.open = instructionsOpen;
  });

  return <>
    <group ref={group} onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
      {instructionsOpen && <mesh position={[0, 0.2, 0]} onClick={(event) => event.stopPropagation()}><planeGeometry args={[1.75, 1.15]} /><meshBasicMaterial map={help} toneMapped={false} /></mesh>}
      <MenuButton x={-0.53} label={instructionsOpen ? 'Hide instructions' : 'Instructions'} onSelect={() => setInstructionsOpen(!instructionsOpen)} />
      <MenuButton x={0} label={muted ? 'Unmute sound' : 'Mute sound'} onSelect={() => setMuted(!muted)} />
      <MenuButton x={0.53} label="Exit VR" onSelect={exitVR} />
      {error && <mesh position={[0, -0.86, 0]}><planeGeometry args={[1.5, 0.12]} /><meshBasicMaterial map={notice} toneMapped={false} /></mesh>}
    </group>
    {movementHint && !instructionsOpen && !error && <XRMovementHint key={movementHint.id} hint={movementHint} />}
  </>;
}

export function XRExperienceMenu() {
  const session = useXR((state) => state.session);
  return session ? <XRMenu /> : null;
}
