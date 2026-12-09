import { Quaternion, Vector3 } from 'three';
import type { Camera, Object3D } from 'three';

const up = new Vector3(0, 1, 0);
const eye = new Vector3();
const forward = new Vector3();
const frameRotation = new Quaternion();

export const XR_INSTRUCTION_ACCESS = {
  distance: 2,
  horizontalOffset: 0.68,
  verticalOffset: 0.46,
  width: 0.46,
  height: 0.18,
};

export function placeInstructionAccess(indicator: Object3D, viewer: Camera) {
  viewer.getWorldPosition(eye);
  viewer.getWorldQuaternion(indicator.quaternion);
  indicator.position.set(XR_INSTRUCTION_ACCESS.horizontalOffset, XR_INSTRUCTION_ACCESS.verticalOffset, -XR_INSTRUCTION_ACCESS.distance)
    .applyQuaternion(indicator.quaternion).add(eye);
}

export function placeWorldPanel(panel: Object3D, viewer: Camera, distance = 2, verticalOffset = 0) {
  up.set(0, 1, 0);
  if (viewer.parent) {
    viewer.parent.getWorldQuaternion(frameRotation);
    up.applyQuaternion(frameRotation);
  } else frameRotation.identity();
  viewer.getWorldPosition(eye);
  viewer.getWorldDirection(forward);
  forward.projectOnPlane(up);
  if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1).applyQuaternion(frameRotation); else forward.normalize();
  panel.position.copy(eye).addScaledVector(forward, distance);
  panel.position.addScaledVector(up, verticalOffset);
  eye.addScaledVector(up, verticalOffset);
  panel.up.copy(up);
  panel.lookAt(eye);
}
