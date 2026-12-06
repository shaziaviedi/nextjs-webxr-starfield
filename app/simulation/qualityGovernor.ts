import type { FieldQuality } from '../data/fieldQuality';

// wait for sustained slowdown, not one shader-compilation spike
export function createQualityGovernor() {
  let slow = 0;
  let fast = 0;
  let cooldown = 0;
  return {
    reset() {
      slow = fast = cooldown = 0;
    },
    sample(quality: FieldQuality, meanMs: number, p95Ms: number, targetMs?: number, recovery: FieldQuality = 'balanced'): FieldQuality {
      if (!Number.isFinite(meanMs) || !Number.isFinite(p95Ms)) return quality;
      cooldown = Math.max(0, cooldown - 1);
      const native = targetMs !== undefined && Number.isFinite(targetMs) && targetMs > 0;
      slow = meanMs > (native ? targetMs * 1.1 : 24) && p95Ms > (native ? targetMs * 1.2 : 28) ? slow + 1 : 0;
      fast = meanMs < (native ? targetMs * 1.03 : 18) && p95Ms < (native ? targetMs * 1.1 : 21) ? fast + 1 : 0;
      if (!cooldown && quality !== 'low' && slow >= 3) {
        slow = fast = 0;
        cooldown = 5;
        return 'low';
      }
      if (!cooldown && quality === 'low' && fast >= 5) {
        slow = fast = 0;
        cooldown = 5;
        return recovery;
      }
      return quality;
    },
  };
}
