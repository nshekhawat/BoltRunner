// Natural-looking geometry built in code: eroded rocks, tileable mountain strips, foliage cards, a car body. Everything returns a Mesh made of
// plain position / normal / uv (+ optional colour) so mergeStatic can fold it into one draw call per material.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm } from '../noise.js';

const h3 = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sm = t => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => sm(Math.max(0, Math.min(1, (x - a) / (b - a))));
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = sm(x - X), v = sm(y - Y), w = sm(z - Z);
  const e = k => lerp(lerp(h3(X, Y, Z + k), h3(X + 1, Y, Z + k), u), lerp(h3(X, Y + 1, Z + k), h3(X + 1, Y + 1, Z + k), u), v);
  return lerp(e(0), e(1), w);
}
export const seeded = seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const mesh = (geo, mat, x = 0, y = 0, z = 0, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = shadow; return m; };

// World-scaled box projection: textures keep one density on any shape. Returns a non-indexed geometry.
export function boxUV(geo, s = 0.5) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, uv = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c); const nx = Math.abs(b.x), ny = Math.abs(b.y), nz = Math.abs(b.z);
    for (let k = i; k < i + 3; k++) { const X = p.getX(k), Y = p.getY(k), Z = p.getZ(k); uv[k * 2] = (nx > ny && nx > nz ? Z : X) * s; uv[k * 2 + 1] = (ny > nx && ny > nz ? Z : Y) * s; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
// Eroded boulder: an icosphere pushed in and out by 3D noise. size = [x, y, z] radii.
export function rock(mat, size, x = 0, y = 0, z = 0, { seed = 1, detail = 3, amp = 0.8, uv = 0.6 } = {}) {
  const src = new THREE.IcosahedronGeometry(1, detail); src.deleteAttribute('uv'); src.deleteAttribute('normal'); const g = mergeVertices(src, 1e-4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), o = seed * 7.3, r = 1 - amp / 2 + amp * (noise3(X * 1.7 + o, Y * 1.7 + o, Z * 1.7) * 0.7 + noise3(X * 4.3 + o, Y * 4.3, Z * 4.3 + o) * 0.3); p.setXYZ(i, X * r * size[0], Y * r * size[1], Z * r * size[2]); }
  g.computeVertexNormals(); return mesh(boxUV(g, uv), mat, x, y, z);
}
// A strip of terrain that tiles along x every `len`. height(n, u, d) maps noise lookups to metres; d runs 0 (front edge) → 1 (back edge).
export function range(mat, { len, depth, nx = 150, nz = 14, height, color, uv = 0.08 }) {
  const W = nx + 1, pos = new Float32Array(W * (nz + 1) * 3), nor = new Float32Array(pos.length), col = new Float32Array(pos.length), tuv = new Float32Array(W * (nz + 1) * 2), idx = [], dx = len / nx, dz = depth / nz, H = new Float32Array(W * (nz + 1)), c = new THREE.Color();
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H[j * W + i] = height((i % nx) / nx, j / nz);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const k = j * W + i, y = H[k], hx = (H[j * W + (i + 1) % nx] - H[j * W + (i - 1 + nx) % nx]) / (2 * dx), hz = (H[Math.max(0, j - 1) * W + i] - H[Math.min(nz, j + 1) * W + i]) / (2 * dz), l = Math.hypot(hx, 1, hz);
    pos.set([i * dx, y, -j * dz], k * 3); nor.set([-hx / l, 1 / l, -hz / l], k * 3); tuv.set([(i * dx + j * dz * 0.5) * uv, (y + j * dz * 0.15) * uv], k * 2);
    color ? color(c, y, 1 / l, i / nx, j / nz) : c.setScalar(1); col.set([c.r, c.g, c.b], k * 3);
    if (j < nz && i < nx) idx.push(k, k + 1, k + W, k + 1, k + W + 1, k + W);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(tuv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
  const m = mesh(g, mat, 0, 0, 0, false); m.receiveShadow = false; return m;
}
export const ridged = (u, v, o) => 1 - Math.abs(fbm(u, v, o) * 2 - 1);
export { fbm, step, lerp };

// ---- Cards: textured quads with hand-set normals so a flat clump shades like a volume -------------------------------------------------
class Quads { constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  add(o, r, t, n, light) { // o = bottom-centre, r = half-width vector, t = full height vector, n = shading normal, light(x, y, z, b) = how much daylight reaches that corner (0–1; b: 0 at the card's root, 1 at its tip)
    const q = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]; for (const [a, b] of q) { const x = o.x + r.x * a + t.x * b, y = o.y + r.y * a + t.y * b, z = o.z + r.z * a + t.z * b, l = light ? light(x, y, z, b) : 1; this.p.push(x, y, z); this.n.push(n.x, n.y, n.z); this.u.push((a + 1) / 2, b); this.c.push(l, l, l); } }
  mesh(mat, shadow = true) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); const m = mesh(g, mat, 0, 0, 0, shadow); m.receiveShadow = true; m.userData.noOutline = true; return m; } }
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Leafy crown: cards scattered over an ellipsoid, each lit as if it were the ellipsoid's surface. Leaves deep inside and underneath get less light: core at the centre (1 = none lost).
export function crown(mat, [rx, ry, rz], x, y, z, { n = 26, size = 1.4, seed = 1, core = 0.34 } = {}) {
  const Q = new Quads(), R = seeded(seed * 131 + 7), light = core < 1 ? (X, Y, Z) => (core + (1 - core) * step(0.4, 1.2, Math.hypot(X / rx, Y / ry, Z / rz))) * (0.68 + 0.32 * step(-1, 0.5, Y / ry)) : null;
  for (let i = 0; i < n; i++) { const cy = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + R(), s = Math.sqrt(1 - cy * cy), d = V(Math.cos(a) * s, cy, Math.sin(a) * s), r = V(R() - 0.5, R() - 0.5, R() - 0.5).cross(d).normalize(), t = r.clone().cross(d).add(d.clone().multiplyScalar((R() - 0.5) * 0.9)).normalize(), k = size * (0.75 + R() * 0.5);
    Q.add(V(d.x * rx * 0.72, d.y * ry * 0.72, d.z * rz * 0.72).addScaledVector(t, -k / 2), r.multiplyScalar(k / 2), t.multiplyScalar(k), d.setY(d.y + 0.35).normalize(), light); }
  const m = Q.mesh(mat); m.position.set(x, y, z); return m;
}
// Upright tuft (grass, ferns): a few crossed cards, normals mostly up so it takes the ground's light.
export function tuft(mat, w, h, n = 3, seed = 1, lean = 0.25) {
  const Q = new Quads(), R = seeded(seed * 57 + 3);
  for (let i = 0; i < n; i++) { const a = i * Math.PI / n + R(), c = Math.cos(a), s = Math.sin(a), l = (R() - 0.5) * 2 * lean * h; Q.add(V(-s * 0.1, 0, c * 0.1), V(c * w / 2, 0, s * w / 2), V(-s * l, h * (0.8 + R() * 0.4), c * l), V(-s * 0.3, 0.9, c * 0.3).normalize()); }
  return Q.mesh(mat, false);
}
// Conifer: drooping branch cards in rings around a trunk. The card's v axis runs from trunk (0) to tip (1).
export function conifer(mat, bark, h, seed = 1) {
  const g = new THREE.Group(), Q = new Quads(), R = seeded(seed * 97 + 11), rings = 11, light = (x, y, z, b) => 0.36 + 0.64 * b; // dark at the trunk, open at the tips
  g.add(mesh(new THREE.CylinderGeometry(h * 0.004, h * 0.026, h * 0.8, 6), bark, 0, h * 0.4, 0));
  for (let t = 0; t < rings; t++) { const f = t / rings, y = h * (0.14 + 0.82 * f), r = h * 0.25 * (1 - f) ** 0.85 + h * 0.025, n = t < 7 ? 7 : 5;
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + t * 0.9 + R() * 0.5, c = Math.cos(a), s = Math.sin(a), l = r * (0.8 + R() * 0.35), d = V(c * l, -l * (0.42 - f * 0.3), s * l), N = V(c * 0.6, 0.75, s * 0.6).normalize(), w = l * 0.52;
      Q.add(V(0, y, 0), V(-s * w, 0, c * w), d, N, light); Q.add(V(0, y - l * 0.08, 0), V(-s * w * 0.3, w * 0.55, c * w * 0.3), d, N, light); } }
  g.add(Q.mesh(mat)); return g;
}
// Billowing column (steam, spores, dust): three crossed cards. The caller animates scale.y / rotation.y.
export function smoke(mat, w, h, y = 0) { const Q = new Quads(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; Q.add(V(0, 0, 0), V(Math.cos(a) * w / 2, 0, Math.sin(a) * w / 2), V(0, h, 0), V(0, 1, 0)); } const m = Q.mesh(mat, false); m.position.y = y; return m; }
// Ribbed succulent body: a capsule whose radius pulses around its axis.
export function ribbed(mat, r, h, ribs = 11, x = 0, y = 0, z = 0) {
  const pts = [], cap = Math.min(r, h * 0.5); pts.push([r * 0.72, 0]); pts.push([r * 0.95, h * 0.12]); pts.push([r, (h - cap) * 0.55 + h * 0.08]); pts.push([r * 0.97, h - cap]); for (let i = 1; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push([Math.max(0.001, Math.cos(a) * r * 0.97), h - cap + Math.sin(a) * cap]); }
  const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), ribs * 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Z = p.getZ(i), k = 1 - 0.13 * (0.5 - 0.5 * Math.cos(Math.atan2(Z, X) * ribs)); p.setX(i, X * k); p.setZ(i, Z * k); }
  g.computeVertexNormals(); return mesh(g, mat, x, y, z);
}
// Small hatchback: extruded side profile, inset glasshouse, wheels, lamps. ~3.9 × 1.45 × 1.6 u, wheels on y = 0, facing +x.
export function car(P, M, body) {
  const g = new THREE.Group(), prof = (pts, d, b, mat) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); const e = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3 }); e.translate(0, 0, -d / 2); return mesh(e, mat); };
  g.add(prof([[-1.85, 0.34], [1.8, 0.34], [1.88, 0.62], [1.7, 0.8], [0.95, 0.88], [-1.75, 0.92], [-1.88, 0.7]], 1.4, 0.07, body), prof([[-1.55, 0.92], [0.85, 0.9], [0.2, 1.34], [-1.15, 1.36]], 1.12, 0.06, M.glass), prof([[-1.2, 1.37], [0.16, 1.35], [0.1, 1.4], [-1.1, 1.42]], 1.1, 0.03, body));
  for (const [x, z] of [[-1.15, 0.68], [1.15, 0.68], [-1.15, -0.68], [1.15, -0.68]]) { g.add(P.cyl(0.33, 0.33, 0.24, M.tyre, x, 0.33, z, 16).rotateX(Math.PI / 2), P.cyl(0.19, 0.19, 0.26, M.rim ?? M.glass, x, 0.33, z, 10).rotateX(Math.PI / 2)); }
  if (M.tail) for (const z of [-0.55, 0.55]) g.add(P.box(0.06, 0.12, 0.28, M.tail, -1.93, 0.74, z), P.box(0.06, 0.12, 0.26, M.lamp, 1.9, 0.66, z));
  g.traverse(o => { if (o.isMesh && o.material !== body) o.castShadow = false; }); return g; // the body alone throws the whole shadow
}

