// Sparks: collectibles strung along the arc of a well-timed jump, so chasing them teaches the timing. One InstancedMesh and one for their dark edge, no allocation per frame.
import * as THREE from 'three';
import { CONFIG as C, APEX } from './config.js';
import { HOP_APEX } from './spawn.js';
const N = 48, PER_ARC = 5, HALF = 0.2; // pool, sparks per arc, s between the arc's centre and its ends
export class Sparks {
  constructor(scene) {
    this.x = new Float32Array(N); this.px = new Float32Array(N); this.y = new Float32Array(N); this.on = new Uint8Array(N); this.head = 0; this.t = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.17, 0), new THREE.MeshStandardMaterial({ color: 0xffd040, emissive: 0xffa010, emissiveIntensity: 1.1, roughness: 0.25, metalness: 0.3 }), N); this.mesh.frustumCulled = false;
    // A thin dark edge: the back faces of a slightly larger gem. In a gold evening gold sparks hang in front of a gold river, and without it they melt into it.
    this.edge = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.21, 0), new THREE.MeshBasicMaterial({ color: 0x3a1c04, side: THREE.BackSide }), N); this.edge.instanceMatrix = this.mesh.instanceMatrix; this.edge.frustumCulled = false; this.mesh.add(this.edge);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); scene.add(this.mesh); this.render(0, 0);
  }
  reset() { this.on.fill(0); }
  // x = where the obstacle is; def = its archetype; speed decides how stretched the arc is.
  arc(x, def, speed) {
    const top = def.action === 'fulljump' ? APEX : HOP_APEX;
    for (let k = 0; k < PER_ARC; k++) { const t = (k / (PER_ARC - 1) * 2 - 1) * HALF, i = this.head; this.head = (i + 1) % N; this.on[i] = 1; this.x[i] = this.px[i] = x + t * speed; this.y[i] = top + 0.5 * C.GRAVITY * t * t + 1.0; }
  }
  // Moves with the world; returns how many the robot (feet at y) caught this tick.
  tick(dt, speed, y) {
    let got = 0; for (let i = 0; i < N; i++) { if (!this.on[i]) continue; this.px[i] = this.x[i]; this.x[i] -= speed * dt; if (this.x[i] < C.DESPAWN_X) this.on[i] = 0; else if (Math.abs(this.x[i]) < 0.65 && Math.abs(this.y[i] - y - 1.0) < 1.05) { this.on[i] = 0; got++; this.gotY = this.y[i]; } }
    return got;
  }
  render(alpha, dt) {
    this.t += dt; this.e.set(0, this.t * 3, 0); this.q.setFromEuler(this.e); let n = 0;
    for (let i = 0; i < N; i++) { if (!this.on[i]) continue; this.p.set(this.px[i] + (this.x[i] - this.px[i]) * alpha, this.y[i] + Math.sin(this.t * 4 + i) * 0.05, 0); this.s.set(1, 1.35, 1); this.mesh.setMatrixAt(n++, this.m.compose(this.p, this.q, this.s)); }
    this.mesh.count = this.edge.count = n; this.mesh.visible = n > 0; if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
