import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DIALOGUE_TIMING as timing, MOVEMENT_DIALOGUE, dialogueOpacity } from '../app/experience/movementDialogue';
import { createMovementHints } from '../app/experience/movementHints';
import type { MovementHint } from '../app/experience/movementHints';
import { Player } from '../app/simulation/player/Player';
import type { MovementState } from '../app/simulation/player/Player';

function setup(initial: MovementState = 'WALKING_GROUND') {
  const player = new Player({ id: 'local', ownership: 'local', movementState: initial });
  const messages: (MovementHint | null)[] = [];
  let time = 0;
  const timers: { at: number; callback: () => void; cancelled: boolean; fired: boolean }[] = [];
  const hints = createMovementHints(player, (message) => messages.push(message), (callback, duration) => {
    assert.ok(duration > 0);
    const timer = { at: time + duration, callback, cancelled: false, fired: false };
    timers.push(timer);
    return () => { timer.cancelled = true; };
  }, () => time);
  const advance = (duration: number) => {
    const until = time + duration;
    for (;;) {
      const next = timers.filter((timer) => !timer.cancelled && !timer.fired && timer.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      time = next.at;
      next.fired = true;
      next.callback();
    }
    time = until;
  };
  const latest = () => messages.at(-1);
  return { player, messages, timers, hints, advance, latest };
}

test('actual state transitions publish the configured dialogue once and expire naturally', () => {
  const { player, messages, timers, hints, advance, latest } = setup();
  hints.setEnabled(true);
  assert.equal(latest()?.text, "You're grounded.");
  const lifetime = timing.visibleDuration + timing.fadeOut;
  for (let i = 0; i < 120; i++) { player.movementState = 'WALKING_GROUND'; hints.setEnabled(true); }
  assert.equal(timers.length, 1);
  assert.equal(messages.length, 1);
  advance(timing.visibleDuration);
  assert.equal(latest()?.phase, 'leaving');
  advance(timing.fadeOut);
  assert.equal(latest(), null);
  hints.setEnabled(true);
  assert.equal(latest(), null);
  for (const state of ['LAUNCHING', 'FLOATING', 'PLANET_CAPTURE', 'WALKING_PLANET', 'DETACHING'] as const) {
    player.movementState = state;
    assert.equal(latest()?.text, MOVEMENT_DIALOGUE[state]);
    assert.equal(latest()?.phase, 'visible');
    assert.ok(!Object.keys(MOVEMENT_DIALOGUE).includes(latest()!.text));
    advance(lifetime);
    assert.equal(latest(), null);
  }
  hints.dispose();
});

test('rapid transitions retain only the newest pending line and fade out before replacement', () => {
  const { player, messages, timers, hints, advance, latest } = setup();
  hints.setEnabled(true);
  const first = latest()!;
  player.movementState = 'LAUNCHING';
  player.movementState = 'FLOATING';
  player.movementState = 'PLANET_CAPTURE';
  player.movementState = 'WALKING_PLANET';
  assert.equal(messages.length, 1, 'no per-transition flicker');
  advance(timing.minimumVisible);
  assert.equal(latest()?.id, first.id);
  assert.equal(latest()?.phase, 'leaving');
  advance(timing.fadeOut - 1);
  assert.equal(latest()?.text, first.text);
  advance(1);
  assert.equal(latest()?.text, MOVEMENT_DIALOGUE.WALKING_PLANET);
  assert.equal(latest()?.phase, 'visible');
  assert.notEqual(latest()?.id, first.id);
  const newest = latest();
  timers.slice(0, -1).forEach((timer) => timer.callback());
  assert.equal(latest(), newest, 'obsolete callbacks cannot clear or replace the latest line');
  assert.deepEqual(messages.filter((message) => message?.phase === 'visible').map((message) => message!.text),
    [MOVEMENT_DIALOGUE.WALKING_GROUND, MOVEMENT_DIALOGUE.WALKING_PLANET]);
  hints.dispose();
});

test('a newer transition during fade-out replaces an outdated pending message', () => {
  const { player, hints, advance, latest } = setup('LAUNCHING');
  hints.setEnabled(true);
  advance(timing.minimumVisible);
  player.movementState = 'FLOATING';
  assert.equal(latest()?.phase, 'leaving');
  advance(200);
  player.movementState = 'PLANET_CAPTURE';
  advance(timing.fadeOut - 200);
  assert.equal(latest()?.text, MOVEMENT_DIALOGUE.PLANET_CAPTURE);
  hints.dispose();
});

test('detachment describes the immediate return to floating without a second notification', () => {
  const { player, messages, hints, advance, latest } = setup('DETACHING');
  hints.setEnabled(true);
  advance(180);
  player.movementState = 'FLOATING';
  assert.equal(messages.length, 1);
  assert.equal(latest()?.text, 'Back into the open field.');
  advance(timing.visibleDuration + timing.fadeOut);
  assert.equal(latest(), null);
  hints.dispose();
});

test('repeated actions are quiet during cooldown but later intentional transitions can speak again', () => {
  const { player, messages, hints, advance } = setup();
  hints.setEnabled(true);
  player.movementState = 'LAUNCHING';
  advance(timing.minimumVisible + timing.fadeOut);
  player.movementState = 'FLOATING';
  advance(timing.minimumVisible + timing.fadeOut);
  const count = () => messages.filter((message) => message?.phase === 'visible' && message.text === MOVEMENT_DIALOGUE.LAUNCHING).length;
  assert.equal(count(), 1);
  player.movementState = 'LAUNCHING';
  advance(timing.visibleDuration + timing.fadeOut);
  assert.equal(count(), 1);
  advance(timing.repeatCooldown);
  player.movementState = 'FLOATING';
  player.movementState = 'LAUNCHING';
  advance(timing.minimumVisible + timing.fadeOut);
  assert.equal(count(), 2);
  hints.dispose();
});

test('menus cancel pending dialogue; unchanged resumption and disposal cannot replay it', () => {
  const { player, messages, timers, hints, advance, latest } = setup();
  hints.setEnabled(true);
  hints.setEnabled(false);
  assert.equal(latest(), null);
  advance(timing.repeatCooldown);
  hints.setEnabled(true);
  assert.equal(latest(), null, 'opening instructions does not replay the same state');
  hints.setEnabled(false);
  player.movementState = 'WALKING_PLANET';
  hints.setEnabled(true);
  assert.equal(latest()?.text, MOVEMENT_DIALOGUE.WALKING_PLANET);
  player.movementState = 'DETACHING';
  hints.setEnabled(false);
  const count = messages.length;
  timers.forEach((timer) => timer.callback());
  assert.equal(messages.length, count);
  hints.dispose();
  player.movementState = 'FLOATING';
  timers.forEach((timer) => timer.callback());
  assert.equal(messages.length, count);
});

test('VR fade envelopes are smooth, bounded and finish at zero without positional animation', () => {
  for (const phase of ['visible', 'leaving'] as const) {
    const duration = phase === 'visible' ? timing.fadeIn : timing.fadeOut;
    assert.equal(dialogueOpacity(phase, 0), phase === 'visible' ? 0 : 1);
    assert.equal(dialogueOpacity(phase, duration), phase === 'visible' ? 1 : 0);
    assert.equal(dialogueOpacity(phase, duration / 2), 0.5);
    const values = Array.from({ length: 101 }, (_, i) => dialogueOpacity(phase, duration * i / 100));
    assert.ok(values.every((value) => value >= 0 && value <= 1));
    assert.ok(values.slice(1).every((value, i) => phase === 'visible' ? value >= values[i] : value <= values[i]));
  }
  assert.ok(timing.minimumVisible >= timing.fadeIn);
});
