import test from 'node:test';
import assert from 'node:assert/strict';
import { getNoise, noiseKey, noting, stats } from '../src/noise.js';

const field = seed => ({ scale: 2, octaves: 1, seed });
function* build(seeds) { for (const s of seeds) { getNoise(16, field(s)); yield; } return 'world'; }
const step = g => { const r = g.next(); return r.done ? r.value : undefined; };

test('two worlds built at the same time each learn only their own noise fields', () => {
  let a, b; const A = noting(build([1, 2, 3]), k => a = k), B = noting(build([7, 8]), k => b = k); let ra, rb;
  for (let i = 0; i < 6; i++) { ra ??= step(A); rb ??= step(B); }
  assert.equal(ra, 'world'); assert.equal(rb, 'world');
  assert.deepEqual(a, [1, 2, 3].map(s => noiseKey(16, field(s)))); assert.deepEqual(b, [7, 8].map(s => noiseKey(16, field(s))));
});

test('a finished build drops its own fields and leaves those of the other', () => {
  const A = noting(build([4]), () => {}), B = noting(build([5, 5]), () => {}); step(B); while (step(A) === undefined);
  const { hits, misses } = stats; step(B); assert.equal(stats.hits, hits + 1); assert.equal(stats.misses, misses); // field 5 is still there
  while (step(B) === undefined); getNoise(16, field(5)); assert.equal(stats.misses, misses + 1); // and gone after its own build
});
