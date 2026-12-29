import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WET, FLAT, WET_GLSL, RELIEF_GLSL, buildGroundSync, makeWetAt, reliefAt, landOf, fordGap, slowNoise, sample } from '../src/ground.js';
import { BIOMES, BIOME_IDS } from '../src/biomes/registry.js';

const S = 128, noise = slowNoise(), maps = Object.fromEntries(BIOME_IDS.map(id => [id, buildGroundSync(BIOMES[id], S)])), wetAt = Object.fromEntries(BIOME_IDS.map(id => [id, makeWetAt(BIOMES[id], maps[id], noise)]));
const RUT = { jungle: 0.66, desert: 0.56, city: 0.78, frostpeak: 0.52 }; // distance of a rut from the middle of the lane
// Mean of one map channel along the lane at `y` units from its middle.
const along = (id, map, c, y) => { const L = maps[id].lane, w = BIOMES[id].lane.width; let s = 0; for (let i = 0; i < 64; i++) s += sample(L[map], L.w, L.h, i / 64, 0.5 + y / w, 4, c); return s / 64 / 255; };

test('ground maps: six per world, right sizes, unit normals, and both edges of a tile meet', () => {
  for (const id of BIOME_IDS) for (const [k, m] of Object.entries(maps[id])) {
    assert.deepEqual([m.w, m.h], k === 'lane' ? [S * 2, S / 2] : [S, S]); for (const a of [m.color, m.normal, m.pack]) assert.equal(a.length, m.w * m.h * 4);
    let seam = 0, inner = 0;
    for (let y = 0; y < m.h; y++) { const i = y * m.w * 4; seam += Math.abs(m.pack[i + 2] - m.pack[i + (m.w - 1) * 4 + 2]); inner += Math.abs(m.pack[i + (m.w >> 1) * 4 + 2] - m.pack[i + ((m.w >> 1) - 1) * 4 + 2]); }
    assert.ok(seam < inner * 3 + m.h, `${id} ${k}: the height jumps at the seam (${seam} against ${inner} inside)`);
    for (let i = 0; i < m.normal.length; i += 404) { const [x, y, z] = [0, 1, 2].map(c => m.normal[i + c] / 127.5 - 1); assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 0.03, `${id} ${k}: normal is not unit length`); }
  }
});

test('a rut is one thing in every map: lower, darker and more occluded than the middle of the track', () => {
  for (const id of BIOME_IDS) for (const side of [-1, 1]) {
    const r = RUT[id] * side; assert.ok(along(id, 'pack', 2, r) < along(id, 'pack', 2, 0) - 0.1, `${id}: rut is not lower`); assert.ok(along(id, 'pack', 0, r) <= along(id, 'pack', 0, 0) + 0.01, `${id}: rut is not more occluded`);
    if (id !== 'city') assert.ok(along(id, 'color', 0, r) < along(id, 'color', 0, 0), `${id}: rut is not darker`); // the middle of the street is a painted line
  }
});

test('wetAt: in range, repeats every 200 u like the scroll, and worlds are as wet as they should be', () => {
  const share = (id, z) => { let s = 0; for (let i = 0; i < 4000; i++) s += wetAt[id](i * 0.05, z(i)); return s / 4000; }, off = i => -3 - (i * 0.618 % 1) * 9;
  for (const id of BIOME_IDS) for (let i = 0; i < 400; i++) { const x = i * 0.61, z = 3 - i * 0.05, w = wetAt[id](x, z); assert.ok(w >= 0 && w <= 1); assert.ok(Math.abs(w - wetAt[id](x + 200, z)) < 1e-6, `${id}: not periodic at ${x}, ${z}`); }
  const rut = id => share(id, () => WET.laneZ - RUT[id]), mid = id => share(id, () => WET.laneZ);
  assert.ok(rut('jungle') > 0.6, `jungle ruts hold water: ${rut('jungle')}`); assert.ok(rut('jungle') > mid('jungle') + 0.4, 'the crown of the track stays out of it');
  assert.ok(share('desert', off) < 0.05, `the desert is dry: ${share('desert', off)}`); assert.ok(rut('desert') > share('desert', off), 'its few damp patches lie in the tracks');
  for (const id of ['jungle', 'city', 'frostpeak']) { const s = share(id, off); assert.ok(s > 0.04 && s < 0.6, `${id}: ${s} of the ground is wet`); }
});

// The shader's own text, run as JavaScript: vectors become arrays, functions keep their names.
function runGLSL(src, names, env = {}) {
  const js = src.replace(/\/\/.*/g, '').replace(/uniform [^;]*;/g, '').replace(/(?:float|vec2) (\w+)\(([^)]*)\) \{/g, (_, n, p) => `function ${n}(${p.replace(/(?:float|vec[234]) /g, '')}) {`).replace(/float (\w+ =)/g, 'let $1')
    .replace(/vec2\((.*?)\) \+ vec2\((.*?)\);/g, 'add([$1], [$2]);').replace(/vec2\(([^;]*)\);/g, '[$1];').replace(/\b([a-z]\w*)\.([xyzwrgb])\b/gi, (_, v, c) => `${v}[${'xyzw'.indexOf(c) < 0 ? 'rgb'.indexOf(c) : 'xyzw'.indexOf(c)}]`);
  const lib = { ...env, smoothstep: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix: (a, b, t) => a + (b - a) * t, add: (a, b) => [a[0] + b[0], a[1] + b[1]], mod: (a, n) => a - n * Math.floor(a / n), sin: Math.sin, abs: Math.abs, min: Math.min, max: Math.max };
  return new Function(...Object.keys(lib), `${js}\nreturn { ${names} };`)(...Object.values(lib));
}

