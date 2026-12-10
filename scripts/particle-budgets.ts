import { FIELD_STREAMS, DUST_VOLUMES } from '../app/data/fieldParticles';
import { particleCount } from '../app/data/fieldQuality';
import { PARTICLE_TRAILS } from '../app/data/particleTrails';
import { createStreamParticles, createDustParticles } from '../app/utils/fieldParticles';
import { createParticleTrailGeometry } from '../app/utils/particleTrailGeometry';

const budgets = (['low', 'quest', 'balanced', 'high'] as const).map((quality) => {
  let particles = 0, trailVerticesPerEye = 0, fieldAttributeBytes = 0, trailAttributeBytes = 0;
  const fields: { id: string; visibleParticles: number }[] = [];
  for (const kind of ['streams', 'dust'] as const) {
    const configs = kind === 'streams' ? FIELD_STREAMS : DUST_VOLUMES;
    for (const config of configs) {
      const data = kind === 'streams' ? createStreamParticles(config as typeof FIELD_STREAMS[number]) : createDustParticles(config as typeof DUST_VOLUMES[number]);
      const visible = particleCount(config, kind, quality);
      fields.push({ id: config.id, visibleParticles: visible });
      particles += visible;
      fieldAttributeBytes += Object.values(data).reduce((sum, array) => sum + array.byteLength, 0);
      const { stride: baseStride, samples } = PARTICLE_TRAILS.quality[quality];
      const stride = baseStride * ('trailStrideMultiplier' in config ? config.trailStrideMultiplier ?? 1 : 1);
      const geometry = createParticleTrailGeometry(data, stride, samples);
      trailVerticesPerEye += Math.ceil(visible / stride) * geometry.getAttribute('position').count;
      trailAttributeBytes += Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength, 0);
      geometry.dispose();
    }
  }
  return { quality, particles, trailVerticesPerEye, fieldAttributeBytes, trailAttributeBytes, fields };
});
console.log(JSON.stringify({ method: 'Generated buffer sizes and submitted trail vertex counts; not GPU time or headset profiling.',
  fieldDrawsPerEyeIdle: FIELD_STREAMS.length + DUST_VOLUMES.length,
  fieldDrawsPerEyeTrailsActive: (FIELD_STREAMS.length + DUST_VOLUMES.length) * 2,
  historyBytes: (1 + PARTICLE_TRAILS.maximumSources * 2) * PARTICLE_TRAILS.historySamples * 4 * 4, budgets }, null, 2));
