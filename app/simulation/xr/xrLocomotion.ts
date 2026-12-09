import { Object3D, Quaternion, Vector2, Vector3 } from 'three';
import type { XRControllerState } from '@react-three/xr';
import { XR_LOCOMOTION } from '../../data/xrLocomotion';
import type { BodyCollider } from '../bodies/bodyColliders';
import { clearLocomotionInput, writeLocomotionInput } from '../player/locomotionInput';
import type { MovementState, Player } from '../player/Player';

type Settings = typeof XR_LOCOMOTION;
export type ControllerSample = Pick<XRControllerState, 'inputSource' | 'gamepad' | 'layout'>;
const UP = new Vector3(0, 1, 0);

export function readXRController(controller: ControllerSample | undefined) {
  if (!controller || controller.inputSource.gamepad?.mapping !== 'xr-standard' || controller.layout.gamepadMapping !== 'xr-standard') return { x: 0, y: 0, a: false, b: false };
  const stick = controller.gamepad['xr-standard-thumbstick'];
  const finite = (value?: number) => Number.isFinite(value) ? Math.max(-1, Math.min(1, value!)) : 0;
  const pressed = (id: 'a-button' | 'b-button') => {
    if (controller.inputSource.handedness !== 'right') return false;
    const index = controller.layout.components[id]?.gamepadIndices.button;
    const button = index == null ? undefined : controller.inputSource.gamepad?.buttons?.[index];
    return button ? button.pressed : controller.gamepad[id]?.state === 'pressed';
  };
  return { x: finite(stick?.xAxis), y: finite(stick?.yAxis), a: pressed('a-button'), b: pressed('b-button') };
}

