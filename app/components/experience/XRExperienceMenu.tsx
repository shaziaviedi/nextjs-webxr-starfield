import { useFrame, useThree } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import { useRef, useState } from 'react';
import { Group } from 'three';
import { INSTRUCTIONS } from '../../experience/instructions';
import { placeInstructionAccess, placeWorldPanel, XR_INSTRUCTION_ACCESS } from '../../experience/xrPanel';
import { useFieldQuality } from '../field/quality/FieldQualityProvider';
import { nextStreamMotion } from '../../data/streamMotion';
import { usePlayers } from '../player/PlayerProvider';
import { useExperience } from './ExperienceProvider';
import { useWorldText } from './useWorldText';
import { XRMovementHint } from './XRMovementHint';

function MenuButton({ label, x = 0, y = 0, onSelect }: { label: string; x?: number; y?: number; onSelect: () => void }) {
  const texture = useWorldText([label], { transparent: true });
  const [hovered, setHovered] = useState(false);
  return <mesh position={[x, y, 0]} renderOrder={1001} onPointerOver={() => setHovered(true)} onPointerOut={() => setHovered(false)} onClick={(event) => { event.stopPropagation(); onSelect(); }}>
    <planeGeometry args={[XR_INSTRUCTION_ACCESS.width, XR_INSTRUCTION_ACCESS.height]} /><meshBasicMaterial map={texture} transparent opacity={hovered ? 1 : 0.75} depthTest={false} depthWrite={false} toneMapped={false} />
  </mesh>;
}

function XRMenu() {
  const { instructionsOpen, setInstructionsOpen, exitVR, error, movementHint } = useExperience();
  const { motion, setMotion } = useFieldQuality();
  const { muted, setMuted } = usePlayers();
  const { gl } = useThree();
  const group = useRef<Group>(null);
  const access = useRef<Group>(null);
  const placement = useRef({ placed: false, open: false });
  const help = useWorldText(['StarField', ...INSTRUCTIONS.vr.controls.map(([, action]) => action), INSTRUCTIONS.vr.availability], { panel: true });
  const notice = useWorldText([error || '']);
  useFrame(() => {
    if (!group.current || !gl.xr.isPresenting) return;
    if (access.current) placeInstructionAccess(access.current, gl.xr.getCamera());
    if (instructionsOpen && (!placement.current.placed || !placement.current.open)) {
      placeWorldPanel(group.current, gl.xr.getCamera());
      placement.current.placed = true;
    }
    placement.current.open = instructionsOpen;
  });

  return <>
    {!instructionsOpen && <group ref={access} onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
      <MenuButton label="Instructions" onSelect={() => setInstructionsOpen(true)} />
      <MenuButton y={-0.2} label="Exit VR" onSelect={exitVR} />
    </group>}
    <group ref={group} onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
      {instructionsOpen && <>
        <mesh position={[0, 0.2, 0]} renderOrder={1000} onClick={(event) => event.stopPropagation()}><planeGeometry args={[1.75, 1.15]} /><meshBasicMaterial map={help} depthTest={false} depthWrite={false} toneMapped={false} /></mesh>
        <MenuButton x={-0.53} y={-0.5} label="Close instructions" onSelect={() => setInstructionsOpen(false)} />
        <MenuButton x={0} y={-0.5} label={muted ? 'Unmute sound' : 'Mute sound'} onSelect={() => setMuted(!muted)} />
        <MenuButton x={0.53} y={-0.5} label="Exit VR" onSelect={exitVR} />
        <MenuButton y={-0.72} label={`Motion: ${motion}`} onSelect={() => setMotion(nextStreamMotion(motion))} />
        {error && <mesh position={[0, -0.86, 0]}><planeGeometry args={[1.5, 0.12]} /><meshBasicMaterial map={notice} toneMapped={false} /></mesh>}
      </>}
    </group>
    {movementHint && !instructionsOpen && !error && <XRMovementHint key={movementHint.id} hint={movementHint} />}
  </>;
}

export function XRExperienceMenu() {
  const session = useXR((state) => state.session);
  return session ? <XRMenu /> : null;
}
