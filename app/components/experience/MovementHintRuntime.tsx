import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { createMovementHints } from '../../experience/movementHints';
import { usePlayers } from '../player/PlayerProvider';
import { useExperience } from './ExperienceProvider';

export function MovementHintRuntime() {
  const { localPlayer, mode } = usePlayers();
  const { started, session, instructionsOpen, publishMovementHint } = useExperience();
  const controller = useRef<ReturnType<typeof createMovementHints> | null>(null);
  useEffect(() => {
    const hints = createMovementHints(localPlayer, publishMovementHint);
    controller.current = hints;
    return () => { hints.dispose(); controller.current = null; };
  }, [localPlayer, publishMovementHint]);
  useFrame(() => {
    const enabled = started && !instructionsOpen && !document.hidden && localPlayer.active && !localPlayer.input.suspended && (Boolean(session) || mode === 'firstPerson');
    controller.current?.setEnabled(enabled, session ? 'vr' : 'desktop');
  }, -0.6);
  return null;
}
