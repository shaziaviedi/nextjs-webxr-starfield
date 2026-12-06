import { Vector3 } from 'three';

export function createLocomotionInput() {
  return { movement: new Vector3(), physicalDisplacement: new Vector3(), detach: false, suspended: false };
}
export type LocomotionInput = ReturnType<typeof createLocomotionInput>;

export function clearLocomotionInput(input: LocomotionInput) {
  input.movement.set(0, 0, 0);
  input.physicalDisplacement.set(0, 0, 0);
  input.detach = false;
}

// Both adapters resolve controls into world-space intent; physics owns acceleration.
export function writeLocomotionInput(input: LocomotionInput, direction: Vector3, up: Vector3, ascend: boolean, descend: boolean, detach: boolean, speed: number, verticalSpeed = speed, analog = false) {
  input.movement.copy(direction);
  if (!analog) {
    input.movement.addScaledVector(up, Number(ascend) - Number(descend)).normalize().multiplyScalar(speed);
  } else {
    input.movement.clampLength(0, 1).multiplyScalar(speed).addScaledVector(up, (Number(ascend) - Number(descend)) * verticalSpeed).clampLength(0, Math.max(speed, verticalSpeed));
  }
  input.detach ||= detach;
}