test('wetAt matches the shader: the GLSL text, run as JavaScript on the same maps, gives the same mask', () => {
  const glsl = runGLSL(WET_GLSL, 'groundRegion, groundFord, groundLevel, groundWet, groundCut, groundLay, groundTurn, laneShift, laneTurn');
  const tex = (u, v) => [sample(noise.r, 256, 256, u, 1 - v, 1, 0), sample(noise.g, 256, 256, u, 1 - v, 1, 0)], mix = (a, b, t) => a + (b - a) * t;
  for (const id of BIOME_IDS) for (let i = 0; i < 700; i++) {
    const x = i * 0.731, z = 2.6 - (i * 0.377) % 14, u = [x / 10, 3 - z / 10], slow = tex(u[0] * 0.05, u[1] * 0.05), mid = tex(u[0] * 0.25 + 0.13, u[1] * 0.25 + 0.13), region = glsl.groundRegion(slow, mid), cut = glsl.groundCut(mid), def = BIOMES[id], ford = glsl.groundFord(x, mid, def.ground.surface.water?.fords ?? [0, 0, 0]);
    const wet = (h, levels) => glsl.groundWet(glsl.groundLevel(region, ford, levels) - h, levels[2] ?? WET.film, 0), two = (m, a, c, p, q) => mix(sample(m[a], m.w, m.h, p[0], p[1], 4, c), sample(m[a], m.w, m.h, q[0], q[1], 4, c), cut) / 255; let want = wet(two(maps[id].ground, 'pack', 2, glsl.groundLay(u), glsl.groundTurn(u)), def.ground.levels);
    const t = 0.5 + (WET.laneZ - z) / def.lane.width; if (t > 0 && t < 1) { const p = [u[0], t + glsl.laneShift(slow, mid)], q = glsl.laneTurn(p, def.lane.turn ?? WET.turn); want = mix(want, wet(two(maps[id].lane, 'pack', 2, p, q), def.lane.levels), two(maps[id].lane, 'color', 3, p, q)); }
    assert.ok(Math.abs(want - wetAt[id](x, z)) < 0.004, `${id} at ${x.toFixed(2)}, ${z.toFixed(2)}: shader ${want}, wetAt ${wetAt[id](x, z)}`);
  }
});

test('the land: reliefAt matches the shader, repeats every 200 u, and is exactly flat where the game is played', () => {
  for (const id of BIOME_IDS) {
    const surf = BIOMES[id].ground.surface, land = landOf(surf), glsl = runGLSL(RELIEF_GLSL, 'relief, riverSide', { uHills: land.hills, uRiver: land.river });
    for (let i = 0; i < 1200; i++) {
      const x = i * 0.377, z = 30 - (i * 1.137) % 170, y = reliefAt(surf, x, z);
      assert.ok(Math.abs(glsl.relief([x, z]) - y) < 1e-6, `${id} at ${x.toFixed(1)}, ${z.toFixed(1)}`); assert.ok(Math.abs(reliefAt(surf, x + 200, z) - y) < 1e-6, `${id}: not periodic at ${x}, ${z}`);
    }
    for (let i = 0; i < 2000; i++) { const x = i * 0.1, z = WET.laneZ + FLAT * (i % 41 / 20 - 1); assert.ok(reliefAt(surf, x, z) === 0, `${id}: not flat at z = ${z}`); for (const far of [4.6, -4.2]) { const y = reliefAt(surf, x, far); assert.ok(y >= 0 && y <= (surf.swell ?? 0) * 1.5, `${id}: ${y} at z = ${far}`); } } assert.ok(FLAT >= BIOMES[id].lane.width / 2, `${id}: the lane is wider than the flat strip`);
  }
});

test('the river: under water between its banks and nowhere near the lane; the two fords cross the whole lane', () => {
  const surf = BIOMES.jungle.ground.surface, W = surf.water; let near = -99, far = 0;
  for (let x = 0; x < 200; x += 0.5) {
    for (let z = 0; z > -24; z -= 0.1) { const under = reliefAt(surf, x, z) < W.level; if (under) { near = Math.max(near, z); far = Math.min(far, z); } }
    assert.ok(reliefAt(surf, x, W.mid) < W.level - 0.8, `the river is deep in the middle at x = ${x}`);
  }
  assert.ok(near < -6.2 && near > -8, `near shore at ${near}`); assert.ok(far < -18 && far > -20.5, `far shore at ${far}`);
  for (const x of W.fords.slice(0, 2)) for (let z = 3; z > -6; z -= 0.25) assert.ok(wetAt.jungle(x, z) > 0.8, `ford at ${x} is dry at z = ${z}`);
  let wet = 0; for (let x = 0; x < 200; x += 0.25) wet += fordGap(surf, x) > 3 ? wetAt.jungle(x, WET.laneZ) / 800 : 0; assert.ok(wet < 0.15, `the crown of the track is dry outside the fords (${wet})`);
});
