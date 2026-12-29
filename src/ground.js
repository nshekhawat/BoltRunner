// The ground of every world. Each world's file describes one height field for its ground and one for its lane strip; colour, normal, roughness and
// occlusion are all derived from that field here, so a rut is dark, dented, wet and shiny in the same place. Pure (no DOM, no three): the Worker
// builds the maps, node tests them, and wetAt() reads the same data on the CPU as the shader does on the GPU.
import { computeNoise, smooth, take } from './noise.js';
import { mulberry32 } from './daily.js';

export const TILE = 10; // u covered by one repeat, along x and in depth
export const GRID = 2.5; // u. The widest cell of the ground's mesh; the finer ones are halves and quarters of it, and the period is a multiple
export const PERIOD = 200, BAND_X = -60; // u. Relief, slow noise and props all repeat after this much scroll; the bands of props begin at BAND_X, far enough left for the orbiting cameras
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => smooth(clamp((x - a) / (b - a))), mod = (a, n) => ((a % n) + n) % n;

// ---- Kit for the worlds' height fields -------------------------------------------------------------------------------------------------------------
// Things lying about (stones, leaves, clods): random ellipses on a w × h tile that covers sx × sy units. d = 1 at a centre … 0 at its rim, id = which one (0–1).
export function scatter(w, h, sx, sy, seed, count, r0, r1, long = 1) {
  const d = new Float32Array(w * h), id = new Float32Array(w * h), R = mulberry32(seed), kx = w / sx, ky = h / sy;
  for (let b = 0; b < count; b++) {
    const cx = R() * sx, cy = R() * sy, r = r0 + (r1 - r0) * R() ** 2, a = R() * Math.PI, c = Math.cos(a), s = Math.sin(a), q = 0.02 + 0.98 * R(), l = r * long;
    for (let j = Math.floor((cy - l) * ky); j <= (cy + l) * ky; j++) for (let i = Math.floor((cx - l) * kx); i <= (cx + l) * kx; i++) {
      const dx = (i + 0.5) / kx - cx, dy = (j + 0.5) / ky - cy, e = 1 - Math.hypot((dx * c + dy * s) / l, (dy * c - dx * s) / r); if (e <= 0) continue;
      const k = mod(j, h) * w + mod(i, w); if (e > d[k]) { d[k] = e; id[k] = q; }
    }
  }
  return { d, id };
}
export const dome = (e, rough = 0) => { if (e <= 0) return 0; const k = clamp(e * (1 + rough) + rough * 0.35); return Math.sqrt(k * (2 - k)); }; // distance to the rim → the height of a half-buried pebble. rough (−0.5…0.5 noise) breaks the perfect oval
// Reads a field through two others: value noise is built on a square grid, and bending it hides the squares.
export function warp(a, bx, by, S, k) { const o = new Float32Array(S * S); for (let i = 0; i < S * S; i++) o[i] = sample(a, S, S, i % S / S + (bx[i] - 0.5) * k, (i / S | 0) / S + (by[i] - 0.5) * k, 1, 0); return o; }

// field(o, …) in a world's file fills, for texel i, H[i] = height (0 low … 1 high), C[i*3…] = colour (0–255) and Q[i] = dry roughness; lanes also
// A[i] = cover (0–1). ground.field(o, S): an S × S tile of 10 × 10 u. lane.field(o, W, H, w): 10 u along the track × w u across, y running away from
// the camera. bump = how many units tall a height of 1 is; it scales the normals. levels = where water (or ice) stands, see WET below.
export const rgb = (o, i, r, g, b, k = 1) => { o.C[i * 3] = r * k; o.C[i * 3 + 1] = g * k; o.C[i * 3 + 2] = b * k; };
// Two wheel ruts: 1 in the bottom of a rut, plus the soft shoulders pushed up beside it. y in units from the middle of the lane.
export const rutAt = (y, at, half) => Math.exp(-(((Math.abs(y) - at) / half) ** 4)), shoulderAt = (y, at, half) => { const d = Math.abs(y) - at, s = half * 0.55; return Math.exp(-(((d - half * 1.45) / s) ** 2)) + Math.exp(-(((d + half * 1.45) / s) ** 2)); };
export const treadAt = (x, y, pitch) => { const t = mod((x + Math.abs(y) * 0.7) / pitch, 1); return step(0.12, 0.3, t) * step(0.72, 0.54, t); }; // chevron bars pressed in by a tyre

