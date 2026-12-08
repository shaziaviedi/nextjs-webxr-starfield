import type { MovementCue } from './movementFeedback';
import { AMBIENT_AUDIO } from '../../data/ambientAudio';
import { createAmbientSoundtrack } from './ambientSoundtrack';

export function createMovementAudio() {
  let context: AudioContext | undefined;
  let master: GainNode;
  let ambient: OscillatorNode;
  let air: OscillatorNode;
  let ambientGain: GainNode;
  let airGain: GainNode;
  let voice: OscillatorNode;
  let voiceGain: GainNode;
  let movementMix: GainNode;
  let soundtrack: ReturnType<typeof createAmbientSoundtrack> | undefined;
  let soundscapeActive = false;
  let muted = false;
  let active = false;
  let disposed = false;
  const baseline = { floating: false, capture: 0 };
  const smooth = (param: AudioParam, value: number) => param.setTargetAtTime(value, context!.currentTime, 0.18);
  const applyMaster = () => { if (context) smooth(master.gain, (soundscapeActive || active) && !muted ? 0.35 : 0); };
  const ensureSoundtrack = () => {
    if (!context || !soundscapeActive || disposed) return;
    soundtrack ??= createAmbientSoundtrack(context, master);
    soundtrack.setEnabled(true);
    void soundtrack.load();
  };
  return {
    unlock() {
      if (disposed) return;
      try {
        if (!context) {
          context = new AudioContext();
          master = context.createGain();
          master.gain.value = 0;
          master.connect(context.destination);
          ambientGain = context.createGain();
          airGain = context.createGain();
          voiceGain = context.createGain();
          movementMix = context.createGain();
          movementMix.gain.value = active ? 1 : 0;
          movementMix.connect(master);
          ambientGain.gain.value = airGain.gain.value = voiceGain.gain.value = 0;
          ambient = context.createOscillator();
          air = context.createOscillator();
          voice = context.createOscillator();
          ambient.frequency.value = 95;
          air.frequency.value = 260;
          ambient.connect(ambientGain).connect(movementMix);
          air.connect(airGain).connect(movementMix);
          voice.connect(voiceGain).connect(movementMix);
          ambient.start(); air.start(); voice.start();
        }
        void context.resume().catch(() => {});
        applyMaster();
        ensureSoundtrack();
      } catch { /* Visual feedback remains available without audio. */ }
    },
    setMuted(value: boolean) {
      muted = value;
      if (context) {
        applyMaster();
        voiceGain.gain.cancelScheduledValues(context.currentTime);
        voiceGain.gain.setTargetAtTime(0, context.currentTime, 0.02);
      }
    },
    setSoundscapeActive(value: boolean) {
      if (disposed || soundscapeActive === value) return;
      soundscapeActive = value;
      applyMaster();
      if (value) ensureSoundtrack();
      else soundtrack?.setEnabled(false);
    },
    setActive(value: boolean) {
      if (active === value) return;
      active = value;
      if (context) {
        applyMaster();
        smooth(movementMix.gain, active ? 1 : 0);
        voiceGain.gain.cancelScheduledValues(context.currentTime);
        voiceGain.gain.setTargetAtTime(0, context.currentTime, 0.02);
      }
    },
    cue(kind: MovementCue) {
      if (!context || context.state !== 'running' || muted || !active) return;
      const now = context.currentTime;
      const duration = kind === 'launch' ? 0.65 : 0.28;
      // A single reusable voice replaces any unfinished transition cue.
      voiceGain.gain.cancelAndHoldAtTime(now);
      voiceGain.gain.linearRampToValueAtTime(0, now + 0.015);
      voiceGain.gain.linearRampToValueAtTime((kind === 'launch' ? 0.07 : 0.045) * AMBIENT_AUDIO.cueLevel, now + 0.065);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      voiceGain.gain.setValueAtTime(0, now + duration + 0.01);
      voice.frequency.cancelScheduledValues(now);
      voice.frequency.setValueAtTime(kind === 'land' ? 150 : 110, now);
      voice.frequency.exponentialRampToValueAtTime(kind === 'launch' ? 440 : kind === 'land' ? 65 : 230, now + duration);
    },
    update(sample: { grounded: boolean; speed: number; capture: number; floating: boolean }, time: number) {
      soundtrack?.update(active ? sample : baseline);
      if (!context || context.state !== 'running' || !active || muted) return;
      const contact = sample.grounded ? sample.speed * (0.65 + 0.35 * Math.sin(time * 11)) : 0;
      smooth(ambientGain.gain, ((sample.floating ? 0.002 : 0.006) + contact * 0.018 + sample.capture * 0.045) * AMBIENT_AUDIO.proceduralBed);
      smooth(ambient.frequency, 80 + sample.capture * 95);
      smooth(airGain.gain, (sample.floating ? 0.002 : 0.001) * AMBIENT_AUDIO.proceduralBed);
      smooth(air.frequency, sample.floating ? 310 : 240);
    },
    dispose() {
      disposed = true;
      soundtrack?.dispose();
      soundtrack = undefined;
      if (context) {
        ambient.stop(); air.stop(); voice.stop();
        void context.close().catch(() => {});
        context = undefined;
      }
    },
  };
}
