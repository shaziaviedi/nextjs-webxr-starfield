import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry } from 'three';
import { PARTICLE_TRAILS } from '../data/particleTrails';

export type TrailParticleData = {
  positions: Float32Array;
  sizes: Float32Array;
  seeds: Float32Array;
  colors: Float32Array;
  progress?: Float32Array;
  offsets?: Float32Array;
};

export function createParticleTrailGeometry(particles: TrailParticleData, stride: number, samples: number) {
  if (!Number.isInteger(stride) || stride < 1 || !Number.isInteger(samples) || samples < 2 || samples > PARTICLE_TRAILS.historySamples * 3) {
    throw new RangeError('Invalid particle trail geometry quality');
  }
  const geometry = new InstancedBufferGeometry();
  const count = Math.ceil(particles.sizes.length / stride);
  const vertices = (samples - 1) * 6;
  const ages = new Float32Array(vertices * 2);
  const sides = new Float32Array(vertices);
  const quad = [[0, -1], [0, 1], [1, -1], [1, -1], [0, 1], [1, 1]];
  for (let segment = 0; segment < samples - 1; segment++) {
    const newer = segment * (PARTICLE_TRAILS.historySamples - 1) / (samples - 1);
    const older = (segment + 1) * (PARTICLE_TRAILS.historySamples - 1) / (samples - 1);
    for (let vertex = 0; vertex < 6; vertex++) {
      const index = segment * 6 + vertex;
      const [end, side] = quad[vertex];
      ages[index * 2] = end === 0 ? newer : older;
      ages[index * 2 + 1] = end === 0 ? older : newer;
      sides[index] = side;
    }
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setAttribute('aTrailSample', new BufferAttribute(ages, 2));
  geometry.setAttribute('aTrailSide', new BufferAttribute(sides, 1));
  const copy = (name: string, source: Float32Array, size: number) => {
    const target = new Float32Array(count * size);
    for (let i = 0; i < count; i++) {
      const offset = i * stride * size;
      target.set(source.subarray(offset, offset + size), i * size);
    }
    geometry.setAttribute(name, new InstancedBufferAttribute(target, size));
  };
  copy('aOrigin', particles.positions, 3);
  copy('aSize', particles.sizes, 1);
  copy('aSeed', particles.seeds, 1);
  copy('aColor', particles.colors, 3);
  if (particles.progress) copy('aProgress', particles.progress, 1);
  if (particles.offsets) copy('aOffset', particles.offsets, 3);
  geometry.instanceCount = count;
  return geometry;
}
