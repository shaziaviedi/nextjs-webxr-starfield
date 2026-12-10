import { useFrame, useThree } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { AdditiveBlending, Color, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { PLAYER_AVATAR } from '../../data/playerAvatar';
import { avatarTime } from '../../simulation/player/avatar';
import type { Player } from '../../simulation/player/Player';
import { usePlayers } from './PlayerProvider';

function createResources() {
  const geometry = new IcosahedronGeometry(1, 2);
  const shell = new SphereGeometry(1, 20, 12);
  const body = new MeshBasicMaterial({ color: new Color(PLAYER_AVATAR.bodyColor).multiplyScalar(1.15), toneMapped: false });
  const hand = new MeshBasicMaterial({ color: PLAYER_AVATAR.handColor, toneMapped: false });
  const glow = new ShaderMaterial({
    uniforms: { uColor: { value: new Color(PLAYER_AVATAR.glowColor) }, uOpacity: { value: PLAYER_AVATAR.glowOpacity } },
    vertexShader: `varying float vRim;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING
          view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          mat3 basis = mat3(instanceMatrix);
          vec3 sizeSquared = max(vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2])), vec3(0.000001));
          vec3 normalView = normalize(normalMatrix * basis * (normal / sizeSquared));
        #else
          vec3 normalView = normalize(normalMatrix * normal);
        #endif
        float facing = abs(dot(normalView, normalize(-view.xyz)));
        vRim = 1.0 - facing;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying float vRim;
      void main() {
        float edge = 1.0 - smoothstep(0.78, 1.0, vRim);
        gl_FragColor = vec4(uColor, (0.25 + vRim * vRim) * edge * uOpacity);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
  });
  return { geometry, shell, body, hand, glow };
}
const Resources = createContext<ReturnType<typeof createResources> | null>(null);
const ignoreRaycast = () => {};
function hideInstance(hands: InstancedMesh | null, halos: InstancedMesh | null, index: number, matrix: Matrix4) {
  matrix.makeScale(0, 0, 0);
  hands?.setMatrixAt(index, matrix); halos?.setMatrixAt(index, matrix);
}

export function PlayerAvatarResources({ children }: { children: ReactNode }) {
  const resources = useMemo(createResources, []);
  useEffect(() => () => { Object.values(resources).forEach((resource) => resource.dispose()); }, [resources]);
  return <Resources.Provider value={resources}>{children}</Resources.Provider>;
}

export function PlayerAvatar({ player }: { player: Player }) {
  const resources = useContext(Resources)!;
  const { localPlayer } = usePlayers();
  const session = useXR((state) => state.session);
  const { gl, camera } = useThree();
  const body = useRef<Group>(null);
  const hands = useRef<InstancedMesh>(null), halos = useRef<InstancedMesh>(null);
  const scratch = useMemo(() => ({ matrix: new Matrix4(), position: new Vector3(), scale: new Vector3(), rotation: new Quaternion(), eye: new Vector3() }), []);
  useEffect(() => {
    const core = hands.current, glow = halos.current;
    return () => { player.avatar.contact.active = false; core?.dispose(); glow?.dispose(); };
  }, [player]);
  useFrame((_, delta) => {
    const local = player === localPlayer;
    player.avatar.step(player, delta, avatarTime(), local, Boolean(session));
    const pose = player.avatar.display;
    if (body.current) {
      body.current.visible = pose.body.visible;
      body.current.position.copy(pose.body.position);
      body.current.quaternion.copy(pose.body.orientation);
      body.current.scale.setScalar(player.avatar.contact.radius);
    }
    if (!(pose.left.visible || pose.right.visible)) {
      if (hands.current) hands.current.visible = false;
      if (halos.current) halos.current.visible = false;
      return;
    }
    (session ? gl.xr.getCamera() : camera).getWorldPosition(scratch.eye);
    for (let side = 0; side < 2; side++) {
      const hand = side === 0 ? pose.left : pose.right;
      const visible = hand.visible && (!local || hand.position.distanceToSquared(scratch.eye) > PLAYER_AVATAR.nearEyeDistance ** 2);
      for (let part = 0; part < 6; part++) {
        const index = side * 6 + part;
        if (!visible || (part > 0 && hand.kind === 'hand' && !hand.tips[part - 1].tracked)) { hideInstance(hands.current, halos.current, index, scratch.matrix); continue; }
        scratch.rotation.copy(hand.orientation);
        scratch.position.copy(hand.position);
        if (part === 0) scratch.scale.fromArray(PLAYER_AVATAR.palmSize);
        else if (hand.kind === 'hand') {
          scratch.position.copy(hand.tips[part - 1].position);
          scratch.scale.setScalar(PLAYER_AVATAR.fingertipRadius);
        } else {
          const finger = part - 1, mirror = side === 0 ? -1 : 1;
          scratch.position.set((finger - 2) * 0.012 * mirror, 0, -0.045 - (2 - Math.abs(finger - 2)) * 0.008)
            .applyQuaternion(hand.orientation).add(hand.position);
          scratch.scale.set(0.007, 0.009, 0.021);
        }
        if (local && scratch.position.distanceToSquared(scratch.eye) < PLAYER_AVATAR.nearEyeDistance ** 2) { hideInstance(hands.current, halos.current, index, scratch.matrix); continue; }
        scratch.matrix.compose(scratch.position, scratch.rotation, scratch.scale);
        hands.current?.setMatrixAt(index, scratch.matrix);
        scratch.scale.multiplyScalar(PLAYER_AVATAR.glowScale);
        scratch.matrix.compose(scratch.position, scratch.rotation, scratch.scale);
        halos.current?.setMatrixAt(index, scratch.matrix);
      }
    }
    if (hands.current && halos.current) {
      hands.current.visible = halos.current.visible = pose.left.visible || pose.right.visible;
      hands.current.instanceMatrix.needsUpdate = halos.current.instanceMatrix.needsUpdate = true;
    }
  }, -0.3);
  return <>
    <group ref={body} visible={false} dispose={null}>
      <mesh geometry={resources.geometry} material={resources.body} raycast={ignoreRaycast} />
      <mesh geometry={resources.shell} material={resources.glow} scale={PLAYER_AVATAR.glowScale} raycast={ignoreRaycast} />
    </group>
    <instancedMesh ref={hands} args={[resources.geometry, resources.hand, 12]} frustumCulled={false} visible={false} dispose={null} raycast={ignoreRaycast} />
    <instancedMesh ref={halos} args={[resources.geometry, resources.glow, 12]} frustumCulled={false} visible={false} dispose={null} raycast={ignoreRaycast} />
  </>;
}
