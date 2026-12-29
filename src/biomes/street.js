// The city's houses and what stands on its pavement, as real shapes: windows and shops are openings in the wall, not a picture of them. A wall is a Frame: a = along it,
// y = up, d = out of it (negative: into the house). Each material collects its faces in one Faces. The chase camera is lower than any roof, so what only a bird sees is left out.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export class Faces {
  constructor() { this.p = []; this.n = []; this.u = []; }
  // Four corners, counter-clockwise from outside. uv: [u0, v0, u1, v1] for corners 0 and 2, or by position (the plain grey of stone).
  quad(q, n, uv) { const U = uv ? [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]] : q.map(c => [(Math.abs(n.x) > 0.7 ? c.z : c.x) * 0.25, (Math.abs(n.y) > 0.7 ? c.z : c.y) * 0.25]); for (const k of [0, 1, 2, 0, 2, 3]) { const c = q[k]; this.p.push(c.x, c.y, c.z); this.n.push(n.x, n.y, n.z); this.u.push(...U[k]); } }
  mesh(mat) { const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m; }
}
export class Frame {
  constructor(o, along) { this.o = o; this.U = along; this.N = V().crossVectors(along, UP); }
  at(a, y, d) { return V(this.o.x + this.U.x * a + this.N.x * d, this.o.y + y, this.o.z + this.U.z * a + this.N.z * d); }
  face(F, a0, a1, y0, y1, d, uv) { F.quad([this.at(a0, y0, d), this.at(a1, y0, d), this.at(a1, y1, d), this.at(a0, y1, d)], this.N, uv); }
  // A block on the wall. Its back is never seen, its top only below eye level (top: true).
  box(F, a0, a1, y0, y1, d0, d1, top = false) {
    const c = (a, y, d) => this.at(a, y, d), L = this.U.clone().negate(); this.face(F, a0, a1, y0, y1, d1);
    F.quad([c(a0, y0, d0), c(a0, y0, d1), c(a0, y1, d1), c(a0, y1, d0)], L); F.quad([c(a1, y0, d1), c(a1, y0, d0), c(a1, y1, d0), c(a1, y1, d1)], this.U); if (y0 > 0.02) F.quad([c(a0, y0, d0), c(a1, y0, d0), c(a1, y0, d1), c(a0, y0, d1)], V(0, -1, 0)); if (top) F.quad([c(a0, y1, d1), c(a1, y1, d1), c(a1, y1, d0), c(a0, y1, d0)], UP);
  }
  // A slanting bar from one point of the wall to another, t thick, between depths d0 and d1.
  bar(F, a0, y0, a1, y1, d0, d1, t) {
    const l = Math.hypot(a1 - a0, y1 - y0), s = -(y1 - y0) / l * t / 2, k = (a1 - a0) / l * t / 2, c = (a, y, d) => this.at(a, y, d), n = this.U.clone().multiplyScalar(s).add(V(0, k, 0)).normalize(), A = [a0 - s, y0 - k], B = [a1 - s, y1 - k], C = [a1 + s, y1 + k], D = [a0 + s, y0 + k], flip = k < 0;
    const q = (w, m) => F.quad(flip ? [w[1], w[0], w[3], w[2]] : w, m); q([c(...A, d1), c(...B, d1), c(...C, d1), c(...D, d1)], this.N); q([c(...D, d1), c(...C, d1), c(...C, d0), c(...D, d0)], n); q([c(...A, d0), c(...B, d0), c(...B, d1), c(...A, d1)], n.clone().negate());
  }
}
// The facade texture has 8 × 8 windows a tile; this is where one lies in its cell (city.js paints it there).
export const HOLE = [6 / 32, 27 / 32, 5 / 32, 25 / 32];
// A wall with its windows set back. The wall between them stays flat, so it costs little: a band above each row and a pier beside each window. each(a0, a1, y0, y1, col, row): what hangs on a window.
function wall(W, w, y0, h, cols, rows, o, deep, each) {
  const { F, wall: B } = W, cw = w / cols, ch = h / rows, u = a => (a / cw) / 8 + o, v = y => ((y - y0) / ch) / 8 + o, on = (a0, a1, b0, b1) => F.face(B, a0, a1, b0, b1, 0, [u(a0), v(b0), u(a1), v(b1)]);
  for (let r = 0; r <= rows; r++) on(0, w, r ? y0 + (r - 1 + HOLE[3]) * ch : y0, r < rows ? y0 + (r + HOLE[2]) * ch : y0 + h);
  for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++) {
    const b0 = y0 + (r + HOLE[2]) * ch, b1 = y0 + (r + HOLE[3]) * ch; on(c ? (c - 1 + HOLE[1]) * cw : 0, c < cols ? (c + HOLE[0]) * cw : w, b0, b1); if (c === cols) continue;
    const a0 = (c + HOLE[0]) * cw, a1 = (c + HOLE[1]) * cw, p = (a, y, d) => F.at(a, y, d), e = 0.09 * cw, L = F.U.clone().negate(); F.face(B, a0, a1, b0, b1, -deep, [u(a0), v(b0), u(a1), v(b1)]); // the glass; then the four sides of the opening, painted like the wall next to it
    B.quad([p(a0, b0, 0), p(a0, b0, -deep), p(a0, b1, -deep), p(a0, b1, 0)], F.U, [u(a0 - e), v(b0), u(a0), v(b1)]); B.quad([p(a1, b0, -deep), p(a1, b0, 0), p(a1, b1, 0), p(a1, b1, -deep)], L, [u(a1), v(b0), u(a1 + e), v(b1)]);
    // The bottom of an opening is only seen from above, so not upstairs.
    if (b0 < 6) B.quad([p(a0, b0, 0), p(a1, b0, 0), p(a1, b0, -deep), p(a0, b0, -deep)], UP, [u(a0), v(b0 - e), u(a1), v(b0)]); B.quad([p(a0, b1, -deep), p(a1, b1, -deep), p(a1, b1, 0), p(a0, b1, 0)], V(0, -1, 0), [u(a0), v(b1), u(a1), v(b1 + e)]); each?.(a0, a1, b0, b1, c, r);
  }
}
const plain = (W, w, y0, h, cols, rows, o) => W.F.face(W.wall, 0, w, y0, y0 + h, 0, [o, o, cols / 8 + o, rows / 8 + o]);
// A flat cornice that steps out three times, with a row of blocks beneath it, and the parapet on top.
function cornice(F, S, w, y, big, blocks) { F.box(S, -0.1 * big, w + 0.1 * big, y - 0.55, y - 0.3, 0, 0.14 * big); F.box(S, -0.25 * big, w + 0.25 * big, y - 0.3, y - 0.08, 0, 0.36 * big); F.box(S, -0.4 * big, w + 0.4 * big, y - 0.08, y + 0.14, 0, 0.52 * big); F.box(S, 0, w, y + 0.14, y + 0.85, -0.3, 0.05); if (blocks) for (let a = 0.2, k = Math.max(2, Math.round(w / 0.75)), s = (w - 0.4) / k; a < w - 0.2; a += s) F.box(S, a + s * 0.25, a + s * 0.75, y - 0.62, y - 0.3, 0.05, 0.3 * big); }
// Landings with rails on every floor and stairs between them.
function fireEscape(F, S, a0, a1, y0, step, n) {
  for (let r = 0; r < n; r++) {
    const y = y0 + r * step; for (let k = 0; k < 5; k++) F.box(S, a0, a1, y - 0.06, y, 0.08 + k * 0.22, 0.22 + k * 0.22); for (const a of [a0 + 0.2, a1 - 0.2]) F.bar(S, a, y - 0.75, a + 0.01, y - 0.06, 0.05, 0.12, 0.08);
    for (const h of [0.5, 0.95]) { F.box(S, a0, a1, y + h, y + h + 0.05, 1.08, 1.13); for (const a of [a0, a1 - 0.05]) F.box(S, a, a + 0.05, y + h, y + h + 0.05, 0, 1.1); } for (let a = a0, k = Math.round((a1 - a0) / 0.42); a <= a1 + 0.01; a += (a1 - a0 - 0.04) / k) F.box(S, a, a + 0.035, y, y + 0.95, 1.085, 1.125);
    if (r < n - 1) { const up = r % 2 ? [a1 - 0.5, a0 + 0.7] : [a0 + 0.5, a1 - 0.7]; for (const d of [0.32, 0.86]) F.bar(S, up[0], y, up[1], y + step, d, d + 0.05, 0.14); for (let k = 1; k < 9; k++) { const t = k / 9, a = up[0] + (up[1] - up[0]) * t; F.box(S, a - 0.13, a + 0.13, y + step * t - 0.02, y + step * t + 0.02, 0.34, 0.88); } }
  }
}
// One shop: a lit room 1.1 u deep behind its window, with goods on a board, or a door in a deeper porch. k: which of the four colours of the shop texture.
function shopBay(F, W, a0, a1, top, kind, k, R) {
  const { shop: S, frame: D, concrete: C, awning: A } = W, w = a1 - a0, lit = [(k + 0.09) / 4, 0.12, (k + 0.91) / 4, 0.8], c = (a, y, d) => F.at(a, y, d), deep = 1.1;
  F.face(S, a0, a1, 0, top, -deep, lit); D.quad([c(a0, 0, 0), c(a0, 0, -deep), c(a0, top, -deep), c(a0, top, 0)], F.U); D.quad([c(a1, 0, -deep), c(a1, 0, 0), c(a1, top, 0), c(a1, top, -deep)], F.U.clone().negate()); D.quad([c(a0, top, -deep), c(a1, top, -deep), c(a1, top, 0), c(a0, top, 0)], V(0, -1, 0)); D.quad([c(a0, 0.08, 0), c(a1, 0.08, 0), c(a1, 0.08, -deep), c(a0, 0.08, -deep)], UP);
  if (kind === 0) { // a door between two narrow panes
    const m = (a0 + a1) / 2; for (const a of [a0, m - 0.62, m + 0.54, a1 - 0.08]) F.box(D, a, a + 0.08, 0, top, -0.12, 0.02); F.box(D, a0, a1, 2.3, 2.42, -0.12, 0.03); F.box(D, m - 0.54, m + 0.54, 0.02, 0.42, -0.1, -0.03); F.box(D, m - 0.54, m + 0.54, 1.02, 1.1, -0.1, -0.03); F.box(C, m + 0.36, m + 0.41, 0.85, 1.35, -0.03, 0.05); F.box(C, a0 + 0.1, a1 - 0.1, 0, 0.12, 0, 0.42, true);
  } else {
    F.box(C, a0, a1, 0, 0.55, -0.16, 0.04, true); for (let i = 0; i <= 2; i++) F.box(D, a0 + (w - 0.07) * i / 2, a0 + (w - 0.07) * i / 2 + 0.07, 0.55, top, -0.1, 0.0); F.box(D, a0, a1, 2.3, 2.38, -0.1, 0.01);
    if (kind === 1) for (let a = a0 + 0.3; a < a1 - 0.5; a += 0.5 + R() * 0.3) { const h = 0.3 + R() * 0.75, b = 0.13 + R() * 0.12; F.box(D, a, a + 2 * b, 0.55, 0.55 + h, -0.75, -0.45); if (R() < 0.6) F.box(D, a + b * 0.5, a + b * 1.5, 0.55 + h, 0.62 + h * 1.35, -0.68, -0.52); } // parcels, bottles, a lamp: dark against the light behind them
    else { F.box(D, a0 + 0.2, a1 - 0.2, 1.3, 1.36, -0.8, -0.5); for (let a = a0 + 0.35; a < a1 - 0.4; a += 0.34) F.box(D, a, a + 0.2, 1.36, 1.6 + R() * 0.3, -0.75, -0.55); for (let a = a0 + 0.45; a < a1 - 0.6; a += 0.62) F.box(D, a, a + 0.38, 0.55, 0.85 + R() * 0.25, -0.75, -0.45); }
  }
  if (kind === 2 || (kind === 1 && R() < 0.35)) { // an awning: a sloping cloth, its ends, and a hem cut into tongues
    const n = Math.round(w / 0.36), v = (k * 2 + 1) / 8, o = V(0, 0, 0).addScaledVector(F.N, 0.45).add(V(0, 1, 0)).normalize(), y1 = top + 0.12, y0 = top - 0.5, d = 1.35; A.quad([c(a0, y0, d), c(a1, y0, d), c(a1, y1, 0.05), c(a0, y1, 0.05)], o, [0, v, n / 2, v]); A.quad([c(a0, y1, 0.04), c(a1, y1, 0.04), c(a1, y0 - 0.01, d), c(a0, y0 - 0.01, d)], o.clone().negate(), [0, v, n / 2, v]);
    for (let i = 0; i < n; i++) F.face(A, a0 + w * i / n, a0 + w * (i + 1) / n, y0 - (i % 2 ? 0.2 : 0.3), y0, d, [i / 2 + 0.02, v, i / 2 + 0.48, v]); for (const [a, N] of [[a0, F.U.clone().negate()], [a1, F.U]]) { const q = [c(a, y0, 0.05), c(a, y0, d), c(a, y1, 0.05), c(a, y1, 0.05)]; A.quad(N === F.U ? [q[1], q[0], q[2], q[2]] : q, N, [0.05, v, 0.45, v]); }
  }
}
// A water tank on legs, or a block of ventilators, on the roof at height y.
function roofPlant(ctx, M, g, F, W, w, y, i, R) {
  const { prim: P } = ctx, a = w * (0.25 + 0.4 * R());
  if (i % 3 === 0) { const x = a - w / 2, r = 1.25; g.add(P.cyl(r, r * 1.04, 2.3, M.concrete, x, y + 3.35, -0.8, 14), P.cone(r * 1.12, 0.85, M.concrete, x, y + 4.9, -0.8, 14)); for (const k of [2.65, 3.4, 4.15]) g.add(P.cyl(r * 1.05, r * 1.05, 0.08, M.frame, x, y + k, -0.8, 14)); for (const s of [-0.8, 0.8]) { F.box(W.frame, a + s - 0.08, a + s + 0.08, y, y + 2.2, -5.1, -4.94); F.box(W.frame, a + s - 0.08, a + s + 0.08, y, y + 2.2, -6.4, -6.2); } F.bar(W.frame, a - 0.8, y + 0.3, a + 0.8, y + 2.1, -5.06, -5, 0.09); F.bar(W.frame, a - 0.8, y + 2.1, a + 0.8, y + 0.3, -5.06, -5, 0.09); }
  else { F.box(W.concrete, a - 1.2, a + 1.2, y, y + 1.7, -5, -2.4); for (let k = 0; k < 5; k++) F.face(W.frame, a - 1, a + 1, y + 0.9 + k * 0.15, y + 0.96 + k * 0.15, -2.36); F.box(W.concrete, a + 1.8, a + 2.7, y, y + 2.4, -4.5, -3); g.add(P.cyl(0.18, 0.18, 1.9, M.concrete, a - w / 2 - 2, y + 0.9, 1, 8), P.cyl(0.3, 0.3, 0.2, M.concrete, a - w / 2 - 2, y + 1.9, 1, 8)); }
  if (i % 2) { const x = w * 0.75 - w / 2; g.add(P.cyl(0.05, 0.09, 5, M.concrete, x, y + 2.7, 0, 5)); for (const k of [3.2, 4, 4.6]) g.add(P.box(1.5 - k * 0.2, 0.05, 0.05, M.concrete, x, y + k, 0)); }
}
// near: 0 = the row across the street: everything. 1 = the row behind it: windows, ledges, roofs. Origin on the ground, in the middle; the front looks to +z.
export function house(ctx, M, w, h, d, i, near = 0) {
  const g = new THREE.Group(), R = ctx.rnd(i * 53 + near * 17 + 9), base = near ? 0 : 3.6, cols = Math.max(2, Math.round(w / 2.4)), rows = Math.max(1, Math.round((h - base) / 3.2)), ch = (h - base) / rows, o = (i * 3 % 8) / 8, style = i % 4;
  const W = Object.fromEntries(['wall', 'shop', 'frame', 'concrete', 'awning'].map(k => [k, new Faces()])), F = W.F = new Frame(V(-w / 2, 0, d / 2), V(1, 0, 0)), S = W.concrete, B = W.frame, ladder = !near && style === 0 && cols >= 4, from = Math.floor((cols - 2) / 2), deep = near ? 0.4 : 0.34;
  wall(W, w, base, h - base, cols, rows, o, deep, near ? null : (a0, a1, b0, b1, c, r) => {
    const m = (a0 + a1) / 2, y = b0 + (b1 - b0) * 0.52, out = ladder && c >= from && c < from + 2; F.face(B, m - 0.035, m + 0.035, b0, b1, -deep + 0.05); F.face(B, a0, a1, y - 0.04, y + 0.04, -deep + 0.06); // sash bars: thinner than a pixel from the side, so only their fronts
    F.box(S, a0 - 0.12, a1 + 0.12, b0 - 0.16, b0, -0.05, 0.16, b0 < 5); if (style !== 1) F.box(S, a0 - 0.1, a1 + 0.1, b1, b1 + (style === 2 ? 0.14 : 0.28), 0, 0.1); // sill and lintel
    if (!out && R() < 0.14) { F.box(S, m - 0.62, m - 0.02, b0, b0 + 0.46, -0.1, 0.42); for (let k = 0; k < 4; k++) F.face(B, m - 0.57, m - 0.07, b0 + 0.07 + k * 0.1, b0 + 0.11 + k * 0.1, 0.43); } // an air conditioner
    else if (style === 2 && c % 2 === 1 && r % 2 === 0) { F.box(S, a0 - 0.35, a1 + 0.35, b0 - 0.3, b0 - 0.14, 0, 1); F.box(B, a0 - 0.35, a1 + 0.35, b0 + 0.72, b0 + 0.78, 0.92, 0.98); for (const a of [a0 - 0.35, a1 + 0.29]) F.box(B, a, a + 0.06, b0 + 0.72, b0 + 0.78, 0, 0.95); for (let k = 0, n = 9; k <= n; k++) { const a = a0 - 0.33 + (a1 - a0 + 0.62) * k / n; F.box(B, a, a + 0.035, b0 - 0.14, b0 + 0.74, 0.93, 0.965); } } // a balcony
  });
  // the side that looks down the street, toward the camera; the other one is only seen while the title camera circles
  W.F = new Frame(V(-w / 2, 0, -d / 2), V(0, 0, 1)); wall(W, d, base, h - base, Math.round(d / 2.4), rows, o + 0.25, deep); cornice(W.F, S, d, h, near ? 1.3 : 1, false); W.F = new Frame(V(w / 2, 0, d / 2), V(0, 0, -1)); plain(W, d, base, h - base, Math.round(d / 2.4), rows, o + 0.5); if (base) for (const side of [new Frame(V(-w / 2, 0, -d / 2), V(0, 0, 1)), W.F]) side.face(S, 0, d, 0, base, 0);
  cornice(F, S, w, h, near ? 1.3 : 1, style !== 1);
  if (style === 1) for (let c = 0; c <= cols; c += near ? 2 : 1) { const a = Math.min(w - 0.36, Math.max(0, c * w / cols - 0.18)); F.box(S, a, a + 0.36, base, h - 0.5, 0, near ? 0.45 : 0.3); } // piers from the street to the roof
  else for (let r = 1; r < rows; r += style === 3 ? 1 : 3) F.box(S, -0.08, w + 0.08, base + r * ch - 0.1, base + r * ch + 0.08, 0, style === 3 ? 0.16 : 0.24); // ledges
  if (ladder) fireEscape(F, B, w / cols * from + 0.1, w / cols * (from + 2) - 0.1, base + ch * (1 + HOLE[2]) - 0.05, ch, rows - 1);
  if (!near) {
    const n = Math.max(2, Math.round(w / 3.4)), b = w / n, door = 1 + (i % (n - 1)); F.box(S, -0.12, w + 0.12, base - 0.12, base + 0.16, 0, 0.42); F.box(B, 0, w, base - 0.72, base - 0.12, -0.05, 0.12); // ledge and name board over the shops
    for (let k = 0; k <= n; k++) { const a = Math.min(w - 0.44, Math.max(0, k * b - 0.22)); F.box(S, a, a + 0.44, 0, base - 0.72, -0.2, 0.1); F.box(S, a - 0.05, a + 0.49, 0, 0.4, -0.2, 0.17, true); F.box(S, a - 0.05, a + 0.49, base - 0.92, base - 0.72, -0.2, 0.18); }
    for (let k = 0; k < n; k++) shopBay(F, W, k * b + (k ? 0.22 : 0.44), (k + 1) * b - (k < n - 1 ? 0.22 : 0.44), base - 0.72, k === door ? 0 : 1 + (k + i) % 2, (k + i) % 4, R);
  }
  roofPlant(ctx, M, g, new Frame(V(-w / 2, 0, d / 2), V(1, 0, 0)), W, w, h + (near ? 0.6 : 0.3), i, R);
  g.add(W.wall.mesh(M.windows[i % M.windows.length])); for (const k of ['shop', 'frame', 'concrete', 'awning']) if (W[k].p.length) g.add(W[k].mesh(M[k])); return g;
}
// The skyline: towers that step back twice, with ribs and a mast. So far away the windows stay flat.
export function tower(ctx, M, w, h, d, i) {
  const { prim: P } = ctx, g = new THREE.Group(), W = { wall: new Faces(), concrete: new Faces() }, S = W.concrete, steps = i % 3 === 1 ? [[1, 0, 1]] : [[1, 0, 0.58], [0.76, 0.58, 0.84], [0.5, 0.84, 1]];
  for (const [k, from, to] of steps) { const ww = w * k, dd = d * k, y = h * from, hh = h * (to - from), cols = Math.max(2, Math.round(ww / 2.4)), rows = Math.max(1, Math.round(hh / 3.2)), o = (i * 3 % 8) / 8;
    for (const [F, l] of [[new Frame(V(-ww / 2, 0, dd / 2), V(1, 0, 0)), ww], [new Frame(V(-ww / 2, 0, -dd / 2), V(0, 0, 1)), dd], [new Frame(V(ww / 2, 0, dd / 2), V(0, 0, -1)), dd]]) { W.F = F; plain(W, l, y, hh, l === ww ? cols : Math.round(dd / 2.4), rows, o); F.box(S, -0.35, l + 0.35, y + hh - 0.4, y + hh + 0.8, -0.4, 0.4); for (let c = 0, n = Math.max(2, Math.round(l / 4.8)); c <= n; c++) { const a = Math.min(l - 0.6, Math.max(0, c * l / n - 0.3)); F.box(S, a, a + 0.6, y, y + hh, 0, 0.5); } } }
  if (i % 3 !== 1) g.add(P.cyl(0.12, 0.45, h * 0.16, M.concrete, 0, h * 1.08, 0, 6)); else g.add(P.box(w * 0.5, 3, d * 0.5, M.concrete, 0, h + 1.5, 0), P.cyl(0.1, 0.16, 9, M.concrete, w * 0.12, h + 7, 0, 5)); g.add(W.wall.mesh(M.windows[i % M.windows.length]), S.mesh(M.concrete)); return g;
}
// A sign in a case, w wide. k: which of the four texts. blade: it stands out from the wall and looks down the street.
export function sign(M, w, k, blade = false) {
  k %= 4; const g = new THREE.Group(), h = w * 0.46, B = new Faces(), T = new Faces(), F = blade ? new Frame(V(0, 0, 0.35), V(0, 0, 1)) : new Frame(V(-w / 2, 0, 0.3), V(1, 0, 0)), u = (k % 2) / 2, v = (k >> 1) / 2, lies = [u + 0.012, v + 0.135, u + 0.488, v + 0.365];
  F.box(B, -0.1, w + 0.1, -0.1, h + 0.1, -0.3, 0, true); F.face(T, 0, w, 0, h, 0.03, lies); const back = new Frame(F.at(w, 0, -0.3), F.U.clone().negate()); back.face(B, -0.1, w + 0.1, -0.1, h + 0.1, 0); if (blade) back.face(T, 0, w, 0, h, 0.03, lies);
  for (const a of blade ? [0.2, w - 0.2] : [w * 0.18, w * 0.82]) F.box(B, a - 0.04, a + 0.04, h, h + 0.5, -0.2, -0.12); if (!blade) for (const a of [w * 0.18, w * 0.82]) F.box(B, a - 0.04, a + 0.04, h * 0.3, h * 0.3 + 0.08, -0.6, -0.3); else F.box(B, -0.35, w, h + 0.44, h + 0.52, -0.2, -0.12);
  g.add(B.mesh(M.frame), T.mesh(M.sign)); return g;
}
// 20 u of pavement in slabs with a kerb. near: the kerb looks away from the camera's side of the street. joint: below 1 for deeper slabs, far away.
export function pavement(M, deep, near = false, joint = 1) {
  const S = new Faces(), K = new Faces(), F = near ? new Frame(V(10, 0, 0), V(-1, 0, 0)) : new Frame(V(-10, 0, 0), V(1, 0, 0)), j = 0.025, rows = Math.max(1, Math.round(deep / 1.2 * joint)), b = deep / rows; // a kerb with a sloping edge, then rows of slabs with open joints
  for (let i = 0; i < 10; i++) { const a = i * 2, c = (x, y, d) => F.at(x, y, d), s = V(0, 0.8, 0).addScaledVector(F.N, 0.6); F.face(K, a + 0.02, a + 1.98, 0, 0.17, 0); K.quad([c(a + 0.02, 0.17, 0), c(a + 1.98, 0.17, 0), c(a + 1.98, 0.24, -0.07), c(a + 0.02, 0.24, -0.07)], s); K.quad([c(a + 0.02, 0.24, -0.07), c(a + 1.98, 0.24, -0.07), c(a + 1.98, 0.24, -0.32), c(a + 0.02, 0.24, -0.32)], UP);
    for (let r = 0; r < rows; r++) { const shift = r % 2 ? 1 : 0, d0 = -0.34 - r * b, d1 = d0 - b, y = 0.2 + ((i * 7 + r * 5) % 4) * 0.006; F.box(S, a + shift - 0, a + shift + 2 - j, 0.12, y, d1 + j, d0, true); } }
  F.face(S, 0, 20, 0, 0.12, -0.33); S.quad([F.at(0, 0.12, -0.3), F.at(20, 0.12, -0.3), F.at(20, 0.12, -0.34 - deep), F.at(0, 0.12, -0.34 - deep)], UP); const g = new THREE.Group(); g.add(S.mesh(M.concrete), K.mesh(M.kerb)); return g;
}
const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg), solid = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; };
// A litter bin, a bench, a newspaper box, three bollards: in turn.
export function furniture(ctx, M, i) {
  const { prim: P } = ctx, g = P.group(), y = 0.2;
  if (i % 4 === 0) { g.add(solid(lathe([[0.26, 0], [0.28, 0.05], [0.3, 0.75], [0.34, 0.78], [0.34, 0.85], [0.22, 0.88], [0.2, 0.8]]), M.pole, 0, y, 0)); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; g.add(P.box(0.03, 0.62, 0.05, M.frame, Math.cos(a) * 0.31, y + 0.42, Math.sin(a) * 0.31).rotateY(-a)); } }
  else if (i % 4 === 1) { for (const x of [-0.75, 0.75]) g.add(P.box(0.07, 0.42, 0.45, M.frame, x, y + 0.21, 0), P.box(0.07, 0.5, 0.06, M.frame, x, y + 0.68, -0.25).rotateX(-0.2), P.box(0.06, 0.05, 0.42, M.frame, x, y + 0.65, 0)); for (let k = 0; k < 4; k++) g.add(P.box(1.8, 0.045, 0.1, M.wood, 0, y + 0.44, 0.19 - k * 0.125)); for (let k = 0; k < 3; k++) g.add(P.box(1.8, 0.1, 0.04, M.wood, 0, y + 0.58 + k * 0.14, -0.215 - k * 0.028).rotateX(-0.2)); }
  else if (i % 4 === 2) { g.add(P.box(0.5, 0.75, 0.42, M.postbox, 0, y + 0.72, 0), P.box(0.4, 0.34, 0.03, M.frame, 0, y + 0.85, 0.215), P.box(0.54, 0.06, 0.46, M.postbox, 0, y + 1.12, 0), P.box(0.2, 0.04, 0.05, M.concrete, 0, y + 0.6, 0.23)); for (const x of [-0.2, 0.2]) for (const z of [-0.16, 0.16]) g.add(P.box(0.05, 0.36, 0.05, M.frame, x, y + 0.18, z)); }
  else for (const x of [-1.2, 0, 1.2]) g.add(solid(lathe([[0.13, 0], [0.13, 0.08], [0.09, 0.12], [0.085, 0.66], [0.12, 0.7], [0.12, 0.76], [0.09, 0.82], [0.001, 0.88]], 12), M.frame, x, y, 0));
  return g;
}
// A lamp post with a foot, a curved arm and a hood over the light.
export function streetLamp(ctx, M) {
  const { prim: P } = ctx, g = P.group(), arm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 4.3, 0), V(0.04, 4.85, 0), V(0.32, 5.12, 0), V(0.75, 5.14, 0), V(1.1, 5.08, 0)]), 10, 0.05, 6);
  g.add(solid(lathe([[0.2, 0], [0.2, 0.12], [0.15, 0.2], [0.13, 0.75], [0.16, 0.8], [0.09, 0.9], [0.065, 4.4], [0.1, 4.45], [0.001, 4.5]], 10), M.pole), solid(arm, M.pole), P.cone(0.06, 0.24, M.pole, 0, 4.6, 0, 8), solid(lathe([[0.3, 0], [0.31, 0.04], [0.22, 0.16], [0.08, 0.22], [0.001, 0.24]], 12), M.pole, 1.15, 4.93, 0), P.box(0.42, 0.06, 0.3, M.lamp, 1.15, 4.93, 0)); for (const y of [2.2, 3.4]) g.add(P.cyl(0.09, 0.09, 0.06, M.pole, 0, y, 0, 10)); return g;
}
// The post, the arm and the case of a traffic light; the lamps are the world's (they change). Lenses at y = 4.25, 3.9 and 3.55, z = 0.18.
export function trafficLight(ctx, M) {
  const { prim: P } = ctx, g = P.group(); g.add(solid(lathe([[0.17, 0], [0.17, 0.1], [0.1, 0.2], [0.075, 0.9], [0.07, 4.6], [0.001, 4.66]], 10), M.pole), P.box(0.62, 1.32, 0.05, M.droneDark, 0, 3.9, 0.0), P.box(0.4, 1.12, 0.3, M.droneDark, 0, 3.9, 0.03), P.box(0.3, 0.42, 0.16, M.droneDark, 0, 1.25, 0.12), P.box(0.34, 0.5, 0.2, M.droneDark, 0, 2.55, 0.12));
  for (let k = 0; k < 3; k++) { const v = new THREE.CylinderGeometry(0.15, 0.15, 0.2, 10, 1, true, -Math.PI / 2, Math.PI); v.rotateX(Math.PI / 2); const m = solid(v, M.droneDark, 0, 4.25 - k * 0.35, 0.26); m.rotation.z = 0; g.add(m, P.box(0.32, 0.025, 0.2, M.droneDark, 0, 4.4 - k * 0.35, 0.27)); } return g;
}
export { lathe, solid };
