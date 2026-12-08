import { useExperience } from '../experience/ExperienceProvider';
import { useFrame } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import { useEffect, useRef } from 'react';
import { Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { createMovementAudio } from '../../simulation/feedback/movementAudio';
import { createMovementFeedback } from '../../simulation/feedback/movementFeedback';
import { usePlayers } from './PlayerProvider';

const ringNormal = new Vector3(0, 0, 1);

export function MovementFeedback() {
  const { started, registerAudio } = useExperience();
  const { localPlayer: player, mode, muted } = usePlayers();
  const session = useXR((state) => state.session);
  const ring = useRef<Mesh>(null);
  const runtime = useRef<{
    audio: ReturnType<typeof createMovementAudio>;
    feedback: ReturnType<typeof createMovementFeedback>;
  } | null>(null);
  const visible = useRef(true);

  useEffect(() => {
    visible.current = !document.hidden;
    const audio = createMovementAudio();
    const feedback = createMovementFeedback(player, audio.cue);
    runtime.current = { audio, feedback };
    const unregisterAudio = registerAudio(audio.unlock);
    const onVisibility = () => {
      visible.current = !document.hidden;
      if (document.hidden) {
        feedback.setEnabled(false);
        audio.setActive(false);
        audio.setSoundscapeActive(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unregisterAudio();
      document.removeEventListener('visibilitychange', onVisibility);
      runtime.current = null;
      feedback.dispose();
      audio.dispose();
    };
  }, [player, registerAudio]);

  useEffect(() => {
    if (!started) return;
    const unlock = (event: Event) => { if (event.isTrusted) runtime.current?.audio.unlock(); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [started]);

  useEffect(() => { runtime.current?.audio.setMuted(muted); }, [muted, player]);
  useEffect(() => {
    if (!session || !started) return;
    const unlock = () => runtime.current?.audio.unlock();
    session.addEventListener('select', unlock);
    return () => session.removeEventListener('select', unlock);
  }, [session, started]);

  // Arm before physics, then sample its final proximity and pose before rendering.
  useFrame(() => {
    runtime.current?.audio.setSoundscapeActive(started && visible.current);
    const enabled = started && visible.current && (mode === 'firstPerson' || Boolean(session)) && player.active && !player.input.suspended;
    runtime.current?.feedback.setEnabled(enabled);
    runtime.current?.audio.setActive(enabled);
  }, -0.6);
  useFrame((state, delta) => {
    const current = runtime.current;
    if (!current) return;
    const sample = current.feedback.step(delta);
    current.audio.update(sample, state.clock.elapsedTime);
    if (ring.current) {
      ring.current.visible = sample.landing > 0;
      ring.current.position.copy(sample.landingPosition);
      ring.current.quaternion.setFromUnitVectors(ringNormal, sample.landingNormal);
      ring.current.scale.setScalar(0.65 + sample.landing * 0.25);
      (ring.current.material as MeshBasicMaterial).opacity = sample.landing * 0.16;
    }
  }, -0.4);

  return (
    <mesh ref={ring} visible={false}>
      <ringGeometry args={[0.3, 0.34, 40]} />
      <meshBasicMaterial color="#a9cddc" transparent opacity={0} depthWrite={false} side={2} toneMapped={false} />
    </mesh>
  );
}
