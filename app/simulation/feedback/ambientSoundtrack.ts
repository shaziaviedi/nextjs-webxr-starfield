import { AMBIENT_AUDIO } from '../../data/ambientAudio';

export function createAmbientLoop(context: Pick<BaseAudioContext, 'createBuffer'>, input: AudioBuffer, crossfadeSeconds: number) {
  if (!Number.isFinite(crossfadeSeconds) || crossfadeSeconds < 0) throw new RangeError('Invalid audio crossfade duration');
  const frames = Math.min(Math.floor(input.length / 4), Math.max(0, Math.round(crossfadeSeconds * input.sampleRate)));
  if (frames < 2) return input;
  const output = context.createBuffer(input.numberOfChannels, input.length - frames, input.sampleRate);
  const tail = input.length - 2 * frames;
  const incoming = new Float32Array(frames), outgoing = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const angle = (i + 1) / frames * Math.PI / 2;
    incoming[i] = Math.sin(angle); outgoing[i] = Math.cos(angle);
  }
  for (let channel = 0; channel < input.numberOfChannels; channel++) {
    const source = input.getChannelData(channel), target = output.getChannelData(channel);
    target.set(source.subarray(frames, input.length - frames));
    // Rotate the intro into the boundary blend so each loop joins continuous samples.
    for (let i = 0; i < frames; i++) target[tail + i] = source[input.length - frames + i] * outgoing[i] + source[i] * incoming[i];
  }
  return output;
}

export function createAmbientSoundtrack(context: AudioContext, destination: AudioNode) {
  const gain = context.createGain();
  const filter = context.createBiquadFilter();
  gain.gain.value = 0;
  filter.type = 'lowpass';
  filter.frequency.value = AMBIENT_AUDIO.cutoff;
  filter.Q.value = 0.5;
  filter.connect(gain).connect(destination);
  const request = new AbortController();
  let loading: Promise<boolean> | undefined;
  let source: AudioBufferSourceNode | undefined;
  let disposed = false;
  let enabled = false;
  let floating = false;
  let capture = 0;
  const smooth = (param: AudioParam, value: number) => param.setTargetAtTime(value, context.currentTime, AMBIENT_AUDIO.transitionSeconds);
  const apply = () => {
    const base = floating ? AMBIENT_AUDIO.floatingVolume : AMBIENT_AUDIO.volume;
    smooth(gain.gain, enabled ? base + (AMBIENT_AUDIO.captureVolume - base) * capture : 0);
    smooth(filter.frequency, floating ? AMBIENT_AUDIO.floatingCutoff : AMBIENT_AUDIO.cutoff);
  };
  return {
    load() {
      if (disposed) return Promise.resolve(false);
      if (loading) return loading;
      loading = (async () => {
        try {
          const response = await fetch(AMBIENT_AUDIO.url, { signal: request.signal });
          if (!response.ok) throw new Error(`Soundtrack HTTP ${response.status}`);
          const decoded = await context.decodeAudioData(await response.arrayBuffer());
          if (disposed) return false;
          const buffer = createAmbientLoop(context, decoded, AMBIENT_AUDIO.crossfadeSeconds);
          source = context.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(filter);
          source.start();
          apply();
          return true;
        } catch {
          // Procedural cues remain available if loading or decoding fails.
          return false;
        }
      })().then((success) => { if (!success) loading = undefined; return success; });
      return loading;
    },
    setEnabled(value: boolean) {
      if (disposed || value === enabled) return;
      enabled = value;
      apply();
    },
    update(sample: { floating: boolean; capture: number }) {
      const nextCapture = Math.max(0, Math.min(1, sample.capture));
      if (disposed || (floating === sample.floating && Math.abs(capture - nextCapture) < 0.005)) return;
      floating = sample.floating;
      capture = nextCapture;
      apply();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      request.abort();
      source?.stop();
      source?.disconnect();
      if (source) source.buffer = null;
      source = undefined;
      filter.disconnect(); gain.disconnect();
    },
  };
}
