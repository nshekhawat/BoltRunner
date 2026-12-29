// Overgrown temple ruins: a dirt track with moss and leaf litter, a river beside it, stone idols, god-rays through the canopy, fireflies, drifting leaves, a distant waterfall.
import { computeNoise } from '../noise.js';
import { TILE, scatter, dome, warp, rgb, rutAt, shoulderAt, treadAt, step, mix, clamp, noiseWH } from '../ground.js';
const LEAF = [[164, 116, 66], [138, 104, 66], [182, 146, 84], [116, 88, 62], [150, 96, 58]]; // fallen leaves on the forest floor
const GLOW = [1.5, 2.6, 0.4]; // sunlight through green leaves is yellow-green
const PH = { hemiI: 0.3, env: 0.95, cloud: 0xe8f0d0, cover: 0.55 };
function tree(ctx, M, h, i) { // buttressed trunk, a few limbs, layered crowns of leaf cards
  const { prim: P, geo: G } = ctx, g = P.group(), R = ctx.rnd(i * 37 + 5); g.add(P.cyl(0.24, 0.55, h, M.bark, 0, h / 2, 0, 9), P.cone(1.1, 1.8, M.bark, 0, 0.8, 0, 7));
  for (let k = 0; k < 4; k++) { const a = k * 1.6 + R(), r = 1.5 + R() * 1.3, y = h * (0.82 + k * 0.08); g.add(G.crown(M.canopy[(i + k) % 2], [2.3 + R(), 1.4 + R() * 0.5, 2.1 + R()], Math.cos(a) * r, y, Math.sin(a) * r, { n: 24, size: 2.5, seed: i * 5 + k })); const l = P.cyl(0.07, 0.16, r * 1.5, M.bark, Math.cos(a) * r * 0.5, y - 0.5, Math.sin(a) * r * 0.5, 5); l.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); g.add(l); }
  return g; }
function pillar(ctx, M, h, broken) { // weathered drums on a plinth, ivy climbing one side
  const { prim: P, geo: G } = ctx, g = P.group(), n = Math.max(1, Math.round(h / 1.1)); g.add(P.box(1.2, 0.4, 1.2, M.stone, 0, 0.2, 0));
  for (let k = 0; k < n; k++) { const m = P.cyl(0.43, 0.45, h / n - 0.05, M.stone, (k % 2) * 0.04, 0.4 + (k + 0.5) * h / n, (k % 3) * 0.03, 14); m.rotation.y = k; g.add(m); }
  if (broken) g.add(G.rock(M.stone, [0.45, 0.3, 0.45], 0, 0.4 + h, 0, { seed: n + 3, detail: 2 }), G.rock(M.stone, [0.6, 0.35, 0.5], 1.2, 0.15, 0.4, { seed: n + 9, detail: 2 })); else g.add(P.box(1.25, 0.35, 1.25, M.stone, 0, 0.4 + h + 0.17, 0));
  g.add(G.crown(M.ivy, [0.6, h * 0.28, 0.6], 0.12, 0.4 + h * 0.5, 0.15, { n: 18, size: 0.62, seed: n })); return g; }
const fallen = (ctx, M, i) => { const { prim: P, geo: G } = ctx, g = P.group(), R = ctx.rnd(i * 13 + 7), l = 1.4 + R(); // a dead branch with its stubs, mushrooms beside it
  g.add(P.cyl(0.05, 0.09, l, M.bark, 0, 0.08, 0, 7).rotateZ(Math.PI / 2 + 0.04)); for (const x of [-0.3, 0.25]) { const s = P.cyl(0.018, 0.04, 0.5, M.bark, x * l, 0.2, 0.06, 5); s.rotation.set(0.5, 0, x * 2); g.add(s); } for (let k = 0; k < 3; k++) { const h = 0.1 + R() * 0.14, x = (R() - 0.5) * l * 0.7, z = 0.16 + R() * 0.12; g.add(P.cyl(0.02, 0.028, h, M.shroom, x, h / 2, z, 6), P.sphere(0.06 + R() * 0.03, M.shroomCap, x, h, z, 6)); g.children.at(-1).scale.y = 0.6; } g.rotation.y = R() * 3; const o = P.group(); o.add(g); return o; };
