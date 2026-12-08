import { MovementHintRuntime } from '../experience/MovementHintRuntime';
import { useExperience } from '../experience/ExperienceProvider';
import { MovementFeedback } from './MovementFeedback';
import { DesktopPlayerControls } from '../controls/DesktopPlayerControls';
import { OverviewControls } from '../controls/OverviewControls';
import { PlayerManager } from './PlayerManager';
import { usePlayers } from './PlayerProvider';
import { XRLocomotionControls } from '../xr/XRLocomotionControls';
import { GravityDebug } from './GravityDebug';

export function PlayerExperience() {
  const { started, instructionsOpen } = useExperience();
  const { mode } = usePlayers();
  return (
    <>
      <OverviewControls enabled={started && !instructionsOpen && mode === 'overview'} />
      <DesktopPlayerControls enabled={started && !instructionsOpen} />
      <XRLocomotionControls />
      <PlayerManager />
      <MovementFeedback />
      <MovementHintRuntime />
      {process.env.NODE_ENV === 'development' && <GravityDebug />}
    </>
  );
}
