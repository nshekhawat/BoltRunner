// Draw-call collapse for static geometry. Everything under `root` that never moves relative to it is merged into one mesh per material
// (plus one back-face outline mesh when an outline material is given). Named meshes (spin / flap / roll / plume / flicker / fall …),
// meshes flagged userData.noMerge or userData.keep, multi-material meshes and meshes that parent other objects stay as they are, so
// per-part animation keeps working. Source geometries are never uploaded to the GPU, so they need no disposal; they are unreferenced.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), KEEP = ['position', 'normal', 'uv'];
function normalise(geo, colors) {
  const g = geo.clone();
  for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k) && !(colors && k === 'color')) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (colors && !g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  g.clearGroups(); return g.index ? g : weld(g);
}
// Gives a geometry without an index one: corners that agree in every attribute, to the last bit, become one vertex. The GPU then works each
// out once, not once per triangle around it (six times on a rock). three's mergeVertices does the same through strings, about ten times slower.
function weld(g) {
  const n = g.attributes.position.count, A = Object.values(g.attributes).map(({ array, itemSize }) => ({ from: new Uint32Array(new Float32Array(array).buffer), itemSize })), mask = (2 << Math.ceil(Math.log2(n + 1))) - 1;
  const slot = new Int32Array(mask + 1).fill(-1), keep = new Uint32Array(n), index = new Uint32Array(n); let count = 0;
  const same = (i, j) => { for (const { from, itemSize } of A) for (let k = 0; k < itemSize; k++) if (from[i * itemSize + k] !== from[j * itemSize + k]) return false; return true; };
  for (let i = 0; i < n; i++) {
    let h = 0; for (const { from, itemSize } of A) for (let k = 0; k < itemSize; k++) { h = Math.imul(h ^ from[i * itemSize + k], 0x9e3779b1); h ^= h >>> 15; }
    let at = h & mask; while (slot[at] >= 0 && !same(keep[slot[at]], i)) at = (at + 1) & mask;
    if (slot[at] < 0) { slot[at] = count; keep[count++] = i; } index[i] = slot[at];
  }
  for (const k of Object.keys(g.attributes)) { const { array, itemSize } = g.attributes[k], out = new Float32Array(count * itemSize); for (let i = 0; i < count; i++) for (let c = 0; c < itemSize; c++) out[i * itemSize + c] = array[keep[i] * itemSize + c]; g.setAttribute(k, new THREE.BufferAttribute(out, itemSize)); }
  return g.setIndex(new THREE.BufferAttribute(index, 1));
}
// Doubles a merged strip along x so a single mesh wraps seamlessly: content [period][period], shifted back by `len` when it scrolls past.
// Unmerged (named) children get a shifted clone. Returns root.
export function doubleAlongX(root, len) {
  const extra = [];
  for (const o of [...root.children]) {
    if (o.isMesh && o.userData.merged) { const g2 = o.geometry.clone().translate(len, 0, 0); const g = mergeGeometries([o.geometry, g2], false); o.geometry.dispose(); g2.dispose(); o.geometry = g; }
    else { const c = o.clone(); c.position.x += len; extra.push(c); }
  }
  for (const c of extra) root.add(c); return root;
}
export function mergeStatic(root, outlineMat = null, outlineScale = 1.06) {
  root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert();
  const byMat = new Map(), outline = [], victims = [];
  root.traverse(o => {
    if (!o.isMesh || o.name || o.userData.noMerge || o.userData.keep || o.isInstancedMesh || o.isSprite || Array.isArray(o.material) || o.children.length) return;
    _m.multiplyMatrices(_inv, o.matrixWorld);
    const local = normalise(o.geometry, o.material.vertexColors);
    if (outlineMat && !o.userData.noOutline) outline.push((o.material.vertexColors ? local.clone().deleteAttribute('color') : local.clone()).scale(outlineScale, outlineScale, outlineScale).applyMatrix4(_m));
    local.applyMatrix4(_m);
    let e = byMat.get(o.material); if (!e) byMat.set(o.material, e = { list: [], cast: false, recv: false });
    e.list.push(local); e.cast ||= o.castShadow; e.recv ||= o.receiveShadow; victims.push(o);
  });
  if (victims.length < 2 && !outline.length) return root; // nothing to gain
  for (const v of victims) v.removeFromParent();
  for (const [mat, e] of byMat) { const m = new THREE.Mesh(e.list.length === 1 ? e.list[0] : mergeGeometries(e.list, false), mat); m.castShadow = e.cast; m.receiveShadow = e.recv; m.userData.merged = true; m.userData.noOutline = true; m.matrixAutoUpdate = false; root.add(m); }
  if (outline.length) { const m = new THREE.Mesh(outline.length === 1 ? outline[0] : mergeGeometries(outline, false), outlineMat); m.userData.noOutline = true; m.userData.outline = true; m.userData.merged = true; m.matrixAutoUpdate = false; root.add(m); }
  return root;
}
