// Procedural robot: chunky, friendly, ~1.8 u tall. A hierarchy of Groups posed by sine-driven animation; the Groups are the bones of one skinned mesh per material.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG as C } from './config.js';
import { DUCK_HEIGHT } from './spawn.js';
import { PAINTS, TRAILS } from './cosmetics.js';
import { cosmetic } from './seed.js';
import { DIRT } from './textures.js';

const rbox = (w, h, d, mat, x = 0, y = 0, z = 0, r = 0.06) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat); m.position.set(x, y, z); return m; };
const sphere = (r, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat); m.position.set(x, y, z); return m; };
const TRAIL_N = 28, SKINS = ['robotMetal', 'robotAccent', 'robotDark', 'robotGlass', 'robotEye']; let skins = null; // the skinned geometry per material, shared by every robot
export const STYLES = { bolt: { label: 'Bolt', head: 'bolt', wide: 1, tall: 1, eye: 1 }, cube: { label: 'Cubo', head: 'cube', wide: 1.1, tall: 0.95, eye: 1.2 }, pip: { label: 'Pip', head: 'pip', wide: 0.9, tall: 0.9, eye: 1.4 }, tank: { label: 'Tank', head: 'tank', wide: 1.2, tall: 1.05, eye: 0.8 } };

// How dirty a robot can get, by height above the ground while it stands straight: feet and shins all over, splashes up to the waist, a few specks above.
const DIRTY = [[0.3, 1], [0.7, 0.5], [1, 0.24], [1.5, 0.1], [2.2, 0.04]], dirtAt = y => { let a = DIRTY[0]; if (y <= a[0]) return a[1]; for (const b of DIRTY) { if (y < b[0]) return a[1] + (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0]); a = b; } return a[1]; };
// All parts in one vertex buffer, sorted by material: one geometry per material, each a stretch of the same index.
function foldSkins(M, bones, parts) {
  const at = new THREE.Vector3();
  const counts = SKINS.map(() => 0), list = SKINS.flatMap((key, k) => parts.filter(p => p.material === M[key]).map(p => {
    p.updateMatrix(); const g = (p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone()).applyMatrix4(p.matrix), n = g.attributes.position.count, index = new Uint8Array(n * 4), weight = new Uint8Array(n * 4), b = bones.indexOf(p.parent);
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); g.clearGroups(); counts[k] += n;
    const dirt = new Uint8Array(n); p.parent.updateWorldMatrix(true, false); for (let i = 0; i < n; i++) { index[i * 4] = b; weight[i * 4] = 255; dirt[i] = dirtAt(at.fromBufferAttribute(g.attributes.position, i).applyMatrix4(p.parent.matrixWorld).y) * 255; } g.setAttribute('dirt', new THREE.BufferAttribute(dirt, 1, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true)); return g; }));
  const all = mergeVertices(mergeGeometries(list, false)), ball = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5); let from = 0;
  return counts.map(n => { const g = new THREE.BufferGeometry(); g.setIndex(all.index); for (const [k, a] of Object.entries(all.attributes)) g.setAttribute(k, a); g.setDrawRange(from, n); from += n; g.boundingSphere = ball; return g; });
}
export class Robot {
  // draw = false: joints and loose parts only, for Echo Run, which poses such robots and draws them its own way.
  constructor(mats, draw = true) {
    const M = mats; this.paintMat = M.robotMetal; this.eyeMat = M.robotEye; const g = this.group = new THREE.Group();
    this.rig = new THREE.Group(); g.add(this.rig); // scaled for duck/squash, rotated for lean
    g.rotation.y = Math.PI / 2 - C.ROBOT_TURN; // faces +x (travel) turned slightly toward the camera
    // Legs (hip at y 0.72, upper 0.36, lower 0.3, foot 0.08)
    this.legs = [-0.2, 0.2].map(x => {
      const hip = new THREE.Group(); hip.position.set(x, 0.72, 0);
      hip.add(rbox(0.2, 0.36, 0.2, M.robotDark, 0, -0.17, 0, 0.07), rbox(0.25, 0.2, 0.25, M.robotMetal, 0, -0.14, 0, 0.05), sphere(0.13, M.robotDark, 0, 0, 0));
      const knee = new THREE.Group(); knee.position.y = -0.36; knee.add(rbox(0.22, 0.32, 0.22, M.robotMetal, 0, -0.14, 0), sphere(0.115, M.robotDark, 0, 0.02, 0), rbox(0.14, 0.14, 0.06, M.robotAccent, 0, 0.0, 0.11, 0.025), rbox(0.3, 0.05, 0.44, M.robotDark, 0, -0.375, 0.06, 0.02));
      const foot = new THREE.Object3D(); foot.position.set(0, -0.32, 0.06); knee.add(rbox(0.28, 0.12, 0.42, M.robotAccent, 0, -0.32, 0.06, 0.05), foot);
      hip.add(knee); hip.userData.knee = knee; hip.userData.foot = foot; this.rig.add(hip); return hip; // foot: where the sole is, for the trail
    });
    // Torso
    this.torso = new THREE.Group(); this.torso.position.y = 0.72; this.rig.add(this.torso);
    this.torso.add(rbox(0.72, 0.68, 0.52, M.robotMetal, 0, 0.36, 0, 0.12));
    this.torso.add(rbox(0.5, 0.3, 0.06, M.robotAccent, 0, 0.4, 0.26, 0.03));
    this.torso.add(rbox(0.6, 0.14, 0.44, M.robotDark, 0, 0.0, 0, 0.05), rbox(0.4, 0.34, 0.16, M.robotDark, 0, 0.42, -0.3, 0.05), new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.12, 16), M.robotDark).translateY(0.72)); // hips, backpack, neck
    for (const x of [-0.13, 0.13]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.12, 12), M.robotMetal); e.position.set(x, 0.24, -0.35); this.torso.add(e); } for (const [x, y] of [[-0.29, 0.6], [0.29, 0.6], [-0.29, 0.12], [0.29, 0.12]]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 8), M.robotDark); b.rotation.x = Math.PI / 2; b.position.set(x, y, 0.262); this.torso.add(b); } // thrusters, bolts
    this.chest = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), M.robotEye); this.chest.position.set(0, 0.4, 0.295); this.torso.add(this.chest); this.lamp = new THREE.Object3D(); this.lamp.position.copy(this.chest.position); this.torso.add(this.lamp); // lamp: where the light on the chest starts
    // Arms
    this.arms = [-0.42, 0.42].map(x => {
      const sh = new THREE.Group(); sh.position.set(x, 0.62, 0); sh.add(sphere(0.1, M.robotDark));
      sh.add(rbox(0.15, 0.3, 0.15, M.robotDark, 0, -0.17, 0, 0.05), rbox(0.23, 0.17, 0.25, M.robotMetal, Math.sign(x) * 0.03, -0.01, 0, 0.07));
      const el = new THREE.Group(); el.position.y = -0.32; el.add(rbox(0.14, 0.26, 0.14, M.robotAccent, 0, -0.12, 0), sphere(0.09, M.robotDark, 0, -0.28, 0));
      sh.add(el); sh.userData.elbow = el; this.torso.add(sh); return sh;
    });
    // Head
    this.head = new THREE.Group(); this.head.position.y = 0.74; this.torso.add(this.head);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.robotMetal); dome.position.y = 0.12;
    const heads = { bolt: [new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.24, 24), M.robotMetal), dome, rbox(0.62, 0.1, 0.62, M.robotDark, 0, -0.1, 0, 0.04)],
      cube: [rbox(0.62, 0.5, 0.58, M.robotMetal, 0, 0.1, 0, 0.08), rbox(0.66, 0.08, 0.62, M.robotAccent, 0, -0.1, 0, 0.03)],
      pip: [sphere(0.34, M.robotMetal, 0, 0.06, 0), rbox(0.5, 0.08, 0.5, M.robotDark, 0, -0.18, 0, 0.03)],
      tank: [rbox(0.7, 0.36, 0.5, M.robotDark, 0, 0.04, 0, 0.06), rbox(0.5, 0.12, 0.54, M.robotMetal, 0, 0.28, 0, 0.04), rbox(0.74, 0.08, 0.6, M.robotAccent, 0, -0.14, 0, 0.03)] };
    this.heads = {}; for (const [k, parts] of Object.entries(heads)) { this.heads[k] = new THREE.Group(); this.heads[k].add(...parts); this.head.add(this.heads[k]); } // all four are there; setStyle shrinks three of them to nothing
    const visor = rbox(0.44, 0.2, 0.1, M.robotGlass ?? M.robotDark, 0, 0.05, 0.255, 0.05); this.head.add(visor); // dark glass the eyes glow through
    this.eyes = [-0.12, 0.12].map(x => { const e = new THREE.Group(); e.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16), M.robotEye)); e.rotation.x = Math.PI / 2; e.position.set(x, 0.05, 0.3); this.head.add(e); return e; }); // joints of their own: they blink
    this.antenna = new THREE.Group(); this.antenna.position.y = 0.4; this.head.add(this.antenna);
    this.antenna.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), M.robotDark).translateY(0.15));
    this.ball = new THREE.Group(); this.ball.position.y = 0.32; this.ball.add(sphere(0.06, M.robotEye)); this.antenna.add(this.ball);
    // Foot trail: additive ribbon of the last TRAIL_N foot positions, alpha fading along its length.
    const geo = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(TRAIL_N * 2 * 3); this.trailCol = new Float32Array(TRAIL_N * 2 * 4);
    geo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 4));
    const idx = []; for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } geo.setIndex(idx);
    this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })); // single: three would draw its back and its front one after the other, and look both programs up again on every frame
    this.trail.frustumCulled = false; this.trail.renderOrder = -0.5; /* before what the feet throw up: mud lies over the light */ this.trailPts = Array.from({ length: TRAIL_N }, () => ({ x: 0, y: 0.06 })); this.trailColor = new THREE.Color(0x40e8ff); this.trailBright = 1;
    // Blob shadow: one flat disc that shrinks and fades with height. It is there on every tier, and unlike the sun's long shadow it lies straight below, so it tells the player where they will land.
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24), new THREE.MeshBasicMaterial({ color: 0x000000, map: M.blobMap ?? null, transparent: true, opacity: 0.42, depthWrite: false })); this.blob.rotation.x = -Math.PI / 2; this.blob.position.set(0, 0.015, 0); this.blob.renderOrder = -1;
    if (draw) this.fold(M); this.setStyle('bolt');
    this._boxes = [{}, {}, {}]; this.time = 0; this.phase = 0; this.blink = 2; this.blinkT = 0; this.glance = 0; this.sqKind = 1; this.sqT = 9; this.stumble = 0; this.fallS = 1; this.wasGrounded = true; this.prevSin = 0;
    this._tmp = new THREE.Vector3(); this._c = new THREE.Color(); this.dirt = 0;
  }

  // Everything is one skinned geometry, drawn once per material: five draws instead of thirty-one, and one in the shadow pass. Every Group of the rig is a
  // bone. A part keeps the coordinates of its joint, so the bones need no inverse matrices and patterns painted on a part never swim.
  fold(M) {
    const bones = [], parts = []; this.rig.traverse(o => { if (o.isGroup) bones.push(o); else if (o.isMesh) parts.push(o); });
    skins ??= foldSkins(M, bones, parts); for (const p of parts) p.removeFromParent();
    const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), I = new THREE.Matrix4();
    this.skin = SKINS.map((key, i) => { const m = new THREE.SkinnedMesh(skins[i], M[key]); m.bind(skeleton, I); m.boundingSphere = skins[i].boundingSphere; m.frustumCulled = false; m.receiveShadow = key !== 'robotEye'; m.layers.enable(2); this.group.add(m); return m; }); // layer 2: seen in the river on High
    const c = this.skin[0], own = skins[0].drawRange.count; c.castShadow = true; c.onBeforeShadow = () => { c.geometry.drawRange.count = Infinity; }; c.onAfterShadow = () => { c.geometry.drawRange.count = own; }; // the metal comes first in the index: for the shadow it draws on to the end, the whole robot in one call
    c.customDepthMaterial = new THREE.MeshDepthMaterial(); // three would look the program up again whenever its shared depth material switches between skinned and rigid casters
  }
  // Characters: same rig and hitboxes, different head and build. Cheap to switch (all heads are built once).
  setStyle(id) { const S = STYLES[id] ?? STYLES.bolt; for (const [k, h] of Object.entries(this.heads)) { h.visible = k === S.head; h.scale.setScalar(h.visible ? 1 : 0); } this.rig.scale.set(S.wide, S.tall, S.wide); this.styleScale = [S.wide, S.tall]; this.eyes.forEach(e => e.scale.set(S.eye, S.eye, 1)); }
  setAccent(emissive, trailColor) { this.eyeMat.emissive.setHex(emissive); this.biomeTrail = trailColor; if (!this.trailStyle?.color && !this.trailStyle?.rainbow) this.trailColor.setHex(trailColor); }
  // Cosmetics (see cosmetics.js). Paint edits the shared metal material; the topper replaces the antenna tip; the trail overrides the biome colour.
  setPaint(id) { const P = PAINTS[id] ?? PAINTS.silver, M = this.paintMat; M.color.setHex(P.color); M.metalness = P.metalness; M.roughness = P.roughness; }
  setTopper(id) {
    if (this.topper) { this.antenna.remove(this.topper); this.topper.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); } let t = null; // the plain ball is part of the robot; the others are loose meshes with materials of their own
    if (id === 'star') { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.05 : 0.11, a = i * Math.PI / 5 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } t = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa000, emissiveIntensity: 0.8 })); t.position.set(0, 0.36, -0.015); }
    else if (id === 'propeller') { t = new THREE.Group(); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8), new THREE.MeshStandardMaterial({ color: 0x1d2128, roughness: 0.55, metalness: 0.35 })), blade = new THREE.MeshStandardMaterial({ color: 0xff5a1a }); t.add(hub); for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.015, 0.05), blade); b.rotation.y = r; t.add(b); } t.position.y = 0.32; t.userData.spin = true; }
    else if (id === 'flame') { t = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 8), new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff5000, emissiveIntensity: 2.5 })); t.position.y = 0.4; t.userData.flame = true; }
    this.topper = t; if (t) this.antenna.add(t); this.ball.scale.setScalar(t ? 0 : 1);
  }
  setTrail(id) { this.trailStyle = TRAILS[id] ?? TRAILS.biome; if (this.trailStyle.color) this.trailColor.setHex(this.trailStyle.color); else if (!this.trailStyle.rainbow && this.biomeTrail) this.trailColor.setHex(this.biomeTrail); }
  // Ghost: same rig, translucent clones of the materials, no trail. They write depth, so the last pass finds the ghost and keeps it crisp.
  static ghost(shared, draw) { const g = {}; for (const k of ['robotMetal', 'robotAccent', 'robotDark', 'robotEye', 'robotGlass']) { g[k] = shared[k].clone(); g[k].transparent = true; g[k].opacity = 0.3; } const r = new Robot(g, draw); r.trail.visible = false; r.group.traverse(o => { o.castShadow = false; }); r.group.position.set(-0.9, 0, -1.6); return r; }

  // The cone of light in front of the chest (light.js). It points straight ahead however far the robot leans, and falls when the robot falls.
  carry(beam) { this.beam = beam; beam.rotation.order = 'YXZ'; beam.rotation.y = C.ROBOT_TURN; this.group.add(beam); }
  // World position of the foot that carries the weight: the lower one.
  planted(out) { const [a, b] = this.legs, y = a.userData.foot.getWorldPosition(this._tmp).y; b.userData.foot.getWorldPosition(out); if (y < out.y) out.copy(this._tmp); return out; }
  // Dirt builds up over a run and washes off in water. by: how much one step adds, below 0 it rinses. color: of the ground here; in Journey old mud slowly gives way to new snow.
  soil(by, color) { const c = DIRT.color.value; if (by > 0) { if (this.dirt < 0.02) c.setHex(color); else c.lerp(this._c.setHex(color), Math.min(1, by * 4)); } this.dirt = Math.min(1, Math.max(0, this.dirt + by)); }
  settle(dt) { DIRT.level.value += (this.dirt - DIRT.level.value) * Math.min(1, dt * 5); } // per frame: no jumps from step to step
  clean() { this.dirt = DIRT.level.value = 0; }

  boxes(y, ducking, scale) {
    const b = this._boxes, x = C.ROBOT_X;
    if (ducking) { Object.assign(b[0], { cx: x, cy: y + 0.55, w: 0.9 * scale, h: 0.45 * scale }); Object.assign(b[1], { cx: x, cy: y + 0.2, w: 0.7 * scale, h: 0.4 * scale }); Object.assign(b[2], { cx: x, cy: y + DUCK_HEIGHT - 0.15, w: 0.6 * scale, h: 0.3 * scale }); }
    else { Object.assign(b[0], { cx: x, cy: y + 1.06, w: 0.72 * scale, h: 0.68 * scale }); Object.assign(b[1], { cx: x, cy: y + 0.36, w: 0.5 * scale, h: 0.72 * scale }); Object.assign(b[2], { cx: x, cy: y + 1.62, w: 0.6 * scale, h: 0.42 * scale }); }
    return b;
  }

  // s: { mode: idle|run|jump|duck|stumble, y, vy, speed, hitFlash, grounded }. Returns true on a footstep.
  update(dt, s) {
    this.time += dt; let step = false;
    const norm = Math.min(1, (s.speed - C.SPEED_START) / (C.SPEED_CAP.normal - C.SPEED_START));
    const rig = this.rig, torso = this.torso, head = this.head;
    this.group.position.y = s.y; const bl = this.blob, hf = Math.max(0, 1 - s.y / 5); bl.scale.set(0.7 + 0.3 * hf, 0.7 + 0.3 * hf, 1); bl.material.opacity = 0.42 * hf; bl.visible = s.mode !== 'idle' || true;
    if (s.grounded && !this.wasGrounded) { this.sqKind = 1; this.sqT = 0; } else if (!s.grounded && this.wasGrounded) { this.sqKind = 0; this.sqT = 0; } this.wasGrounded = s.grounded; // 0 = launch stretch, 1 = landing squash
    this.sqT += dt; this.stumble = Math.max(0, this.stumble - dt);
    if (s.hitFlash > 0 && this.stumble === 0 && s.mode !== 'stumble' && !this._stumbled) { this.stumble = 0.35; }
    this._stumbled = s.hitFlash > 0;
    let sy = 1, sx = 1, lean = 0, bob = 0; if (s.mode !== 'stumble') this.fallS = 1;
    if (s.mode === 'run' || s.mode === 'duck') {
      const rate = 2.2 + s.speed * 0.08; this.phase += dt * rate * Math.PI * 2;
      const sn = Math.sin(this.phase), cs = Math.cos(this.phase);
      if ((this.prevSin > 0) !== (sn > 0)) step = true; this.prevSin = sn;
      for (let i = 0; i < 2; i++) { const hip = this.legs[i], k = i ? -1 : 1; hip.rotation.x = sn * k * 0.85; hip.userData.knee.rotation.x = Math.max(0, cs * k) * 1.3 + 0.15; }
      for (let i = 0; i < 2; i++) { const sh = this.arms[i], k = i ? 1 : -1; sh.rotation.x = sn * k * 0.7; sh.rotation.z = 0; sh.userData.elbow.rotation.x = -0.9; }
      bob = Math.abs(cs) * 0.07; lean = 0.1 + 0.28 * norm;
      this.antenna.rotation.x = -(0.3 + 0.2 * norm + sn * 0.08);
      if (s.mode === 'duck') { sy = 0.55; sx = 1.15; lean += 0.25; }
    } else if (s.mode === 'jump') {
      const tuck = Math.min(1, s.airtime * 8);
      for (let i = 0; i < 2; i++) { const hip = this.legs[i]; hip.rotation.x = THREE.MathUtils.lerp(hip.rotation.x, -0.9 - i * 0.2, tuck * 0.3); hip.userData.knee.rotation.x = THREE.MathUtils.lerp(hip.userData.knee.rotation.x, 1.5, tuck * 0.3); }
      for (let i = 0; i < 2; i++) { const sh = this.arms[i], k = i ? 1 : -1; sh.rotation.x = THREE.MathUtils.lerp(sh.rotation.x, -0.4, 0.2); sh.rotation.z = THREE.MathUtils.lerp(sh.rotation.z, k * 1.4, 0.2); sh.userData.elbow.rotation.x = -0.3; }
      lean = 0.12 + Math.max(-0.25, Math.min(0.35, s.vy * 0.015)); this.antenna.rotation.x = -(0.6 + Math.max(-0.3, s.vy * 0.03));
    } else if (s.mode === 'stumble') {
      lean = THREE.MathUtils.lerp(rig.rotation.x, 1.35, dt * 4); sy = this.fallS = THREE.MathUtils.lerp(this.fallS, 0.9, dt * 3); // kept apart from rig.scale, which already includes the character's build
      this.legs.forEach(h => { h.rotation.x = THREE.MathUtils.lerp(h.rotation.x, -0.4, dt * 4); h.userData.knee.rotation.x = 0.4; });
      this.arms.forEach((sh, i) => { sh.rotation.x = THREE.MathUtils.lerp(sh.rotation.x, -1.2, dt * 4); sh.rotation.z = (i ? 1 : -1) * 0.6; });
      this.antenna.rotation.x = THREE.MathUtils.lerp(this.antenna.rotation.x, 0.6, dt * 3);
    } else { // idle: breathe, blink, glance at camera
      this.phase = 0; this.legs.forEach(h => { h.rotation.x = 0; h.userData.knee.rotation.x = 0.05; });
      this.arms.forEach(sh => { sh.rotation.x = 0; sh.rotation.z = 0; sh.userData.elbow.rotation.x = -0.25 + Math.sin(this.time * 2) * 0.05; });
      sy = 1 + Math.sin(this.time * 2) * 0.015; bob = 0; lean = 0; this.antenna.rotation.x = Math.sin(this.time * 1.5) * 0.15;
      this.glance = (Math.sin(this.time * 0.5) > 0.7) ? THREE.MathUtils.lerp(this.glance, 0.7, dt * 4) : THREE.MathUtils.lerp(this.glance, 0, dt * 4);
    }
    if (this.stumble > 0) { lean += Math.sin(this.stumble * 40) * 0.25; bob -= 0.05; }
    { // Squash & stretch (config: SQUASH_*): ramp to the target over the attack, ease back over the release.
      const A = (this.sqKind ? C.SQUASH_LAND_MS : C.SQUASH_LAUNCH_MS) / 1000, R = C.SQUASH_RELEASE_MS / 1000, T = this.sqKind ? C.SQUASH_LAND : C.SQUASH_LAUNCH, t = this.sqT;
      const k = t < A ? t / A : t < A + R ? 1 - THREE.MathUtils.smoothstep((t - A) / R, 0, 1) : 0;
      if (k > 0) { sy *= 1 + (T[0] - 1) * k; sx *= 1 + (T[1] - 1) * k; } }
    const [sw, st] = this.styleScale ?? [1, 1]; rig.scale.set(sx * sw, sy * st, sx * sw); rig.rotation.x = lean; torso.position.y = 0.72 + bob;
    head.rotation.y = s.mode === 'idle' ? -this.glance : THREE.MathUtils.lerp(head.rotation.y, 0, dt * 6); // glance toward the camera
    head.rotation.x = s.mode === 'run' ? -0.05 : 0;
    this.ball.position.z = Math.sin(-this.antenna.rotation.x) * 0.1;
    if (this.topper) { if (this.topper.userData.spin) this.topper.rotation.y += dt * (6 + s.speed * 0.8); if (this.topper.userData.flame) this.topper.scale.y = 0.8 + 0.4 * Math.abs(Math.sin(this.time * 23)); }
    // Blink (also while running: robots blink too)
    this.blink -= dt; if (this.blink <= 0) { this.blinkT = 0.14; this.blink = 2.5 + cosmetic() * 3; }
    this.blinkT = Math.max(0, this.blinkT - dt); const eyeS = this.blinkT > 0 ? 0.15 : 1; this.eyes[0].scale.z = eyeS; this.eyes[1].scale.z = eyeS;
    // Hit flash: red-orange emissive strobe
    const flashing = s.hitFlash > 0 && Math.floor(s.hitFlash * 24) % 2 === 0;
    const M = this.paintMat; M.emissive.setHex(flashing ? 0xff5a1a : 0x000000); M.emissiveIntensity = flashing ? 1.2 : 0;
    if (this.beam?.visible) { this.group.worldToLocal(this.lamp.getWorldPosition(this.beam.position)); this.beam.rotation.x = Math.max(0, lean - 0.45); }
    this.updateTrail(dt, s);
    return step;
  }

  updateTrail(dt, s) {
    const pts = this.trailPts, moving = s.speed > 0.5;
    for (let i = 0; i < TRAIL_N; i++) pts[i].x -= s.speed * dt;
    // Push the current back-foot position at the head of the ribbon.
    const foot = this.legs[0].userData.foot; foot.getWorldPosition(this._tmp);
    const head = pts.pop(); head.x = this._tmp.x; head.y = Math.max(0.05, this._tmp.y); pts.unshift(head); // recycle, no allocation
    if (this.trailStyle?.rainbow) this.trailColor.setHSL((this.time * 0.25) % 1, 1, 0.6);
    const col = this.trailColor, on = (moving ? 1 : 0) * this.trailBright;
    for (let i = 0; i < TRAIL_N; i++) {
      const a = (1 - i / TRAIL_N) ** 2 * Math.min(1, i / 2) * on * 0.55, /* it begins behind the heel */ w = 0.03 + 0.07 * (i / TRAIL_N), p = pts[i], o = i * 6, c = i * 8;
      this.trailPos[o] = p.x; this.trailPos[o + 1] = p.y + w; this.trailPos[o + 2] = 0; this.trailPos[o + 3] = p.x; this.trailPos[o + 4] = Math.max(0.02, p.y - w); this.trailPos[o + 5] = 0;
      const T = this.trailCol; T[c] = col.r; T[c + 1] = col.g; T[c + 2] = col.b; T[c + 3] = a; T[c + 4] = col.r; T[c + 5] = col.g; T[c + 6] = col.b; T[c + 7] = a;
    }
    this.trail.geometry.attributes.position.needsUpdate = true; this.trail.geometry.attributes.color.needsUpdate = true;
  }
}
