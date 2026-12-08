import { Color, Vector3 } from 'three';
import { DISTANT_STARS } from '../data/distantEnvironment';
import { createSeededRandom } from './random';

const clusters = [[-0.7, 0.4, -0.6], [0.45, -0.25, -0.85], [-0.2, -0.3, 0.9], [0.65, 0.65, 0.2]]
  .map((axis) => new Vector3(...axis).normalize());
const voids = [new Vector3(0.25, 0.65, -0.72).normalize(), new Vector3(-0.6, -0.3, 0.74).normalize()];

export function createDistantStars() {
  const config = DISTANT_STARS, random = createSeededRandom(config.seed);
  const positions = new Float32Array(config.capacity * 3), colors = new Float32Array(config.capacity * 3);
  const sizes = new Float32Array(config.capacity), brightness = new Float32Array(config.capacity);
  const palette = config.colors.map((color) => new Color(color).lerp(new Color('#ffffff'), 0.55));
  const direction = new Vector3();
  for (let i = 0; i < config.capacity; i++) {
    let accepted = false;
    while (!accepted) {
      const z = random() * 2 - 1, angle = random() * Math.PI * 2, ring = Math.sqrt(1 - z * z);
      direction.set(ring * Math.cos(angle), z, ring * Math.sin(angle));
      const clustered = random() < config.clusterFraction;
      if (clustered) direction.multiplyScalar(0.16 + random() * 0.12).add(clusters[Math.floor(random() * clusters.length)]).normalize();
      const density = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(direction.x * 4 + direction.z * 2) * Math.cos(direction.y * 3 - 0.7));
      accepted = !voids.some((axis) => direction.dot(axis) > 0.86) && (clustered || random() < density);
    }
    // Interleave depths so a lower draw count retains every layer.
    const [near, far] = config.layers[i % config.layers.length];
    const radius = near + (far - near) * random();
    direction.multiplyScalar(radius).toArray(positions, i * 3);
    sizes[i] = radius * (config.angularSize[0] + (config.angularSize[1] - config.angularSize[0]) * random() ** 2);
    brightness[i] = (config.brightness[0] + (config.brightness[1] - config.brightness[0]) * random() ** 2) * (1 - (i % config.layers.length) * 0.12);
    palette[Math.floor(random() * palette.length)].toArray(colors, i * 3);
  }
  return { positions, colors, sizes, brightness };
}
