// Biome loader and disposal. An environment is data: adding a biome = one file + one import in registry.js.
import * as THREE from 'three';
import { CONFIG as C } from '../config.js';
import { canvasTexture, makeNoiseTexture, heightToNormal, fbm, smooth, clamp255, mix, injectHC, cardTexture } from '../textures.js';
import { mergeStatic, doubleAlongX } from '../merge.js';
import { noting } from '../noise.js';
import { mulberry32, hashDay } from '../daily.js';
export const NOISE_LISTS = {}; // biome id → noise field keys it requested (learned on first build; main.js persists and prefetches them)
import * as geo from './geo.js';
import * as street from './street.js';
const { groundShade } = geo;
import { beamMaterial, cone, shaft, shaftMaterial } from '../light.js';
import { TILE, WET, PERIOD, BAND_X, GRID, FLAT, loadGround, makeWetAt, reliefAt, fordGap } from '../ground.js';
export { BIOMES, BIOME_IDS } from './registry.js';

const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };
// Mesh primitives handed to biome factories. Every geometry is owned by the biome instance and freed on dispose.
const prim = {
  box: (w, h, d, mat, x = 0, y = 0, z = 0) => { const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)); m.position.set(x, y, z); return m; },
  cyl: (rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 14) => { const m = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat)); m.position.set(x, y, z); return m; },
  cone: (r, h, mat, x = 0, y = 0, z = 0, seg = 7) => { const m = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat)); m.position.set(x, y, z); return m; },
  sphere: (r, mat, x = 0, y = 0, z = 0, seg = 12) => { const m = shadowed(new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 4)), mat)); m.position.set(x, y, z); return m; },
  plane: (w, h, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); return m; },
  group: () => new THREE.Group(),
};

// ctx handed to every biome factory. Textures made through ctx.tex are tracked so dispose() can free them.
// tex.clone makes a real second texture, not texture.clone(): clones share one GL texture and skew renderer.info.memory.textures by one per clone on dispose.
function makeCtx(shared, inst) {
  const track = t => { inst.textures.add(t); return t; };
  return {
    THREE, prim, geo, street, cone, shared, S: 256, viewDir: new THREE.Vector3(...C.CAMERA_LOOK).sub(new THREE.Vector3(...C.CAMERA_POS)).normalize(), // chase-camera view direction (face decor toward it)
    leafy: (map, o = {}) => { const { wind = 0.05, glow, ...r } = o, m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true, ...r }); m.userData.wind = wind; if (glow) m.userData.glow = glow; return m; }, // foliage card material. glow: colour of the sunlight that comes through the leaves
    puffy: (color, opacity = 0.5, dusty) => { const m = new THREE.MeshBasicMaterial({ map: shared.textures.smoke, color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }); if (dusty) m.userData.dusty = m.color.clone(); return m; }, // steam / dust. dusty: it takes the light of the hour, for scenery; a hazard keeps its brightness at night
    std: o => new THREE.MeshStandardMaterial(o), basic: o => new THREE.MeshBasicMaterial(o),
    tex: { canvasTexture: (...a) => track(canvasTexture(...a)), cardTexture: (...a) => track(cardTexture(...a)), heightToNormal: (...a) => track(heightToNormal(...a)), clone: t => { const c = new THREE.CanvasTexture(t.image); c.wrapS = t.wrapS; c.wrapT = t.wrapT; c.colorSpace = t.colorSpace; c.anisotropy = t.anisotropy; c.repeat.copy(t.repeat); return track(c); }, makeNoiseTexture, fbm, smooth, clamp255, mix },
    rnd: seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }, // deterministic per-biome randomness
  };
}

