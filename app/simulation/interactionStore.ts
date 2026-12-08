import { DataTexture, FloatType, RGBAFormat, Vector2 } from 'three';
import { BIOLUMINESCENCE } from '../data/bioluminescence';
import type { InteractionSource, RepulsionSettings } from '../types/interaction';

export const DEFAULT_REPULSION_SETTINGS: Readonly<RepulsionSettings> = {
  activationSpeed: 6,
  recoverySpeed: 3,
  maxDisplacement: 3,
};

type Slot = {
  source: InteractionSource;
  index: number;
  retiring: boolean;
};

// Well beyond this scene's scale, but bounded to keep shader squares/sums in float range.
const MAX_WORLD_VALUE = 1_000_000;

function positive(value: number, name: string, allowZero = false) {
  if (!Number.isFinite(value) || value > MAX_WORLD_VALUE || (allowZero ? value < 0 : value <= 0)) {
    throw new RangeError(`${name} must be finite, ${allowZero ? 'nonnegative' : 'positive'}, and at most ${MAX_WORLD_VALUE}`);
  }
}

// source state stays outside React; only the texture uniforms change each frame
export function createInteractionStore() {
  const slots = new Map<string, Slot>();
  const freeIndices = new Set<number>();
  let nextIndex = 0;
  let capacity = 8;
  // The last channel stores falloff; a negative sign confines glow to the force radius.
  let data = new Float32Array(capacity * 8);
  const texture = new DataTexture(data, capacity * 2, 1, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  const settings = { ...DEFAULT_REPULSION_SETTINGS };
  const uniforms = {
    uInteractionCount: { value: 0 },
    uInteractionTexture: { value: texture },
    uInteractionTextureSize: { value: new Vector2(capacity * 2, 1) },
    uMaxDisplacement: { value: settings.maxDisplacement },
  };

  return {
    uniforms,
    // body response reads the same sources as the particle shaders
    forEachActiveSource(visitor: (source: Readonly<Omit<InteractionSource, 'position'>> & { readonly position: readonly [number, number, number] }) => void) {
      for (const { source, retiring } of slots.values()) {
        if (source.active && !retiring && source.strength > 0) visitor(source);
      }
    },
    upsert(source: InteractionSource) {
      if (!source.id || source.position.length !== 3 || !source.position.every((value) => Number.isFinite(value) && Math.abs(value) <= MAX_WORLD_VALUE)) {
        throw new RangeError('Interaction sources need an id and a finite world-space position');
      }
      positive(source.radius, 'radius');
      positive(source.strength, 'strength', true);
      if (source.responseSpeed !== undefined) positive(source.responseSpeed, 'responseSpeed');
      if (source.falloff !== undefined) positive(source.falloff, 'falloff');
      let slot = slots.get(source.id);
      if (!slot) {
        const free = freeIndices.values().next().value;
        const index = free ?? nextIndex++;
        if (free !== undefined) freeIndices.delete(free);
        if (index >= capacity) {
          capacity *= 2;
          const width = Math.min(capacity * 2, 1024);
          const height = Math.ceil((capacity * 2) / width);
          const expanded = new Float32Array(width * height * 4);
          expanded.set(data);
          data = expanded;
          const replacement = new DataTexture(data, width, height, RGBAFormat, FloatType);
          replacement.needsUpdate = true;
          uniforms.uInteractionTexture.value.dispose();
          uniforms.uInteractionTexture.value = replacement;
          uniforms.uInteractionTextureSize.value.set(width, height);
        }
        slot = { source, index, retiring: false };
        data.set([...source.position, source.radius, 0, 0, 0, 0], index * 8);
        slots.set(source.id, slot);
      }
      if (slot.retiring) data[slot.index * 8 + 6] = 0;
      // copy inputs so callers cannot move a source behind the registry
      slot.source = { ...source, position: [...source.position] };
      slot.retiring = false;
    },
    // keep the release position until the remaining force fades
    remove(id: string, immediate = false) {
      const slot = slots.get(id);
      if (!slot) return;
      if (!immediate) { slot.retiring = true; return; }
      // Lost XR tracking must not leave a force at the last known pose.
      data.fill(0, slot.index * 8, slot.index * 8 + 8);
      slots.delete(id);
      freeIndices.add(slot.index);
      while (nextIndex > 0 && freeIndices.delete(nextIndex - 1)) nextIndex--;
      uniforms.uInteractionTexture.value.needsUpdate = true;
    },
    clear() {
      slots.forEach((slot) => {
        slot.retiring = true;
      });
    },
    configure(update: Partial<RepulsionSettings>) {
      for (const [key, value] of Object.entries(update)) positive(value, key);
      Object.assign(settings, update);
      uniforms.uMaxDisplacement.value = settings.maxDisplacement;
    },
    // once per frame, not per field or XR eye
    step(delta: number) {
      if (!Number.isFinite(delta) || delta <= 0) return;
      const rise = -Math.expm1(-settings.activationSpeed * delta);
      const recover = -Math.expm1(-settings.recoverySpeed * delta);
      const glowRise = -Math.expm1(-BIOLUMINESCENCE.glowActivationSpeed * delta);
      const glowRecover = -Math.expm1(-3 * delta / BIOLUMINESCENCE.glowRecoveryDuration);
      let count = 0;
      for (const [id, slot] of slots) {
        const { source, index, retiring } = slot;
        const sourceRise = source.responseSpeed === undefined ? rise : -Math.expm1(-source.responseSpeed * delta);
        const target = source.active && !retiring ? source.strength : 0;
        const offset = index * 8;
        const current = data[offset + 4];
        const blend = target > current || (source.localized && !retiring) ? sourceRise : recover;
        const strength = current + (target - current) * blend;
        data[offset + 4] = strength;
        // Light recovers separately from displacement.
        const glowTarget = Math.min(3, target);
        const glow = data[offset + 5];
        data[offset + 5] = glow + (glowTarget - glow) * (glowTarget > glow ? glowRise : glowRecover);
        data[offset + 6] = Math.min(10, data[offset + 6] + delta);
        data[offset + 7] = (source.localized ? -1 : 1) * (source.falloff ?? 1);

        // fade at the release point instead of following later pointer movement
        if (source.active && !retiring) {
          for (let axis = 0; axis < 3; axis++) {
            if (source.localized) data[offset + axis] = source.position[axis];
            else data[offset + axis] += (source.position[axis] - data[offset + axis]) * sourceRise;
          }
          if (source.localized) data[offset + 3] = source.radius;
          else data[offset + 3] += (source.radius - data[offset + 3]) * sourceRise;
        }
        // Below 0.01 mm, freeing the slot cannot produce a visible discontinuity.
        if (target === 0 && strength < 0.00001) {
          data[offset + 4] = 0;
          if (retiring && data[offset + 5] < 0.00001) {
            slots.delete(id);
            freeIndices.add(index);
            while (nextIndex > 0 && freeIndices.delete(nextIndex - 1)) nextIndex--;
            continue;
          }
        }
        count = Math.max(count, index + 1);
      }
      if (count > 0 || uniforms.uInteractionCount.value > 0) uniforms.uInteractionTexture.value.needsUpdate = true;
      uniforms.uInteractionCount.value = count;
    },
  };
}

export const interactionStore = createInteractionStore();
