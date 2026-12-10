import { useFrame } from '@react-three/fiber';
import { useEffect } from 'react';
import { PlayerAvatar } from './PlayerAvatar';
import { interactionStore } from '../../simulation/interactionStore';
import type { Player as PlayerModel } from '../../simulation/player/Player';

// Simulation and repulsion stay independent of the avatar presentation.
export function Player({ player, simulate, publishInteraction = true }: { player: PlayerModel; publishInteraction?: boolean; simulate?: (player: PlayerModel, delta: number) => void }) {
  useEffect(() => () => interactionStore.remove(player.interactionSourceId), [player]);

  useFrame((_, delta) => {
    if (!player.active) {
      interactionStore.remove(player.interactionSourceId);
      return;
    }
    // cap tab-resume jumps
    if (simulate) simulate(player, Math.min(delta, 0.1));
    else player.step(Math.min(delta, 0.1));
    if (publishInteraction) interactionStore.upsert(player.toInteractionSource());
    else interactionStore.remove(player.interactionSourceId, true);
  }, -0.5);

  return <PlayerAvatar player={player} />;
}
