// Procedural robot: chunky, friendly, ~1.8 u tall. Hierarchy of Groups, no bones, sine-driven animation.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG as C } from './config.js';
import { DUCK_HEIGHT } from './spawn.js';
import { PAINTS, TRAILS } from './cosmetics.js';
import { mergeStatic } from './merge.js';
import { cosmetic } from './seed.js';

const rbox = (w, h, d, mat, x = 0, y = 0, z = 0, r = 0.06) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat); m.position.set(x, y, z); return m; };
const sphere = (r, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat); m.position.set(x, y, z); return m; };
const TRAIL_N = 28;
export const STYLES = { bolt: { label: 'Bolt', head: 'bolt', wide: 1, tall: 1, eye: 1 }, cube: { label: 'Cubo', head: 'cube', wide: 1.1, tall: 0.95, eye: 1.2 }, pip: { label: 'Pip', head: 'pip', wide: 0.9, tall: 0.9, eye: 1.4 }, tank: { label: 'Tank', head: 'tank', wide: 1.2, tall: 1.05, eye: 0.8 } };

export class Robot {
  constructor(mats) {
    const M = mats; this.paintMat = M.robotMetal; this.darkMat = M.robotDark; const g = this.group = new THREE.Group();
    this.rig = new THREE.Group(); g.add(this.rig); // scaled for duck/squash, rotated for lean
    g.rotation.y = Math.PI / 2 - C.ROBOT_TURN; // faces +x (travel) turned slightly toward the camera
    // Legs (hip at y 0.72, upper 0.36, lower 0.3, foot 0.08)
    this.legs = [-0.2, 0.2].map(x => {
      const hip = new THREE.Group(); hip.position.set(x, 0.72, 0);
      hip.add(rbox(0.2, 0.36, 0.2, M.robotDark, 0, -0.17, 0, 0.07), rbox(0.25, 0.2, 0.25, M.robotMetal, 0, -0.14, 0, 0.05), sphere(0.13, M.robotDark, 0, 0, 0));
      const knee = new THREE.Group(); knee.position.y = -0.36; knee.add(rbox(0.22, 0.32, 0.22, M.robotMetal, 0, -0.14, 0), sphere(0.115, M.robotDark, 0, 0.02, 0), rbox(0.14, 0.14, 0.06, M.robotAccent, 0, 0.0, 0.11, 0.025), rbox(0.3, 0.05, 0.44, M.robotDark, 0, -0.375, 0.06, 0.02));
      const foot = rbox(0.28, 0.12, 0.42, M.robotAccent, 0, -0.32, 0.06, 0.05); knee.add(foot);
      hip.add(knee); hip.userData.knee = knee; hip.userData.foot = foot; this.rig.add(hip); return hip;
    });
    // Torso
    this.torso = new THREE.Group(); this.torso.position.y = 0.72; this.rig.add(this.torso);
    this.torso.add(rbox(0.72, 0.68, 0.52, M.robotMetal, 0, 0.36, 0, 0.12));
    this.torso.add(rbox(0.5, 0.3, 0.06, M.robotAccent, 0, 0.4, 0.26, 0.03));
    this.torso.add(rbox(0.6, 0.14, 0.44, M.robotDark, 0, 0.0, 0, 0.05), rbox(0.4, 0.34, 0.16, M.robotDark, 0, 0.42, -0.3, 0.05), new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.12, 16), M.robotDark).translateY(0.72)); // hips, backpack, neck
    for (const x of [-0.13, 0.13]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.12, 12), M.robotMetal); e.position.set(x, 0.24, -0.35); this.torso.add(e); } for (const [x, y] of [[-0.29, 0.6], [0.29, 0.6], [-0.29, 0.12], [0.29, 0.12]]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 8), M.robotDark); b.rotation.x = Math.PI / 2; b.position.set(x, y, 0.262); this.torso.add(b); } // thrusters, bolts
    this.chest = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), M.robotEye); this.chest.position.set(0, 0.4, 0.295); this.torso.add(this.chest);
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
    this.headParts = { bolt: [new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.24, 24), M.robotMetal), dome, rbox(0.62, 0.1, 0.62, M.robotDark, 0, -0.1, 0, 0.04)],
      cube: [rbox(0.62, 0.5, 0.58, M.robotMetal, 0, 0.1, 0, 0.08), rbox(0.66, 0.08, 0.62, M.robotAccent, 0, -0.1, 0, 0.03)],
      pip: [sphere(0.34, M.robotMetal, 0, 0.06, 0), rbox(0.5, 0.08, 0.5, M.robotDark, 0, -0.18, 0, 0.03)],
      tank: [rbox(0.7, 0.36, 0.5, M.robotDark, 0, 0.04, 0, 0.06), rbox(0.5, 0.12, 0.54, M.robotMetal, 0, 0.28, 0, 0.04), rbox(0.74, 0.08, 0.6, M.robotAccent, 0, -0.14, 0, 0.03)] };
    this.headMesh = new THREE.Group(); this.head.add(this.headMesh);
    const visor = rbox(0.44, 0.2, 0.1, M.robotGlass ?? M.robotDark, 0, 0.05, 0.255, 0.05); this.head.add(visor); // dark glass the eyes glow through
    this.eyes = [-0.12, 0.12].map(x => { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16), M.robotEye); e.rotation.x = Math.PI / 2; e.position.set(x, 0.05, 0.3); this.head.add(e); return e; });
    this.antenna = new THREE.Group(); this.antenna.position.y = 0.4; this.head.add(this.antenna);
    this.antenna.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), M.robotDark).translateY(0.15));
    this.ball = sphere(0.06, M.robotEye, 0, 0.32, 0); this.antenna.add(this.ball);
    // Foot trail: additive ribbon of the last TRAIL_N foot positions, alpha fading along its length.
    const geo = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(TRAIL_N * 2 * 3); this.trailCol = new Float32Array(TRAIL_N * 2 * 4);
    geo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 4));
    const idx = []; for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } geo.setIndex(idx);
    this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.trail.frustumCulled = false; this.trailPts = Array.from({ length: TRAIL_N }, () => ({ x: 0, y: 0.06 })); this.trailColor = new THREE.Color(0x40e8ff); this.trailBright = 1;
    // Blob shadow: one flat disc that shrinks and fades with height. Cheap on every tier (the robot casts no shadow-map shadow) and it tells the player where they will land.
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24), new THREE.MeshBasicMaterial({ color: 0x000000, map: M.blobMap ?? null, transparent: true, opacity: 0.42, depthWrite: false })); this.blob.rotation.x = -Math.PI / 2; this.blob.position.set(0, 0.015, 0); this.blob.renderOrder = -1;
    this.foldParts(); this.setStyle('bolt');
    this._boxes = [{}, {}, {}]; this.time = 0; this.phase = 0; this.blink = 2; this.blinkT = 0; this.glance = 0; this.sqKind = 1; this.sqT = 9; this.stumble = 0; this.fallS = 1; this.wasGrounded = true; this.prevSin = 0;
    this._tmp = new THREE.Vector3();
  }

  // The rig only moves its joints, so everything inside one joint is merged per material: more visible detail for fewer draw calls.
  foldParts() {
    const keep = [this.chest, ...this.eyes, this.ball, ...this.legs.map(h => h.userData.foot)]; for (const m of keep) m.userData.noMerge = true;
    const groups = [this.torso, this.head, ...this.legs, ...this.legs.map(h => h.userData.knee), ...this.arms, ...this.arms.map(a => a.userData.elbow)];
    for (const g of groups) { const joints = g.children.filter(c => c.isGroup); for (const j of joints) g.remove(j); g.updateMatrix(); mergeStatic(g); for (const j of joints) g.add(j); }
    for (const k of Object.keys(this.headParts)) { const h = new THREE.Group(); h.add(...this.headParts[k]); mergeStatic(h); this.headParts[k] = [...h.children]; }
    const cast = o => { if (o.isMesh && o.material !== this.eyes[0].material) { o.castShadow = o.material === this.paintMat; /* one caster per joint is a full silhouette */ o.receiveShadow = true; } }; this.rig.traverse(cast); for (const l of Object.values(this.headParts)) l.forEach(cast);
  }
  // Characters: same rig and hitboxes, different head and build. Cheap to switch (meshes are pre-built once).
  setStyle(id) { const S = STYLES[id] ?? STYLES.bolt; this.headMesh.clear(); for (const m of this.headParts[S.head]) this.headMesh.add(m); this.rig.scale.set(S.wide, S.tall, S.wide); this.styleScale = [S.wide, S.tall]; this.eyes.forEach(e => e.scale.set(S.eye, S.eye, 1)); }
  setAccent(emissive, trailColor) { this.eyes[0].material.emissive.setHex(emissive); this.biomeTrail = trailColor; if (!this.trailStyle?.color && !this.trailStyle?.rainbow) this.trailColor.setHex(trailColor); }
  // Cosmetics (see cosmetics.js). Paint edits the shared metal material; the topper replaces the antenna tip; the trail overrides the biome colour.
  setPaint(id) { const P = PAINTS[id] ?? PAINTS.silver, M = this.paintMat; M.color.setHex(P.color); M.metalness = P.metalness; M.roughness = P.roughness; }
  setTopper(id) {
    if (this.topper) { this.antenna.remove(this.topper); this.topper.traverse(o => o.geometry?.dispose()); }
    const M = this.ball.material, D = this.darkMat; let t;
    if (id === 'star') { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.05 : 0.11, a = i * Math.PI / 5 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } t = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa000, emissiveIntensity: 0.8 })); t.position.set(0, 0.36, -0.015); }
    else if (id === 'propeller') { t = new THREE.Group(); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8), D); t.add(hub); for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.015, 0.05), new THREE.MeshStandardMaterial({ color: 0xff5a1a })); b.rotation.y = r; t.add(b); } t.position.y = 0.32; t.userData.spin = true; }
    else if (id === 'flame') { t = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 8), new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff5000, emissiveIntensity: 2.5 })); t.position.y = 0.4; t.userData.flame = true; }
    else { t = new THREE.Mesh(new THREE.SphereGeometry(0.06, 18, 14), M); t.position.y = 0.32; }
    this.topper = t; this.antenna.add(t); this.ball.visible = false;
  }
  setTrail(id) { this.trailStyle = TRAILS[id] ?? TRAILS.biome; if (this.trailStyle.color) this.trailColor.setHex(this.trailStyle.color); else if (!this.trailStyle.rainbow && this.biomeTrail) this.trailColor.setHex(this.biomeTrail); }
  // Ghost: same rig, translucent clones of the materials, no trail.
  static ghost(shared) { const g = {}; for (const k of ['robotMetal', 'robotAccent', 'robotDark', 'robotEye', 'robotGlass']) { g[k] = shared[k].clone(); g[k].transparent = true; g[k].opacity = 0.3; g[k].depthWrite = false; } const r = new Robot(g); r.trail.visible = false; r.group.traverse(o => { o.castShadow = false; }); r.group.position.set(-0.9, 0, -1.6); return r; }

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
      const a = (1 - i / TRAIL_N) ** 2 * on * 0.55, w = 0.03 + 0.07 * (i / TRAIL_N), p = pts[i], o = i * 6, c = i * 8;
      this.trailPos[o] = p.x; this.trailPos[o + 1] = p.y + w; this.trailPos[o + 2] = 0; this.trailPos[o + 3] = p.x; this.trailPos[o + 4] = Math.max(0.02, p.y - w); this.trailPos[o + 5] = 0;
      const T = this.trailCol; T[c] = col.r; T[c + 1] = col.g; T[c + 2] = col.b; T[c + 3] = a; T[c + 4] = col.r; T[c + 5] = col.g; T[c + 6] = col.b; T[c + 7] = a;
    }
    this.trail.geometry.attributes.position.needsUpdate = true; this.trail.geometry.attributes.color.needsUpdate = true;
  }
}
