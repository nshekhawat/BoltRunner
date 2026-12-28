import test from 'node:test';
import assert from 'node:assert/strict';
import { QualityController, SCALES } from '../src/quality.js';

// A 60 Hz display and a GPU that needs `cost` ms for a frame of the first tier at full size, less at a lower render scale or tier. A frame
// that misses the display's beat stays on screen twice as long. The window holds the last 240 frames, as in perf.js.
function play(cost, seconds, { factor = { high: 1, medium: 0.4, low: 0.25 }, world = () => 1 } = {}) {
  const log = [], frames = []; let t = 0, slow = 0;
  const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
  const perf = { window: () => { const w = frames.slice(-240), g = w.map(f => f.gpu), d = w.map(f => f.ms); return { n: w.length, frameP50: pct(d, 0.5), frameP95: pct(d, 0.95), gpuP95: pct(g, 0.95), cpuP95: 3 }; } };
  const qc = new QualityController({ perf, applyTier() {}, applyScale() {}, log: s => log.push(`${t.toFixed(1)} ${s}`) });
  while (t < seconds) { const gpu = cost * factor[qc.tier] * SCALES[qc.scaleIdx] ** 2 * world(t), ms = Math.ceil(gpu / 16.7) * 16.7; frames.push({ gpu, ms }); t += ms / 1000; if (ms > 17) slow += ms / 1000; qc.tick(ms / 1000, true, false); }
  return { qc, log, slow };
}

test('a GPU just too slow for full resolution settles on the next step instead of swinging back and forth', () => {
  for (const cost of [17, 18.5, 20]) {
    const { qc, log, slow } = play(cost, 120);
    assert.equal(qc.tier, 'high'); assert.equal(qc.scale, 0.85, `${cost} ms`);
    assert.ok(log.every(l => parseFloat(l) < 40), `${cost} ms: still changing: ${log.join(' | ')}`); assert.ok(slow < 8, `${cost} ms: ${slow.toFixed(1)} slow seconds`);
  }
});

test('a GPU that is fast enough is never touched, and one that is far too slow still ends on a lower tier', () => {
  assert.equal(play(15, 60).log.length, 0);
  const { qc, slow } = play(40, 120); assert.equal(qc.tier, 'medium'); assert.ok(slow < 20, `${slow.toFixed(1)} slow seconds`);
});

test('after a rough patch the full resolution comes back', () => {
  const { qc } = play(12, 90, { world: t => t > 10 && t < 20 ? 1.6 : 1 }); assert.equal(qc.tier, 'high'); assert.equal(qc.scale, 1);
});

test('a pause or a new world lets it try again', () => {
  const { qc } = play(18, 60); assert.equal(qc.scale, 0.85); assert.ok(qc.floor > 0);
  qc.tick(1 / 60, false, false); assert.equal(qc.floor, 0);
});

// Twelve seconds of a frame that takes 20 ms of script: only a lower tier helps. linkTier's promise is resolved by hand.
function stepper() {
  const applied = [], asked = []; let ready; const w = { n: 240, frameP50: 16.7, frameP95: 33.4, gpuP95: 4, cpuP95: 20 };
  const qc = new QualityController({ perf: { window: () => w }, applyTier: q => applied.push(q), applyScale() {}, linkTier: q => { asked.push(q); return new Promise(r => { ready = r; }); } });
  const run = (s, playing = true) => { for (let t = 0; t < s; t += 1 / 30) qc.tick(1 / 30, playing, false); };
  return { qc, applied, asked, run, ready: async () => { ready(); await new Promise(r => setTimeout(r)); } };
}

test('an automatic step waits until the programs of the next tier are linked', async () => {
  const s = stepper(); s.run(12); assert.deepEqual(s.asked, ['medium']); assert.deepEqual(s.applied, []); assert.equal(s.qc.tier, 'high'); assert.equal(s.qc.scale, 1); // asked once, and nothing else is tried meanwhile
  await s.ready(); assert.deepEqual(s.applied, []); s.run(0.1); assert.deepEqual(s.applied, ['medium']); assert.equal(s.qc.tier, 'medium');
});

test('a pause or a tier picked by hand cancels a step that is still being prepared', async () => {
  const a = stepper(); a.run(12); a.run(0.1, false); await a.ready(); a.run(1); assert.deepEqual(a.applied, []);
  const b = stepper(); b.run(12); b.qc.setTier('low', { manual: true }); await b.ready(); b.run(12); assert.deepEqual(b.applied, ['low']); assert.equal(b.qc.tier, 'low');
});