// Ambient particle field from an AMBIENT spec: points drifting with `vel`, wrapping inside `area` (keep it behind or beside the lane: nothing checks it, and the desert's thin dust is the one exception).
function makeAmbient(spec, shared, R) {
  const n = spec.count, pos = new Float32Array(n * 3), seed = new Float32Array(n), ax = spec.area.x, ay = spec.area.y, az = spec.area.z;
  for (let i = 0; i < n; i++) { pos[i * 3] = ax[0] + R() * (ax[1] - ax[0]); pos[i * 3 + 1] = ay[0] + R() * (ay[1] - ay[0]); pos[i * 3 + 2] = az[0] + R() * (az[1] - az[0]); seed[i] = R() * 6.28; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ map: shared.textures[spec.texture ?? 'dot'], size: spec.size, transparent: true, opacity: spec.opacity ?? 0.6, depthWrite: false, color: spec.color, blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  return { spec, pts, pos, seed, n };
}

// Puts a set of ground maps on a world's two ground materials. Also used when the player moves up from Low: the programs stay, only the textures change.
export function dressGround(inst, shared, maps) {
  const make = (m, key) => { const t = new THREE.DataTexture(m[key], m.w, m.h); t.colorSpace = key === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(400 / TILE, m === maps.lane ? 1 : 170 / TILE); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; inst.textures.add(t); return t; }; // anisotropy 8 looks almost the same and costs Medium a fifth of its frame
  for (const [mat, m] of [[inst.groundMat, maps.ground], [inst.laneMat, maps.lane]]) for (const [slot, key] of [['map', 'color'], ['normalMap', 'normal'], ['roughnessMap', 'pack']]) { const old = mat[slot]; if (old) { old.dispose(); inst.textures.delete(old); } mat[slot] = make(m, key); }
  inst.groundSize = maps.ground.w; inst.wetAt = makeWetAt(inst.def, maps, shared.slow);
}

// A misspelt M.something is undefined, and three quietly draws such a mesh plain white. This makes it an error in the console, which check.mjs reports.
const materialsOf = inst => Object.values(inst.M).flatMap(v => v.isMaterial ? v : Object.values(v)).filter(m => m?.isMaterial); // M holds materials, lists and groups of them
export function ownMaterial(inst, m) { if (!(inst.own ??= new Set([inst.groundMat, inst.laneMat, ...materialsOf(inst)])).has(m)) console.error(`${inst.def.id}: a mesh has a material that is not one of its world's`); }

// 405 × 170 u of ground, z from 30 to −140 (a little longer than what is seen, because it slides by up to one cell). Subdivided only where the shader bends it: cells of 2.5 u
// for hills, down to a quarter of that where the chase camera sees the swells beside the track up close, and fine rows along the banks of a river.
function groundPlane(surf) {
  if (!surf.relief && !surf.swell) return new THREE.PlaneGeometry(405, 170).translate(2.5, 0, 0);
  const cols = [], rows = []; for (let x = -200; x <= 205; x += x < -15 || x >= 100 ? GRID : x < 45 ? GRID / 4 : GRID / 2) cols.push(x);
  for (let z = WET.laneZ - FLAT; z > -140; z -= z > (surf.water ? -5.4 : -15) ? 0.55 : surf.water && z > -22 ? 0.4 : 2.5) rows.unshift(z); rows.unshift(-140); for (let z = WET.laneZ + FLAT; z < 9; z += 0.6) rows.push(z); rows.push(30); // far to near, as PlaneGeometry counts them. Rows lie exactly on both edges of the flat strip: the lane lies on it, 12 mm up
  const n = cols.length, g = new THREE.PlaneGeometry(400, 170, n - 1, rows.length - 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) { P.setX(i, cols[i % n]); P.setY(i, -55 - rows[(i / n) | 0]); } return g;
}
const inMirror = (root, layer) => root.traverse(o => o.layers.enable(layer)); // camera layers of the river's reflection: 1 = on High and Medium, 2 = on High only (river.js)

// Build a biome instance. A generator: each `yield` is a safe point to give the frame back (Journey builds on idle time).
export const buildBiome = (def, shared, size = shared.groundSize) => noting(build(def, shared, size), keys => { NOISE_LISTS[def.id] = keys; }); // size: of its ground maps
function* build(def, shared, size) {
  const inst = { def, textures: new Set(), root: new THREE.Group(), M: null, layers: [], still: null, cover: null, shade: null, beams: null, shafts: null, dusty: [], live: [], ambient: [] };
  const ctx = inst.ctx = makeCtx(shared, inst), R = mulberry32(hashDay(def.id)); // R: one fixed layout per world, so what is checked in a screenshot is what everybody plays
  inst.M = yield* def.makeMaterials(ctx); inst.M.beam = beamMaterial(); inst.M.shaft = shaftMaterial(); inst.dusty = Object.values(inst.M).filter(m => m.userData?.dusty);
  // Ground plane + lane strip, each with the three maps of ground.js. The lane is a see-through strip on top: its cover fades into the ground.
  const surf = def.ground.surface, flat = o => new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, color: new THREE.Color().setScalar(surf.gain ?? 1), ...o });
  inst.groundMat = flat({ transparent: !!surf.mirror }); inst.groundMat.userData.ground = { ...surf, levels: def.ground.levels };
  inst.laneMat = flat({ transparent: true, depthWrite: false }); inst.laneMat.userData.ground = { ...surf, levels: def.lane.levels, width: def.lane.width, turn: def.lane.turn };
  dressGround(inst, shared, yield* loadGround(def, size)); injectHC(inst.groundMat, 'ground'); injectHC(inst.laneMat, 'lane'); yield;
  inst.ground = new THREE.Mesh(groundPlane(surf), inst.groundMat); inst.ground.rotation.x = -Math.PI / 2; inst.ground.position.z = -55; inst.ground.renderOrder = -5; // subdivided only where the shader raises relief
  inMirror(inst.ground, 2); inst.ground.receiveShadow = true; inst.ground.updateMatrix(); inst.ground.matrixAutoUpdate = false; inst.root.add(inst.ground);
  inst.lane = new THREE.Mesh(new THREE.PlaneGeometry(400, def.lane.width), inst.laneMat); inst.lane.receiveShadow = true; inst.lane.renderOrder = -4; inst.lane.rotation.x = -Math.PI / 2; inst.lane.position.set(0, 0.012, WET.laneZ); inst.lane.updateMatrix(); inst.lane.matrixAutoUpdate = false; inst.root.add(inst.lane);
  // Parallax layers: one mesh per material holding two periods of the strip, so it wraps seamlessly by jumping back one period.
  // They scroll slower than the ground, so their shadows would slide over it: they stay out of the shadow pass.
  for (let i = 0; i < def.parallax.length; i++) { const L = def.parallax[i];
    const made = L.makeLayer(ctx, inst.M, i), a = doubleAlongX(mergeStatic(made.next ? yield* made : made), L.len); a.position.set(-20, L.y, L.z); a.traverse(o => { o.castShadow = false; }); inst.root.add(a);
    if (surf.mirror && i === 0) { const r = a.clone(); r.name = 'mirror'; r.scale.y = -1; for (const c of [...r.children]) if (c.material !== inst.M.shop && !inst.M.windows?.includes(c.material)) r.remove(c); // dull parts never read in a reflection; signs and neon read too well (upside-down words beside the robot)
      r.position.set(0, 0, 0); a.add(r); } // wet-street reflection: the same merged geometry, upside down under a see-through road
    inMirror(a, i < 2 ? 1 : 2); inst.layers.push({ a, par: L.speedFactor, len: L.len, def: L }); yield;
  }
  // Props: two bands that scroll with the ground and repeat with it, `still` and ground cover (which Low leaves out). Static parts are merged into one mesh
  // per material and band; named parts stay per prop for the update hooks. Spacing, depth and scale come from the world's own seed. Every prop that
  // stands on the ground gets a soft dark patch beneath it: one more mesh for the whole band.
  const bands = { still: new THREE.Group(), cover: new THREE.Group() }, taken = [], trees = []; inst.M.shade = ctx.basic({ map: shared.textures.shade, color: 0x000000, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 }); inst.M.shade.userData.order = -3; // userData.order = draw order: ground −5, lane −4, then what lies on them
  for (const P of def.props) {
    const gaps = []; for (let t = 0; t < PERIOD - P.every[0] / 2;) { const g = P.every[0] + R() * (P.every[1] - P.every[0]); gaps.push(g); t += g; } const fit = PERIOD / gaps.reduce((a, b) => a + b); let run = R() * PERIOD; // stretched to fill the period exactly, from a start of its own
    for (let i = 0; i < gaps.length; i++) {
      const g = P.make(ctx, inst.M, i); let x = run % PERIOD; run += gaps[i] * fit; while (fordGap(surf, x + BAND_X) < 1.5 && P.z[1] > -7) x = (x + 1) % PERIOD; // nothing stands in a ford
      if (P.scale) g.scale.setScalar(P.scale[0] + R() * (P.scale[1] - P.scale[0])); let z = 0, room = -1;
      for (let k = 0; k < (P.cover ? 1 : 6); k++) { const t = P.z[0] + R() * (P.z[1] - P.z[0]), d = Math.min(9, ...taken.map(p => Math.hypot(p[0] - x, p[1] - t))); if (d > room) { room = d; z = t; } } // big things keep their distance
      const at = (a, b) => reliefAt(surf, x + BAND_X + a, z + b), y = at(0, 0); g.position.set(x, y, z); // on the ground, however it rises or falls
      if (P.gaps) trees.push([x, z]); if (!P.cover) { taken.push([x, z]); const s = P.shade !== 0 && groundShade(inst.M.shade, g, (X, Z) => reliefAt(surf, X + BAND_X, Z) + (P.shade ?? 0), surf.swell ? 5 : 1); if (s) bands.still.add(s); }
      if (P.update) g.userData.live = def.props.indexOf(P); bands[P.cover ? 'cover' : 'still'].add(g); if (i % 6 === 5) yield;
    }
    yield;
  }
  trees.sort((a, b) => a[0] - b[0]).forEach(([x, z], i) => { const n = trees[(i + 1) % trees.length], w = (n[0] - x + PERIOD) % PERIOD; for (let d = 2.5 + R(); d < w - 2.5; d += 1.4 + R() * 2.2) bands.still.add(shaft(inst.M.shaft, (x + d) % PERIOD, 5 + R() * 4, z + (n[1] - z) * d / w, 0.35 + R() * 0.7)); }); // thin sunbeams fall through the gaps between big trees
  for (const [k, band] of Object.entries(bands)) {
    mergeStatic(band); for (const c of [...band.children]) { let n = 0; c.traverse(o => { n += o.isMesh ? 1 : 0; }); if (!n) band.remove(c); } // all of it was merged
    yield; doubleAlongX(band, PERIOD); inst[k] = band; inst.root.add(band); for (const c of band.children) { if (c.userData.live !== undefined) inst.live.push({ def: def.props[c.userData.live], g: c }); c.renderOrder = c.material?.userData.order ?? 0; if (c.material === inst.M.shade) inst.shade = c; else if (c.material === inst.M.beam) { inst.beams = c; c.visible = false; } else if (c.material === inst.M.shaft) { inst.shafts = c; c.frustumCulled = c.visible = false; } else inMirror(c, 2); /* light in the air: World.applyState() shows it when the hour asks for it */ } yield;
  }
  yield;
  for (const A of def.particles.ambient) { const a = makeAmbient(A, shared, R); inst.ambient.push(a); inst.root.add(a.pts); }
  injectHC(inst.M.shade, 'decal'); for (const m of materialsOf(inst)) injectHC(m, 'scenery'); // also those no mesh wears yet: the city's amber and green lamps compiled a program of their own in the middle of a run
  inst.root.traverse(o => { if (o.material) for (const m of [].concat(o.material)) injectHC(m, 'scenery'); if (o.isMesh) ownMaterial(inst, o.material); }); // High-Contrast Mode hook (scenery fades)
  return inst;
}

export function buildBiomeSync(def, shared) { const g = buildBiome(def, shared); let r; do r = g.next(); while (!r.done); return r.value; }

// Free every GPU resource the instance owns. Materials used by obstacle meshes are in inst.M, so Obstacles.setBiome must run first.
// A generator: yields every few deletes so Journey can spread the work over idle callbacks (a full dispose is ~30 ms of GL deletes).
export function* disposeBiomeChunked(inst, extraGeometries = []) {
  const objs = []; inst.root.traverse(o => objs.push(o)); inst.root.removeFromParent(); inst.root.clear(); let n = 0;
  for (const o of objs) { if (o.geometry) o.geometry.dispose(); if (o.material) for (const m of [].concat(o.material)) m.dispose(); if (++n % 25 === 0) yield; }
  for (const g of extraGeometries) { g.dispose(); if (++n % 25 === 0) yield; }
  for (const m of materialsOf(inst)) m.dispose();
  for (const t of inst.textures) { t.dispose(); if (++n % 5 === 0) yield; } inst.textures.clear();
  inst.groundMat.dispose(); inst.laneMat.dispose(); inst.M = null;
}
export function disposeBiome(inst) { for (const _ of disposeBiomeChunked(inst)); }
