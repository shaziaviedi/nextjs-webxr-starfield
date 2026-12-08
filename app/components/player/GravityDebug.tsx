import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Group, Mesh, MeshBasicMaterial } from 'three';
import { PLAYER_SETTINGS } from '../../data/player';
import { FIELD_BODIES } from '../../data/fieldBodies';
import { getWalkableRadius } from '../../simulation/bodies/bodyColliders';
import { placeWorldPanel } from '../../experience/xrPanel';
import { createGravitySources } from '../../simulation/player/gravity';
import { useFieldColliders } from '../field/FieldMotionProvider';
import { useWorldText } from '../experience/useWorldText';
import { usePlayers } from './PlayerProvider';

function CaptureZones() {
  const { localPlayer: player } = usePlayers();
  const colliders = useFieldColliders();
  const sources = useMemo(() => createGravitySources(colliders, PLAYER_SETTINGS), [colliders]);
  const session = useXR((state) => state.session);
  const { gl } = useThree();
  const spheres = useRef(new Map<string, Mesh>());
  const escapeSpheres = useRef(new Map<string, Mesh>());
  const surfaces = useRef(new Map<string, Group>());
  const visualRatios = useMemo(() => new Map(FIELD_BODIES.map((body) => [body.id,
    Math.max(body.core?.radius ?? 0, ...(body.shells ?? []).map((shell) => shell.radius)) / getWalkableRadius(body),
  ])), []);
  const contact = useRef<Mesh>(null);
  const marker = useRef<Mesh>(null);
  const panel = useRef<Group>(null);
  const placement = useRef<XRSession | undefined>(undefined);
  const elapsed = useRef(0);
  const [text, setText] = useState('Gravity debug');
  const texture = useWorldText(text.split('\n'), { panel: true });
  useFrame((_, delta) => {
    const debug = player.debug;
    for (const source of sources) {
      const surface = surfaces.current.get(source.id);
      if (surface) {
        surface.position.copy(source.position);
        surface.children[1].scale.setScalar(source.radius * (visualRatios.get(source.id) ?? 1));
        surface.children[2].scale.setScalar(source.radius);
      }
      const sphere = spheres.current.get(source.id);
      if (sphere) {
        sphere.position.copy(source.position);
        sphere.visible = source.captureDistance > 0;
        sphere.scale.setScalar(source.radius + source.captureDistance);
        (sphere.material as MeshBasicMaterial).color.set(debug.activePlanet === source.id ? '#9bdfb8' : debug.nearbyCaptureZones.includes(source.id) ? '#efbf75' : '#6589b5');
      }
      const escape = escapeSpheres.current.get(source.id);
      if (escape) {
        escape.position.copy(source.position);
        escape.visible = debug.captureImmune && debug.escapeZoneRadii.has(source.id);
        escape.scale.setScalar((debug.escapeZoneRadii.get(source.id) ?? 0) + debug.escapeRequiredDistance);
      }
    }
    if (contact.current) {
      const anchor = sources.find((source) => source.id === debug.activePlanet);
      contact.current.visible = !!anchor;
      if (anchor) contact.current.position.copy(player.position).sub(anchor.position).normalize().multiplyScalar(anchor.radius).add(anchor.position);
    }
    if (marker.current) {
      marker.current.position.copy(player.position).addScaledVector(player.localUp, PLAYER_SETTINGS.height / 2);
      marker.current.quaternion.copy(player.orientation);
      (marker.current.material as MeshBasicMaterial).color.set(debug.captureImmune ? '#efbf75' : '#9bdfb8');
    }
    if (session && panel.current && placement.current !== session) {
      placeWorldPanel(panel.current, gl.xr.getCamera(), 2.5);
      panel.current.translateX(-1.8);
      placement.current = session;
    }
    elapsed.current += delta;
    if (elapsed.current < 0.25) return;
    elapsed.current = 0;
    const active = sources.find((source) => source.id === debug.activePlanet);
    setText(['Gravity debug', `${player.movementState} · ${debug.activePlanet ?? 'no anchor'}`,
      active ? `Surface ${active.radius.toFixed(2)} · visual bound ${(active.radius * (visualRatios.get(active.id) ?? 1)).toFixed(2)} · capture ${(active.radius + active.captureDistance).toFixed(2)} m` : 'No active surface',
      `Capture ${debug.captureImmune ? 'IMMUNE' : 'ready'} · cooldown ${debug.cooldown.toFixed(2)} s`,
      `Escape gap ${debug.escapeDistance.toFixed(2)} / ${debug.escapeRequiredDistance.toFixed(2)} m`,
      `Nearby: ${debug.nearbyCaptureZones.join(', ') || 'none'}`,
      'Green: anchor · Blue/yellow: capture zones', 'Orange: escape · Cyan: visual bound · White: walkable',
      'Pink: surface contact · Small white dots: centres'].join('\n'));
  });
  return <>
    {sources.map((source) => <group key={source.id}>
      <group ref={(group) => { if (group) surfaces.current.set(source.id, group); else surfaces.current.delete(source.id); }}>
        <mesh raycast={() => {}}><sphereGeometry args={[0.035, 8, 6]} /><meshBasicMaterial color="white" toneMapped={false} /></mesh>
        <mesh raycast={() => {}}><sphereGeometry args={[1, 24, 12]} /><meshBasicMaterial color="#64bdd1" wireframe transparent opacity={0.18} depthWrite={false} toneMapped={false} /></mesh>
        <mesh raycast={() => {}}><sphereGeometry args={[1, 32, 16]} /><meshBasicMaterial color="white" wireframe transparent opacity={0.22} depthWrite={false} toneMapped={false} /></mesh>
      </group>
      <mesh ref={(mesh) => { if (mesh) spheres.current.set(source.id, mesh); else spheres.current.delete(source.id); }} raycast={() => {}}>
        <sphereGeometry args={[1, 24, 12]} /><meshBasicMaterial wireframe transparent opacity={0.18} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={(mesh) => { if (mesh) escapeSpheres.current.set(source.id, mesh); else escapeSpheres.current.delete(source.id); }} visible={false} raycast={() => {}}>
        <sphereGeometry args={[1, 24, 12]} /><meshBasicMaterial color="#efbf75" wireframe transparent opacity={0.14} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>)}
    <mesh ref={contact} visible={false} raycast={() => {}}><sphereGeometry args={[0.06, 8, 6]} /><meshBasicMaterial color="#e6a1c6" toneMapped={false} /></mesh>
    <mesh ref={marker} raycast={() => {}}><capsuleGeometry args={[PLAYER_SETTINGS.collisionRadius, PLAYER_SETTINGS.height - 2 * PLAYER_SETTINGS.collisionRadius, 4, 8]} /><meshBasicMaterial wireframe transparent opacity={0.6} depthWrite={false} toneMapped={false} /></mesh>
    {session ? <group ref={panel}><mesh raycast={() => {}}><planeGeometry args={[1.7, 1.35]} /><meshBasicMaterial map={texture} toneMapped={false} /></mesh></group>
      : <Html fullscreen calculatePosition={(_, __, size) => [size.width / 2, size.height / 2]} style={{ pointerEvents: 'none' }}><pre style={{ position: 'absolute', bottom: 64, left: 16, color: '#ddd', fontSize: 12 }}>{text}</pre></Html>}
  </>;
}

export function GravityDebug() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => { setEnabled(new URLSearchParams(window.location.search).get('gravityDebug') === '1'); }, []);
  return enabled ? <CaptureZones /> : null;
}
