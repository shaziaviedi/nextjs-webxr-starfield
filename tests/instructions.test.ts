import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Group, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { INSTRUCTIONS } from '../app/experience/instructions';
import { placeInstructionAccess, placeWorldPanel, XR_INSTRUCTION_ACCESS } from '../app/experience/xrPanel';

test('world panel is two metres ahead, upright despite head tilt, and stays anchored until reopened', () => {
  const viewer = new PerspectiveCamera();
  viewer.position.set(1, 1.6, 3);
  viewer.rotation.set(0.4, 0.6, 0.3, 'YXZ');
  viewer.updateMatrixWorld(true);
  const panel = new Group();
  placeWorldPanel(panel, viewer);
  const forward = viewer.getWorldDirection(new Vector3()).setY(0).normalize();
  const expected = viewer.position.clone().addScaledVector(forward, 2);
  assert.ok(panel.position.distanceTo(expected) < 1e-8);
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(panel.quaternion).distanceTo(new Vector3(0, 1, 0)) < 1e-8);
  const anchor = panel.position.clone();
  viewer.position.x += 2;
  viewer.updateMatrixWorld(true);
  assert.ok(panel.position.equals(anchor));
  placeWorldPanel(panel, viewer);
  assert.ok(!panel.position.equals(anchor));
});

test('instruction access stays in the upper right at comfortable depth through origin motion and head rotation', () => {
  const origin = new Group();
  const viewer = new PerspectiveCamera();
  origin.add(viewer);
  const indicator = new Group();
  const eye = new Vector3();
  const orientation = new Quaternion();
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    origin.position.set(yaw * 3, 5, -8);
    origin.rotation.set(0, yaw, 0);
    viewer.position.set(0.12, 1.6, -0.2);
    viewer.rotation.set(0.35, -0.5, 0.2, 'YXZ');
    origin.updateMatrixWorld(true);
    placeInstructionAccess(indicator, viewer);
    viewer.getWorldPosition(eye);
    viewer.getWorldQuaternion(orientation);
    const local = indicator.position.clone().sub(eye).applyQuaternion(orientation.invert());
    assert.ok(Math.abs(local.x - XR_INSTRUCTION_ACCESS.horizontalOffset) < 1e-8);
    assert.ok(Math.abs(local.y - XR_INSTRUCTION_ACCESS.verticalOffset) < 1e-8);
    assert.ok(Math.abs(local.z + XR_INSTRUCTION_ACCESS.distance) < 1e-8);
    assert.ok(indicator.position.distanceTo(eye) > 2 && indicator.position.distanceTo(eye) < 2.5);
    const yawDegrees = Math.atan2(local.x, -local.z) * 180 / Math.PI;
    const pitchDegrees = Math.atan2(local.y, Math.hypot(local.x, local.z)) * 180 / Math.PI;
    assert.ok(yawDegrees > 15 && yawDegrees < 25);
    assert.ok(pitchDegrees > 10 && pitchDegrees < 20);
    assert.ok(indicator.quaternion.angleTo(viewer.getWorldQuaternion(orientation)) < 1e-8);
    assert.ok(local.y - XR_INSTRUCTION_ACCESS.height / 2 > 0.28, 'access stays clear of lower movement feedback');
  }
});

test('instructions retain desktop and VR control mappings separately from movement dialogue', () => {
  assert.match(INSTRUCTIONS.vr.availability, /Planetary gravity turns your view/);
  assert.ok(INSTRUCTIONS.firstPerson.controls.some(([control]) => control === 'Space on a planet'));
  assert.ok(INSTRUCTIONS.vr.controls.some(([control]) => control === 'Hand ray'));
  assert.ok(INSTRUCTIONS.vr.controls.some(([control, action]) => control === 'A on a planet' && action.includes('detach')));
});

test('world-space instructions and dialogue use the planetary rig UP, including the underside', () => {
  const rig = new Group();
  rig.position.set(3, 5, -2);
  rig.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI);
  const viewer = new PerspectiveCamera();
  viewer.position.set(0.2, 1.65, -0.1);
  viewer.rotation.set(0.3, 0.4, 0.2, 'YXZ');
  rig.add(viewer);
  rig.updateMatrixWorld(true);
  const panel = new Group();
  placeWorldPanel(panel, viewer, 2, -0.4);
  const frameUp = new Vector3(0, 1, 0).applyQuaternion(rig.quaternion);
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(panel.quaternion).distanceTo(frameUp) < 1e-8);
  const offset = panel.position.clone().sub(viewer.getWorldPosition(new Vector3()));
  assert.ok(Math.abs(offset.dot(frameUp) + 0.4) < 1e-8);
  assert.ok(Math.abs(offset.clone().projectOnPlane(frameUp).length() - 2) < 1e-8);
  const anchored = panel.position.clone();
  viewer.position.x += 1; viewer.rotation.y += 0.5;
  rig.updateMatrixWorld(true);
  assert.ok(panel.position.equals(anchored));
});
