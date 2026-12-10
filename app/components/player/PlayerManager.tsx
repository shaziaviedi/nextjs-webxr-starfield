import { useXR } from '@react-three/xr';
import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { CONTEXTUAL_SCALE } from '../../data/contextualScale';
import { FIELD_STREAMS } from '../../data/fieldParticles';
import { PLAYER_SETTINGS } from '../../data/player';
import { createStreamRegion } from '../../simulation/player/fieldRegions';
import { createPlayerLocomotion } from '../../simulation/player/locomotion';
import type { Player as PlayerModel } from '../../simulation/player/Player';
import { useFieldColliders } from '../field/FieldMotionProvider';
import { PlayerAvatarResources } from './PlayerAvatar';
import { Player } from './Player';
import { usePlayers } from './PlayerProvider';

export function PlayerManager() {
  const { registry, localPlayer, mode } = usePlayers();
  const session = useXR((state) => state.session);
  const colliders = useFieldColliders();
  const locomotion = useMemo(() => {
    const regions = PLAYER_SETTINGS.activeFieldRegions.map(({ streamId, radius }) => {
      const stream = FIELD_STREAMS.find((entry) => entry.id === streamId);
      if (!stream) throw new Error(`Unknown active field stream: ${streamId}`);
      return createStreamRegion(stream, radius);
    });
    return createPlayerLocomotion(
      { ...PLAYER_SETTINGS, landingClearance: Math.max(PLAYER_SETTINGS.landingClearance, CONTEXTUAL_SCALE.minimumSeparation) },
      colliders,
      regions,
      (kind, id, target) => {
        const contact = kind === 'player' ? registry.getContactSphere(id) : undefined;
        return contact ? target.copy(contact.position) : undefined;
      },
    );
  }, [colliders, registry]);
  const spawned = useRef(false);
  const suspended = useRef(false);
  const simulateLocal = useCallback((player: PlayerModel, delta: number) => {
    if (player.input.suspended) { suspended.current = true; return; }
    if (suspended.current) { locomotion.resume(player); suspended.current = false; }
    if (mode === 'firstPerson' || session) locomotion.step(player, delta);
    else player.step(delta);
  }, [mode, session, locomotion]);
  useSyncExternalStore(registry.subscribe, registry.getSnapshot, registry.getSnapshot);

  useLayoutEffect(() => {
    localPlayer.active = mode === 'firstPerson' || Boolean(session);
    if (localPlayer.active && !spawned.current) {
      locomotion.prepareSpawn(localPlayer);
      spawned.current = true;
    }
    if (localPlayer.active) locomotion.resume(localPlayer);
    localPlayer.velocity.set(0, 0, 0);
    localPlayer.desiredVelocity.set(0, 0, 0);
    return () => {
      localPlayer.active = false;
      localPlayer.velocity.set(0, 0, 0);
      localPlayer.desiredVelocity.set(0, 0, 0);
    };
  }, [mode, session, localPlayer, locomotion]);

  return <PlayerAvatarResources>{registry.getAll().map((player) => <Player key={player.id} player={player} publishInteraction={!(session && player === localPlayer)} simulate={player === localPlayer ? simulateLocal : undefined} />)}</PlayerAvatarResources>;
}