// Soft dark patch on the ground under a prop: as wide as what touches the ground, plus a share of what hangs over it (crowns take the light of the sky). y, dx, dz: height and slope of the ground there.
const _p = new THREE.Vector3();
export function groundShade(mat, prop, y = 0, dx = 0, dz = 0) {
  const foot = new THREE.Box2(), all = new THREE.Box2(), c = new THREE.Vector2(), a = new THREE.Vector2(), b = new THREE.Vector2(); prop.updateMatrixWorld(true);
  prop.traverse(o => { if (!o.isMesh || o.name || o.material.transparent) return; const q = o.geometry.attributes.position; for (let i = 0; i < q.count; i++) { _p.fromBufferAttribute(q, i).applyMatrix4(o.matrixWorld); c.set(_p.x, _p.z); all.expandByPoint(c); if (_p.y < prop.position.y + 0.5) foot.expandByPoint(c); } });
  if (foot.isEmpty()) return null; foot.getSize(a); all.getSize(b); foot.getCenter(c);
  const m = mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, c.x, y + 0.02, c.y, false); m.scale.set(0.5 + a.x + Math.min(1.2, a.x * 0.6) + (b.x - a.x) * 0.3, 1, 0.5 + a.y + Math.min(1.2, a.y * 0.6) + (b.y - a.y) * 0.3); m.rotation.set(-Math.atan(dz), 0, Math.atan(dx)); return m;
}
