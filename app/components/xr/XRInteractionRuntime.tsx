import { useFrame } from '@react-three/fiber';
import { useXR, useXRStore } from '@react-three/xr';
import { useEffect, useMemo } from 'react';
import { Matrix4 } from 'three';
import { interactionStore } from '../../simulation/interactionStore';
import { createXRInteractions } from '../../simulation/xr/xrInteractions';
import { usePlayers } from '../player/PlayerProvider';
import { XRInputMonitor } from './XRInputMonitor';

export function XRInteractionRuntime() {
  const store = useXRStore();
  const session = useXR((state) => state.session);
  const reference = useXR((state) => state.originReferenceSpace);
  const emulator = useXR((state) => state.emulator);
  const { localPlayer } = usePlayers();
  const runtime = useMemo(() => createXRInteractions(interactionStore, undefined, process.env.NODE_ENV === 'development' && Boolean(emulator)), [emulator]);
  const identity = useMemo(() => new Matrix4(), []);
  useEffect(() => {
    if (!session) return;
    interactionStore.remove(localPlayer.interactionSourceId, true);
    const suspend = () => { if (session.visibilityState !== 'visible') { runtime.reset(); localPlayer.avatar.reset(); } };
    const reset = () => { runtime.reset(); localPlayer.avatar.reset(); };
    session.addEventListener('visibilitychange', suspend);
    session.addEventListener('end', reset);
    reference?.addEventListener('reset', reset);
    return () => {
      reset();
      session.removeEventListener('visibilitychange', suspend);
      session.removeEventListener('end', reset);
      reference?.removeEventListener('reset', reset);
    };
  }, [session, reference, runtime, localPlayer]);
  useEffect(() => () => runtime.reset(), [runtime]);

  useFrame((_, delta, frame) => {
    const { session, origin, originReferenceSpace } = store.getState();
    origin?.updateWorldMatrix(true, false);
    runtime.step(frame, originReferenceSpace, origin?.matrixWorld ?? identity, session?.inputSources ?? [], delta,
      Boolean(session && session.visibilityState === 'visible'));
    if (session) localPlayer.avatar.writeTrackedFrame(runtime.getPose('body'), runtime.getPose('left'), runtime.getPose('right'));
  }, -0.4);

  return process.env.NODE_ENV === 'development' ? <XRInputMonitor runtime={runtime} /> : null;
}
