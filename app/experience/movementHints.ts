import type { Player } from '../simulation/player/Player';
import { MOVEMENT_HINT_DURATION, MOVEMENT_MESSAGES } from './instructions';

export type MovementHint = { id: number; label: string; detail?: string };
type Schedule = (callback: () => void, duration: number) => () => void;
const scheduleTimeout: Schedule = (callback, duration) => {
  const timer = setTimeout(callback, duration);
  return () => clearTimeout(timer);
};

export function createMovementHints(player: Player, publish: (hint: MovementHint | null) => void, schedule: Schedule = scheduleTimeout) {
  let enabled = false;
  let presentation: 'desktop' | 'vr' = 'desktop';
  let revision = 0;
  let cancel: (() => void) | undefined;
  const clear = () => { revision++; cancel?.(); cancel = undefined; publish(null); };
  const show = () => {
    if (!enabled) return;
    cancel?.();
    const id = ++revision;
    const message = MOVEMENT_MESSAGES[player.movementState];
    publish({ id, label: message.label, detail: message[presentation] });
    cancel = schedule(() => { if (revision === id) { cancel = undefined; publish(null); } }, MOVEMENT_HINT_DURATION);
  };
  const unsubscribe = player.subscribeState(show);
  return {
    setEnabled(value: boolean, target: 'desktop' | 'vr') {
      if (enabled === value && presentation === target) return;
      enabled = value;
      presentation = target;
      if (value) show(); else clear();
    },
    dispose() { enabled = false; unsubscribe(); clear(); },
  };
}
