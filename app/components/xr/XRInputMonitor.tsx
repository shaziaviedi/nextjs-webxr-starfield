import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useXR, useXRStore } from '@react-three/xr';
import { useEffect, useRef, useState } from 'react';
import { Group } from 'three';
import type { createXRInteractions } from '../../simulation/xr/xrInteractions';
import { placeWorldPanel } from '../../experience/xrPanel';
import { useWorldText } from '../experience/useWorldText';
import { usePlayers } from '../player/PlayerProvider';
import { useFieldQuality } from '../field/quality/FieldQualityProvider';
import { renderDiagnostics } from '../../simulation/renderDiagnostics';

export function XRInputMonitor({ runtime }: { runtime: ReturnType<typeof createXRInteractions> }) {
  const [enabled, setEnabled] = useState(false);
  const [text, setText] = useState('XR input monitor');
  const session = useXR((state) => state.session);
  const store = useXRStore();
  const { localPlayer } = usePlayers();
  const { quality, performance } = useFieldQuality();
  const { gl } = useThree();
  const group = useRef<Group>(null);
  const elapsed = useRef(0);
  const placed = useRef<XRSession | undefined>(undefined);
  const texture = useWorldText(text.split('\n'), { panel: true });
  useEffect(() => { setEnabled(new URLSearchParams(window.location.search).get('xrDebug') === '1'); }, []);
  useFrame((_, delta) => {
    if (!enabled) return;
    if (group.current && session && placed.current !== session) {
      placeWorldPanel(group.current, gl.xr.getCamera(), 2.5);
      group.current.translateX(1.8);
      placed.current = session;
    }
    elapsed.current += delta;
    if (elapsed.current < 0.25) return;
    elapsed.current = 0;
    const status = runtime.getStatus();
    const inputs = status.inputs.map((input) => `${input.side} ${input.kind}: ${input.tracked ? input.selected ? 'tracking / active' : 'tracking / secondary' : 'lost'}`);
    const mappings = store.getState().inputSourceStates.flatMap((input) => {
      if (input.type !== 'controller') return [];
      const stick = input.gamepad['xr-standard-thumbstick'];
      const indices = input.layout.components['xr-standard-thumbstick']?.gamepadIndices;
      const a = input.layout.components['a-button']?.gamepadIndices.button;
      const b = input.layout.components['b-button']?.gamepadIndices.button;
      return [`${input.inputSource.handedness}: ${input.inputSource.profiles[0]} / ${input.inputSource.gamepad?.mapping}`,
        `Stick ${indices?.xAxis ?? '?'},${indices?.yAxis ?? '?'}: ${stick?.xAxis?.toFixed(1) ?? '?'} ${stick?.yAxis?.toFixed(1) ?? '?'} · A${a ?? '-'} B${b ?? '-'}: ${input.gamepad['a-button']?.state ?? '-'} / ${input.gamepad['b-button']?.state ?? '-'}`];
    });
    setText(['XR input monitor', `Session: ${session ? session.visibilityState : 'inactive'}`,
      `Body: ${status.bodyTracked ? 'tracking' : 'untracked'}`, `Connected inputs: ${status.inputs.length}`,
      ...inputs.slice(0, 4), `Locomotion: ${localPlayer.movementState} · Anchor: ${localPlayer.support?.id ?? localPlayer.debug.activePlanet ?? 'none'}`,
      `Capture: ${localPlayer.debug.captureImmune ? 'immune' : 'ready'} · ${localPlayer.debug.cooldown.toFixed(1)} s · Escape ${localPlayer.debug.escapeDistance.toFixed(1)} / ${localPlayer.debug.escapeRequiredDistance.toFixed(1)} m`,
      `Interaction sources: ${status.sourceCount} · Quality: ${quality}`,
      performance ? `${performance.meanMs.toFixed(1)} ms / p95 ${performance.p95Ms.toFixed(1)} · ${performance.targetHz ?? '?'} Hz target` : 'Frame timing: warming up',
      `Draws: ${gl.info.render.calls} · Geometry: ${gl.info.memory.geometries} · Textures: ${gl.info.memory.textures} · Shader errors: ${renderDiagnostics.shaderErrors}`,
      ...mappings, ...(renderDiagnostics.entryError ? [`XR entry: ${renderDiagnostics.entryError}`] : [])].join('\n'));
  });
  if (!enabled) return null;
  if (!session) return <Html fullscreen calculatePosition={(_, __, size) => [size.width / 2, size.height / 2]} style={{ pointerEvents: 'none' }}><pre style={{ position: 'absolute', right: 16, bottom: 16, color: '#ddd', background: '#090910', padding: 12, fontSize: 13 }}>{text}</pre></Html>;
  return <group ref={group}><mesh raycast={() => {}}><planeGeometry args={[1.6, 1.1]} /><meshBasicMaterial map={texture} toneMapped={false} /></mesh></group>;
}
