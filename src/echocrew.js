// The look of Echo Run: up to three hologram robots replaying your earlier laps, and the coloured sync marks on the ground that show where they
// will jump. All echoes share one InstancedMesh per joint (10 draws for the whole crew, none in other modes).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Robot } from './robot.js';
import { ECHO, LOOP } from './echo.js';
import { CONFIG as C } from './config.js';

export const ECHO_COLORS = [0x40e8ff, 0xff7ad0, 0xffd23f];
const MARKS = 96, MARK_Z = 1.0, MARK_ROW = 0.3, APART = 1.15; // u from one echo to the next
const VERT = `varying vec3 vN, vV, vC; varying float vY;
void main(){ mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.0); vN = normalize(mat3(m) * normal); vV = normalize(cameraPosition - w.xyz); vC = instanceColor; vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = `uniform float fade, time; varying vec3 vN, vV, vC; varying float vY;
void main(){ float r = pow(1.0 - abs(dot(normalize(vN), vV)), 1.6), line = 0.9 + 0.1 * sin(vY * 60.0 - time * 5.0);
  gl_FragColor = vec4(vC * (0.35 + 0.9 * r) * line, (0.26 + 0.6 * r) * fade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export class EchoCrew {
  constructor(scene, shared) {
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root); this.meshes = []; this.enabled = true;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { fade: { value: 0 }, time: { value: 0 } }, transparent: true });
    this.robots = [0, 1, 2].map(k => { const r = Robot.ghost(shared, false); r.group.position.set(0, 0, -1.5 - k * APART); return r; }); // never in the scene: they only pose the joints
    this.states = this.robots.map(() => ({ mode: 'run', y: 0, vy: 0, speed: 0, hitFlash: 0, airtime: 0, grounded: true }));
    const g = new THREE.PlaneGeometry(1, 0.22); g.rotateX(-Math.PI / 2);
    this.marks = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }), MARKS); this.marks.frustumCulled = false; this.marks.count = 0; this.root.add(this.marks);
    this.color = ECHO_COLORS.map(c => new THREE.Color(c)); for (let i = 0; i < MARKS; i++) this.marks.setColorAt(i, this.color[0]);
    this.m = new THREE.Matrix4(); this.setStyle('bolt');
  }
  joints(r) { return [r.torso, r.head, ...r.legs, ...r.legs.map(l => l.userData.knee), ...r.arms, ...r.arms.map(a => a.userData.elbow)]; }
  // One merged geometry per joint, rebuilt when the character changes.
  setStyle(id) {
    for (const m of this.meshes) { this.root.remove(m); m.geometry.dispose(); m.dispose(); }
    for (const r of this.robots) r.setStyle(id);
    const src = this.robots[0], J = this.joints(src), set = new Set(J), inv = new THREE.Matrix4(); src.group.updateMatrixWorld(true);
    this.meshes = J.map(j => {
      const list = []; inv.copy(j.matrixWorld).invert();
      const walk = o => { for (const c of o.children) { if (set.has(c) || !c.visible) continue; if (c.isMesh) { const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.clearGroups(); list.push(g.applyMatrix4(this.m.multiplyMatrices(inv, c.matrixWorld))); } walk(c); } }; walk(j);
      const m = new THREE.InstancedMesh(mergeGeometries(list, false), this.mat, ECHO.ECHOES); m.frustumCulled = false; for (let k = 0; k < ECHO.ECHOES; k++) m.setColorAt(k, this.color[k]); this.root.add(m); return m;
    });
    this.list = this.robots.map(r => this.joints(r));
  }
  hide() { this.root.visible = false; }
  get reach() { const n = this.root.visible ? this.meshes[0].count : 0; return n && C.KEEP_SHARP.echo + (n - 1) * APART; } // how far behind the track the last one's arms get: the last pass keeps them crisp
  render(dt, alpha, run, speed) {
    this.root.visible = this.enabled; if (!this.enabled) return; const E = run.echoes, n = E.length, U = this.mat.uniforms; U.time.value += dt; if (this.lap !== run.loop) { this.lap = run.loop; if (n < ECHO.ECHOES || run.loop <= ECHO.ECHOES) U.fade.value = Math.min(U.fade.value, 0.25); } U.fade.value = Math.min(1, U.fade.value + dt * 1.5);
    for (let k = 0; k < n; k++) {
      const e = E[k], p = e.player, r = this.robots[e.id % 3], S = this.states[k]; S.mode = p.grounded ? 'run' : 'jump'; S.y = p.prevY + (p.y - p.prevY) * alpha; S.vy = p.vy; S.speed = speed; S.airtime = p.airtime; S.grounded = p.grounded;
      r.update(dt, S); r.group.updateMatrixWorld(true); const J = this.list[e.id % 3]; for (let j = 0; j < J.length; j++) { this.meshes[j].setMatrixAt(k, J[j].matrixWorld); this.meshes[j].setColorAt(k, this.color[e.id % 3]); }
    }
    for (const m of this.meshes) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    // Sync marks: as long as the window that counts as "together", one row and colour per echo. Past the seam they show next lap's echoes.
    let c = 0; const len = ECHO.SYNC_TIME * 2 * speed, s = run.s + speed * alpha / C.TICK_RATE;
    const put = (jumps, id, now, next) => { for (let i = 0; i < jumps.length && c < MARKS; i++) { let x = jumps[i].s - s; if (x < -14) { if (!next) continue; x += LOOP; } else if (!now) continue; if (x > C.SPAWN_X) continue; this.m.makeScale(len, 1, 1).setPosition(x, 0.035, MARK_Z + (id % 3) * MARK_ROW); this.marks.setMatrixAt(c, this.m); this.marks.setColorAt(c++, this.color[id % 3]); } };
    for (let k = 0; k < n; k++) put(E[k].jumps, E[k].id, true, n < ECHO.ECHOES || k > 0); put(run.rec, run.loop, false, true);
    this.marks.count = c; this.marks.visible = c > 0; if (c) { this.marks.instanceMatrix.needsUpdate = true; this.marks.instanceColor.needsUpdate = true; }
  }
}
