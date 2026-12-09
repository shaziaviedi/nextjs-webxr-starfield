import { useFrame } from '@react-three/fiber';
import { useXR, useXRStore, XROrigin } from '@react-three/xr';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Group } from 'three';
import { createXRLocomotion } from '../../simulation/xr/xrLocomotion';
import type { ControllerSample } from '../../simulation/xr/xrLocomotion';
import { usePlayers } from '../player/PlayerProvider';
import { useExperience } from '../experience/ExperienceProvider';
import { useFieldColliders } from '../field/FieldMotionProvider';
import { XROrientationDebug } from './XROrientationDebug';

export function XRLocomotionControls() {
  const { localPlayer } = usePlayers();
  const { instructionsOpen } = useExperience();
  const store = useXRStore();
  const session = useXR((state) => state.session);
  const reference = useXR((state) => state.originReferenceSpace);
  const emulator = useXR((state) => state.emulator);
  const colliders = useFieldColliders();
  const debug = process.env.NODE_ENV === 'development' && typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('xrOrientationDebug') === '1';
  const adapter = useMemo(() => createXRLocomotion(localPlayer, undefined, process.env.NODE_ENV === 'development' && Boolean(emulator), colliders, debug), [localPlayer, emulator, colliders, debug]);
  const root = useRef<Group>(null);
  useLayoutEffect(() => {
    if (!session) return;
    adapter.reset();
    const visibility = () => { if (session.visibilityState !== 'visible') adapter.suspend(); };
    session.addEventListener('visibilitychange', visibility);
    const origin = root.current;
    const position = origin?.position.clone();
    const orientation = origin?.quaternion.clone();
    return () => {
      adapter.reset();
      localPlayer.input.suspended = false;
      session.removeEventListener('visibilitychange', visibility);
      if (origin && position && orientation) { origin.position.copy(position); origin.quaternion.copy(orientation); origin.updateWorldMatrix(true, true); }
    };
  }, [session, adapter, localPlayer]);
  useEffect(() => {
    const reset = () => adapter.suspend();
    reference?.addEventListener('reset', reset);
    return () => reference?.removeEventListener('reset', reset);
  }, [reference, adapter]);

  useFrame((_, delta, frame) => {
    const state = store.getState();
    if (!state.session) return;
    let pose: XRViewerPose | null = null;
    let left: ControllerSample | undefined;
    let right: ControllerSample | undefined;
    try {
      if (frame && state.originReferenceSpace) {
        pose = frame.getViewerPose(state.originReferenceSpace) ?? null;
        if (!instructionsOpen) for (const controller of state.inputSourceStates) {
          if (controller.type !== 'controller' || !Array.from(state.session.inputSources).includes(controller.inputSource)) continue;
          const grip = controller.inputSource.gripSpace;
          const tracked = grip && frame.getPose(grip, state.originReferenceSpace);
          if (!tracked || (tracked.emulatedPosition && !(process.env.NODE_ENV === 'development' && state.emulator))) continue;
          if (controller.inputSource.handedness === 'left') left = controller;
          if (controller.inputSource.handedness === 'right') right = controller;
        }
      }
    } catch { adapter.suspend(); return; }
    adapter.beforeStep(pose, left, right, delta, Boolean(root.current && state.session.visibilityState === 'visible'));
  }, -0.8);
  useFrame(() => {
    if (store.getState().session && root.current) adapter.afterStep(root.current);
  }, -0.45);
  return <><XROrigin ref={root} />{debug && session && <XROrientationDebug adapter={adapter} />}</>;
}
