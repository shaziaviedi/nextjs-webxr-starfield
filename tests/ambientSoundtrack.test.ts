import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AMBIENT_AUDIO } from '../app/data/ambientAudio';
import { createAmbientLoop, createAmbientSoundtrack } from '../app/simulation/feedback/ambientSoundtrack';
import { createMovementAudio } from '../app/simulation/feedback/movementAudio';

function buffer(channels = 2, length = 1000, sampleRate = 100) {
  const data = Array.from({ length: channels }, (_, channel) => Float32Array.from({ length }, (_, i) => Math.sin(i * 0.03 + channel) * 0.25));
  return { numberOfChannels: channels, length, sampleRate, duration: length / sampleRate, getChannelData: (channel: number) => data[channel] } as AudioBuffer;
}
class Param {
  value = 0;
  pending: number[] = [];
  setTargetAtTime(value: number) { this.value = value; }
  setValueAtTime(value: number) { this.pending.push(value); }
  linearRampToValueAtTime(value: number) { this.pending.push(value); }
  exponentialRampToValueAtTime(value: number) { this.pending.push(value); }
  cancelAndHoldAtTime() { this.pending = []; }
  cancelScheduledValues() { this.pending = []; }
}
class Node {
  gain = new Param(); frequency = new Param(); Q = new Param();
  type = ''; loop = false; buffer: AudioBuffer | null = null;
  starts = 0; stops = 0; disconnected = false;
  connect(next: Node) { return next; }
  disconnect() { this.disconnected = true; }
  start() { this.starts++; }
  stop() { this.stops++; }
}
class Context {
  currentTime = 0; state = 'suspended'; destination = new Node();
  sources: Node[] = []; gains: Node[] = []; filters: Node[] = []; oscillators: Node[] = [];
  decode = async () => buffer();
  createGain() { const node = new Node(); this.gains.push(node); return node; }
  createBiquadFilter() { const node = new Node(); this.filters.push(node); return node; }
  createBufferSource() { const node = new Node(); this.sources.push(node); return node; }
  createOscillator() { const node = new Node(); this.oscillators.push(node); return node; }
  createBuffer(channels: number, length: number, sampleRate: number) { return buffer(channels, length, sampleRate); }
  decodeAudioData() { return this.decode(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
function mockFetch() {
  const original = globalThis.fetch;
  let requests = 0;
  let fail = false;
  let signal: AbortSignal | undefined;
  globalThis.fetch = (async (url: string, options?: RequestInit) => {
    requests++;
    assert.equal(url, AMBIENT_AUDIO.url);
    signal = options?.signal ?? undefined;
    return { ok: !fail, status: fail ? 404 : 200, arrayBuffer: async () => new ArrayBuffer(8) } as Response;
  }) as typeof fetch;
  return { get requests() { return requests; }, get signal() { return signal; }, fail(value: boolean) { fail = value; }, restore() { globalThis.fetch = original; } };
}

test('the public soundtrack preserves the exact supplied MP3 bytes', () => {
  const mp3 = readFileSync('public/audio/space-music.mp3');
  assert.equal(createHash('sha256').update(mp3).digest('hex'), '8284fa5995031ffa1f0b11a739bf137ff200084bc7e5ebf596b99a5fec8781c0');
});

test('loop preparation keeps stereo samples intact away from the boundary and joins the rotated intro smoothly', () => {
  const context = new Context(), input = buffer();
  const originals = [input.getChannelData(0).slice(), input.getChannelData(1).slice()];
  const loop = createAmbientLoop(context as unknown as AudioContext, input, 1);
  assert.equal(loop.length, 900);
  assert.equal(loop.sampleRate, input.sampleRate);
  assert.equal(loop.numberOfChannels, 2);
  for (let channel = 0; channel < 2; channel++) {
    const data = loop.getChannelData(channel);
    assert.deepEqual(data.subarray(0, 800), originals[channel].subarray(100, 900));
    assert.ok(Math.abs(data[899] - originals[channel][99]) < 1e-7);
    assert.ok(Math.abs(data[899] - data[0]) < 0.008, 'the wrap follows consecutive original samples');
    assert.ok(data.every((value) => Number.isFinite(value) && Math.abs(value) <= 0.36));
    assert.deepEqual(input.getChannelData(channel), originals[channel]);
  }
  assert.equal(createAmbientLoop(context as unknown as AudioContext, input, 0), input);
  assert.ok(createAmbientLoop(context as unknown as AudioContext, input, 100).length >= input.length * 0.75);
  assert.throws(() => createAmbientLoop(context as unknown as AudioContext, input, NaN), RangeError);
});

test('one decoded loop persists through state changes, visibility fades and repeated entry without restarting', async () => {
  const fetch = mockFetch(), context = new Context();
  try {
    const track = createAmbientSoundtrack(context as unknown as AudioContext, context.destination as unknown as AudioNode);
    assert.equal(fetch.requests, 0);
    track.setEnabled(true);
    const first = track.load(), second = track.load();
    assert.equal(first, second);
    assert.equal(await first, true);
    assert.equal(fetch.requests, 1);
    const source = context.sources[0];
    assert.equal(source.loop, true);
    assert.equal(source.starts, 1);
    assert.equal(context.gains[0].gain.value, AMBIENT_AUDIO.volume);
    track.update({ floating: true, capture: 0 });
    assert.equal(context.gains[0].gain.value, AMBIENT_AUDIO.floatingVolume);
    assert.equal(context.filters[0].frequency.value, AMBIENT_AUDIO.floatingCutoff);
    track.update({ floating: false, capture: 1 });
    assert.equal(context.gains[0].gain.value, AMBIENT_AUDIO.captureVolume);
    for (let i = 0; i < 200; i++) {
      track.setEnabled(false); track.setEnabled(true);
      track.update({ floating: Boolean(i % 2), capture: (i % 10) / 10 });
      await track.load();
    }
    assert.equal(source.starts, 1);
    assert.equal(context.sources.length, 1);
    assert.equal(fetch.requests, 1);
    track.dispose(); track.dispose();
    assert.equal(source.stops, 1);
    assert.equal(source.buffer, null);
    assert.ok(source.disconnected && context.filters[0].disconnected && context.gains[0].disconnected);
    assert.equal(fetch.signal?.aborted, true);
    assert.equal(await track.load(), false);
  } finally { fetch.restore(); }
});

test('failed loading can retry and a late decode never starts audio after disposal', async () => {
  const fetch = mockFetch(), context = new Context();
  try {
    const track = createAmbientSoundtrack(context as unknown as AudioContext, context.destination as unknown as AudioNode);
    fetch.fail(true);
    assert.equal(await track.load(), false);
    assert.equal(context.sources.length, 0);
    fetch.fail(false);
    let complete!: (value: AudioBuffer) => void;
    context.decode = () => new Promise<AudioBuffer>((resolve) => { complete = resolve; });
    const loading = track.load();
    await tick();
    track.dispose();
    complete(buffer());
    assert.equal(await loading, false);
    assert.equal(context.sources.length, 0);
    assert.equal(fetch.requests, 2);
    assert.equal(fetch.signal?.aborted, true);
  } finally { fetch.restore(); }
});

test('the shared audio context waits for entry, plays music in Overview, shares mute and survives desktop/XR changes', async () => {
  const fetch = mockFetch();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  const contexts: Context[] = [];
  let refuseResume = true;
  class BrowserContext extends Context {
    constructor() { super(); contexts.push(this); }
    resume() { return refuseResume ? Promise.reject(new Error('User interaction required')) : super.resume(); }
  }
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: BrowserContext });
  try {
    const audio = createMovementAudio();
    audio.setSoundscapeActive(true);
    assert.equal(contexts.length, 0); assert.equal(fetch.requests, 0);
    audio.unlock();
    await tick();
    const context = contexts[0], source = context.sources[0];
    assert.equal(context.state, 'suspended', 'a refused resume is handled without an unhandled autoplay error');
    refuseResume = false;
    audio.unlock(); await tick();
    assert.equal(context.state, 'running');
    assert.equal(source.starts, 1);
    assert.equal(context.gains[0].gain.value, 0.35);
    assert.equal(context.gains[4].gain.value, 0, 'Overview has music without locomotion drones');
    for (let i = 0; i < 100; i++) {
      audio.setActive(true); audio.update({ grounded: false, speed: 0, floating: true, capture: 0 }, i);
      audio.cue('land'); audio.setMuted(true);
      assert.equal(context.gains[0].gain.value, 0);
      assert.equal(context.gains[3].gain.pending.length, 0);
      audio.unlock(); audio.setMuted(false); audio.setActive(false);
      assert.equal(context.gains[0].gain.value, 0.35, 'XR exit/Overview does not mute the soundtrack');
    }
    audio.setSoundscapeActive(false);
    assert.equal(context.gains[0].gain.value, 0);
    audio.setSoundscapeActive(true);
    assert.equal(context.sources.length, 1); assert.equal(source.starts, 1);
    assert.equal(contexts.length, 1); assert.equal(fetch.requests, 1);
    audio.dispose();
    assert.equal(context.state, 'closed');
    assert.equal(source.stops, 1);
    assert.ok(context.oscillators.every((node) => node.stops === 1));
  } finally {
    fetch.restore();
    if (original) Object.defineProperty(globalThis, 'AudioContext', original);
    else Reflect.deleteProperty(globalThis, 'AudioContext');
  }
});
