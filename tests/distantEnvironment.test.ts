import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { DISTANT_BODIES, DISTANT_STARS } from '../app/data/distantEnvironment';
import { FIELD_BODIES, MOTION_NODES } from '../app/data/fieldBodies';
import { createDistantStars } from '../app/utils/distantStars';
import { createBodyColliders } from '../app/simulation/bodies/bodyColliders';
import { createKinematicModel } from '../app/simulation/bodies/kinematicModel';

test('distant buffers are deterministic, bounded and interleave world-space depth at every quality', () => {
  const stars = createDistantStars();
  assert.deepEqual(stars, createDistantStars());
  assert.equal(stars.positions.length, DISTANT_STARS.capacity * 3);
  assert.equal(Object.values(stars).reduce((bytes, array) => bytes + array.byteLength, 0), 153600);
  const point = new Vector3();
  for (const count of Object.values(DISTANT_STARS.counts)) {
    assert.ok(count > 0 && count <= DISTANT_STARS.capacity);
    const layers = [0, 0, 0];
    for (let i = 0; i < count; i++) {
      point.fromArray(stars.positions, i * 3);
      const distance = point.length(), layer = i % DISTANT_STARS.layers.length;
      const [near, far] = DISTANT_STARS.layers[layer];
      assert.ok(distance >= near - 1e-4 && distance <= far + 1e-4);
      assert.ok(stars.sizes[i] / distance >= DISTANT_STARS.angularSize[0] - 1e-7);
      assert.ok(stars.sizes[i] / distance <= DISTANT_STARS.angularSize[1] + 1e-7);
      assert.ok(stars.brightness[i] > 0 && stars.brightness[i] <= DISTANT_STARS.brightness[1]);
      layers[layer]++;
    }
    assert.ok(Math.max(...layers) - Math.min(...layers) <= 1);
  }
});

test('the background keeps large dark pockets and concentrated regions instead of uniform wallpaper', () => {
  const stars = createDistantStars(), point = new Vector3();
  const voids = [new Vector3(0.25, 0.65, -0.72).normalize(), new Vector3(-0.6, -0.3, 0.74).normalize()];
  const cluster = new Vector3(-0.7, 0.4, -0.6).normalize();
  let clustered = 0;
  for (let i = 0; i < DISTANT_STARS.counts.quest; i++) {
    point.fromArray(stars.positions, i * 3).normalize();
    for (const axis of voids) assert.ok(point.dot(axis) <= 0.860001);
    if (point.dot(cluster) > 0.95) clustered++;
  }
  assert.ok(clustered / DISTANT_STARS.counts.quest > 0.09, 'this small angular region is denser than a uniform sphere');
});

test('distant bodies remain decorative and never enter the orbital or collision registries', () => {
  const colliders = createBodyColliders(FIELD_BODIES, createKinematicModel(MOTION_NODES));
  assert.equal(DISTANT_BODIES.length, 6);
  assert.equal(new Set(DISTANT_BODIES.map((body) => body.id)).size, DISTANT_BODIES.length);
  for (const body of DISTANT_BODIES) {
    assert.equal(FIELD_BODIES.some(({ id }) => id === body.id), false);
    assert.equal(MOTION_NODES.some(({ id }) => id === body.id), false);
    assert.equal(colliders.some(({ id }) => id === body.id), false);
    const distance = new Vector3(...body.position).length();
    assert.ok(distance - body.radius > 150);
    assert.ok(body.radius / distance < 0.04);
  }
});

test('fixed world layers retain depth parallax while binocular disparity remains much smaller than playable objects', () => {
  const camera = new PerspectiveCamera(90, 1, 0.1, 1000);
  const direction = new Vector3(0.1, 0.05, -1).normalize();
  const points = DISTANT_STARS.layers.map(([near]) => direction.clone().multiplyScalar(near));
  const initial = points.map((point) => point.clone().project(camera).x);
  camera.position.x = 2; camera.updateMatrixWorld();
  const parallax = points.map((point, index) => Math.abs(point.clone().project(camera).x - initial[index]));
  assert.ok(parallax[0] > parallax[1] && parallax[1] > parallax[2]);
  assert.ok(parallax[2] < parallax[0] * 0.25);
  camera.position.x = -0.032; camera.updateMatrixWorld();
  const left = points[0].clone().project(camera).x;
  const nearObject = direction.clone().multiplyScalar(3);
  const leftNear = nearObject.clone().project(camera).x;
  camera.position.x = 0.032; camera.updateMatrixWorld();
  assert.ok(Math.abs(points[0].clone().project(camera).x - left) < Math.abs(nearObject.clone().project(camera).x - leftNear) / 40);
});
