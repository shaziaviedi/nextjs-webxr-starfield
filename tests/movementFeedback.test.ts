import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { createMovementFeedback, movementFeedbackUniforms } from '../app/simulation/feedback/movementFeedback';
import { Player } from '../app/simulation/player/Player';
import { createPlayerLocomotion } from '../app/simulation/player/locomotion';
import { PLAYER_SETTINGS } from '../app/data/player';

const actor = () => new Player({ id: 'local', ownership: 'local' });

test('actual launch transitions cue once, pulse nearby particles and decay without retriggering', () => {
  const player = actor();
  const cues: string[] = [];
  const feedback = createMovementFeedback(player, (kind) => cues.push(kind));
  feedback.setEnabled(true);
  const region = { id: 'field', radius: 0.4, points: [new Vector3(-10, 1, 0), new Vector3(10, 1, 0)] };
  const sim = createPlayerLocomotion(PLAYER_SETTINGS, [], [region]);
  let peak = 0;
  for (let i = 0; i < 300; i++) {
    sim.step(player, 1 / 60);
    feedback.step(1 / 60);
    peak = Math.max(peak, movementFeedbackUniforms.uLaunchPulse.value);
  }
  assert.deepEqual(cues, ['launch']);
  assert.ok(peak > 0.95);
  assert.equal(movementFeedbackUniforms.uLaunchPulse.value, 0);
  assert.equal(feedback.step(0).floating, true);
  feedback.dispose();
});

test('capture increases with approach and landing confirms once on the underside', () => {
  const player = actor();
  player.position.set(0, 2, 0);
  player.movementState = 'FLOATING';
  const body = { id: 'planet', radius: 1, position: new Vector3(0, 5, 0) };
  const cues: string[] = [];
  const feedback = createMovementFeedback(player, (kind) => cues.push(kind));
  feedback.setEnabled(true);
  const sim = createPlayerLocomotion(PLAYER_SETTINGS, [body], []);
  let first = 0;
  let peak = 0;
  let sawLanding = false;
  for (let i = 0; i < 400; i++) {
    sim.step(player, 1 / 60);
    const sample = feedback.step(1 / 60);
    if (i === 0) first = sample.capture;
    peak = Math.max(peak, sample.capture);
    if (sample.landing > 0) {
      sawLanding = true;
      assert.ok(sample.landingNormal.y < -0.99);
      assert.ok(sample.landingPosition.y < player.position.y);
    }
  }
  assert.equal(player.movementState, 'WALKING_PLANET');
  assert.deepEqual(cues, ['land']);
  assert.ok(peak > first + 0.4);
  assert.ok(sawLanding);
  assert.equal(feedback.step(0).landing, 0);
  feedback.dispose();
});

test('subframe transitions are retained, overview resets effects, and resuming never replays cues', () => {
  const player = actor();
  const cues: string[] = [];
  const feedback = createMovementFeedback(player, (kind) => cues.push(kind));
  feedback.setEnabled(true);
  player.movementState = 'LAUNCHING';
  player.movementState = 'PLANET_CAPTURE';
  player.movementState = 'WALKING_PLANET';
  feedback.step(0.1);
  assert.deepEqual(cues, ['launch', 'land']);
  feedback.setEnabled(false);
  assert.equal(movementFeedbackUniforms.uLaunchPulse.value, 0);
  assert.equal(feedback.step(0.1).landing, 0);
  player.movementState = 'DETACHING';
  feedback.setEnabled(true);
  feedback.step(0.1);
  assert.deepEqual(cues, ['launch', 'land']);
  feedback.dispose();
  player.movementState = 'LAUNCHING';
  assert.deepEqual(cues, ['launch', 'land']);
});
