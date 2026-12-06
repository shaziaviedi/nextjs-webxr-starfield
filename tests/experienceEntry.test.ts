import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createVREntry, detectVRSupport } from '../app/experience/entry';

test('support detection handles missing/insecure browsers and only queries immersive-vr', async () => {
  let checks = 0;
  const xr = { isSessionSupported: async (mode: XRSessionMode) => { checks++; assert.equal(mode, 'immersive-vr'); return true; } };
  assert.equal(await detectVRSupport(undefined, true), 'unavailable');
  assert.equal(await detectVRSupport(xr, false), 'insecure');
  assert.equal(checks, 0);
  assert.equal(await detectVRSupport(xr, true), 'supported');
  assert.equal(checks, 1);
  assert.equal(await detectVRSupport({ isSessionSupported: async () => false }, true), 'unavailable');
  assert.equal(await detectVRSupport({ isSessionSupported: async () => { throw new Error('blocked'); } }, true), 'error');
});

test('VR requests happen synchronously on entry and coalesce rapid repeated clicks', async () => {
  const calls: string[] = [];
  let resolve: (session: XRSession) => void = () => {};
  const session = {} as XRSession;
  const entry = createVREntry(() => {
    calls.push('request');
    return new Promise<XRSession>((done) => { resolve = done; });
  });
  assert.equal(calls.length, 0, 'creating the entry flow never requests a session');
  const first = entry.request(true, () => calls.push('audio'));
  assert.deepEqual(calls, ['audio', 'request'], 'no await precedes the XR store request');
  const second = entry.request(true, () => calls.push('duplicate'));
  assert.equal(first, second);
  resolve(session);
  assert.equal(await first, session);
  assert.deepEqual(calls, ['audio', 'request']);
});

test('unsupported entry never unlocks audio or requests a session; a failed entry can retry', async () => {
  let attempts = 0;
  let audio = 0;
  const entry = createVREntry(async () => {
    if (++attempts === 1) throw new Error('permission denied');
    return {} as XRSession;
  });
  await assert.rejects(entry.request(false, () => audio++), /unavailable/);
  assert.equal(attempts, 0);
  assert.equal(audio, 0);
  await assert.rejects(entry.request(true, () => audio++), /permission denied/);
  assert.ok(await entry.request(true, () => audio++));
  assert.equal(attempts, 2);
  assert.equal(audio, 2);
});
