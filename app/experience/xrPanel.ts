import { Vector3 } from 'three';
import type { Camera, Object3D } from 'three';

const up = new Vector3(0, 1, 0);
const eye = new Vector3();
const forward = new Vector3();

export function placeWorldPanel(panel: Object3D, viewer: Camera, distance = 2, verticalOffset = 0) {
  viewer.getWorldPosition(eye);
  viewer.getWorldDirection(forward);
  // A horizontal anchor stays upright when the visitor tilts their head.
  forward.projectOnPlane(up);
  if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1); else forward.normalize();
  panel.position.copy(eye).addScaledVector(forward, distance);
  panel.position.y += verticalOffset;
  eye.y = panel.position.y;
  panel.lookAt(eye);
}
