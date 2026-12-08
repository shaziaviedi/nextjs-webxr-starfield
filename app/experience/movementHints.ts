import type { MovementState, Player } from '../simulation/player/Player';
import { DIALOGUE_TIMING, MOVEMENT_DIALOGUE } from './movementDialogue';

export type MovementHint = { id: number; text: string; phase: 'visible' | 'leaving' };
type Schedule = (callback: () => void, duration: number) => () => void;
const scheduleTimeout: Schedule = (callback, duration) => {
  const timer = setTimeout(callback, duration);
  return () => clearTimeout(timer);
};

export function createMovementHints(
  player: Player, publish: (hint: MovementHint | null) => void,
  schedule: Schedule = scheduleTimeout, now = () => performance.now(),
) {
  let enabled = false;
  let revision = 0;
  let nextId = 0;
  let cancel: (() => void) | undefined;
  let current: MovementHint | null = null;
  let pending: MovementState | undefined;
  let shownAt = 0;
  let leavingAt = 0;
  let observed = player.movementState;
  let requested: MovementState | undefined;
  const lastShown = new Map<MovementState, number>();
  const cancelTimer = () => { revision++; cancel?.(); cancel = undefined; };
  const later = (duration: number) => {
    const token = revision;
    cancel = schedule(() => { if (token === revision) { cancel = undefined; advance(); } }, duration);
  };
  const advance = () => {
    cancelTimer();
    if (!enabled) return;
    const time = now();
    if (current?.phase === 'leaving') {
      const remaining = leavingAt + DIALOGUE_TIMING.fadeOut - time;
      if (remaining > 0) { later(remaining); return; }
      current = null;
    }
    if (!current && pending) {
      const state = pending;
      pending = undefined;
      shownAt = time;
      lastShown.set(state, time);
      current = { id: ++nextId, text: MOVEMENT_DIALOGUE[state], phase: 'visible' };
      publish(current);
    }
    if (!current) { publish(null); return; }
    const untilFade = shownAt + (pending ? DIALOGUE_TIMING.minimumVisible : DIALOGUE_TIMING.visibleDuration) - time;
    if (untilFade > 0) { later(untilFade); return; }
    leavingAt = time;
    current = { ...current, phase: 'leaving' };
    publish(current);
    later(DIALOGUE_TIMING.fadeOut);
  };
  const request = (state: MovementState) => {
    if (requested === state) return;
    requested = state;
    pending = undefined;
    if (now() - (lastShown.get(state) ?? -Infinity) >= DIALOGUE_TIMING.repeatCooldown) pending = state;
    advance();
  };
  const unsubscribe = player.subscribeState(() => {
    const previous = observed;
    observed = player.movementState;
    if (!enabled) return;
    // Detachment already describes the immediate return to floating.
    if (previous === 'DETACHING' && observed === 'FLOATING') { requested = observed; return; }
    request(observed);
  });
  return {
    setEnabled(value: boolean) {
      if (enabled === value) return;
      enabled = value;
      if (value) request(player.movementState);
      else {
        cancelTimer();
        pending = undefined;
        if (current) { current = null; publish(null); }
      }
    },
    dispose() {
      enabled = false;
      unsubscribe();
      cancelTimer();
      pending = undefined;
      if (current) { current = null; publish(null); }
    },
  };
}
