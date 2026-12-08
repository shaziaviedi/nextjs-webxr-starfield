import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { particleProjectionScale, particleVisibility } from '../app/simulation/particleVisibility';
import { particleCount } from '../app/data/fieldQuality';
import { FIELD_STREAMS, DUST_VOLUMES } from '../app/data/fieldParticles';

test('stereo point sizes match actual per-eye projection and retain angular size across resolution changes', () => {
  const diameter = 0.035, distance = 4;
  for (const fov of [75, 95, 110]) for (const height of [1024, 1536, 2048]) {
    const camera = new PerspectiveCamera(fov, 1, 0.1, 100);
    // Asymmetric eye projections shift the center without changing a particle's diameter.
    camera.projectionMatrix.elements[8] = 0.08;
    const left = new Vector3(-diameter / 2, 0, -distance).project(camera);
    const right = new Vector3(diameter / 2, 0, -distance).project(camera);
    const projected = (right.x - left.x) * height / 2;
    const point = diameter * particleProjectionScale(height, camera.projectionMatrix.elements[5], true) / distance;
    assert.ok(Math.abs(point - projected) < 1e-10);
    assert.ok(Math.abs(point / height - diameter / (2 * distance * Math.tan(fov * Math.PI / 360))) < 1e-10);
    assert.equal(particleProjectionScale(height, camera.projectionMatrix.elements[5], false), height / 2);
  }
});

test('visibility floors are immersive-only, bounded, and recover the existing desktop presentation', () => {
  for (const quality of ['low', 'quest', 'balanced', 'high'] as const) {
    const xr = particleVisibility(true, quality), desktop = particleVisibility(false, quality);
    assert.ok(xr.sizeMultiplier > 1 && xr.sizeMultiplier < 1.2);
    assert.ok(xr.minimumVisibleBrightness > 0 && xr.minimumVisibleBrightness < 0.5);
    assert.ok(xr.minimumPointSize >= 1 && xr.minimumPointSize <= 1.25);
    assert.ok(xr.maximumPointSize <= 32);
    assert.equal(desktop.minimumVisibleBrightness, 0);
    assert.equal(desktop.sizeMultiplier, 1);
    assert.equal(desktop.minimumPointSize, 1);
  }
});

test('Quest concentrates its increase on existing reachable streams and leaves ambient negative space unchanged', () => {
  const important = new Set(['crossing', 'mass-wake', 'standing-loop']);
  const gains = FIELD_STREAMS.map((stream) => ({ id: stream.id, gain: particleCount(stream, 'streams', 'quest') / stream.referenceCount! }));
  const normal = Math.max(...gains.filter(({ id }) => !important.has(id)).map(({ gain }) => gain));
  for (const { id, gain } of gains) if (important.has(id)) assert.ok(gain > normal);
  for (const dust of DUST_VOLUMES) assert.equal(particleCount(dust, 'dust', 'quest'), particleCount(dust, 'dust', 'low'));
});
