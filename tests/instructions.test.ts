import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { INSTRUCTIONS, MOVEMENT_HINT_DURATION } from '../app/experience/instructions';
import { createMovementHints } from '../app/experience/movementHints';
import type { MovementHint } from '../app/experience/movementHints';
import { placeWorldPanel } from '../app/experience/xrPanel';
import { Player } from '../app/simulation/player/Player';

function setup() {
  const player = new Player({ id: 'local', ownership: 'local' });
  const messages: (MovementHint | null)[] = [];
  const timers: { callback: () => void; cancelled: boolean }[] = [];
  const hints = createMovementHints(player, (hint) => messages.push(hint), (callback, duration) => {
    assert.equal(duration, MOVEMENT_HINT_DURATION);
    const timer = { callback, cancelled: false };
    timers.push(timer);
    return () => { timer.cancelled = true; };
  });
  return { player, messages, timers, hints };
}

test('actual model transitions replace a single hint and unchanged frames never restart its timer', () => {
  const { player, messages, timers, hints } = setup();
  hints.setEnabled(true, 'desktop');
  assert.equal(messages.at(-1)?.label, 'Walking');
  for (let i = 0; i < 120; i++) {
    player.movementState = 'WALKING_GROUND';
    hints.setEnabled(true, 'desktop');
  }
  assert.equal(timers.length, 1);
  for (const [state, label] of [['LAUNCHING', 'Launching'], ['FLOATING', 'Floating'], ['PLANET_CAPTURE', 'Gravitational capture'], ['WALKING_PLANET', 'Planetary surface'], ['DETACHING', 'Floating']] as const) {
    player.movementState = state;
    assert.equal(messages.at(-1)?.label, label);
  }
  assert.equal(timers.filter((timer) => !timer.cancelled).length, 1);
  const latest = messages.at(-1);
  timers[0].callback();
  assert.equal(messages.at(-1), latest, 'an old queued timeout cannot hide a newer state');
  timers.at(-1)!.callback();
  assert.equal(messages.at(-1), null);
  hints.setEnabled(true, 'desktop');
  assert.equal(messages.at(-1), null, 'expiry does not replay unchanged state');
  hints.dispose();
});

test('menus and disabled modes clear hints, suppress transitions, and cancel pending cleanup', () => {
  const { player, messages, timers, hints } = setup();
  hints.setEnabled(true, 'desktop');
  hints.setEnabled(false, 'desktop');
  assert.equal(messages.at(-1), null);
  assert.ok(timers[0].cancelled);
  const count = messages.length;
  player.movementState = 'WALKING_PLANET';
  assert.equal(messages.length, count);
  hints.setEnabled(true, 'desktop');
  assert.match(messages.at(-1)?.detail ?? '', /Press Space to detach/);
  hints.dispose();
  const after = messages.length;
  player.movementState = 'FLOATING';
  timers.forEach((timer) => timer.callback());
  assert.equal(messages.length, after, 'disposed listeners and queued timers cannot publish');
});

test('VR uses the same movement states and describes the implemented controller detach binding', () => {
  const { player, messages, hints } = setup();
  hints.setEnabled(true, 'vr');
  player.movementState = 'WALKING_PLANET';
  assert.equal(messages.at(-1)?.label, 'Planetary surface');
  assert.match(messages.at(-1)?.detail ?? '', /Press A to detach/);
  assert.match(INSTRUCTIONS.vr.availability, /Upright view/);
  assert.ok(INSTRUCTIONS.firstPerson.controls.some(([control]) => control === 'Space on a planet'));
  assert.ok(INSTRUCTIONS.vr.controls.some(([control]) => control === 'Hand ray'));
  hints.dispose();
});

test('world panel is two metres ahead, upright despite head tilt, and stays anchored until reopened', () => {
  const viewer = new PerspectiveCamera();
  viewer.position.set(1, 1.6, 3);
  viewer.rotation.set(0.4, 0.6, 0.3, 'YXZ');
  viewer.updateMatrixWorld(true);
  const panel = new Group();
  placeWorldPanel(panel, viewer);
  const forward = viewer.getWorldDirection(new Vector3()).setY(0).normalize();
  const expected = viewer.position.clone().addScaledVector(forward, 2);
  assert.ok(panel.position.distanceTo(expected) < 1e-8);
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(panel.quaternion).distanceTo(new Vector3(0, 1, 0)) < 1e-8);
  const anchor = panel.position.clone();
  viewer.position.x += 2;
  viewer.updateMatrixWorld(true);
  assert.ok(panel.position.equals(anchor));
  placeWorldPanel(panel, viewer);
  assert.ok(!panel.position.equals(anchor));
});
