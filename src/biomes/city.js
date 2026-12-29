// Neon city at night: wet asphalt with puddle reflections, lit windows, traffic lights, rain, steam grates.
import { computeNoise } from '../noise.js';
import { rgb, rutAt, step, clamp, noiseWH } from '../ground.js';
const PH = { hemiI: 0.35, env: 1.0, shafts: 0, cloud: 0x2a2a44, cover: 0.9 };
const WIN = 0xffe0a0, NEON = [0xff3fb0, 0x40f0ff, 0xffd23f, 0x7dff7a];
let LAMPS = null; // the three lit traffic-light materials of the current build
const SIGNS = [['HOTEL', '#ff4fb8'], ['RAMEN', '#48e8ff'], ['ARCADE', '#ffc93a'], ['OPEN 24H', '#7dff7a']];
// Tower with world-scaled façade UVs (one window ≈ 2.4 × 3.2 u whatever the building's size), a lit shop floor, cornices and roof plant. Origin at the ground.
function building(ctx, M, w, h, d, i, shop = false) {
  const { prim: P } = ctx, g = P.group(), base = shop ? 3.6 : 0, tower = P.box(w, h - base, d, M.windows[i % M.windows.length], 0, base + (h - base) / 2, 0), uv = tower.geometry.attributes.uv, o = (i * 3 % 8) / 8;
  for (let k = 0; k < uv.count; k++) { const side = k < 8, roof = k >= 8 && k < 16; roof ? uv.setXY(k, 0.004, 0.004) : uv.setXY(k, uv.getX(k) * Math.max(1, Math.round((side ? d : w) / 2.4)) / 8 + o, uv.getY(k) * Math.max(1, Math.round((h - base) / 3.2)) / 8 + o); }
  g.add(tower, P.box(w + 0.5, 0.5, d + 0.5, M.concrete, 0, h, 0));
  if (shop) g.add(P.box(w, base - 0.3, d - 0.4, M.shop, 0, base / 2 - 0.15, 0), P.box(w + 0.7, 0.35, d + 0.9, M.concrete, 0, base - 0.1, 0));
  for (let k = 0; k < 2 + i % 3; k++) g.add(P.box(1.4 + k * 0.6, 1.2 + (k * i) % 2, 1.6, M.concrete, (k - 1) * w * 0.27, h + 0.8, (k % 2) * 2));
  if (i % 2) { g.add(P.cyl(0.06, 0.1, 5, M.concrete, w * 0.25, h + 2.7, 0, 5)); } return g;
}
export default {
  id: 'city', displayName: 'Neon City', tagline: 'Rain, neon and puddles that glow',
  palette: { sky: 0x141a3a, fog: 0x1a2040, ground: 0x2a2c33, accent: 0xff3fb0, rim: 0x40f0ff, obstacleTints: [0xffffff, 0xe0f0ff, 0xffe0f0] },
  lighting: { keyColor: 0x9fb8ff, keyIntensity: 0.8, hemiSky: 0x4050a0, hemiGround: 0x201830, fogDensity: 0.0125, exposure: 1.15, bloomThreshold: 1.3, sunAz: -0.9 },
  envGlow: [0xff3fb0, 0x40c0ff, 0xffb060, 0x40f0ff], // neon the wet road and the robot reflect
  startPhase: 3,
  dayNight: [ // dawn (grey-blue), noon (overcast), dusk (blue over an orange horizon), night (deep blue, neon rules)
    { ...PH, top: 0x3a4a78, horizon: 0xc09090, fog: 0x585070, sun: 0xffd0b0, sunI: 2.6, hemiSky: 0x8090c0, hemiGround: 0x403040, elev: 0.1, stars: 0.1, eyeLight: 3, trail: 1.0 },
    { ...PH, top: 0x6a7898, horizon: 0xb0b8c8, fog: 0x8a90a0, sun: 0xe8ecf4, sunI: 1.3, hemiSky: 0xb0b8d0, hemiGround: 0x505060, hemiI: 0.6, elev: 0.7, stars: 0, eyeLight: 1, trail: 0.8, cloud: 0xc8ccd8 },
    { ...PH, top: 0x2f74c0, horizon: 0xff7436, fog: 0x8a5c66, sun: 0xff984e, sunI: 6.2, hemiSky: 0x7088c8, hemiGround: 0x3a2838, hemiI: 0.3, env: 0.75, elev: 0.18, sunAz: 0.5, stars: 0, shafts: 0.35, lamps: 0.35, eyeLight: 5, trail: 1.3, cloud: 0xff8aa0, cover: 0.65 },
    { ...PH, top: 0x0a0f24, horizon: 0x43385e, fog: 0x2c2c48, sun: 0xb4c4ff, sunI: 2.0, hemiSky: 0x3040a0, hemiGround: 0x180c28, hemiI: 0.7, env: 1.3, elev: -0.3, stars: 0.12, lamps: 1, eyeLight: 7, trail: 1.6 },
  ],

  *makeMaterials(ctx) {
    const { S, std, tex: T, shared } = ctx, { canvasTexture, makeNoiseTexture, clamp255, mix } = T, ST = shared.textures;
    // Façade tile = 8 × 8 windows. Each lit room has its own brightness, warmth and half-drawn blind; dark glass still reflects the sky.
    const conc = makeNoiseTexture(S, { scale: 6, octaves: 4, seed: 91 }), windows = [];
    for (let v = 0; v < 2; v++) {
      const rnd = ctx.rnd(90 + v * 31), room = Array.from({ length: 64 }, () => ({ on: rnd() < 0.34, l: 0.25 + rnd() * 0.75, w: rnd(), b: rnd() * 0.7 })), wall = [[58, 54, 56], [44, 48, 56], [70, 58, 50]][v];
      const at = (x, y) => { const cx = x % 32, cy = y % 32, r = room[(y >> 5) * 8 + (x >> 5)], inside = cx > 5 && cx < 27 && cy > 6 && cy < 27, frame = inside && (cx === 16 || cy === 7 || cx === 6 || cx === 26); return { r, inside, frame, cx, cy }; };
      const map = canvasTexture(S, (x, y) => { const { inside, frame, cy } = at(x, y), n = conc[y * S + x], k = (0.62 + n * 0.7) * (cy < 2 ? 0.6 : 1); return inside && !frame ? [15, 18, 25] : frame ? [26, 27, 30] : [wall[0] * k, wall[1] * k, wall[2] * k]; });
      const em = canvasTexture(S, (x, y) => { const { r, inside, frame, cx, cy } = at(x, y); if (!r.on || !inside || frame) return [0, 0, 0]; const blind = (cy - 7) / 20 < r.b ? 0.45 : 1, fall = 1 - Math.hypot(cx - 16, cy - 12) / 34, k = r.l * blind * fall; return r.w < 0.75 ? [255 * k, 190 * k, 112 * k] : [170 * k, 205 * k, 255 * k]; });
      const rough = canvasTexture(S, (x, y) => { const { inside, frame } = at(x, y), g = inside && !frame ? 70 : 225; return [g, g, g]; }, { srgb: false });
      windows.push(std({ map, emissiveMap: em, roughnessMap: rough, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 1 })); yield;
    }
    const shopEm = canvasTexture(S, (x, y) => { const c = (x >> 6), lx = x % 64, on = lx > 4 && lx < 60 && y > 40 && y < 236, k = (0.55 + 0.45 * Math.sin(y / S * 3.14)) * (0.6 + conc[y * S + x] * 0.7) * (lx % 28 < 2 ? 0.2 : 1), C = [[255, 190, 120], [150, 220, 255], [255, 150, 190], [255, 220, 160]][c]; return on ? [C[0] * k, C[1] * k, C[2] * k] : [0, 0, 0]; });
    const signs = T.cardTexture(512, (g, N) => { g.fillStyle = '#07070b'; g.fillRect(0, 0, N, N); const n = N / 2; // 2 × 2 atlas: four signs, one draw call
      SIGNS.forEach(([text, col], k) => { g.save(); g.translate((k % 2) * n, (k >> 1) * n); g.font = '900 58px Arial, sans-serif'; g.font = `900 ${Math.min(58, 58 * 196 / g.measureText(text).width) | 0}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = col; g.shadowBlur = 20; g.strokeStyle = col; g.lineWidth = 6; g.strokeRect(14, 78, n - 28, 100); g.fillStyle = col; g.fillText(text, n / 2, 130); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.65)'; g.fillText(text, n / 2, 130); g.restore(); }); }); yield;
    const rust = makeNoiseTexture(S, { scale: 6, octaves: 3, seed: 23 });
    const drumMap = canvasTexture(S, (x, y) => { const r = rust[y * S + x], band = (y % 64) < 6 ? 0.7 : 1; return [clamp255(mix(230, 120, r * r) * band), clamp255(mix(190, 80, r * r) * band), clamp255(mix(40, 30, r) * band)]; }); yield;
    const grate = canvasTexture(64, (x, y) => ((x % 8) < 3 || (y % 8) < 3) ? [40, 42, 48] : [12, 12, 16]);
    return {
      windows, shop: std({ color: 0x15161a, emissive: 0xffffff, emissiveMap: shopEm, emissiveIntensity: 1.1, roughness: 0.25 }), sign: std({ color: 0x050505, emissive: 0xffffff, emissiveMap: signs, emissiveIntensity: 2.2, roughness: 0.4 }),
      concrete: std({ color: 0x4a4b50, roughness: 0.9 }), pool: Object.assign(ctx.basic({ map: ST.dot, color: 0xffb870, transparent: true, opacity: 0.34, depthWrite: false, blending: 2 }), { userData: { order: -3.5 } }), // drawn before the dark patches, so it never lights the ground under a parked car
      carBody: [0x8a1016, 0x9aa2ac].map(c => std({ color: c, roughness: 0.22, metalness: 0.45 })), carParts: { glass: std({ color: 0x07090c, roughness: 0.05, metalness: 0.5 }), tyre: std({ color: 0x0c0c0d, roughness: 0.9 }), rim: std({ color: 0x9a9ca0, roughness: 0.3, metalness: 0.9 }), tail: std({ color: 0x500000, emissive: 0xff1010, emissiveIntensity: 1.8 }), lamp: std({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 1.6 }) }, kerb: std({ color: 0x5c5d60, roughness: 0.75 }), asphaltDark: std({ color: 0x1c1e26, roughness: 0.7, metalness: 0.2 }),
      neon: NEON.map(c => std({ color: c, emissive: c, emissiveIntensity: 3, roughness: 0.4 })),
      pole: std({ map: ST.metalMap, roughnessMap: ST.metalRough, color: 0x6a6e78, roughness: 1, metalness: 0.8 }),
      lamp: std({ color: 0xfff4d0, emissive: 0xffc080, emissiveIntensity: 4 }),
      cone: std({ color: 0xff4a12, roughness: 0.6 }), coneBand: std({ color: 0xf8f8f8, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.25 }),
      hydrant: std({ color: 0xe0202a, roughness: 0.55, metalness: 0.2 }), postbox: std({ color: 0x2050d0, roughness: 0.6, metalness: 0.2 }),
      drum: std({ map: drumMap, roughness: 0.7, metalness: 0.3 }),
      drone: std({ color: 0xf0f0f0, roughness: 0.5, metalness: 0.3 }), droneDark: std({ color: 0x2a2e3a, roughness: 0.5, metalness: 0.6 }), rotor: std({ color: 0x222222, transparent: true, opacity: 0.6 }),
      grate: std({ map: grate, roughness: 0.9, metalness: 0.4 }), steam: ctx.puffy(0x9aa0b4, 0.62),
      trolley: std({ map: ST.metalMap, roughnessMap: ST.metalRough, color: 0xc0c4cc, roughness: 1, metalness: 0.9, wireframe: true }), trolleyBody: std({ color: 0xd8dee8, emissive: 0x8fa4c0, emissiveIntensity: 0.25, transparent: true, opacity: 0.78, roughness: 0.5, metalness: 0.2 }), trolleyGrip: std({ color: 0xff4030, emissive: 0xff3020, emissiveIntensity: 1.2, roughness: 0.5 }), // pale and trimmed in red: bare wire vanished against the road at night
      wheel: std({ color: 0x202020, roughness: 0.8 }),
      light: { red: std({ color: 0xff2020, emissive: 0xff2020, emissiveIntensity: 2 }), amber: std({ color: 0xffb020, emissive: 0xffb020, emissiveIntensity: 2 }), green: std({ color: 0x20ff60, emissive: 0x20ff60, emissiveIntensity: 2 }), off: std({ color: 0x202020, roughness: 0.6 }) },
      neonFrame: std({ color: 0xff3fb0, emissive: 0xff3fb0, emissiveIntensity: 1.6, roughness: 0.4 }),
      trace: ctx.basic({ color: 0x40f0ff, transparent: true, opacity: 0.9, blending: 2 }),
      puddleLight: ctx.basic({ color: 0xff3fb0, transparent: true, opacity: 0.25, depthWrite: false, blending: 2 }),
    };
  },

  ground: { // asphalt: aggregate, hairline cracks, tar patches, puddles that mirror the far side of the street
    surface: { gain: 1.9, wetTint: 0x2c2c30, damp: 0.22, mirror: 0.9 }, bump: 0.032, levels: [0.3, 0.72],
    *field(o, S) {
      const g = computeNoise(S, { scale: 96, octaves: 2, seed: 7 }), crack = computeNoise(S, { scale: 5, octaves: 5, seed: 8 }), wide = computeNoise(S, { scale: 3, octaves: 4, seed: 9 }); yield;
      for (let i = 0; i < S * S; i++) {
        const c = step(0.008, 0.002, Math.abs(crack[i] - 0.5)) * step(0.5, 0.62, wide[i]) * step(0.48, 0.56, wide[(i / S | 0) * 2 % S * S + i % S * 2 % S]), patch = step(0.60, 0.61, wide[i]);
        o.H[i] = 0.5 + (wide[i] - 0.5) * 0.9 + (g[i] - 0.5) * 0.13 * (1 - patch * 0.5) - c * 0.06; o.Q[i] = 0.9;
        const v = (62 + g[i] * 26) * (1 - c * 0.28) * (1 - patch * 0.12); rgb(o, i, v, v, v * 1.05);
      }
    },
  },
  lane: { // polished wheel tracks and worn paint
    width: 3.2, bump: 0.05, levels: [0.3, 0.6], turn: [1, 0.5], // the painted dashes must meet where the two cuts do
    *field(o, W, H, w) {
      const n = noiseWH(W, H, { scale: 12, octaves: 4, seed: 19 }), f = noiseWH(W, H, { scale: 90, octaves: 2, seed: 20 }); yield;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const k = j * W + i, v = j / H, y = (v - 0.5) * w, r = rutAt(y, 0.78, 0.26), worn = clamp(n[k] * 3.2 - 0.75), centre = Math.abs(v - 0.5) < 0.022 && (i * 2 / W) % 1 < 0.54, edge = Math.abs(v - 0.06) < 0.017 || Math.abs(v - 0.94) < 0.017, paint = centre || edge ? worn : 0;
        o.H[k] = clamp(0.62 + (f[k] - 0.5) * 0.14 - r * 0.24 + paint * 0.12); o.Q[k] = 0.9;
        if (centre) rgb(o, k, 224, 168, 40, 0.8 + f[k] * 0.3); else if (edge) rgb(o, k, 205, 205, 200, 0.8 + f[k] * 0.3); else rgb(o, k, 60, 60, 64, 0.8 + f[k] * 0.4);
        o.A[k] = centre ? 0.85 * worn : edge ? 0.75 * worn : r * 0.6;
      }
    },
  },

  parallax: [
    { speedFactor: 0.32, y: 0, z: -34, front: 8.4, len: 200, makeLayer(ctx, M) { const { prim: P } = ctx, g = P.group(), rnd = ctx.rnd(5); let x = 5, i = 0; // shopfronts with neon signs
      while (x < 190) { const w = 10 + rnd() * 9, h = 13 + rnd() * 14, dz = (i % 3) * 1.2; const b = building(ctx, M, w, h, 10, i, true); b.position.set(x + w / 2, 0, dz); g.add(b);
        const sw = 5 + rnd() * 1.6, sign = P.plane(sw, sw, M.sign, (rnd() - 0.5) * 3, 5.4 + rnd() * 3, 5.12); { const uv = sign.geometry.attributes.uv; for (let k = 0; k < 4; k++) uv.setXY(k, (uv.getX(k) + i % 2) / 2, (uv.getY(k) + ((i >> 1) % 2)) / 2); } b.add(sign); if (i % 2) b.add(P.box(0.18, h * 0.55, 0.18, M.neon[(i >> 1) % 2], w * 0.47, h * 0.5, 5.15)); x += w + 0.3 + rnd() * 1.6; i++; } return g; } },
    { speedFactor: 0.16, y: 0, z: -70, len: 220, makeLayer(ctx, M) { const g = ctx.prim.group(), rnd = ctx.rnd(6); let x = 0, i = 0; while (x < 208) { const w = 11 + rnd() * 12, h = 26 + rnd() * 24; const b = building(ctx, M, w, h, 12, i + 1); b.position.x = x + w / 2; g.add(b); x += w + rnd() * 5; i++; } return g; } },
    { speedFactor: 0.07, y: 0, z: -125, len: 260, makeLayer(ctx, M) { const g = ctx.prim.group(), rnd = ctx.rnd(7); let x = 0, i = 0; while (x < 246) { const w = 14 + rnd() * 16, h = 42 + rnd() * 52; const b = building(ctx, M, w, h, 16, i + 2); b.position.x = x + w / 2; g.add(b); x += w + rnd() * 10; i++; } return g; } },
  ],
  props: [
    { every: [20, 20], z: [-7.4, -7.4], shade: 0, make: (ctx, M) => { const { prim: P } = ctx, g = P.group(); g.add(P.box(20, 0.2, 3.6, M.concrete, 0, 0.1, 0), P.box(20, 0.24, 0.3, M.kerb, 0, 0.12, 1.9)); return g; } }, // pavement and kerb
    { every: [17, 32], z: [-4.5, -4.3], make: (ctx, M, i) => { const g = ctx.geo.car(ctx.prim, M.carParts, M.carBody[i % 2]); if (i % 3 !== 1) for (const z of [-0.55, 0.55]) g.add(ctx.cone(M.beam, [1.93, 0.66, z], [7.4, 0.3, z * 1.5], 0.85, 0.07, 0xfff0d0, 0.32)); return g; } }, // parked cars, most of them with their lights on
    { every: [16, 26], z: [-5.9, -5.9], shade: 0.2, make: (ctx, M) => { const { prim: P } = ctx, g = P.group(); g.add(P.cyl(0.08, 0.1, 5, M.pole, 0, 2.5, 0, 8), P.box(1.2, 0.12, 0.2, M.pole, 0.55, 5, 0), P.box(0.5, 0.14, 0.3, M.lamp, 1.1, 4.94, 0), ctx.cone(M.beam, [1.1, 4.86, 0], [1.1, -0.2, 1.8], 1.9, 0.16, 0xffc890, 0.3)); const pool = P.plane(8, 8, M.pool, 1.1, 0.03, 1.8); pool.rotation.x = -Math.PI / 2; g.add(pool); return g; } }, // street lamp and the light it throws on the wet road
    { every: [40, 80], z: [-6, -5.7], shade: 0.2, make: (ctx, M) => { const { prim: P } = ctx, g = P.group(); g.add(P.cyl(0.07, 0.09, 3.6, M.pole, 0, 1.8, 0, 8), P.box(0.4, 1.1, 0.35, M.droneDark, 0, 3.9, 0)); LAMPS = [M.light.red, M.light.amber, M.light.green];
        for (let k = 0; k < 3; k++) { const o = P.sphere(0.11, M.light.off, 0, 4.25 - k * 0.35, 0.18, 8); o.castShadow = false; g.add(o); } const l = P.sphere(0.12, M.light.red, 0, 4.25, 0.185, 8); l.name = 'lit'; l.castShadow = false; g.add(l); return g; },
      update: (g, dt, t) => { const k = Math.floor((t + g.position.x * 0.01) / 2.2) % 3, l = g.getObjectByName('lit'); l.material = LAMPS[k]; l.position.y = 4.25 - k * 0.35; } }, // one lit lens moves between three dark ones
    { every: [30, 70], z: [-3.2, -2.2], shade: 0, make: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(); g.add(P.box(1.2, 0.06, 0.8, M.grate, 0, 0.03, 0)); const s = ctx.geo.smoke(M.steam, 1.6, 2.6); void THREE; s.name = 'puff'; g.add(s); return g; },
      update: (g, dt, t) => { const p = g.getObjectByName('puff'); p.scale.y = 0.6 + 0.4 * Math.sin(t * 2 + g.position.x * 0.1); p.rotation.y += dt; } }, // steam grate
  ],
  particles: {
    ambient: [{ count: 260, color: 0xa8c0ff, size: 0.6, opacity: 0.2, texture: 'streak', additive: true, vel: [-2, -16, 0], scroll: 0.5, area: { x: [-12, 44], y: [0, 16], z: [-14, -1.5] } }], // rain streaks, behind the lane; additive = no sorting, no depth writes, cheaper overdraw
    impact: { colors: [0x40f0ff, 0xff3fb0, 0xffffff], n: 40, speed: 9, gravity: -30, life: 0.7 },
    ground: { // rain on asphalt: fine spray, sheets of water in the puddles
      soil: 0x2c2d33, dry: { colors: [0x9aa8c4, 0xb8c4dc], drops: 2, clumps: 0, mist: 0.5 }, wet: { colors: [0xa8b8d8, 0xd0dcf0], drops: 6, clumps: 0, mist: 0.8 }, flood: { colors: [0xb8c8e8, 0xe8f0ff], drops: 13, clumps: 0, mist: 1.2 },
    },
  },
  obstacles: { // traffic cone · hydrant + post box · oil drums · delivery drone · manhole steam · runaway trolley
    small: { impact: 'plastic', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); g.add(P.box(0.9, 0.06, 0.9, M.cone, 0, 0.03, 0), P.cone(0.32, 0.95, M.cone, 0, 0.5, 0, 12), P.cyl(0.2, 0.25, 0.15, M.coneBand, 0, 0.62, 0, 12), P.cyl(0.27, 0.32, 0.15, M.coneBand, 0, 0.32, 0, 12)); return g; } },
    tall: { impact: 'metal', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); g.add(P.cyl(0.24, 0.3, 0.9, M.hydrant, 0, 0.45, 0, 10), P.sphere(0.24, M.hydrant, 0, 0.9, 0, 10), P.cyl(0.1, 0.1, 0.5, M.hydrant, 0, 0.55, 0, 8).rotateX(Math.PI / 2), P.box(0.78, 0.62, 0.62, M.postbox, 0, 1.45, 0), P.cyl(0.36, 0.36, 0.22, M.postbox, 0, 1.79, 0, 12)); return g; } },
    wide: { impact: 'metal', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); for (const x of [-0.8, 0, 0.8]) { g.add(P.cyl(0.38, 0.38, 1.2, M.drum, x, 0.6, 0, 24)); for (const y of [0.03, 0.42, 0.8, 1.17]) g.add(P.cyl(0.4, 0.4, 0.05, M.drum, x, y, 0, 24)); g.add(P.cyl(0.386, 0.386, 0.2, M.coneBand, x, 0.61, 0, 24)); } return g; } },
    flyer: { impact: 'plastic', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); g.add(P.box(0.6, 0.34, 0.6, M.drone, 0, -0.05, 0), P.box(0.35, 0.3, 0.35, M.droneDark, 0, -0.32, 0), P.box(0.5, 0.1, 0.5, M.droneDark, 0, 0.16, 0));
      for (const [x, z] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) { g.add(P.box(0.45, 0.05, 0.05, M.droneDark, x / 2, 0.14, z / 2).rotateY(z * x > 0 ? -Math.PI / 4 : Math.PI / 4)); const r = P.cyl(0.18, 0.18, 0.03, M.rotor, x, 0.3, z, 10); r.name = 'spin'; r.userData.noOutline = true; g.add(r); }
      const eye = P.sphere(0.07, M.neon[0], 0, -0.1, 0.32, 8); eye.userData.noOutline = true; g.add(eye); return g; } },
    hazard: { impact: 'steam', makeMesh: (ctx, M) => { const { prim: P, THREE } = ctx, g = P.group(); g.add(P.cyl(0.6, 0.6, 0.12, M.grate, 0, 0.06, 0, 16), P.cyl(0.42, 0.42, 0.04, M.asphaltDark, 0, 0.14, 0, 16));
      const steam = ctx.geo.smoke(M.steam, 1.2, 1.9, 0.12); void THREE; steam.name = 'plume'; steam.userData.noOutline = true; g.add(steam); return g; } },
    chaser: { impact: 'metal', makeMesh: (ctx, M) => { const { prim: P } = ctx, g = P.group(); g.add(P.box(1.0, 0.6, 0.6, M.trolleyBody, 0, 0.7, 0), P.box(1.02, 0.62, 0.62, M.trolley, 0, 0.7, 0), P.box(0.05, 0.5, 0.6, M.pole, 0.5, 0.85, 0), P.box(0.08, 0.08, 0.64, M.trolleyGrip, 0.485, 1.06, 0), P.box(1.03, 0.07, 0.63, M.trolleyGrip, 0, 0.44, 0));
      for (const [x, z] of [[-0.4, -0.25], [0.4, -0.25], [-0.4, 0.25], [0.4, 0.25]]) { const w = P.cyl(0.11, 0.11, 0.08, M.wheel, x, 0.11, z, 10).rotateX(Math.PI / 2); w.name = 'roll'; w.userData.r = 0.11; g.add(w); }
      return g; } },
  },
  pickup: { makePickupShell: (ctx, M) => { const { prim: P } = ctx, g = P.group(); // open neon frame around the core; a flickering circuit trace; a puddle of light beneath
    const e = 0.5, t = 0.05; for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.add(P.box(2 * e, t, t, M.neonFrame, 0, a * e, b * e), P.box(t, 2 * e, t, M.neonFrame, a * e, 0, b * e), P.box(t, t, 2 * e, M.neonFrame, a * e, b * e, 0)); }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) g.add(P.box(0.12, 0.12, 0.12, M.droneDark, x * e, y * e, z * e));
    const trace = P.plane(0.5, 0.08, M.trace, 0, -0.3, e + 0.01); trace.name = 'flicker'; trace.userData.noOutline = true; g.add(trace);
    const pool = P.plane(1.6, 1.6, M.puddleLight, 0, -1.15, 0); pool.rotation.x = -Math.PI / 2; pool.userData.noOutline = true; g.add(pool); return g; } },
  chunkWeights: { rhythm: 1.4, timing: 1, jump: 0.8 }, // neon and drones: rhythm
  audio: { musicPreset: 'city', impactTimbre: 'metal', footstepTimbre: 'wet' },
  robotAccent: { emissive: 0xff40c0, trailColor: 0xff60d0 },
};
