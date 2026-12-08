import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, Color, InstancedMesh, Object3D, ShaderMaterial, Vector2 } from 'three';
import type { BufferGeometry, Camera, Material, Scene, WebGLRenderer } from 'three';
import { DISTANT_BODIES, DISTANT_BODY_LOOK, DISTANT_STARS } from '../../data/distantEnvironment';
import type { DistantBody } from '../../data/distantEnvironment';
import { createDistantStars } from '../../utils/distantStars';
import { useFieldQuality } from '../field/quality/FieldQualityProvider';
import { distantBodyFragmentShader, distantBodyVertexShader, distantStarFragmentShader, distantStarVertexShader } from './distantShaders';

function DistantStars() {
  const { quality } = useFieldQuality();
  const stars = useMemo(createDistantStars, []);
  const bufferSize = useMemo(() => new Vector2(), []);
  const uniforms = useMemo(() => ({
    uPixelScale: { value: 600 },
    uMaxPointSize: { value: DISTANT_STARS.maximumPointSize },
    uNearFade: { value: new Vector2(...DISTANT_STARS.nearFade) },
    uFarFade: { value: new Vector2(...DISTANT_STARS.farFade) },
  }), []);
  const beforeRender = useCallback((renderer: WebGLRenderer, _: Scene, camera: Camera, _geometry: BufferGeometry, material: Material) => {
    const height = camera.viewport?.w ?? renderer.getDrawingBufferSize(bufferSize).y;
    uniforms.uPixelScale.value = height * 0.5 * Math.abs(camera.projectionMatrix.elements[5]);
    if (material instanceof ShaderMaterial) material.uniformsNeedUpdate = true;
  }, [bufferSize, uniforms]);
  return <points frustumCulled={false} renderOrder={-900} onBeforeRender={beforeRender} raycast={() => {}}>
    <bufferGeometry drawRange={{ start: 0, count: DISTANT_STARS.counts[quality] }}>
      <bufferAttribute attach="attributes-position" args={[stars.positions, 3]} />
      <bufferAttribute attach="attributes-aColor" args={[stars.colors, 3]} />
      <bufferAttribute attach="attributes-aSize" args={[stars.sizes, 1]} />
      <bufferAttribute attach="attributes-aBrightness" args={[stars.brightness, 1]} />
    </bufferGeometry>
    <shaderMaterial uniforms={uniforms} vertexShader={distantStarVertexShader} fragmentShader={distantStarFragmentShader}
      transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} fog={false} />
  </points>;
}

function DistantBodies({ kind }: { kind: DistantBody['kind'] }) {
  const bodies = useMemo(() => DISTANT_BODIES.filter((body) => body.kind === kind), [kind]);
  const mesh = useRef<InstancedMesh>(null);
  const look = DISTANT_BODY_LOOK[kind];
  const uniforms = useMemo(() => ({
    uNearFade: { value: new Vector2(...DISTANT_BODY_LOOK.nearFade) },
    uFarFade: { value: new Vector2(...DISTANT_STARS.farFade) },
    uOpacity: { value: look.opacity },
    uBrightness: { value: look.brightness },
  }), [look]);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const pose = new Object3D();
    bodies.forEach((body, index) => {
      pose.position.set(...body.position);
      pose.rotation.set(...body.rotation);
      pose.scale.setScalar(body.radius);
      pose.updateMatrix();
      mesh.current!.setMatrixAt(index, pose.matrix);
      mesh.current!.setColorAt(index, new Color(body.color));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [bodies]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, bodies.length]} frustumCulled={false} renderOrder={-800} raycast={() => {}}>
    {kind === 'glow' ? <sphereGeometry args={[1, 16, 12]} /> : <icosahedronGeometry args={[1, kind === 'wire' ? 1 : 0]} />}
    <shaderMaterial uniforms={uniforms} vertexShader={distantBodyVertexShader} fragmentShader={distantBodyFragmentShader}
      transparent depthWrite={false} wireframe={kind === 'wire'} toneMapped={false} fog={false} />
  </instancedMesh>;
}

export function DistantEnvironment() {
  return <group>
    <DistantStars />
    <DistantBodies kind="solid" />
    <DistantBodies kind="wire" />
    <DistantBodies kind="glow" />
  </group>;
}