const mossyRock = (ctx, M, i) => { const G = ctx.geo; return ctx.prim.group().add(G.rock(M.stone, [1.1, 0.8, 0.9], 0, 0.35, 0, { seed: i + 2 }), G.rock(M.moss, [0.8, 0.35, 0.7], -0.1, 0.85, 0, { seed: i + 12, detail: 2 }), G.crown(M.ivy, [0.7, 0.3, 0.6], 0.4, 0.45, 0.5, { n: 9, size: 0.6, seed: i })); };
export default {
  id: 'jungle', displayName: 'Temple Jungle', tagline: 'Mossy ruins, fireflies and golden light',
  palette: { sky: 0x9fd0b0, fog: 0x86a888, ground: 0x4a6a3a, accent: 0xffc040, rim: 0xfff0b0, obstacleTints: [0xffffff, 0xe8f0d8, 0xd8e8c8] },
  lighting: { keyColor: 0xfff0c0, keyIntensity: 1.6, hemiSky: 0x80c080, hemiGround: 0x203020, fogDensity: 0.011, exposure: 1.05, bloomThreshold: 1.5, sunAz: -0.75 },
  startPhase: 2,
  dayNight: [ // misty dawn, bright noon with god-rays, golden dusk, blue-green night full of fireflies
    { ...PH, top: 0x6a90a8, horizon: 0xd0e0c0, fog: 0xa8c0a8, sun: 0xffe0c0, sunI: 2.4, hemiSky: 0xa0c0b0, hemiGround: 0x304030, env: 1.08, elev: 0.18, stars: 0, shafts: 0.6, eyeLight: 2, trail: 1.0 },
    { ...PH, top: 0x3f8fb8, horizon: 0xcfe0c0, fog: 0xa9c0a0, sun: 0xffedc0, sunI: 5.2, hemiSky: 0x90d090, hemiGround: 0x203820, hemiI: 0.55, env: 0.8, elev: 0.75, stars: 0, shafts: 0.22, eyeLight: 0, trail: 0.8 },
    { ...PH, top: 0x4090d4, horizon: 0xff8830, fog: 0xc08c68, sun: 0xffa84c, sunI: 8.6, hemiSky: 0x88a4d0, hemiGround: 0x40341c, hemiI: 0.3, env: 0.71, elev: 0.2, sunAz: 0.5, stars: 0, shafts: 0.8, lamps: 0.22, eyeLight: 2, trail: 1.1, cloud: 0xffa098 },
    { ...PH, top: 0x040c12, horizon: 0x10302a, fog: 0x0c1c18, sun: 0x8fb8c0, sunI: 0.4, hemiSky: 0x204838, hemiGround: 0x081008, hemiI: 0.35, env: 0.12, elev: -0.3, stars: 0.9, lamps: 1, fill: 0.38, shafts: 0, eyeLight: 7, trail: 1.6, cloud: 0x102820 },
  ],

  *makeMaterials(ctx) {
    const { S, std, tex: T } = ctx, { canvasTexture, heightToNormal, makeNoiseTexture, clamp255, mix } = T;
    const mossN = makeNoiseTexture(S, { scale: 5, octaves: 4, seed: 51 }), grain = makeNoiseTexture(S, { scale: 40, octaves: 2, seed: 52 });
    const stoneMap = canvasTexture(S, (x, y) => { const i = y * S + x, m = mossN[i] > 0.55 ? (mossN[i] - 0.55) * 2.2 : 0, g = grain[i]; return [clamp255(mix(120 + g * 30, 60, m)), clamp255(mix(118 + g * 30, 110, m)), clamp255(mix(105 + g * 25, 40, m))]; });
    const stoneNormal = heightToNormal(mossN.map((v, i) => v * 0.5 + grain[i] * 0.5), S, 2.0); yield;
    const mossMap = canvasTexture(S, (x, y) => { const i = y * S + x, m = mossN[i], g = grain[i]; return [clamp255(30 + m * 62 + g * 26), clamp255(52 + m * 78 + g * 34), clamp255(18 + m * 34 + g * 14)]; });
    const barkN = makeNoiseTexture(S, { scale: 3, octaves: 4, seed: 53, stretchY: 10 });
    const barkMap = canvasTexture(S, (x, y) => { const h = barkN[y * S + x]; return [clamp255(mix(60, 110, h)), clamp255(mix(40, 75, h)), clamp255(mix(25, 45, h))]; });
    const barkNormal = heightToNormal(barkN, S, 2.5); yield;
    const leaves = seed => T.cardTexture(S, (g, n) => { const R = ctx.rnd(seed); for (let i = 0; i < 95; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * n * 0.4, x = n / 2 + Math.cos(a) * r, y = n / 2 + Math.sin(a) * r, l = 13 + R() * 15, k = 0.45 + 0.6 * i / 95; g.save(); g.translate(x, y); g.rotate(a + (R() - 0.5) * 1.8); g.fillStyle = `rgb(${(72 + R() * 44) * k | 0},${(112 + R() * 44) * k | 0},${(36 + R() * 22) * k | 0})`; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * 0.55, l, 0); g.quadraticCurveTo(0, l * 0.55, -l, 0); g.fill(); g.strokeStyle = `rgba(190,205,120,${0.35 * k})`; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); g.restore(); } }, [52, 80, 28]);
    const leafA = leaves(3); yield; const leafB = leaves(17); yield;
    const frond = T.cardTexture(S, (g, n) => { const R = ctx.rnd(8); for (let f = 0; f < 7; f++) { const tx = n * (0.06 + f * 0.147), ty = n * (0.08 + Math.abs(f - 3) * 0.11), c = 0.7 + R() * 0.4; for (let t = 0; t <= 1; t += 0.035) { const q = 1 - t, x = q * q * n / 2 + 2 * q * t * (n / 2 + (tx - n / 2) * 0.35) + t * t * tx, y = q * q * n + 2 * q * t * n * 0.3 + t * t * ty, l = Math.sin(Math.min(1, t * 1.05 + 0.06) * 3.1) * 25 + 2; g.strokeStyle = `rgb(${66 * c | 0},${118 * c | 0},${40 * c | 0})`; g.lineWidth = 3.6; g.beginPath(); g.moveTo(x - l, y + l * 0.45); g.lineTo(x, y); g.lineTo(x + l, y + l * 0.45); g.stroke(); } } }, [58, 100, 36]); yield;
    const fall = canvasTexture(64, (x, y, u, v) => { const streak = 0.6 + 0.4 * Math.sin(u * 40 + v * 3); return [230, 240, 255, clamp255(streak * 210 * (0.6 + 0.4 * Math.sin(v * 12)))]; });
    return {
      stone: std({ map: stoneMap, normalMap: stoneNormal, roughness: 0.95 }), moss: std({ map: mossMap, color: 0xe8ffc8, normalMap: stoneNormal, roughness: 1 }),
      bark: std({ map: barkMap, normalMap: barkNormal, roughness: 0.9 }), canopy: [ctx.leafy(leafA, { wind: 0.16, glow: GLOW }), ctx.leafy(leafB, { wind: 0.16, color: 0xd8e8b0, glow: GLOW })], ivy: ctx.leafy(leafB, { wind: 0.02, color: 0xc8dca8, glow: GLOW }),
      hill: [0xffffff, 0xe8f0e0, 0xd8e8d8].map(c => std({ color: c, roughness: 1, map: mossMap, normalMap: stoneNormal, vertexColors: true })),
      water: std({ map: fall, color: 0xdff4ff, emissive: 0x88b0c0, emissiveIntensity: 0.3, transparent: true, opacity: 0.85, roughness: 0.3 }),
      fern: ctx.leafy(frond, { wind: 0.07, color: 0xb0a890, glow: GLOW }),
      log: std({ map: barkMap, normalMap: barkNormal, roughness: 0.9 }),
      idol: std({ map: stoneMap, normalMap: stoneNormal, color: 0xb0a890, roughness: 0.9 }), idolEye: std({ color: 0xffc040, emissive: 0xffa020, emissiveIntensity: 1.5 }),
      parrot: [0xff3030, 0x30a0ff, 0xffd020].map(c => std({ color: c, roughness: 0.7 })), beak: std({ color: 0x303030, roughness: 0.6 }),
      shroom: std({ color: 0xe0d0a0, roughness: 0.8 }), shroomCap: std({ color: 0xd04060, roughness: 0.7 }), spores: ctx.puffy(0xc8f090, 0.7),
      boulder: std({ map: stoneMap, normalMap: stoneNormal, color: 0x9a9080, roughness: 1 }),
      crystal: std({ color: 0x80ffd0, emissive: 0x30c090, emissiveIntensity: 0.5, roughness: 0.2, metalness: 0.1 }),
      vine: std({ color: 0x60ff60, emissive: 0x30c030, emissiveIntensity: 1.2, roughness: 0.6 }), firefly: std({ color: 0xffffa0, emissive: 0xffff60, emissiveIntensity: 3 }),
    };
  },

  ground: { // forest floor: packed earth, moss cushions, leaf litter, half-buried stones. A slow brown river runs beside the track, two shallow streams cross it
    surface: { relief: 2.2, swell: 0.5, wetTint: 0x55504a, damp: 0.42, water: { mid: -13.2, half: 5.2, level: -0.22, depth: 1.3, color: 0x232011, fords: [52, 148, 4.2] } }, bump: 0.34, levels: [-0.1, 0.4],
    *field(o, S) {
      const g = computeNoise(S, { scale: 36, octaves: 4, seed: 62 }), wide = computeNoise(S, { scale: 3, octaves: 4, seed: 65 }), bend = computeNoise(S, { scale: 4, octaves: 4, seed: 67 }), moss = warp(computeNoise(S, { scale: 5, octaves: 5, seed: 61 }), wide, bend, S, 0.5); yield;
      const leaf = scatter(S, S, TILE, TILE, 71, 900, 0.045, 0.1, 1.9), stone = scatter(S, S, TILE, TILE, 72, 46, 0.05, 0.19, 1.3); yield;
      for (let i = 0; i < S * S; i++) {
        const m = step(0.45, 0.6, moss[i] + (g[i] - 0.5) * 0.2), l = leaf.d[i] > 0 ? Math.min(1, leaf.d[i] * 6) * (1 - m * 0.75) : 0, s = dome(stone.d[i], (g[i] - 0.5) * 1.6), n = 0.5 + g[i] * 0.95;
        o.H[i] = 0.34 + (wide[i] - 0.5) * 0.6 + m * 0.14 * n + (g[i] - 0.5) * 0.3 + l * 0.05 + s * 0.3; o.Q[i] = s > 0.2 ? 0.9 : 0.97;
        rgb(o, i, mix(132, 100, m), mix(106, 118, m), mix(78, 60, m), n);
        if (l > 0) { const L = LEAF[(leaf.id[i] * 5) | 0], k = l * 0.85, v = 0.7 + leaf.id[i] * 0.5 + (leaf.d[i] - 0.4) * 0.35, c = o.C; c[i * 3] = mix(c[i * 3], L[0] * v, k); c[i * 3 + 1] = mix(c[i * 3 + 1], L[1] * v, k); c[i * 3 + 2] = mix(c[i * 3 + 2], L[2] * v, k); }
        if (s > 0.05) { const v = 0.55 + stone.id[i] * 0.4 + g[i] * 0.4, k = Math.min(1, s * 2.5), c = o.C; c[i * 3] = mix(c[i * 3], 118 * v, k); c[i * 3 + 1] = mix(c[i * 3 + 1], 110 * v, k); c[i * 3 + 2] = mix(c[i * 3 + 2], 94 * v, k); }
      }
    },
  },
  lane: { // a churned mud track: two ruts with tread marks, clods pushed up beside them
    width: 4.2, bump: 0.4, levels: [0.24, 0.5],
    *field(o, W, H, w) {
      const n = noiseWH(W, H, { scale: 7, octaves: 5, seed: 64 }), f = noiseWH(W, H, { scale: 40, octaves: 3, seed: 66 }), clod = scatter(W, H, TILE, w, 73, 640, 0.025, 0.1, 1.25); yield;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const k = j * W + i, x = i / W * TILE, y0 = (j / H - 0.5) * w, y = y0 + (n[k] - 0.5) * 0.34, r = rutAt(y, 0.66, 0.27), sh = shoulderAt(y, 0.66, 0.27), t = treadAt(x, y, 0.24) * r, c = dome(clod.d[k], (f[k] - 0.5) * 1.8) * (1 - r * 0.8);
        o.H[k] = clamp(0.56 + (n[k] - 0.5) * 0.5 + (f[k] - 0.5) * 0.18 + sh * 0.13 - r * 0.42 + t * 0.09 + c * 0.24); o.Q[k] = 0.96;
        const v = 0.62 + n[k] * 0.5 + f[k] * 0.35 + sh * 0.12 + c * 0.14; rgb(o, k, 132, 100, 68, v);
        o.A[k] = step(0.0, 0.55, w / 2 - Math.abs(y0) + (n[k] - 0.62) * 1.3);
      }
    },
  },

  parallax: [
    { speedFactor: 0.3, y: 0, z: -30, front: 1, len: 200, makeLayer(ctx, M) { const { prim: P } = ctx, g = P.group(), rnd = ctx.rnd(11); let x = 0, i = 0; // ruined temple colonnade
      while (x < 190) { const p = pillar(ctx, M, 3 + rnd() * 4, rnd() < 0.4); p.position.x = x; g.add(p); if (i % 4 === 0) { for (let b = 0; b < 7; b++) g.add(P.box(1.5, 0.75, 1.1, M.stone, x + 1.6 + (b % 4) * 1.55 + (b > 3 ? 0.7 : 0), 0.4 + (b > 3 ? 0.78 : 0), (b % 2) * 0.1)); } x += 5 + rnd() * 9; i++; } return g; } },
    { speedFactor: 0.15, y: 0, z: -62, len: 220, makeLayer(ctx, M) { const { prim: P } = ctx, g = P.group(), rnd = ctx.rnd(12); let x = 0, i = 0; // big trees and one waterfall
      while (x < 210) { const t = tree(ctx, M, 8 + rnd() * 6, i); t.position.x = x; g.add(t); x += 7 + rnd() * 8; i++; }
      g.add(ctx.geo.rock(M.stone, [11, 17, 7], 94, 5, -9, { seed: 5, detail: 4, uv: 0.12 }), ctx.geo.rock(M.stone, [10, 15, 7], 107, 5, -8, { seed: 8, detail: 4, uv: 0.12 })); const fall = P.plane(3.5, 16, M.water, 100, 9, -2.9); /* up to 17: above that there is sky between the rocks */ fall.name = 'fall'; g.add(fall); return g; },
      update: (L, dt) => { (L.fall ??= L.a.getObjectByName('fall')).material.map.offset.y -= dt * 0.8; } }, // one shared material: scroll it once
    { speedFactor: 0.07, y: -1, z: -108, len: 260, makeLayer(ctx, M) { const { geo: G } = ctx; return ctx.prim.group().add(G.range(M.hill[0], { len: 260, depth: 50, nx: 170, nz: 16, uv: 0.07, height: (u, d) => G.step(0, 0.5, d) * (12 + 44 * G.fbm(u, d * 0.3, { scale: 5, octaves: 5, seed: 13 }) ** 1.4), color: (c, y) => c.setScalar(0.75 + y * 0.012) })); } },
  ],
  props: [ // near bank, river, far bank. Only what is low (about 6 u right behind the water, 10 u at the columns, RIVER_LIFT included) can be seen in the river from the chase camera
    { every: [1.8, 4], z: [-6.2, -2.6], scale: [0.5, 1.1], cover: true, make: (ctx, M, i) => ctx.prim.group().add(ctx.geo.tuft(M.fern, 1.9, 1.15, 3, i, 0.1)) },
    { every: [3.4, 6], z: [2.7, 5], scale: [0.35, 0.65], cover: true, make: (ctx, M, i) => ctx.prim.group().add(ctx.geo.tuft(M.fern, 1.7, 0.9, 2, i + 50, 0.1)) },
    { every: [1.6, 5], z: [-23, -19.4], scale: [0.8, 1.7], cover: true, make: (ctx, M, i) => ctx.prim.group().add(ctx.geo.tuft(M.fern, 1.9, 1.15, 3, i + 90, 0.1)) },
    { every: [3, 6], z: [-5.4, -2.7], scale: [0.7, 1.4], cover: true, make: (ctx, M, i) => i % 3 ? ctx.geo.pebbles(M.stone, 4, 0.22, 0.7, i + 3) : fallen(ctx, M, i) },
    { every: [5, 9], z: [2.8, 5.4], scale: [0.5, 1], cover: true, make: (ctx, M, i) => i % 3 ? ctx.geo.pebbles(M.stone, 3, 0.2, 0.6, i + 90) : fallen(ctx, M, i) },
    { every: [44, 74], z: [-6.1, -5], gaps: true, make: (ctx, M, i) => tree(ctx, M, 7.5 + i % 3, i + 40) }, // close enough for their evening shadows to cross the track
    { every: [18, 34], z: [-26, -20.6], gaps: true, make: (ctx, M, i) => tree(ctx, M, 7.5 + i % 3, i + 60) },
    { every: [18, 36], z: [-24, -20.2], scale: [0.42, 0.56], make: (ctx, M, i) => tree(ctx, M, 7.5, i + 80) }, // young ones, whole in the reflection
    { every: [26, 52], z: [-22.5, -20.4], make: (ctx, M, i) => pillar(ctx, M, 1.8 + (i % 3) * 1.2, true) },
    { every: [18, 40], z: [-5.8, -3.8], scale: [0.6, 1.1], make: mossyRock },
    { every: [16, 40], z: [-17.5, -9.5], scale: [1.1, 2], shade: 0, make: mossyRock }, // in the river: they stand on its bed
  ],
  particles: {
    ambient: [
      { count: 60, color: 0xffff80, size: 0.1, opacity: 0.7, additive: true, vel: [-0.3, 0.2, 0], sway: 1.2, scroll: 0.7, blink: { rate: 2.1, phase: 0 }, area: { x: [-10, 36], y: [0.5, 5], z: [-12, -1.5] } },
      { count: 60, color: 0xd0ff70, size: 0.1, opacity: 0.7, additive: true, vel: [-0.2, 0.1, 0], sway: 1.2, scroll: 0.7, blink: { rate: 1.7, phase: 2.1 }, area: { x: [-10, 36], y: [0.5, 5], z: [-12, -1.5] } },
      { count: 60, color: 0xffe0a0, size: 0.1, opacity: 0.7, additive: true, vel: [-0.4, 0.3, 0], sway: 1.2, scroll: 0.7, blink: { rate: 2.6, phase: 4.2 }, area: { x: [-10, 36], y: [0.5, 5], z: [-12, -1.5] } },
      { count: 90, color: 0x90c050, size: 0.12, opacity: 0.8, vel: [-1.2, -0.9, 0], sway: 1.6, scroll: 0.6, area: { x: [-10, 40], y: [0, 12], z: [-14, -1.5] } }, // drifting leaves
    ],
    impact: { colors: [0x8fd060, 0xffc040, 0x604020], n: 40, speed: 9, gravity: -30, life: 0.7 },
    ground: { // mud: heavy clods beside the wet ruts, dust and crumbs where it has dried, clear water in the fords
      soil: 0x4a3a2a, dry: { colors: [0xb8a488, 0x94846c], drops: 0, clumps: 2.5, mist: 2.2 }, wet: { colors: [0x3e3126, 0x2c241c, 0x5a4a3a], drops: 12, clumps: 9, mist: 0.3 }, flood: { colors: [0xd8e4e4, 0xffffff, 0xb8c8c0], drops: 30, clumps: 0, mist: 1.2 },
    },
  },
  obstacles: { // mossy log · stone idol · fallen trunk · parrot flock · spore geyser · rolling boulder
    small: { impact: 'wood', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); const t = ctx.geo.log(M.log, 0.46, 1.15, 2, 0, 0.45, 0); t.rotation.y = Math.PI / 2; g.add(t, P.cyl(0.07, 0.1, 0.24, M.log, 0.36, 0.72, 0.2, 7).rotateZ(-0.7), ctx.geo.rock(M.moss, [0.34, 0.14, 0.4], -0.02, 0.86, -0.05, { seed: 3, detail: 2 })); for (const [y, z] of [[0.3, 0.32], [0.42, 0.1], [0.36, -0.18]]) g.add(P.cyl(0.12, 0.05, 0.05, M.shroomCap, -0.42, y, z, 10)); return g; } },
    tall: { impact: 'stone', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); const B = (w, h, d, x, y, z, ry = 0, rz = 0) => { const b = P.box(w, h, d, M.idol, x, y, z); b.rotation.set(0, ry, rz); g.add(b); }; // a squatting figure with its hands on its belly, and a face on both the side it shows the camera and the one it shows the runner
      B(0.8, 0.14, 0.8, 0, 0.07, 0); B(0.72, 0.12, 0.72, 0, 0.2, 0); B(0.54, 0.5, 0.5, 0, 0.55, 0); B(0.62, 0.34, 0.54, 0, 0.92, 0); g.add(P.cyl(0.17, 0.2, 0.12, M.idol, 0, 1.12, 0, 10));
      for (const s of [-1, 1]) { B(0.17, 0.26, 0.3, s * 0.24, 0.39, 0.16); B(0.13, 0.46, 0.2, s * 0.31, 0.84, 0.05, 0, s * 0.1); B(0.24, 0.12, 0.12, s * 0.17, 0.66, 0.27, 0, -s * 0.3); for (let k = 0; k < 3; k++) B(0.04, 0.1, 0.05, s * (0.05 + k * 0.05), 0.63, 0.33); } B(0.1, 0.1, 0.06, 0, 0.82, 0.29, 0, 0.785);
      const face = P.group(); { const F = (w, h, d, x, y, z, m = M.idol) => face.add(P.box(w, h, d, m, x, y, z)); F(0.6, 0.11, 0.1, 0, 1.63, 0.3); F(0.12, 0.26, 0.14, 0, 1.46, 0.32); F(0.2, 0.08, 0.16, 0, 1.35, 0.32); F(0.42, 0.05, 0.1, 0, 1.29, 0.28); F(0.38, 0.05, 0.09, 0, 1.19, 0.28); for (let k = 0; k < 5; k++) F(0.055, 0.07, 0.07, -0.14 + k * 0.07, 1.24, 0.28); for (const s of [-1, 1]) { face.add(P.sphere(0.075, M.idolEye, s * 0.16, 1.52, 0.27, 8)); F(0.17, 0.05, 0.1, s * 0.16, 1.42, 0.29); } }
      B(0.6, 0.52, 0.52, 0, 1.44, 0); g.add(face); const side = face.clone(); side.rotation.y = -Math.PI / 2; side.position.x = 0.02; side.scale.z = 1.04; g.add(side); for (const s of [-1, 1]) g.add(P.cyl(0.11, 0.11, 0.07, M.idol, 0, 1.42, s * 0.29, 10).rotateX(Math.PI / 2)); B(0.68, 0.09, 0.62, 0, 1.73, 0); for (let k = -2; k <= 2; k++) B(0.11, 0.2 - Math.abs(k) * 0.035, 0.5, k * 0.125, 1.82 - Math.abs(k) * 0.02, 0, 0, -k * 0.1);
      g.add(ctx.geo.rock(M.moss, [0.2, 0.07, 0.22], -0.18, 1.8, 0.1, { seed: 5, detail: 2 }), ctx.geo.rock(M.moss, [0.2, 0.08, 0.2], 0.22, 0.26, 0.26, { seed: 8, detail: 2 })); return g; } },
    wide: { impact: 'wood', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); g.add(ctx.geo.log(M.log, 0.55, 2.4, 5, 0, 0.58, 0), P.cyl(0.1, 0.17, 0.5, M.log, 0.6, 1.0, 0.1, 9).rotateZ(-0.5), P.cyl(0.05, 0.09, 0.4, M.log, -0.2, 0.75, 0.56, 7).rotateX(1.1),  ctx.geo.rock(M.moss, [0.5, 0.16, 0.42], -0.45, 1.05, 0.05, { seed: 4, detail: 2 }), P.box(0.6, 0.2, 0.9, M.log, -1.0, 0.1, 0)); return g; } },
    flyer: { impact: 'flap', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); [[0, 0, 0, 0], [-0.18, 0.22, -0.3, 1], [0.16, -0.2, 0.3, 2]].forEach(([x, y, z, c]) => { const b = P.group(); b.position.set(x, y, z);
        const breast = P.sphere(0.15, M.parrot[c], 0.02, 0, 0, 12), beak = P.cone(0.042, 0.13, M.beak, -0.29, 0.06, 0, 8); breast.scale.set(1.35, 0.9, 0.85); beak.rotation.z = Math.PI * 0.62; b.add(breast, P.sphere(0.1, M.parrot[(c + 1) % 3], -0.19, 0.085, 0, 10), beak); for (const s of [-1, 1]) b.add(P.sphere(0.02, M.beak, -0.235, 0.115, s * 0.078, 6)); for (const s of [-1, 0, 1]) { const t = P.box(0.3, 0.014, 0.045, M.parrot[(c + 2 + (s ? 0 : 1)) % 3], 0.3, -0.015, s * 0.035); t.rotation.set(0, -s * 0.12, -0.1); b.add(t); }
        for (const side of [-1, 1]) { const w = ctx.geo.wing(M.parrot[(c + 1) % 3], 0.22, 0.36, side, 4, 0.02); w.position.y = 0.05; w.name = 'flap'; w.userData.side = side; w.userData.base = -side * 0.6; b.add(w); } g.add(b); }); return g; } },
    hazard: { impact: 'thud', makeMesh: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(); [[-0.35, 0.3], [0.2, 0.42], [0.45, 0.22]].forEach(([x, h]) => g.add(P.cyl(0.08, 0.1, h, M.shroom, x, h / 2, 0, 8), P.sphere(0.2, M.shroomCap, x, h, 0, 8)));
      const plume = ctx.geo.smoke(M.spores, 1.2, 1.65, 0.35); void THREE; plume.name = 'plume'; plume.userData.noOutline = true; g.add(plume); return g; } },
    chaser: { impact: 'stone', makeMesh: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(), r = P.group(); r.name = 'roll'; r.position.y = 0.55; void THREE; r.add(ctx.geo.rock(M.boulder, [0.56, 0.56, 0.56], 0, 0, 0, { seed: 6, amp: 0.3, uv: 0.9 })); g.add(r); return g; } },
  },
  pickup: { makePickupShell: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(); // crystal petals around the core, wrapped in a glowing vine; fireflies orbit it
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), M.crystal); c.scale.set(0.5, 1.6, 0.5); c.position.set(Math.cos(i * 1.57) * 0.76, 0, Math.sin(i * 1.57) * 0.76); c.rotation.z = Math.cos(i * 1.57) * 0.4; c.rotation.x = -Math.sin(i * 1.57) * 0.4; c.userData.noOutline = true; g.add(c); }
    for (const tilt of [0.3, -0.3]) { const vine = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.03, 6, 32), M.vine); vine.lookAt(ctx.viewDir); vine.rotateX(tilt); vine.userData.noOutline = true; g.add(vine); } // glowing vine loops, facing the camera
    for (let i = 0; i < 3; i++) { const f = P.sphere(0.045, M.firefly, Math.cos(i * 2.1) * 0.85, Math.sin(i * 1.3) * 0.4, Math.sin(i * 2.1) * 0.85, 6); f.userData.noOutline = true; g.add(f); } return g; } },
  chunkWeights: { timing: 1.4, rhythm: 1, jump: 0.8 }, // boulders and geysers: timing
  audio: { musicPreset: 'jungle', impactTimbre: 'wood', footstepTimbre: 'soft' },
  robotAccent: { emissive: 0x7dff7a, trailColor: 0x9dff8a },
};
