// big loop of flowing particles. each one just stores where it starts on the loop
// + its offset from the centre line, the shader does the moving

import { useFrame } from '@react-three/fiber';
import { STREAM_MOTION, createStreamClock } from '../../../data/streamMotion';
import { useFieldQuality } from '../quality/FieldQualityProvider';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { FieldStreamProps } from '../../../types/field';
import { createStreamParticles } from '../../../utils/fieldParticles';
import { particleFragmentShader, streamVertexShader } from './shaders';
import { ParticleTrails } from './ParticleTrails';
import { useFieldParticleUniforms } from './useFieldParticleUniforms';

export function FieldStream({ config, visibleCount = config.count }: FieldStreamProps) {
  const { center, radii, tilt, period, waveAmplitude, waveFrequency, clumping, opacity } = config;
  const { motion } = useFieldQuality();
  const clock = useMemo(createStreamClock, []);
  const particles = useMemo(() => createStreamParticles(config), [config]);

  const extraUniforms = useMemo(() => {
    const rotation = new THREE.Matrix3().setFromMatrix4(
      new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...tilt)),
    );
    return {
      uCenter: { value: new THREE.Vector3(...center) },
      uRadii: { value: new THREE.Vector2(...radii) },
      uRotation: { value: rotation },
      uSpeed: { value: STREAM_MOTION.pace[config.pace ?? 'slow'] / period },
      uMotionRate: { value: 1 },
      uMotionOffset: { value: 0 },
      uStreamStreaks: { value: 0 },
      uSurge: { value: config.pace === 'surge' ? 1 : 0 },
      uSurgePhase: { value: config.seed * 0.137 },
      uSurgeVisibility: { value: 1 },
      uWaveAmp: { value: waveAmplitude },
      uWaveFreq: { value: Math.round(waveFrequency) },
      uClumping: { value: clumping },
    };
  }, [config.pace, config.seed, center, radii, tilt, period, waveAmplitude, waveFrequency, clumping]);

  const { uniforms, defines, onBeforeRender } = useFieldParticleUniforms(opacity, extraUniforms);

  useFrame(({ clock: sceneClock }) => {
    const preset = STREAM_MOTION.presets[motion];
    const phase = clock.sample(sceneClock.elapsedTime, preset.speed);
    extraUniforms.uMotionRate.value = phase.rate;
    extraUniforms.uMotionOffset.value = phase.offset;
    extraUniforms.uStreamStreaks.value = preset.streaks * (config.pace === 'slow' || !config.pace ? 0 : config.pace === 'medium' ? 0.25 : 1);
    extraUniforms.uSurgeVisibility.value = preset.surge;
  });

  return (
    <>
      <points frustumCulled={false} onBeforeRender={onBeforeRender}>
        <bufferGeometry drawRange={{ start: 0, count: visibleCount }}>
          <bufferAttribute attach="attributes-position" args={[particles.positions, 3]} />
          <bufferAttribute attach="attributes-aProgress" args={[particles.progress, 1]} />
          <bufferAttribute attach="attributes-aOffset" args={[particles.offsets, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[particles.sizes, 1]} />
          <bufferAttribute attach="attributes-aSeed" args={[particles.seeds, 1]} />
          <bufferAttribute attach="attributes-aColor" args={[particles.colors, 3]} />
        </bufferGeometry>
        <shaderMaterial
          defines={defines}
          vertexShader={streamVertexShader}
          fragmentShader={particleFragmentShader}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <ParticleTrails particles={particles} uniforms={uniforms} visibleCount={visibleCount} kind="stream" strideMultiplier={config.trailStrideMultiplier} />
    </>
  );
}
