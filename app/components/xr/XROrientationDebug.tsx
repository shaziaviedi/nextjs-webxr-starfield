import { useFrame, useThree } from '@react-three/fiber';
import { useRef, useState } from 'react';
import { ArrowHelper, Group, Quaternion, Vector3 } from 'three';
import type { createXRLocomotion } from '../../simulation/xr/xrLocomotion';
import { placeWorldPanel } from '../../experience/xrPanel';
import { useWorldText } from '../experience/useWorldText';
import { usePlayers } from '../player/PlayerProvider';

const vectorText = (vector: Vector3) => vector.toArray().map((value) => value.toFixed(2)).join(', ');
const quaternionText = (quaternion: Quaternion) => quaternion.toArray().map((value) => value.toFixed(2)).join(', ');
const UP = new Vector3(0, 1, 0);
const ZERO = new Vector3();
const PLANET_OFFSET = new Vector3(0.12, 0, 0);
const RIG_OFFSET = new Vector3(0.24, 0, 0);

export function XROrientationDebug({ adapter }: { adapter: ReturnType<typeof createXRLocomotion> }) {
  const { localPlayer: player } = usePlayers();
  const { gl } = useThree();
  const [text, setText] = useState('XR orientation');
  const panel = useRef<Group>(null);
  const axes = useRef<Group>(null);
  const placed = useRef(false);
  const elapsed = useRef(0);
  const worldUp = useRef<ArrowHelper>(null);
  const planetUp = useRef<ArrowHelper>(null);
  const rigUp = useRef<ArrowHelper>(null);
  const cameraQuaternion = useRef(new Quaternion());
  const texture = useWorldText(text.split('\n'), { panel: true });
  useFrame((_, delta) => {
    const debug = adapter.diagnostics;
    if (!debug || !gl.xr.isPresenting) return;
    if (panel.current && axes.current && !placed.current) {
      placeWorldPanel(panel.current, gl.xr.getCamera(), 2.5);
      panel.current.translateX(-1.6);
      placeWorldPanel(axes.current, gl.xr.getCamera(), 2);
      axes.current.translateX(-0.8);
      axes.current.quaternion.identity();
      placed.current = true;
    }
    worldUp.current?.setDirection(UP);
    if (debug.tracked) {
      planetUp.current?.setDirection(debug.surfaceUp);
      rigUp.current?.setDirection(debug.rigUp);
    }
    elapsed.current += delta;
    if (elapsed.current < 0.25) return;
    elapsed.current = 0;
    gl.xr.getCamera().getWorldQuaternion(cameraQuaternion.current);
    setText(['XR orientation', `${player.movementState} · ${player.debug.activePlanet ?? player.support?.id ?? 'no planet'}`,
      `Planet UP: ${vectorText(debug.surfaceUp)}`, `Player UP: ${vectorText(player.localUp)}`,
      `Rig UP: ${vectorText(debug.rigUp)}`, `Origin q: ${quaternionText(debug.originQuaternion)}`,
      `Headset q: ${quaternionText(debug.headsetQuaternion)}`, `Camera q: ${quaternionText(cameraQuaternion.current)}`,
      `Target q: ${quaternionText(debug.targetOrientation)}`,
      `Eye above surface: ${Number.isFinite(debug.eyeSurfaceHeight) ? debug.eyeSurfaceHeight.toFixed(2) + ' m' : '—'}`,
      `A: ${debug.a ? 'pressed' : 'released'} · B: ${debug.b ? 'pressed' : 'released'} · ${debug.tracked ? 'tracked' : 'untracked'}`,
      'Blue: world UP · Pink: planet UP · Green: rig UP'].join('\n'));
  });
  return <>
    <group ref={panel}><mesh raycast={() => {}}><planeGeometry args={[1.8, 1.35]} /><meshBasicMaterial map={texture} depthTest={false} toneMapped={false} /></mesh></group>
    <group ref={axes}>
      <arrowHelper ref={worldUp} args={[UP, ZERO, 0.35, '#7aa6d0']} />
      <arrowHelper ref={planetUp} args={[UP, PLANET_OFFSET, 0.35, '#c59abc']} />
      <arrowHelper ref={rigUp} args={[UP, RIG_OFFSET, 0.35, '#a3c8aa']} />
    </group>
  </>;
}
