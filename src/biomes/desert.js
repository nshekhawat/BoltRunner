// Desert canyon: the v1 world. Sand, terracotta mesas, warm sun, dust motes.
import { computeNoise } from '../noise.js';
import { TILE, scatter, dome, warp, rgb, rutAt, shoulderAt, treadAt, step, mix, clamp, noiseWH } from '../ground.js';
const PH = { hemiI: 0.35, env: 1.0, cover: 0.45, shafts: 0 };
// Cactus roughly w wide and h tall (obstacles are fitted to their archetype box) with `arms` side arms. Origin on the ground.
function cactus(ctx, M, w, h, arms) {
  const { prim: P, geo: G } = ctx, g = P.group(), r = arms ? w * 0.2 : w * 0.48, ar = r * 0.72;
  g.add(G.ribbed(M.cactus, r, h, arms ? 12 : 16));
  for (let i = 0; i < arms; i++) { const s = i % 2 ? 1 : -1, ay = h * (0.36 + i * 0.13), ax = s * (w / 2 - ar); g.add(P.sphere(ar, M.cactus, ax, ay, 0, 10), P.cyl(ar * 0.85, ar * 0.9, Math.abs(ax), M.cactus, ax / 2, ay, 0, 10).rotateZ(Math.PI / 2), G.ribbed(M.cactus, ar, h * 0.36, 9, ax, ay, 0)); }
  if (arms === 0) for (let i = 0; i < 5; i++) g.add(P.cone(r * 0.17, r * 0.34, M.flower, Math.cos(i * 1.26) * r * 0.3, h * 0.99, Math.sin(i * 1.26) * r * 0.3, 6));
  return g;
}
export default {
  id: 'desert', displayName: 'Sunset Canyon', tagline: 'Dust, mesas and a big orange sun',
  palette: { sky: 0x8fbde8, fog: 0xd2c0a4, ground: 0xd8a878, accent: 0xff8a3d, rim: 0x1a1020, obstacleTints: [0xffffff, 0xf0d8c8, 0xd8c0b0] },
  lighting: { keyColor: 0xfff0d0, keyIntensity: 2.0, hemiSky: 0xbfdfff, hemiGround: 0xc9915a, fogDensity: 0.0085, exposure: 1.0, bloomThreshold: 2.1, sunAz: 0.12 },
  startPhase: 2,
  dayNight: [ // dawn, noon, dusk, night
    { ...PH, top: 0x4a74b8, horizon: 0xf2b27c, fog: 0xe0a676, sun: 0xffb469, sunI: 8.4, hemiSky: 0xb0b8ff, hemiGround: 0xa07050, elev: 0.2, stars: 0, eyeLight: 1,  trail: 1.0, cloud: 0xffd0b8 },
    { ...PH, top: 0x1e5fc8, horizon: 0x8fbde8, fog: 0xd2c0a4, sun: 0xfff0d0, sunI: 3.2, hemiSky: 0xbfdfff, hemiGround: 0xc9915a, hemiI: 0.55, env: 0.6, elev: 0.8, stars: 0, eyeLight: 0, trail: 0.8, cloud: 0xffffff },
    { ...PH, top: 0x3f8ed8, horizon: 0xff7e2a, fog: 0xd8957a, sun: 0xffa04a, sunI: 10, hemiSky: 0x8ea6e0, hemiGround: 0xa8683c, hemiI: 0.34, env: 0.75, elev: 0.2, sunAz: 0.5, stars: 0, shafts: 0.5, lamps: 0.22, eyeLight: 2, trail: 1.0, cloud: 0xff9a9a, cover: 0.55 },
    { ...PH, top: 0x050818, horizon: 0x18244e, fog: 0x121a36, sun: 0x8fa8ff, sunI: 1, hemiSky: 0x2a3a70, hemiGround: 0x101020, hemiI: 0.3, env: 0.12, elev: -0.35, stars: 1, lamps: 1, shafts: 0, eyeLight: 8, trail: 1.6, cloud: 0x1e2a50 },
  ],

  *makeMaterials(ctx) {
    const { S, std, tex: T, shared } = ctx, { canvasTexture, heightToNormal, makeNoiseTexture, clamp255, mix, smooth } = T, ST = shared.textures;
    const V2 = (x, y) => new ctx.THREE.Vector2(x, y);
    const rockH = makeNoiseTexture(S, { scale: 5, octaves: 5, seed: 21 });
    const strata = makeNoiseTexture(S, { scale: 3, octaves: 4, seed: 22 });
    const rockMap = canvasTexture(S, (x, y) => { const h = rockH[y * S + x], w = strata[y * S + x], b = 0.5 + 0.5 * Math.sin((y / S * 7 + w * 0.9) * 6.283), b2 = 0.5 + 0.5 * Math.sin((y / S * 19 + w * 1.4) * 6.283), k = 0.3 * b + 0.2 * b2 + 0.5 * h; return [clamp255(mix(112, 214, k)), clamp255(mix(62, 142, k)), clamp255(mix(44, 100, k))]; }); // sedimentary bands
    const rockNormal = heightToNormal(rockH, S, 3.5); yield;
    const ribs = makeNoiseTexture(S, { scale: 8, octaves: 4, seed: 61 });
    const cactusMap = canvasTexture(S, (x, y) => { const r = ribs[y * S + x], spine = (x % 21 < 3 && y % 16 < 3) ? 95 : 0; return [clamp255(66 + r * 46 + spine), clamp255(92 + r * 50 + spine), clamp255(52 + r * 30 + spine * 0.7)]; }); yield;
    const twigs = T.cardTexture(S, (g, n) => { const R = ctx.rnd(5); for (let i = 0; i < 90; i++) { const v = 104 + R() * 103; g.strokeStyle = `rgb(${v * 1.25 | 0},${v | 0},${v * 0.62 | 0})`; g.lineWidth = 1 + R() * 1.8; g.beginPath(); const a = R() * 6.28, r = n * 0.46; g.moveTo(n / 2 + Math.cos(a) * r, n / 2 + Math.sin(a) * r); g.quadraticCurveTo(R() * n, R() * n, n / 2 + Math.cos(a + 2 + R()) * r * R(), n / 2 + Math.sin(a + 2 + R()) * r * R()); g.stroke(); } }, [172, 138, 86]); // pale straw: it has to stand out from the sand at dawn
    const grass = T.cardTexture(S, (g, n) => { const R = ctx.rnd(9); for (let i = 0; i < 60; i++) { const v = 120 + R() * 80, x = n * (0.3 + R() * 0.4); g.strokeStyle = `rgb(${v * 1.12 | 0},${v * 0.95 | 0},${v * 0.55 | 0})`; g.lineWidth = 1.5 + R() * 2.5; g.beginPath(); g.moveTo(x, n); g.quadraticCurveTo(x + (R() - 0.5) * 30, n * 0.5, x + (R() - 0.5) * n * 0.9, n * (0.05 + R() * 0.5)); g.stroke(); } }, [170, 145, 85]); yield;
    return {
      rock: std({ map: rockMap, normalMap: rockNormal, roughness: 0.95, metalness: 0 }), grass: ctx.leafy(grass, { wind: 0.09, glow: [0.5, 0.42, 0.26] }), // dry stalks: straw rather than green, and weak: bright gold belongs to the sparks
      cactus: std({ map: cactusMap, roughness: 0.72 }), spine: std({ color: 0xf5f0d0, roughness: 0.9 }), flower: std({ color: 0xff6aa0, emissive: 0x802040, emissiveIntensity: 0.3 }),
      feather: std({ color: 0x2a1d19, roughness: 0.9 }), skin: std({ color: 0xd86a50, roughness: 0.7 }), beak: std({ color: 0xf0d080, roughness: 0.6 }),
      vent: std({ map: ST.metalMap, roughnessMap: ST.metalRough, normalMap: ST.metalNormal, color: 0x8a8f98, roughness: 1, metalness: 0.9 }),
      dark: std({ color: 0x3b3f4a, roughness: 0.5, metalness: 0.6 }),
      steam: ctx.puffy(0xf4ece0, 0.8),
      weed: ctx.leafy(twigs, { wind: 0, alphaTest: 0.35 }),
      dust: ctx.puffy(0xd8b080, 0.38, true),
      brass: std({ map: ST.metalMap, roughnessMap: ST.metalRough, color: 0xd8a040, roughness: 0.6, metalness: 1 }),
      mesa: [0xffe8d8, 0xf4d8c8, 0xe8ccc0].map(c => std({ color: c, map: rockMap, normalMap: rockNormal, normalScale: V2(0.7, 0.7), roughness: 1, vertexColors: true })),
    };
  },

  ground: { // wind-rippled sand with pebbles; a few damp patches
    surface: { relief: 2.6, swell: 0.5, gain: 1.5, wetTint: 0x64584a, damp: 0.4 }, bump: 0.26, levels: [-0.6, 0.3],
    *field(o, S) {
      const grain = computeNoise(S, { scale: 64, octaves: 3, seed: 11 }), wide = computeNoise(S, { scale: 3, octaves: 4, seed: 12 }), bend = computeNoise(S, { scale: 4, octaves: 3, seed: 13 }), sand = warp(computeNoise(S, { scale: 6, octaves: 5, seed: 3 }), wide, bend, S, 0.45); yield; // bent: a low sun shows every straight line
      const peb = scatter(S, S, TILE, TILE, 74, 260, 0.018, 0.09, 1.3); yield;
      for (let i = 0; i < S * S; i++) {
        const x = i % S / S, y = (i / S | 0) / S, h = sand[i], g = grain[i], rip = Math.sin(((x * 4 + y * 13) + h * 5 + wide[i] * 3) * 6.283) * step(0.5, 0.68, wide[i]), p = dome(peb.d[i], (g - 0.5) * 1.2);
        o.H[i] = 0.42 + (wide[i] - 0.5) * 0.26 + (h - 0.5) * 0.18 + rip * 0.03 + (g - 0.5) * 0.16 + p * 0.34; o.Q[i] = 0.98;
        const d = 1.06 - g * 0.24; rgb(o, i, mix(200, 238, h) * d, mix(148, 184, h) * d, mix(98, 130, h) * d);
        if (p > 0.05) rgb(o, i, 178, 118, 84, 0.62 + peb.id[i] * 0.6);
      }
    },
  },
  lane: { // two shallow wheel tracks in dry dirt
    width: 3, bump: 0.26, levels: [-0.5, 0.38],
    *field(o, W, H, w) {
      const n = noiseWH(W, H, { scale: 7, octaves: 4, seed: 33 }), f = noiseWH(W, H, { scale: 48, octaves: 3, seed: 34 }), clod = scatter(W, H, TILE, w, 75, 420, 0.018, 0.07, 1.3); yield;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const k = j * W + i, x = i / W * TILE, y0 = (j / H - 0.5) * w, y = y0 + (n[k] - 0.5) * 0.2, r = rutAt(y, 0.56, 0.2), sh = shoulderAt(y, 0.56, 0.2), t = treadAt(x, y, 0.2) * r, c = dome(clod.d[k], (f[k] - 0.5) * 1.8) * (1 - r * 0.85);
        o.H[k] = clamp(0.6 + (n[k] - 0.5) * 0.36 + (f[k] - 0.5) * 0.16 + sh * 0.12 - r * 0.34 + t * 0.1 + c * 0.26); o.Q[k] = 0.97;
        rgb(o, k, 196, 140, 94, 0.74 + n[k] * 0.34 + f[k] * 0.16 + sh * 0.08 - r * 0.14 + (c > 0 ? (clod.id[k] - 0.5) * 0.3 : 0));
        o.A[k] = step(0.0, 0.5, w / 2 - Math.abs(y0) + (n[k] - 0.66) * 1.1) * mix(0.55, 1, Math.max(r, sh * 0.8, c));
      }
    },
  },

  // Three strips of eroded tableland. Each is one height field that tiles at `len`: noise picks where a mesa stands, terraces cut its walls.
  parallax: [[-40, 0.3, 11, 0.50], [-72, 0.15, 22, 0.47], [-112, 0.07, 36, 0.45]].map(([z, speedFactor, H, cut], i) => ({
    speedFactor, y: -0.4, z, len: 180,
    makeLayer(ctx, M) {
      const { geo: G } = ctx, g = ctx.prim.group();
      g.add(G.range(M.mesa[i], { len: 180, depth: 26 + i * 8, nx: 190, nz: 18, uv: 0.07 - i * 0.015, height: (u, d) => {
        const n = G.fbm(u, d * 0.16 + 0.1, { scale: 7, octaves: 4, seed: 31 + i * 9 }), r = G.fbm(u, d * 0.3, { scale: 36, octaves: 3, seed: 5 + i }), k = n + (r - 0.5) * 0.09, front = G.step(0, 0.12, d);
        return front * H * (0.16 * G.step(cut - 0.16, cut + 0.02, k) + 0.5 * G.step(cut + 0.01, cut + 0.035, k) + 0.34 * G.step(cut + 0.085, cut + 0.11, k)) + front * r * 1.4; },
        color: (c, y, ny) => c.setScalar(0.72 + 0.34 * G.step(0.35, 0.95, ny)) })); return g;
    },
  })),
  props: [
    { every: [14, 30], z: [-13, -4], scale: [0.9, 1.7], make: (ctx, M, i) => cactus(ctx, M, 0.9, 1.5 + (i % 3) * 0.5, i % 3) },
    { every: [8, 18], z: [-13, -3.4], scale: [0.5, 1.5], make: (ctx, M, i) => { const g = ctx.prim.group(), G = ctx.geo; g.add(G.rock(M.rock, [0.9, 0.62, 0.7], 0, 0.22, 0, { seed: i + 1 }), G.rock(M.rock, [0.34, 0.26, 0.3], 0.95, 0.08, 0.35, { seed: i + 20, detail: 2 }), G.rock(M.rock, [0.2, 0.15, 0.2], -0.8, 0.05, 0.5, { seed: i + 40, detail: 2 })); return g; } },
    { every: [1.4, 3.2], z: [-13, -2.4], scale: [0.6, 1.5], cover: true, make: (ctx, M, i) => ctx.prim.group().add(ctx.geo.tuft(M.grass, 0.9, 0.62, 3, i)) },
    { every: [3, 5], z: [2.4, 5], scale: [0.4, 0.8], cover: true, make: (ctx, M, i) => ctx.prim.group().add(i % 3 ? ctx.geo.tuft(M.grass, 0.8, 0.5, 2, i + 60) : ctx.geo.rock(M.rock, [0.3, 0.2, 0.26], 0, 0.05, 0, { seed: i + 70, detail: 2 })) },
    { every: [2.6, 5.5], z: [-9, -2.6], scale: [0.8, 1.7], cover: true, make: (ctx, M, i) => ctx.geo.pebbles(M.rock, 4, 0.24, 0.8, i + 3) },
    { every: [4, 8], z: [2.7, 5.4], scale: [0.6, 1.2], cover: true, make: (ctx, M, i) => ctx.geo.pebbles(M.rock, 3, 0.2, 0.7, i + 90) },
    { every: [60, 140], z: [-30, -20], shade: 0, make: (ctx, M) => { const g = ctx.prim.group(), m = ctx.geo.smoke(M.dust, 5, 9); m.name = 'devil'; g.add(m); return g; }, update: (g, dt) => { g.rotation.y += dt * 2.5; } }, // dust devil (named: it spins, so it must not be merged into the band)
  ],
  particles: {
    ambient: [{ count: 160, color: 0xfff2d0, size: 0.09, opacity: 0.5, vel: [-0.4, 0, 0], sway: 0.3, area: { x: [-10, 30], y: [0, 8], z: [-8, 8] } }],
    impact: { colors: [0xffd060, 0xff8a30, 0xfff0a0], n: 40, speed: 9, gravity: -30, life: 0.7 },
    ground: { // sand and dust; dark mud in the few damp patches
      soil: 0xa8683c, dry: { colors: [0xecd2b4, 0xdcb894, 0xf4e0c8], drops: 0, clumps: 1.6, mist: 4.5 }, wet: { colors: [0x7a4c30, 0x5e3a26], drops: 6, clumps: 1.5, mist: 0.4 }, flood: { colors: [0xd8c4a8, 0xb89a78], drops: 10, clumps: 0, mist: 0.6 },
    },
  },
  obstacles: { // small cactus · tall saguaro · cluster of 3 · vulture · steam vent · tumbleweed
    small: { impact: 'thud', makeMesh: (ctx, M) => cactus(ctx, M, 0.9, 1.0, 0) },
    tall: { impact: 'thud', makeMesh: (ctx, M) => cactus(ctx, M, 0.8, 1.9, 2) },
    wide: { impact: 'thud', makeMesh: (ctx, M) => { const g = ctx.prim.group(); [[-0.85, 0.9, 0], [0, 1.2, 1], [0.85, 0.85, 0]].forEach(([x, h, arms]) => { const c = cactus(ctx, M, 0.7, h, arms); c.position.x = x; g.add(c); }); return g; } },
    flyer: { impact: 'flap', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); // vulture flying toward the robot (head at -x), wings flap in ±z
      const trunk = P.sphere(0.25, M.feather, 0.06, 0, 0, 14); trunk.scale.set(1.25, 0.95, 0.9); g.add(trunk, P.cyl(0.055, 0.075, 0.2, M.skin, -0.24, 0.12, 0, 10).rotateZ(0.9), P.sphere(0.1, M.skin, -0.33, 0.16, 0, 12), P.cone(0.045, 0.13, M.beak, -0.43, 0.14, 0, 8).rotateZ(Math.PI / 2 + 0.15), P.cone(0.024, 0.07, M.beak, -0.485, 0.105, 0, 6).rotateZ(Math.PI * 0.95)); for (let k = 0; k < 9; k++) { const a = k * 0.698, t = P.sphere(0.04, M.beak, -0.19, 0.09 + Math.cos(a) * 0.075, Math.sin(a) * 0.085, 6); g.add(t); } for (const s of [-1, 1]) g.add(P.sphere(0.018, M.dark, -0.375, 0.19, s * 0.07, 6), P.box(0.08, 0.02, 0.05, M.skin, -0.37, 0.215, s * 0.065), P.cyl(0.018, 0.018, 0.16, M.skin, 0.2, -0.2, s * 0.08, 6).rotateZ(0.7)); for (let k = -2; k <= 2; k++) { const t = P.box(0.32, 0.022, 0.075, M.feather, 0.42, 0.02, k * 0.055); t.rotation.set(0, -k * 0.13, -0.08); g.add(t); } // bald head, a collar of down, a fan of a tail
      for (const side of [-1, 1]) { const w = ctx.geo.wing(M.feather, 0.46, 0.64, side, 4); w.position.y = 0.1; w.name = 'flap'; w.userData.side = side; w.userData.base = -side * 0.75; w.rotation.x = -side * 0.75; g.add(w); }
      return g; } },
    hazard: { impact: 'steam', makeMesh: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(); g.add(P.cyl(0.55, 0.65, 0.35, M.vent, 0, 0.17, 0, 12), P.cyl(0.3, 0.3, 0.12, M.dark, 0, 0.4, 0, 12));
      const steam = ctx.geo.smoke(M.steam, 1.25, 1.6, 0.4); steam.name = 'plume'; steam.userData.noOutline = true; g.add(steam); return g; } },
    chaser: { impact: 'rustle', makeMesh: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(), r = P.group(); r.name = 'roll'; r.position.y = 0.55;
      r.add(ctx.geo.crown(M.weed, [0.42, 0.42, 0.42], 0, 0, 0, { core: 1, n: 18, size: 0.62, seed: 4 })); g.add(r); return g; } },
  },
  pickup: { makePickupShell: (ctx, M) => { const { prim: P } = ctx, g = P.group(); // brass battery cell with cooling fins; core stays visible through the glass
    for (const a of [0, 1, 2, 3]) { const f = P.box(0.06, 0.55, 0.3, M.brass, 0, 0, 0); f.rotation.y = a * Math.PI / 4; f.geometry.translate(0, 0, 0.62); g.add(f); }
    g.add(P.cyl(0.14, 0.14, 0.12, M.brass, 0, 0.66, 0, 10), P.cyl(0.14, 0.14, 0.12, M.brass, 0, -0.66, 0, 10)); return g; } },
  chunkWeights: { jump: 1.3, timing: 1, rhythm: 0.9 }, // the first world: clean single jumps
  audio: { musicPreset: 'desert', impactTimbre: 'stone', footstepTimbre: 'sand' },
  robotAccent: { emissive: 0x30e0ff, trailColor: 0x40e8ff },
};
