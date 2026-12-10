import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, DoubleSide, Mesh } from 'three';
import type { IUniform } from 'three';
import { particleDetailDefines } from '../../../data/particleDetail';
import { PARTICLE_TRAILS } from '../../../data/particleTrails';
import { particleTrailHistory } from '../../../simulation/particleTrailHistory';
import { createParticleTrailGeometry } from '../../../utils/particleTrailGeometry';
import type { TrailParticleData } from '../../../utils/particleTrailGeometry';
import { useFieldQuality } from '../quality/FieldQualityProvider';
import { dustTrailVertexShader, streamTrailVertexShader, trailFragmentShader } from './trailShaders';

export function ParticleTrails({ particles, uniforms, visibleCount, kind, strideMultiplier = 1 }: {
  particles: TrailParticleData;
  uniforms: Record<string, IUniform>;
  visibleCount: number;
  kind: 'dust' | 'stream';
  strideMultiplier?: number;
}) {
  const { quality } = useFieldQuality();
  const { stride: baseStride, samples } = PARTICLE_TRAILS.quality[quality];
  const stride = baseStride * strideMultiplier;
  const defines = useMemo(() => ({ ...particleDetailDefines(quality), ...((quality === 'quest' || quality === 'low') ? { TRAIL_LINEAR: 1 } : {}) }), [quality]);
  const geometry = useMemo(() => createParticleTrailGeometry(particles, stride, samples), [particles, stride, samples]);
  const trailUniforms = useMemo(() => ({ ...uniforms, ...particleTrailHistory.uniforms }), [uniforms]);
  const mesh = useRef<Mesh>(null);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    geometry.instanceCount = Math.min(Math.ceil(visibleCount / stride), Math.ceil(particles.sizes.length / stride));
    if (mesh.current) mesh.current.visible = particleTrailHistory.active;
  });

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} visible={false}>
      <shaderMaterial
        key={quality}
        defines={defines}
        vertexShader={kind === 'dust' ? dustTrailVertexShader : streamTrailVertexShader}
        fragmentShader={trailFragmentShader}
        uniforms={trailUniforms}
        transparent
        depthWrite={false}
        side={DoubleSide}
        forceSinglePass
        blending={AdditiveBlending}
      />
    </mesh>
  );
}
