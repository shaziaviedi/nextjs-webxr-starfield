import { useFrame } from '@react-three/fiber';
import { useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { movementFeedbackUniforms } from '../../../simulation/feedback/movementFeedback';
import { createBioluminescenceUniforms } from './bioluminescence';
import { useFieldQuality } from '../quality/FieldQualityProvider';
import { interactionStore } from '../../../simulation/interactionStore';
import { particleProjectionScale, particleVisibility } from '../../../simulation/particleVisibility';
import { BIOLUMINESCENCE } from '../../../data/bioluminescence';
import { particleDetailDefines } from '../../../data/particleDetail';
import { QUEST_PARTICLES } from '../../../data/questParticles';

const drawingBufferSize = new THREE.Vector2();

export function useFieldParticleUniforms(opacity: number, extraUniforms: Record<string, THREE.IUniform>) {
  const { quality, glow } = useFieldQuality();

  const defines = useMemo(() => particleDetailDefines(quality), [quality]);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uScale: { value: 400 },
      uOpacity: { value: opacity },
      uFadeStart: { value: 16 },
      uFadeEnd: { value: 50 },
      uMaxPointSize: { value: quality === 'low' ? 24 : 40 },
      uParticleSizeMultiplier: { value: 1 },
      uMinimumPointSize: { value: 1 },
      uMinimumVisibility: { value: 0 },
      ...interactionStore.uniforms,
      ...movementFeedbackUniforms,
      ...createBioluminescenceUniforms(quality, glow),
      ...extraUniforms,
    }),
    [opacity, extraUniforms, quality, glow],
  );

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;

  });
  const onBeforeRender = useCallback((renderer: THREE.WebGLRenderer, _: THREE.Scene, camera: THREE.Camera, _geometry: THREE.BufferGeometry, material: THREE.Material) => {
    // XR sub-cameras carry the actual per-eye viewport, independent of the desktop canvas.
    const height = camera.viewport?.w ?? renderer.getDrawingBufferSize(drawingBufferSize).y;
    const immersive = renderer.xr.isPresenting;
    const visibility = particleVisibility(immersive, quality);
    uniforms.uScale.value = particleProjectionScale(height, camera.projectionMatrix.elements[5], immersive);
    uniforms.uParticleSizeMultiplier.value = visibility.sizeMultiplier;
    uniforms.uMinimumPointSize.value = visibility.minimumPointSize;
    uniforms.uMinimumVisibility.value = visibility.minimumVisibleBrightness;
    uniforms.uMaxPointSize.value = visibility.maximumPointSize;
    uniforms.uInteractionBrightness.value = BIOLUMINESCENCE.interactionBrightnessMultiplier * (immersive ? QUEST_PARTICLES.reactiveGlowIntensity : 1);
    // Each XR eye may have a different projection even when the material is reused.
    if (material instanceof THREE.ShaderMaterial) material.uniformsNeedUpdate = true;
  }, [uniforms, quality]);
  return { uniforms, defines, onBeforeRender };
}
