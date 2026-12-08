import { useMemo } from 'react';
import { BackSide, Color, NoBlending } from 'three';
import { SKYBOX } from '../../data/skybox';
import { skyboxFragmentShader, skyboxVertexShader } from './skyboxShaders';

export function SpaceBackground() {
  const uniforms = useMemo(() => ({
    uBaseColor: { value: new Color(SKYBOX.baseColor) },
    uDeepPurple: { value: new Color(SKYBOX.deepPurpleColor) },
    uSecondary: { value: new Color(SKYBOX.secondaryColor) },
    uPlum: { value: new Color(SKYBOX.plumColor) },
    uIntensity: { value: SKYBOX.gradientIntensity },
    uCoverage: { value: SKYBOX.gradientCoverage },
    uVariation: { value: SKYBOX.spatialVariation },
    uNoiseStrength: { value: SKYBOX.noiseStrength },
  }), []);
  return (
    <mesh frustumCulled={false} renderOrder={-1000} raycast={() => {}}>
      <sphereGeometry args={[1, 16, 8]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={skyboxVertexShader}
        fragmentShader={skyboxFragmentShader}
        side={BackSide}
        depthTest={false}
        depthWrite={false}
        blending={NoBlending}
        toneMapped={false}
        fog={false}
      />
    </mesh>
  );
}
