import { useFrame } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import { useEffect, useMemo, useRef } from 'react';
import { DUST_VOLUMES, FIELD_STREAMS } from '../../../data/fieldParticles';
import { particleCount } from '../../../data/fieldQuality';
import { createQualityGovernor } from '../../../simulation/qualityGovernor';
import { useFieldQuality } from './FieldQualityProvider';
import { particleTrailHistory } from '../../../simulation/particleTrailHistory';
import { xrFrameBudget } from '../../../simulation/xr/frameBudget';

export function FieldQualityRuntime() {
  const { motion, selection, quality, autoQuality, setAutoQuality, setXRActive, setPerformance, setXRQuality } = useFieldQuality();
  useEffect(() => { particleTrailHistory.reset(); }, [motion]);
  const session = useXR((state) => state.session);
  const frameRate = useXR((state) => state.frameRate);
  const governor = useMemo(createQualityGovernor, []);
  useEffect(() => { governor.reset(); setXRQuality('quest'); }, [selection, session, frameRate, governor, setXRQuality]);
  const sampling = useRef({ warmup: 0, elapsed: 0, frames: [] as number[] });
  useEffect(() => { setXRActive(Boolean(session)); }, [session, setXRActive]);
  useEffect(() => {
    sampling.current = { warmup: 0, elapsed: 0, frames: [] };
    setPerformance(null);
  }, [selection, quality, session, frameRate, setPerformance]);

  useFrame(({ gl }, delta) => {
    const sample = sampling.current;
    // skip tab-resume pauses, but count slow foreground frames
    if ((session ? session.visibilityState !== 'visible' : document.hidden) || !Number.isFinite(delta) || delta <= 0 || delta > 2) {
      sample.elapsed = 0; sample.frames.length = 0; sample.warmup = 0;
      return;
    }
    sample.warmup += delta;
    if (sample.warmup < 3) return;
    sample.frames.push(delta * 1000);
    sample.elapsed += delta;
    if (sample.elapsed < 2 && sample.frames.length < 512) return;
    sample.frames.sort((a, b) => a - b);
    const meanMs = sample.elapsed * 1000 / sample.frames.length;
    const p95Ms = sample.frames[Math.floor((sample.frames.length - 1) * 0.95)];
    const particles = DUST_VOLUMES.reduce((sum, config) => sum + particleCount(config, 'dust', quality), 0)
      + FIELD_STREAMS.reduce((sum, config) => sum + particleCount(config, 'streams', quality), 0);
    // diagnostics only update once per sample window
    const budget = xrFrameBudget(session?.frameRate ?? frameRate);
    setPerformance({ fps: 1000 / meanMs, meanMs, p95Ms, samples: sample.frames.length, quality, particles, targetHz: session ? budget?.targetHz ?? null : null,
      calls: gl.info.render.calls, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures });
    if (selection === 'auto' && !session) setAutoQuality(governor.sample(autoQuality, meanMs, p95Ms));
    if (session && selection !== 'low' && budget) {
      const next = governor.sample(quality, meanMs, p95Ms, budget.targetMs, 'quest');
      if (next === 'low' || next === 'quest') setXRQuality(next);
    }
    sample.elapsed = 0; sample.frames.length = 0;
  });
  return null;
}
