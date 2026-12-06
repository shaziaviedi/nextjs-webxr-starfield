import { Euler, Object3D, Quaternion, Vector2, Vector3 } from 'three';
import type { XRControllerState } from '@react-three/xr';
import { XR_LOCOMOTION } from '../../data/xrLocomotion';
import { clearLocomotionInput, writeLocomotionInput } from '../player/locomotionInput';
import type { Player } from '../player/Player';

type Settings = typeof XR_LOCOMOTION;
export type ControllerSample = Pick<XRControllerState, 'inputSource' | 'gamepad' | 'layout'>;
const UP = new Vector3(0, 1, 0);

export function readXRController(controller: ControllerSample | undefined) {
  // Component names are resolved by the installed XR package's input-profile layout.
  if (!controller || controller.inputSource.gamepad?.mapping !== 'xr-standard' || controller.layout.gamepadMapping !== 'xr-standard') return { x: 0, y: 0, a: false, b: false };
  const stick = controller.gamepad['xr-standard-thumbstick'];
  const finite = (value?: number) => Number.isFinite(value) ? Math.max(-1, Math.min(1, value!)) : 0;
  return { x: finite(stick?.xAxis), y: finite(stick?.yAxis), a: controller.gamepad['a-button']?.state === 'pressed', b: controller.gamepad['b-button']?.state === 'pressed' };
}

export function createXRLocomotion(player: Player, settings: Settings = XR_LOCOMOTION, allowEmulatedPosition = false) {
  const previousHead = new Vector3();
  const head = new Vector3();
  const headRotation = new Quaternion();
  const yawRotation = new Quaternion();
  const rootRotation = new Quaternion();
  const forward = new Vector3();
  const right = new Vector3();
  const direction = new Vector3();
  const localMotion = new Vector3();
  const stick = new Vector2();
  const stickTarget = new Vector2();
  const look = new Euler(0, 0, 0, 'YXZ');
  let initialized = false;
  let yaw = 0;
  let cooldown = 0;
  let turnArmed = false;
  let aHeld = true;
  let suppressAscent = true;
  let leftSource: XRInputSource | undefined;
  let rightSource: XRInputSource | undefined;
  let leftArmed = false;
  let rightArmed = false;

  const suspend = () => {
    clearLocomotionInput(player.input);
    player.input.suspended = true;
    player.velocity.set(0, 0, 0);
    stick.set(0, 0);
    initialized = false;
    leftArmed = rightArmed = turnArmed = false;
    aHeld = suppressAscent = true;
  };
  const setRootRotation = () => {
    yawRotation.setFromAxisAngle(UP, yaw);
    rootRotation.copy(yawRotation);
    if (settings.comfortMode === 'surface') rootRotation.premultiply(player.orientation);
  };

  return {
    suspend,
    reset() { suspend(); yaw = 0; cooldown = 0; leftSource = rightSource = undefined; },
    beforeStep(pose: XRPose | null | undefined, left: ControllerSample | undefined, rightController: ControllerSample | undefined, delta: number, enabled: boolean) {
      if (!pose || (pose.emulatedPosition && !allowEmulatedPosition) || !enabled || !Number.isFinite(delta) || delta <= 0) { suspend(); return false; }
      const { position: p, orientation: q } = pose.transform;
      if (![p.x, p.y, p.z, q.x, q.y, q.z, q.w].every(Number.isFinite)) { suspend(); return false; }
      head.set(p.x, p.y, p.z);
      headRotation.set(q.x, q.y, q.z, q.w).normalize();
      if (!initialized || delta > settings.maximumFrameGap) {
        previousHead.copy(head);
        initialized = true;
        stick.set(0, 0);
        aHeld = suppressAscent = true;
        leftArmed = rightArmed = turnArmed = false;
      }
      player.input.suspended = false;
      const l = readXRController(left), r = readXRController(rightController);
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
      stick.lerp(stickTarget.set(l.x * gain, -l.y * gain), -Math.expm1(-settings.movementSmoothing * Math.min(delta, 0.1)));
      if (!left) stick.set(0, 0);
      look.setFromQuaternion(headRotation, 'YXZ');
      const frameUp = player.grounded || player.movementState === 'PLANET_CAPTURE' ? player.localUp : UP;
      forward.set(-Math.sin(look.y), 0, -Math.cos(look.y)).applyQuaternion(rootRotation).projectOnPlane(frameUp);
      if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1).applyQuaternion(player.orientation).projectOnPlane(frameUp);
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
      setRootRotation();
      // Anchor the tracked eyes above the collision feet without writing a head pose.
      origin.quaternion.copy(rootRotation);
      origin.position.copy(player.position).addScaledVector(player.localUp, Math.max(0.25, head.y))
        .sub(localMotion.copy(head).applyQuaternion(rootRotation));
      origin.updateWorldMatrix(true, true);
    },
    get yaw() { return yaw; },
  };
}