// Noise for a tile that is not square: a square field read with a stretch, so both sides wrap.
export function noiseWH(W, H, opts) { const q = computeNoise(256, opts), out = new Float32Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) out[j * W + i] = sample(q, 256, 256, i / W, j / H, 1, 0); return out; }

// Bilinear, repeating, texel centres at half steps: what the GPU does with LinearFilter + RepeatWrapping. a = interleaved data, n = channels, c = channel.
export function sample(a, w, h, u, v, n, c) {
  const x = (u - Math.floor(u)) * w - 0.5, y = (v - Math.floor(v)) * h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, X = x0 < 0 ? w - 1 : x0, Y = (y0 < 0 ? h - 1 : y0) * w, X1 = X + 1 === w ? 0 : X + 1, Y1 = Y + w === w * h ? 0 : Y + w; // no % here: this runs a million times per world
  return mix(mix(a[(Y + X) * n + c], a[(Y + X1) * n + c], fx), mix(a[(Y1 + X) * n + c], a[(Y1 + X1) * n + c], fx), fy);
}
function blur(h, w, hh, rx, ry) { // separable box blur with wrap-around: the local average height, for cavities
  const t = new Float32Array(h.length), o = new Float32Array(h.length);
  for (let y = 0; y < hh; y++) { let s = 0; for (let i = -rx; i <= rx; i++) s += h[y * w + mod(i, w)]; for (let x = 0; x < w; x++) { t[y * w + x] = s / (2 * rx + 1); s += h[y * w + (x + rx + 1) % w] - h[y * w + mod(x - rx, w)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let i = -ry; i <= ry; i++) s += t[mod(i, hh) * w + x]; for (let y = 0; y < hh; y++) { o[y * w + x] = s / (2 * ry + 1); s += t[((y + ry + 1) % hh) * w + x] - t[mod(y - ry, hh) * w + x]; } }
  return o;
}
// One height field → the three textures the shader reads. color: rgb + cover. normal: tangent space. pack: r = occlusion, g = dry roughness, b = height.
function derive(o, w, h, sx, sy, bump) {
  const n = w * h, kx = w / sx, ky = h / sy, near = blur(o.H, w, h, Math.max(1, Math.round(0.07 * kx)), Math.max(1, Math.round(0.07 * ky))), wide = blur(o.H, w, h, Math.max(2, Math.round(0.34 * kx)), Math.max(2, Math.round(0.34 * ky)));
  const color = new Uint8Array(n * 4), normal = new Uint8Array(n * 4), pack = new Uint8Array(n * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, H = o.H, v = H[i], cut = Math.max(0, near[i] - v) * 2.4 + Math.max(0, wide[i] - v) * 1.5, ao = clamp(1 - cut, 0.3, 1), tint = clamp(1 - cut * 0.45 + Math.max(0, v - near[i]) * 0.9, 0.55, 1.25);
    const dx = (H[y * w + (x + 1) % w] - H[y * w + (x + w - 1) % w]) * 0.5 * kx * bump, dy = (H[((y + 1) % h) * w + x] - H[((y + h - 1) % h) * w + x]) * 0.5 * ky * bump, l = Math.sqrt(dx * dx + dy * dy + 1);
    for (let k = 0; k < 3; k++) color[i * 4 + k] = clamp(o.C[i * 3 + k] * tint, 0, 255); color[i * 4 + 3] = o.A ? o.A[i] * 255 : 255;
    normal[i * 4] = (-dx / l * 0.5 + 0.5) * 255; normal[i * 4 + 1] = (-dy / l * 0.5 + 0.5) * 255; normal[i * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; normal[i * 4 + 3] = 255;
    pack[i * 4] = ao * 255; pack[i * 4 + 1] = o.Q[i] * 255; pack[i * 4 + 2] = clamp(v) * 255; pack[i * 4 + 3] = 255;
  }
  return { w, h, color, normal, pack };
}
// All six maps of a world. S = ground texture size; the lane strip is 2 S × S / 2. A generator: each yield hands the frame back when this runs on the main thread.
export function* buildGround(def, S) {
  const { ground: G, lane: L } = def, W = S * 2, H = S / 2, alloc = n => ({ H: new Float32Array(n), C: new Float32Array(n * 3), Q: new Float32Array(n), A: null });
  const g = alloc(S * S); yield* G.field(g, S); yield; const ground = derive(g, S, S, TILE, TILE, G.bump); yield;
  const s = alloc(W * H); s.A = new Float32Array(W * H); yield* L.field(s, W, H, L.width); yield; const lane = derive(s, W, H, TILE, L.width, L.bump); return { ground, lane };
}
export const groundKey = (id, S) => `ground|${id}|${S}`;
export function* loadGround(def, S) { return take(groundKey(def.id, S)) ?? (yield* buildGround(def, S)); } // from the Worker when it was prefetched, else built here
export const buildGroundSync = (def, S) => { const g = buildGround(def, S); let r; do r = g.next(); while (!r.done); return r.value; };

// ---- The lie of the land: one formula, written once for the shader (it lifts the ground mesh) and once for the CPU (props stand on it) -------------
// Rolling hills far beside the track; near it swells of sand, snow or earth (surface.swell: their height), with a low bank along both edges of the track.
// All of it repeats after 200 u of scroll, and FLAT u to either side of the track's middle it is exactly flat, so gameplay geometry never moves. A world with
// surface.water has a river as well: its middle and its width wander along x, its bed cuts in below the lane, the hills stand back behind it and the swells
// end at its bank. p = (x including the scroll, z).
export const FLAT = 2.4;
const WAVE = 2 * Math.PI / PERIOD, BANK = [2, 0.6]; // BANK: the bed rises from this far inside the river's edge to this far outside it
export const landOf = s => ({ hills: [s.relief ?? 0, ...(s.water ? [20, 42] : [14, 36]), s.swell ?? 0], river: s.water ? [s.water.mid, s.water.half, s.water.level, s.water.depth] : [0, 0, 0, 0] });
export const RELIEF_GLSL = `
uniform vec4 uHills, uRiver; // uRiver: z of its middle, half its width, level of the water, depth of the bed (0 = no river)
float riverSide(vec2 p) { float k = ${WAVE.toFixed(10)}; return abs(p.y - uRiver.x - 0.65 * sin(p.x * k * 2.0 + 1.0) - 0.35 * sin(p.x * k * 5.0)) - uRiver.y - 0.4 * sin(p.x * k * 3.0 + 2.0); } // distance to the river's edge: below 0 in the water
float swell(vec2 p) {
  float k = ${WAVE.toFixed(10)}, a = abs(p.y - 0.25), u = 0.5 + 0.5 * sin(p.x * k * 21.0 + p.y * 0.25 + 1.8 * sin(p.x * k * 5.0 + p.y * 0.55)), v = 0.5 + 0.5 * sin(p.y * 1.15 - p.x * k * 9.0 + 1.7 * sin(p.x * k * 13.0 - p.y * 0.3)); // u: along the track, v: across it. Together they make mounds
  float h = smoothstep(${FLAT.toFixed(1)}, 5.2, a) * (0.2 * u + 0.8 * u * v) + smoothstep(${FLAT.toFixed(1)}, 3.1, a) * (1.0 - smoothstep(3.1, 4.4, a)) * (0.2 + 0.26 * v);
  return uHills.w * h * (uRiver.w > 0.0 ? 1.0 - smoothstep(4.6, 5.8, -p.y) : 1.0);
}
float relief(vec2 p) {
  float k = ${WAVE.toFixed(10)}, h = swell(p) + uHills.x * smoothstep(uHills.y, uHills.z, -p.y) * (0.55 + 0.32 * sin(p.x * k * 4.0 + p.y * 0.17) + 0.2 * sin(p.x * k * 9.0 - p.y * 0.29) + 0.1 * sin(p.x * k * 19.0 + p.y * 0.41));
  return uRiver.w > 0.0 ? h - uRiver.w * (1.0 - smoothstep(${(-BANK[0]).toFixed(1)}, ${BANK[1].toFixed(1)}, riverSide(p))) * smoothstep(6.0, 7.2, -p.y) : h;
}
`;
export const riverSide = (w, x, z) => Math.abs(z - w.mid - 0.65 * Math.sin(x * WAVE * 2 + 1) - 0.35 * Math.sin(x * WAVE * 5)) - w.half - 0.4 * Math.sin(x * WAVE * 3 + 2);
export function swellAt(surf, x, z) {
  if (!surf.swell) return 0; const a = Math.abs(z - 0.25), u = 0.5 + 0.5 * Math.sin(x * WAVE * 21 + z * 0.25 + 1.8 * Math.sin(x * WAVE * 5 + z * 0.55)), v = 0.5 + 0.5 * Math.sin(z * 1.15 - x * WAVE * 9 + 1.7 * Math.sin(x * WAVE * 13 - z * 0.3));
  return surf.swell * (step(FLAT, 5.2, a) * (0.2 * u + 0.8 * u * v) + step(FLAT, 3.1, a) * (1 - step(3.1, 4.4, a)) * (0.2 + 0.26 * v)) * (surf.water ? 1 - step(4.6, 5.8, -z) : 1);
}
export function reliefAt(surf, x, z) {
  const { hills: [up, a, b] } = landOf(surf), w = surf.water, h = swellAt(surf, x, z) + up * step(a, b, -z) * (0.55 + 0.32 * Math.sin(x * WAVE * 4 + z * 0.17) + 0.2 * Math.sin(x * WAVE * 9 - z * 0.29) + 0.1 * Math.sin(x * WAVE * 19 + z * 0.41));
  return w ? h - w.depth * (1 - step(-BANK[0], BANK[1], riverSide(w, x, z))) * step(6, 7.2, -z) : h;
}

// Distance from x to the nearest ford's edge, below 0 inside (a very large number where there is none).
export const fordGap = (surf, x) => { const F = surf.water?.fords; return F ? Math.min(Math.abs(mod(x - F[0] + 100, 200) - 100), Math.abs(mod(x - F[1] + 100, 200) - 100)) - F[2] : 1e9; };

// ---- Wetness: one formula, written once for the shader and once for the CPU, from the same constants --------------------------------------------
// Slow noise (40 u and 200 u waves of the shared noise texture's green channel) says how high the water stands; whatever lies lower is under it.
// levels = [level on dry stretches, level on wet stretches, how wide the border between wet and dry is (default WET.film)], in units of the height map. Below 0 nothing is ever wet.
export const slowNoise = () => ({ size: 256, r: computeNoise(256, { scale: 4, octaves: 6, seed: 101 }), g: computeNoise(256, { scale: 4, octaves: 5, seed: 211 }) }); // the shared noise texture's two channels
// surface.water.fords = [x, x, half length]: twice per 200 u a shallow stream runs across the lane into the river. There the water stands higher than almost anything on the ground.
export const WET = { region: [0.46, 0.6], film: 0.07, wander: 0.07, laneZ: 0.25, turn: [1.25, 0.43], ford: 0.95 }; // turn: how often the lane's second cut repeats per tile, and its shift (a world's lane.turn overrides it)
const f = n => n.toFixed(4);
export const WET_GLSL = `
float groundRegion(vec4 slow, vec4 mid) { return smoothstep(${f(WET.region[0])}, ${f(WET.region[1])}, mid.g * 0.6 + slow.g * 0.4); }
float groundFord(float x, vec4 mid, vec3 fords) { return fords.z > 0.0 ? 1.0 - smoothstep(0.72, 1.0, (min(abs(mod(x - fords.x + 100.0, 200.0) - 100.0), abs(mod(x - fords.y + 100.0, 200.0) - 100.0)) + (mid.r - 0.5) * 5.0) / fords.z) : 0.0; } // 1 inside a ford. Its banks follow the slow noise
float groundLevel(float region, float ford, vec2 levels) { return mix(mix(levels.x, levels.y, region), ${f(WET.ford)}, ford); }
float groundWet(float over, float film, float pixel) { float e = max(film, pixel); return smoothstep(0.5 * (film - e), 0.5 * (film + e), over); } // over: how far the water stands above this spot. pixel: how much of that one pixel covers. Far away it is more than the whole border, which then widens, or wet ruts would end in saw teeth
float groundCut(vec4 mid) { return smoothstep(0.44, 0.56, mid.r); }                                  // which of two cuts of the tile lies on top: hides the repeat
vec2 groundLay(vec2 u) { return vec2(0.8 * u.x - 0.6 * u.y, 0.6 * u.x + 0.8 * u.y); }                 // the first cut lies turned by 36.87 degrees (a 3-4-5 triangle): along the track the 10 u tile then repeats only every 50 u, and still exactly after 200 u
vec2 groundTurn(vec2 u) { return vec2(0.8 * u.x + 0.6 * u.y, 0.8 * u.y - 0.6 * u.x) + vec2(0.37, 0.71); } // the second cut: turned the other way and shifted
float laneShift(vec4 slow, vec4 mid) { return (mid.g * 0.6 + slow.r * 0.4 - 0.5) * ${f(WET.wander)} * 2.0; } // the track wanders a little instead of running dead straight
vec2 laneTurn(vec2 u, vec2 turn) { return vec2(u.x * turn.x + turn.y, 1.0 - u.y); }                  // the lane's second cut: mirrored, so the ruts stay in place, and a little shorter (8 u against 10 u), so the two repeat together only every 40 u
`;
// 0 = dry … 1 = under water at (x, z). x includes the scroll; z as in the world. noise = slowNoise(): row 0 lies at v = 1, because three flips canvas textures.
export function makeWetAt(def, maps, noise) {
  const n = noise.size, slow = [0, 0], mid = [0, 0], at = (out, u, v) => { out[0] = sample(noise.r, n, n, u, 1 - v, 1, 0); out[1] = sample(noise.g, n, n, u, 1 - v, 1, 0); }, G = maps.ground, L = maps.lane, w = def.lane.width, [turn, shift] = def.lane.turn ?? WET.turn, F = def.ground.surface.water?.fords;
  return (x, z) => {
    const u = x / TILE, v = 3 - z / TILE; at(slow, u * 0.05, v * 0.05); at(mid, u * 0.25 + 0.13, v * 0.25 + 0.13);
    const ford = F ? 1 - step(0.72, 1, (Math.min(Math.abs(mod(x - F[0] + 100, 200) - 100), Math.abs(mod(x - F[1] + 100, 200) - 100)) + (mid[0] - 0.5) * 5) / F[2]) : 0;
    const region = step(WET.region[0], WET.region[1], mid[1] * 0.6 + slow[1] * 0.4), cut = step(0.44, 0.56, mid[0]), wet = (h, lv) => step(0, lv[2] ?? WET.film, mix(mix(lv[0], lv[1], region), WET.ford, ford) - h);
    let out = wet(mix(sample(G.pack, G.w, G.h, 0.8 * u - 0.6 * v, 0.6 * u + 0.8 * v, 4, 2), sample(G.pack, G.w, G.h, 0.8 * u + 0.6 * v + 0.37, 0.8 * v - 0.6 * u + 0.71, 4, 2), cut) / 255, def.ground.levels);
    const t = 0.5 + (WET.laneZ - z) / w; if (t > 0 && t < 1) {
      const s = t + (mid[1] * 0.6 + slow[0] * 0.4 - 0.5) * WET.wander * 2, two = (a, c) => mix(sample(a, L.w, L.h, u, s, 4, c), sample(a, L.w, L.h, u * turn + shift, 1 - s, 4, c), cut) / 255;
      out = mix(out, wet(two(L.pack, 2), def.lane.levels), two(L.color, 3)); }
    return out;
  };
}