export function createXRLocomotion(
  player: Player, settings: Settings = XR_LOCOMOTION, allowEmulatedPosition = false,
  bodies: readonly BodyCollider[] = [], diagnostics = false,
) {
  const previousHead = new Vector3();
  const head = new Vector3();
  const headRotation = new Quaternion();
  const yawRotation = new Quaternion();
  const frameRotation = new Quaternion();
  const rootRotation = new Quaternion();
  const targetFrame = new Quaternion();
  const transitionStart = new Quaternion();
  const freeTarget = new Quaternion();
  const correction = new Quaternion();
  const parentRotation = new Quaternion();
  const surfaceUp = new Vector3();
  const rigUp = new Vector3();
  const localForward = new Vector3(0, 0, -1);
  const forward = new Vector3();
  const right = new Vector3();
  const direction = new Vector3();
  const localMotion = new Vector3();
  const stick = new Vector2();
  const stickTarget = new Vector2();
  const byId = new Map(bodies.map((body) => [body.id, body]));
  const debug = diagnostics ? { surfaceUp: new Vector3(), rigUp: new Vector3(), targetOrientation: new Quaternion(),
    originQuaternion: new Quaternion(), headsetQuaternion: new Quaternion(), eyePosition: new Vector3(),
    eyeSurfaceHeight: NaN, a: false, b: false, tracked: false } : undefined;
  let initialized = false;
  let frameInitialized = false;
  let previousMovement: MovementState | undefined;
  let transitionTime = 0;
  let frameDelta = 0;
  let yaw = 0;
  let cooldown = 0;
  let turnArmed = false;
  let aHeld = true;
  let suppressAscent = true;
  let leftSource: XRInputSource | undefined;
  let rightSource: XRInputSource | undefined;
  let leftArmed = false;
  let rightArmed = false;

  const planetary = (state: MovementState | undefined) => state === 'PLANET_CAPTURE' || state === 'WALKING_PLANET';
  const easing = (progress: number) => {
    const t = Math.max(0, Math.min(1, progress));
    return settings.rotationEasing === 'smoothstep' ? t * t * (3 - 2 * t) : t;
  };
  const activeBody = () => byId.get(player.support?.kind === 'body' ? player.support.id : player.debug.activePlanet ?? '');
  const readSurfaceUp = () => {
    const body = activeBody();
    if (body) surfaceUp.copy(player.position).sub(body.position);
    else surfaceUp.copy(player.support?.normal ?? player.localUp);
    if (surfaceUp.lengthSq() < 1e-12) surfaceUp.copy(player.localUp);
    surfaceUp.normalize();
  };
  const setRootRotation = () => {
    yawRotation.setFromAxisAngle(UP, yaw);
    rootRotation.copy(frameRotation).multiply(yawRotation).normalize();
  };
  const suspend = () => {
    clearLocomotionInput(player.input);
    player.input.suspended = true;
    player.velocity.set(0, 0, 0);
    stick.set(0, 0);
    initialized = false;
    leftArmed = rightArmed = turnArmed = false;
    aHeld = suppressAscent = true;
    if (debug) { debug.tracked = false; debug.a = debug.b = false; }
  };

  return {
    diagnostics: debug,
    suspend,
    reset() {
      suspend(); yaw = 0; cooldown = 0; leftSource = rightSource = undefined;
      frameInitialized = false; previousMovement = undefined; transitionTime = 0; localForward.set(0, 0, -1);
    },
    beforeStep(pose: XRPose | null | undefined, left: ControllerSample | undefined, rightController: ControllerSample | undefined, delta: number, enabled: boolean) {
      if (!pose || (pose.emulatedPosition && !allowEmulatedPosition) || !enabled || !Number.isFinite(delta) || delta <= 0) { suspend(); return false; }
      const { position: p, orientation: q } = pose.transform;
      if (![p.x, p.y, p.z, q.x, q.y, q.z, q.w].every(Number.isFinite) || q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w < 1e-8) { suspend(); return false; }
      head.set(p.x, p.y, p.z);
      headRotation.set(q.x, q.y, q.z, q.w).normalize();
      frameDelta = Math.min(delta, 0.1);
      if (!frameInitialized) { frameRotation.copy(player.orientation); frameInitialized = true; }
      if (!initialized || delta > settings.maximumFrameGap) {
        previousHead.copy(head);
        initialized = true;
        stick.set(0, 0);
        aHeld = suppressAscent = true;
        leftArmed = rightArmed = turnArmed = false;
      }
      player.input.suspended = false;
      const l = readXRController(left), r = readXRController(rightController);
      if (debug) { debug.tracked = true; debug.a = r.a; debug.b = r.b; }
      if (leftSource !== left?.inputSource) { leftSource = left?.inputSource; leftArmed = false; stick.set(0, 0); }
      if (rightSource !== rightController?.inputSource) { rightSource = rightController?.inputSource; rightArmed = false; turnArmed = false; aHeld = suppressAscent = true; }
      if (Math.hypot(l.x, l.y) <= settings.deadZone) leftArmed = true;
      if (Math.abs(r.x) <= settings.snapRelease && !r.a && !r.b) rightArmed = true;
      cooldown = Math.max(0, cooldown - Math.min(delta, settings.maximumFrameGap));
      if (Math.abs(r.x) <= settings.snapRelease) turnArmed = true;
      if (rightArmed && turnArmed && cooldown === 0 && Math.abs(r.x) >= settings.snapThreshold) {
        yaw -= Math.sign(r.x) * settings.snapAngle;
        turnArmed = false;
        cooldown = settings.snapCooldown;
      }
      setRootRotation();
      const magnitude = Math.min(1, Math.hypot(l.x, l.y));
      const gain = leftArmed && magnitude > settings.deadZone ? (magnitude - settings.deadZone) / (1 - settings.deadZone) / Math.max(magnitude, 0.001) : 0;
      stick.lerp(stickTarget.set(l.x * gain, -l.y * gain), -Math.expm1(-settings.movementSmoothing * frameDelta));
      if (!left) stick.set(0, 0);
      forward.set(0, 0, -1).applyQuaternion(headRotation).setY(0);
      if (forward.lengthSq() > 1e-4) localForward.copy(forward).normalize();
      const frameUp = player.grounded || player.movementState === 'PLANET_CAPTURE' ? player.localUp : UP;
      forward.copy(localForward).applyQuaternion(rootRotation).projectOnPlane(frameUp);
      if (forward.lengthSq() < 1e-8) forward.set(0, 0, -1).applyQuaternion(player.orientation).projectOnPlane(frameUp);
      forward.normalize();
      right.crossVectors(forward, frameUp).normalize();
      direction.copy(forward).multiplyScalar(stick.y).addScaledVector(right, stick.x);
      const pressedA = rightArmed && r.a && !aHeld;
      if (!r.a) suppressAscent = false;
      const detach = pressedA && player.movementState === 'WALKING_PLANET';
      if (detach) suppressAscent = true;
      const floating = player.movementState === 'FLOATING';
      const speed = player.movementState === 'WALKING_PLANET' ? settings.surfaceSpeed : player.grounded ? settings.walkingSpeed : settings.floatingSpeed;
      writeLocomotionInput(player.input, direction, UP, floating && rightArmed && r.a && !suppressAscent,
        floating && rightArmed && r.b, detach, speed, settings.verticalSpeed, true);
      aHeld = r.a;
      localMotion.copy(head).sub(previousHead).setY(0);
      if (localMotion.length() > settings.maximumPhysicalStep) localMotion.set(0, 0, 0);
      player.input.physicalDisplacement.copy(localMotion).applyQuaternion(rootRotation);
      if (player.grounded || player.movementState === 'PLANET_CAPTURE') player.input.physicalDisplacement.projectOnPlane(player.localUp);
      previousHead.copy(head);
      return true;
    },
    afterStep(origin: Object3D) {
      if (!initialized) return;
      const movement = player.movementState;
      readSurfaceUp();
      if (planetary(movement)) {
        targetFrame.copy(player.orientation);
        if (movement === 'WALKING_PLANET') {
          rigUp.copy(UP).applyQuaternion(targetFrame);
          correction.setFromUnitVectors(rigUp, surfaceUp);
          targetFrame.premultiply(correction).normalize();
        }
        if (!planetary(previousMovement)) { transitionStart.copy(frameRotation); transitionTime = 0; }
        transitionTime += frameDelta;
        if (movement === 'WALKING_PLANET') frameRotation.copy(targetFrame);
        else {
          // Finish the rig's capture easing before the physical landing completes.
          const remaining = Math.acos(Math.max(-1, Math.min(1, player.localUp.dot(surfaceUp))));
          const landingProgress = (Math.acos(0.99) - remaining) / (Math.acos(0.99) - Math.acos(0.9995));
          const blend = Math.max(easing(transitionTime / settings.captureRotationDuration), easing(landingProgress));
          frameRotation.slerpQuaternions(transitionStart, targetFrame, blend).normalize();
        }
      } else {
        if (planetary(previousMovement) || previousMovement === undefined) {
          transitionStart.copy(frameRotation);
          rigUp.copy(UP).applyQuaternion(frameRotation);
          correction.setFromUnitVectors(rigUp, UP);
          freeTarget.copy(frameRotation).premultiply(correction).normalize();
          transitionTime = 0;
        }
        transitionTime += frameDelta;
        frameRotation.slerpQuaternions(transitionStart, freeTarget, easing(transitionTime / settings.releaseRotationDuration)).normalize();
        targetFrame.copy(freeTarget);
      }
      previousMovement = movement;
      setRootRotation();
      rigUp.copy(UP).applyQuaternion(frameRotation);
      origin.quaternion.copy(rootRotation);
      origin.position.copy(player.position).addScaledVector(rigUp, Math.max(0.25, head.y))
        .sub(localMotion.copy(head).applyQuaternion(rootRotation));
      if (origin.parent) {
        origin.parent.updateWorldMatrix(true, false);
        origin.parent.worldToLocal(origin.position);
        origin.parent.getWorldQuaternion(parentRotation).invert();
        origin.quaternion.premultiply(parentRotation);
      }
      origin.updateWorldMatrix(true, true);
      if (debug) {
        debug.surfaceUp.copy(surfaceUp); debug.rigUp.copy(rigUp);
        debug.targetOrientation.copy(targetFrame).multiply(yawRotation);
        origin.getWorldQuaternion(debug.originQuaternion);
        debug.headsetQuaternion.copy(debug.originQuaternion).multiply(headRotation).normalize();
        debug.eyePosition.copy(head).applyMatrix4(origin.matrixWorld);
        const body = activeBody();
        debug.eyeSurfaceHeight = body ? debug.eyePosition.distanceTo(body.position) - body.radius : NaN;
      }
    },
    get yaw() { return yaw; },
  };
}
