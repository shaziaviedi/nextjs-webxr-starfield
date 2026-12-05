import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createMovementAudio } from '../app/simulation/feedback/movementAudio';

test('audio waits for interaction, reuses one cue voice, mutes and disposes', () => {
  class Param {
    value = 0;
    pending: number[] = [];
    setTargetAtTime(value: number) { this.value = value; }
    setValueAtTime(value: number) { this.value = value; this.pending.push(value); }
    linearRampToValueAtTime(value: number) { this.pending.push(value); }
    exponentialRampToValueAtTime(value: number) { this.pending.push(value); }
    cancelAndHoldAtTime() { this.pending = []; }
    cancelScheduledValues() { this.pending = []; }
  }
  class Node {
    gain = new Param();
    frequency = new Param();
    stopped = false;
    connect(next: Node) { return next; }
    start() {}
    stop() { this.stopped = true; }
  }
  let created = 0;
  const oscillators: Node[] = [];
  const gains: Node[] = [];
  class Context {
    currentTime = 0;
    state = 'running';
    destination = new Node();
    constructor() { created++; }
    createGain() { const node = new Node(); gains.push(node); return node; }
    createOscillator() { const node = new Node(); oscillators.push(node); return node; }
    resume() { return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: Context });
  try {
    const audio = createMovementAudio();
    audio.setActive(true);
    audio.cue('launch');
    assert.equal(created, 0);
    audio.unlock(); audio.unlock();
    assert.equal(created, 1);
    assert.equal(oscillators.length, 3);
    for (let i = 0; i < 100; i++) { audio.cue('launch'); audio.cue('land'); }
    assert.equal(oscillators.length, 3);
    assert.equal(gains[3].gain.pending.length, 4, 'previous cue automation is replaced');
    audio.update({ grounded: true, speed: 0, capture: 0, floating: false }, 0);
    const walkingLevel = gains[1].gain.value + gains[2].gain.value;
    audio.update({ grounded: false, speed: 0, capture: 0, floating: true }, 0);
    assert.ok(gains[1].gain.value + gains[2].gain.value < walkingLevel);
    audio.setMuted(true);
    assert.equal(gains[0].gain.value, 0);
    assert.equal(gains[3].gain.pending.length, 0);
    audio.cue('launch');
    assert.equal(gains[3].gain.pending.length, 0);
    audio.setMuted(false);
    audio.setActive(false);
    audio.cue('land');
    assert.equal(gains[0].gain.value, 0);
    assert.equal(gains[3].gain.pending.length, 0);
    audio.dispose();
    assert.ok(oscillators.every((node) => node.stopped));
    audio.unlock();
    assert.equal(created, 1);
  } finally {
    if (original) Object.defineProperty(globalThis, 'AudioContext', original);
    else Reflect.deleteProperty(globalThis, 'AudioContext');
  }
});
