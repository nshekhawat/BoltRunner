// Frozen mountain pass: packed snow with ice patches, pine trees, peaks, falling snow, aurora at night, breath fog.
import { computeNoise } from '../noise.js';
import { TILE, scatter, dome, warp, rgb, rutAt, shoulderAt, treadAt, step, mix, clamp, noiseWH } from '../ground.js';
const PH = { hemiI: 0.3, env: 0.8, shafts: 0, cloud: 0xffffff, cover: 0.5 };
const pine = (ctx, M, h, i) => ctx.geo.conifer(M.pine, M.bark, h, i + 1);
export default {
  id: 'frostpeak', displayName: 'Frost Peak', tagline: 'Snow, ice and the northern lights',
  palette: { sky: 0xa8d0f0, fog: 0xdce8f4, ground: 0xf0f4f8, accent: 0x40c0ff, rim: 0x1a2a50, obstacleTints: [0xffffff, 0xe8f4ff, 0xd8ecff] },
  lighting: { keyColor: 0xf0f6ff, keyIntensity: 1.8, hemiSky: 0xc0e0ff, hemiGround: 0x8090a0, fogDensity: 0.0095, exposure: 0.95, bloomThreshold: 1.8, sunAz: -0.7 },
  startPhase: 1,
  dayNight: [ // pink dawn, bright noon, orange dusk, deep-blue aurora night
    { ...PH, top: 0x7080b8, horizon: 0xf8c8c0, fog: 0xe0d0d8, sun: 0xffd0b8, sunI: 3.3, hemiSky: 0xc0c8f0, hemiGround: 0x907888, elev: 0.14, stars: 0.1, eyeLight: 2, trail: 1.0, cloud: 0xffe0d8 },
    { ...PH, top: 0x2a68b8, horizon: 0xa8cbe8, fog: 0xc2d8ea, sun: 0xffe6c8, sunI: 3.4, hemiSky: 0xc0e0ff, hemiGround: 0x8090a0, hemiI: 0.3, env: 0.85, elev: 0.42, stars: 0, eyeLight: 0, trail: 0.8 },
    { ...PH, top: 0x4a96dc, horizon: 0xff9a5e, fog: 0xd4a4ac, sun: 0xffb06c, sunI: 7.7, hemiSky: 0x9cb0dc, hemiGround: 0x806878, hemiI: 0.3, env: 0.72, elev: 0.18, sunAz: 0.5, stars: 0, shafts: 0.5, lamps: 0.22, eyeLight: 3, trail: 1.1, cloud: 0xffa8b0 },
    { ...PH, top: 0x030616, horizon: 0x1a2c5a, fog: 0x1a2440, sun: 0xa0b8ff, sunI: 0.5, hemiSky: 0x304880, hemiGround: 0x101828, hemiI: 0.4, env: 0.2, elev: -0.3, stars: 1, lamps: 1, eyeLight: 6, trail: 1.6, aurora: 1, cloud: 0x203050 },
  ],

  *makeMaterials(ctx) {
    const { S, std, tex: T } = ctx, { canvasTexture, heightToNormal, makeNoiseTexture, clamp255, mix } = T;
    const rockN = makeNoiseTexture(S, { scale: 5, octaves: 5, seed: 71 });
    const rockMap = canvasTexture(S, (x, y) => { const h = rockN[y * S + x]; return [clamp255(mix(70, 120, h)), clamp255(mix(75, 125, h)), clamp255(mix(85, 135, h))]; });
    const rockNormal = heightToNormal(rockN, S, 3); yield;
    const needles = T.cardTexture(S, (g, n) => { const R = ctx.rnd(4); // spruce branch seen from above: trunk end at the bottom, snow lying along the twigs
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < (pass ? 90 : 700); i++) { const t = R(), side = R() < 0.5 ? -1 : 1, w = Math.sin(Math.min(1, t * 1.1 + 0.08) * 3.05) * n * 0.44, a = R(), x = n / 2 + side * a * w, y = n * (0.99 - t * 0.9) - a * w * 0.35, v = 0.5 + R() * 0.7; g.strokeStyle = pass ? `rgba(${225 + R() * 25 | 0},${236 + R() * 16 | 0},250,0.95)` : `rgb(${40 * v | 0},${78 * v | 0},${58 * v | 0})`; g.lineWidth = pass ? 3.5 : 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + side * (5 + R() * 11), y - 5 - R() * 12); g.stroke(); } }, [40, 66, 52]); yield;
    const snowN = makeNoiseTexture(S, { scale: 9, octaves: 5, seed: 73 }), snowNormal = heightToNormal(snowN, S, 1.6); yield;
    const iceN = makeNoiseTexture(S, { scale: 6, octaves: 3, seed: 72 });
    const iceMap = canvasTexture(S, (x, y) => { const h = iceN[y * S + x], crack = Math.abs(h - 0.5) < 0.012 ? 0.6 : 1; return [clamp255(170 * crack), clamp255(mix(210, 235, h) * crack), clamp255(255 * crack)]; }); yield;
    return {
      rock: std({ map: rockMap, normalMap: rockNormal, roughness: 0.95 }), snow: std({ color: 0xeef3fa, normalMap: snowNormal, roughness: 0.85 }), snowDrift: std({ color: 0xe2eaf4, normalMap: snowNormal, roughness: 0.95 }),
      pine: ctx.leafy(needles, { wind: 0.05, alphaTest: 0.4, glow: [0.3, 0.56, 0.85] }), bark: std({ color: 0x4a3626, roughness: 0.9 }), // needles let little light through, and it is cooler than through leaves
      peak: [0xffffff, 0xf0f4ff].map(c => std({ color: c, map: rockMap, normalMap: rockNormal, roughness: 1, vertexColors: true })),
      ice: std({ map: iceMap, color: 0xcfe8ff, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 }),
      iceSolid: std({ map: iceMap, color: 0xb8dcff, roughness: 0.2 }),
      icicle: std({ color: 0xd0ecff, roughness: 0.1, transparent: true, opacity: 0.9 }),
      car: std({ color: 0x9a1218, roughness: 0.3, metalness: 0.4 }), glass: std({ color: 0x0a1016, roughness: 0.08, metalness: 0.4 }), tyre: std({ color: 0x202024, roughness: 0.9 }),
      owl: std({ color: 0xf8f8ff, roughness: 0.9 }), owlDark: std({ color: 0x8890a0, roughness: 0.9 }), owlEye: std({ color: 0xffd040, emissive: 0xffb000, emissiveIntensity: 1.2 }),
      plume: ctx.puffy(new ctx.THREE.Color(0xf0f8ff).multiplyScalar(1.25), 0.85), // whiter than the snow it bursts out of
      iceRing: std({ color: 0xc0ecff, emissive: 0x3090d0, emissiveIntensity: 0.7, roughness: 0.2, transparent: true, opacity: 0.85 }),
      frost: std({ color: 0xffffff, emissive: 0x80c0ff, emissiveIntensity: 0.4, roughness: 0.3 }),
      glow: std({ color: 0xc0f0ff, emissive: 0x60d0ff, emissiveIntensity: 2, roughness: 0.3 }),
    };
  },

  ground: { // packed snow with lumps and wind-carved ripples; the wet parts are blue ice
    surface: { relief: 3, swell: 0.72, gain: 1.12, wetTint: 0x66869c, damp: 0 }, bump: 0.3, levels: [-0.1, 0.56, 0.28], // a wide border: snow turns to slush before it is ice
    *field(o, S) {
      const g = computeNoise(S, { scale: 32, octaves: 4, seed: 81 }), wide = computeNoise(S, { scale: 3, octaves: 3, seed: 83 }), bend = computeNoise(S, { scale: 4, octaves: 3, seed: 78 }), w = warp(computeNoise(S, { scale: 5, octaves: 4, seed: 82 }), wide, bend, S, 0.45), lump = scatter(S, S, TILE, TILE, 76, 150, 0.04, 0.2, 1.4); yield;
      for (let i = 0; i < S * S; i++) {
        const x = i % S / S, y = (i / S | 0) / S, rip = Math.sin(((x * 10 + y * 5) + w[i] * 3) * 6.283), l = dome(lump.d[i], (g[i] - 0.5) * 1.6);
        o.H[i] = 0.44 + (wide[i] - 0.5) * 0.4 + (w[i] - 0.5) * 0.45 + rip * 0.04 + (g[i] - 0.5) * 0.2 + l * 0.12; o.Q[i] = 0.93;
        const v = 218 + g[i] * 26 + w[i] * 14; rgb(o, i, v - 6, v, Math.min(255, v + 7));
      }
    },
  },
  lane: { // pressed sled tracks
    width: 2.8, bump: 0.32, levels: [-0.1, 0.3],
    *field(o, W, H, w) {
      const n = noiseWH(W, H, { scale: 8, octaves: 4, seed: 84 }), f = noiseWH(W, H, { scale: 40, octaves: 3, seed: 85 }), lump = scatter(W, H, TILE, w, 77, 300, 0.02, 0.1, 1.3); yield;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const k = j * W + i, x = i / W * TILE, y0 = (j / H - 0.5) * w, y = y0 + (n[k] - 0.5) * 0.14, r = rutAt(y, 0.52, 0.17), sh = shoulderAt(y, 0.52, 0.17), t = treadAt(x, y, 0.16) * r, c = dome(lump.d[k], (f[k] - 0.5) * 1.8) * (1 - r);
        o.H[k] = clamp(0.6 + (n[k] - 0.5) * 0.36 + (f[k] - 0.5) * 0.14 + sh * 0.13 - r * 0.3 + t * 0.045 + c * 0.2); o.Q[k] = 0.93;
        const v = 0.86 + n[k] * 0.1 + f[k] * 0.06 + sh * 0.03 - r * 0.12; rgb(o, k, 218, 230, 246, v);
        o.A[k] = step(0.0, 0.45, w / 2 - Math.abs(y0) + (n[k] - 0.66) * 1.0) * mix(0.5, 1, Math.max(r, sh, c));
      }
    },
  },

  parallax: [
    { speedFactor: 0.3, y: 0, z: -30, len: 200, makeLayer(ctx, M) { const { prim: P } = ctx, g = P.group(), rnd = ctx.rnd(21); let x = 0, i = 0; // pines and drifts
      while (x < 190) { const t = pine(ctx, M, 6 + rnd() * 7, i); t.position.x = x; g.add(t); if (i % 3 === 0) g.add(P.sphere(3 + rnd() * 3, M.snowDrift, x + 3, -2.4, 2, 18)); x += 4 + rnd() * 7; i++; } return g; } },
    ...[[-62, 0.15, 24, 220, 1], [-112, 0.07, 62, 260, 0]].map(([z, speedFactor, H, len, i]) => ({ speedFactor, y: -1, z, len, makeLayer(ctx, M) { const { geo: G } = ctx, rock = new ctx.THREE.Color(0x8c96a6), snow = new ctx.THREE.Color(0xffffff).multiplyScalar(1.75); // ridged massif: snow settles where the slope lets it
      return ctx.prim.group().add(G.range(M.peak[i], { len, depth: 46, nx: 210, nz: 22, uv: 0.06, height: (u, d) => { const r = G.ridged(u, d * 0.24, { scale: 5, octaves: 2, seed: 23 + i * 6 }), f = G.fbm(u, d * 0.5, { scale: 17, octaves: 4, seed: 41 + i }); return G.step(0, 0.75, d) * H * (r ** 2.2 * 0.95 + f * 0.42) * (d > 0.85 ? 1 - (d - 0.85) * 2 : 1); },
        color: (c, y, ny, u, d) => c.copy(rock).lerp(snow, G.step(0.52, 0.72, ny + (G.fbm(u, d, { scale: 40, octaves: 2, seed: 6 }) - 0.5) * 0.45)) })); } })),
  ],
  props: [
    { every: [12, 28], z: [-11, -3.5], scale: [0.7, 1.3], gaps: true, make: (ctx, M, i) => pine(ctx, M, 3.6 + (i % 3) * 1.4, i + 30) },
    { every: [12, 26], z: [-10, -4], scale: [0.6, 1.5], make: (ctx, M, i) => { const G = ctx.geo; return ctx.prim.group().add(G.rock(M.rock, [1, 0.75, 0.8], 0, 0.3, 0, { seed: i + 1 }), G.rock(M.snow, [0.86, 0.3, 0.7], 0.02, 0.78, -0.03, { seed: i + 1, detail: 3, amp: 0.3 })); } },
    { every: [2.4, 5], z: [-9, -2.6], scale: [0.8, 1.8], cover: true, make: (ctx, M, i) => ctx.geo.pebbles(i % 4 ? M.snow : M.rock, 3, 0.26, 0.8, i + 3, 0.5) }, // lumps of snow, a few stones
    { every: [4, 8], z: [2.7, 5.4], scale: [0.6, 1.2], cover: true, make: (ctx, M, i) => ctx.geo.pebbles(M.snow, 3, 0.24, 0.7, i + 90, 0.5) },
    { every: [30, 90], z: [-7, -3.5], make: (ctx, M, i) => { const { prim: P } = ctx, g = P.group(); for (let k = 0; k < 4; k++) { const c = P.cone(0.15, 0.7 + (k % 2) * 0.5, M.icicle, (k - 1.5) * 0.3, 0.45, (k % 2) * 0.2, 5); c.rotation.z = (k - 1.5) * 0.25; g.add(c); } return g; } }, // ice crystal cluster
  ],
  particles: {
    ambient: [
      { count: 320, color: 0xffffff, size: 0.11, opacity: 0.85, vel: [-1.2, -2.4, 0], sway: 0.7, scroll: 0.6, area: { x: [-12, 44], y: [0, 14], z: [-14, -1.5] } }, // snow
      { count: 120, color: 0xe0f0ff, size: 0.08, opacity: 0.6, vel: [-3, -1.2, 0], sway: 1.5, scroll: 0.8, area: { x: [-12, 44], y: [0, 6], z: [-10, -1.5] } }, // wind-blown spindrift
    ],
    impact: { colors: [0xffffff, 0xa0e0ff, 0x60c0ff], n: 40, speed: 9, gravity: -30, life: 0.7 },
    ground: { // powder and lumps of packed snow; chips of ice
      soil: 0xb4cae0, dry: { colors: [0xffffff, 0xdcecfa], drops: 0, clumps: 3, mist: 2.4 }, wet: { colors: [0xd8f0ff, 0xb8dcf4], drops: 6, clumps: 0.6, mist: 0.6 }, flood: { colors: [0xe8f8ff, 0xc0e4f8], drops: 9, clumps: 0, mist: 0.5 },
    },
    breath: { colors: [0xffffff, 0xe0f0ff], every: 1.6 },
  },
  obstacles: { // ice chunk · icicle spike · snow-buried car · snowy owl · cracking ice plume · snowball
    small: { impact: 'ice', makeMesh: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(); void THREE; void P; const G = ctx.geo; g.add(G.rock(M.ice, [0.47, 0.56, 0.5], 0, 0.45, 0, { seed: 9, detail: 1, amp: 0.55, facets: true }), G.rock(M.ice, [0.2, 0.3, 0.22], 0.3, 0.2, 0.3, { seed: 4, detail: 1, amp: 0.5, facets: true }), G.rock(M.ice, [0.17, 0.22, 0.18], -0.31, 0.15, 0.27, { seed: 6, detail: 1, amp: 0.5, facets: true }), G.rock(M.snow, [0.36, 0.11, 0.36], 0.0, 0.87, 0, { seed: 2, detail: 2 }), G.rock(M.snow, [0.5, 0.09, 0.5], 0, 0.03, 0.05, { seed: 5, detail: 2, amp: 0.4 })); return g; } },
    tall: { impact: 'ice', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); for (const [r, h, x, z, tx, tz] of [[0.24, 1.9, 0, 0, 0, 0], [0.16, 1.35, 0.13, 0.12, 0.1, -0.1], [0.15, 1.15, -0.14, 0.08, 0.08, 0.13], [0.13, 0.85, 0.2, -0.12, -0.16, -0.16], [0.12, 0.7, -0.2, -0.1, -0.14, 0.2], [0.1, 0.5, 0.05, 0.26, 0.3, 0]]) { const s = P.cyl(r * 0.62, r, h * 0.72, M.icicle, 0, h * 0.36, 0, 6), t = P.cone(r * 0.62, h * 0.28, M.icicle, 0, h * 0.86, 0, 6), c = P.group(); for (const m of [s, t]) { m.geometry = m.geometry.toNonIndexed(); m.geometry.computeVertexNormals(); } c.add(s, t); c.position.set(x, 0, z); c.rotation.set(tx, x * 3, tz); g.add(c); } g.add(ctx.geo.rock(M.snow, [0.4, 0.14, 0.4], 0, 0.04, 0.03, { seed: 8, detail: 2, amp: 0.4 })); return g; } }, // a cluster of six-sided crystals, hexagonal like the real thing
    wide: { impact: 'metal', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); const c = ctx.geo.car(P, { glass: M.glass, tyre: M.tyre }, M.car); c.scale.setScalar(0.64); g.add(c, ctx.geo.rock(M.snow, [0.6, 0.16, 0.5], -0.25, 0.92, 0, { seed: 3, amp: 0.25 }), ctx.geo.rock(M.snowDrift, [1.25, 0.24, 0.8], 0, 0.08, 0, { seed: 4, amp: 0.25 })); return g; } }, // half-buried hatchback
    flyer: { impact: 'flap', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); const trunk = P.sphere(0.26, M.owl, 0.06, -0.05, 0, 14); trunk.scale.set(1.25, 0.95, 0.95); g.add(trunk, P.sphere(0.2, M.owl, -0.22, 0.2, 0, 14)); for (let k = -2; k <= 2; k++) { const t = P.box(0.26, 0.025, 0.08, M.owlDark, 0.42, -0.04, k * 0.06); t.rotation.set(0, -k * 0.14, -0.08); g.add(t); } for (const s of [-1, 1]) { const tuft = P.cone(0.045, 0.12, M.owlDark, -0.2, 0.41, s * 0.1, 6); tuft.rotation.x = s * 0.35; g.add(tuft, P.cyl(0.03, 0.035, 0.12, M.owl, 0.12, -0.29, s * 0.09, 7)); for (const d of [-0.04, 0, 0.04]) g.add(P.box(0.07, 0.02, 0.018, M.owlDark, 0.09, -0.35, s * 0.09 + d)); } for (let k = 0; k < 6; k++) g.add(P.box(0.02, 0.045, 0.05, M.owlDark, -0.24 + (k % 3) * 0.05, -0.02 - (k % 3) * 0.05, (k < 3 ? 1 : -1) * 0.15)); // tail, ear tufts, legs, specks on the breast
      for (const x of [-0.3, -0.14]) g.add(P.cyl(0.085, 0.09, 0.03, M.owlDark, x, 0.24, 0.145, 14).rotateX(Math.PI / 2), P.sphere(0.055, M.owlEye, x, 0.24, 0.155, 10)); g.add(P.cone(0.04, 0.1, M.owlDark, -0.3, 0.16, 0.15, 5).rotateX(Math.PI / 2));
      for (const side of [-1, 1]) { const w = ctx.geo.wing(M.owlDark, 0.38, 0.62, side, 6); w.position.y = 0.05; w.name = 'flap'; w.userData.side = side; w.userData.base = -side * 0.7; w.rotation.x = -side * 0.7; g.add(w); } return g; } },
    hazard: { impact: 'ice', makeMesh: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(); g.add(P.cyl(0.6, 0.6, 0.1, M.iceSolid, 0, 0.05, 0, 12));
      const plume = ctx.geo.smoke(M.plume, 1.4, 1.95, 0.08); void THREE; plume.name = 'plume'; plume.userData.noOutline = true; g.add(plume); return g; } },
    chaser: { impact: 'thud', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(), r = P.group(); r.name = 'roll'; r.position.y = 0.55; r.add(ctx.geo.rock(M.snow, [0.56, 0.56, 0.56], 0, 0, 0, { seed: 7, amp: 0.22 })); g.add(r); return g; } },
  },
  pickup: { makePickupShell: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(); // open ice cage with frost crystals; snow spirals in
    for (const tilt of [0.25, -0.25]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.035, 6, 32), M.iceRing); ring.lookAt(ctx.viewDir); ring.rotateX(tilt); ring.userData.noOutline = true; g.add(ring); } // open ice cage: rings face the camera, nothing crosses the core
    for (let i = 0; i < 6; i++) { const c = P.cone(0.06, 0.3, M.frost, 0, 0, 0, 5); c.position.set(Math.cos(i * 1.05) * 0.78, Math.sin(i * 2.3) * 0.3, Math.sin(i * 1.05) * 0.78); c.lookAt(c.position.clone().multiplyScalar(3)); c.rotateX(Math.PI / 2); c.userData.noOutline = true; g.add(c); }
    for (let i = 0; i < 3; i++) { const s = P.sphere(0.05, M.snow, Math.cos(i * 2.1) * 0.9, i * 0.25 - 0.25, Math.sin(i * 2.1) * 0.9, 6); s.userData.noOutline = true; g.add(s); } return g; } },
  chunkWeights: { rhythm: 1.2, timing: 1.2, jump: 0.8 },
  audio: { musicPreset: 'frost', impactTimbre: 'ice', footstepTimbre: 'crunch' },
  robotAccent: { emissive: 0x80e0ff, trailColor: 0xb0f0ff },
};
