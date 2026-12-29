// Pooled point-sprite particles, zero allocation per frame. Particles: glowing sparks, confetti and steam. Spray: what feet and wheels throw up.
import * as THREE from 'three';
import { CONFIG as C } from './config.js';
import { cosmetic } from './seed.js';

export class Particles {
  constructor(scene, texture, max = 400, material = { size: 0.2, blending: THREE.AdditiveBlending }) {
    this.max = max; this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.grav = new Float32Array(max); this.head = 0;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ map: texture, vertexColors: true, transparent: true, depthWrite: false, ...material }));
    this.points.frustumCulled = false; scene.add(this.points);
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -100;
    this._c = new THREE.Color(); this.budget = 1; this.live = 0; // budget scales particle counts per quality tier
  }
  // Emit n particles at (x,y,z). colors: array of hex. speed: max initial speed. gravity: u/s². life: s.
  emit(x, y, z, n, colors, speed, gravity, life = 0.8, spread = 1) {
    n = Math.round(n * this.budget);
    for (let k = 0; k < n; k++) {
      const i = this.head; this.head = (this.head + 1) % this.max;
      const th = cosmetic() * Math.PI * 2, ph = (cosmetic() - 0.5) * Math.PI * spread, sp = speed * (0.4 + cosmetic() * 0.6);
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(th) * Math.cos(ph) * sp; this.vel[i * 3 + 1] = Math.abs(Math.sin(ph)) * sp + speed * 0.3; this.vel[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * sp;
      this._c.setHex(colors[(cosmetic() * colors.length) | 0]); this.col[i * 3] = this._c.r; this.col[i * 3 + 1] = this._c.g; this.col[i * 3 + 2] = this._c.b;
      this.life[i] = life * (0.6 + cosmetic() * 0.4); this.grav[i] = gravity;
    }
  }
  update(dt, scroll) {
    const p = this.pos, v = this.vel, c = this.col; let live = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue; live++;
      this.life[i] -= dt; if (this.life[i] <= 0) { p[i * 3 + 1] = -100; continue; }
      v[i * 3 + 1] += this.grav[i] * dt;
      p[i * 3] += (v[i * 3] - scroll) * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      if (p[i * 3 + 1] < 0.02) { p[i * 3 + 1] = 0.02; v[i * 3 + 1] *= -0.3; }
      const f = Math.min(1, this.life[i] * 3); c[i * 3] *= f > 0.99 ? 1 : 0.94; c[i * 3 + 1] *= f > 0.99 ? 1 : 0.94; c[i * 3 + 2] *= f > 0.99 ? 1 : 0.94;
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.color.needsUpdate = true; this.live = live;
  }
}

// ---- Spray ----------------------------------------------------------------------------------------------------------------------------------------
// All in one draw: small fast drops, a few big tumbling clumps, slow mist, and rings that spread on water. Each world says how much of each a step throws up on dry, wet and flooded
// ground (particles.ground). What feet throw up flies backward and stays behind the robot, what a rolling chaser throws up flies out behind the chaser, and all of it
// stays under SPRAY_TOP: nothing may hide the next obstacle.
const KINDS = { // tile of the texture, size (u), life (s), gravity (u/s²), drag (1/s), speed off the ground: back, up, sideways (u/s), carry (share of the runner's own speed it keeps: a foot swings forward as it lets go), tumbling (rad/s), opacity, growth (u/s)
  drops: { tile: 0, size: [0.05, 0.24], life: [0.35, 0.65], g: -15, drag: 0.8, back: 2.4, up: 3.6, side: 2.2, carry: [0.4, 0.9], spin: 0, alpha: 0.95, grow: 0 },
  clumps: { tile: 1, size: [0.07, 0.32], life: [0.6, 1], g: -18, drag: 0.3, back: 1.6, up: 3.4, side: 1.9, carry: [0.4, 0.88], spin: 11, alpha: 1, grow: 0 },
  mist: { tile: 2, size: [0.5, 1], life: [0.5, 1], g: 0, drag: 2.4, back: 0.9, up: 0.8, side: 0.9, carry: [0.3, 0.8], spin: 0.8, alpha: 0.3, grow: 0.6 },
  ring: { tile: 3, size: [0.3, 0.5], life: [0.4, 0.55], g: 0, drag: 0, back: 0, up: 0, side: 0, carry: [0, 0], spin: 0, alpha: 0.7, grow: 3 },
}, NAMES = Object.keys(KINDS), LIST = NAMES.map(k => KINDS[k]), RIGHT = (([x, , z]) => { const l = Math.hypot(x, z); return [-z / l, x / l]; })(C.CAMERA_LOOK.map((v, i) => v - C.CAMERA_POS[i])); // RIGHT: which way is right on the screen, as (x, z)
const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export class Spray extends Particles {
  constructor(scene, texture, max = 420) {
    super(scene, texture, max, { size: 1, blending: THREE.NormalBlending }); this.kind = new Uint8Array(max); this.spin = new Float32Array(max); this.look = new Float32Array(max * 4); this.tint = null; // look: size, angle, tile, opacity
    this.points.geometry.setAttribute('look', new THREE.BufferAttribute(this.look, 4)); this.share = [0, 0, 0]; this.speed = 0;
    this.points.material.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('void main() {', 'attribute vec4 look; varying vec3 vLook;\nvoid main() { vLook = look.yzw;').replace('gl_PointSize = size;', `gl_PointSize = size * look.x * projectionMatrix[1][1];
        vec4 near = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + look.x * 0.5, 1.0); gl_Position.z = near.z / near.w * gl_Position.w; // drawn as if half its size nearer: the ground must not cut off its lower half`);
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec3 vLook;\nvoid main() {').replace('#include <map_particle_fragment>', `
        vec2 q = gl_PointCoord - 0.5; if (vLook.y > 2.5) q.y /= 0.3; float c = cos(vLook.x), s = sin(vLook.x); q = vec2(c * q.x + s * q.y, c * q.y - s * q.x); if (max(abs(q.x), abs(q.y)) > 0.5) discard;
        vec4 t = texture2D(map, vec2(mod(vLook.y, 2.0), floor(vLook.y * 0.5)) * 0.5 + 0.25 + vec2(q.x, -q.y) * 0.5); diffuseColor *= vec4(t.rgb, t.a * vLook.z);`);
      if (!s.vertexShader.includes('look.x *') || !s.fragmentShader.includes('floor(vLook.y')) console.error('shader hook missing: points');
    };
  }
  // n of one kind from (x, y, z); a fraction is a chance. force scales the speed. dir: −1 = thrown toward −x.
  toss(kind, n, x, y, z, colors, force, dir = -1) {
    const K = LIST[kind], r = cosmetic; n *= this.budget; n = Math.floor(n) + (r() < n % 1 ? 1 : 0);
    for (; n > 0; n--) {
      const i = this.head; this.head = (i + 1) % this.max; const a = i * 3, b = i * 4, s = 0.4 + 0.6 * r(), T = this.tint, size = K.size[0] + (K.size[1] - K.size[0]) * r() ** 2, rise = C.SPRAY_TOP - y - size * 0.5; // rise: how far its centre may climb
      this.pos[a] = x + dir * size * 0.5; this.pos[a + 1] = y; this.pos[a + 2] = z + (r() - 0.5) * 0.16;
      this.vel[a] = dir * K.back * force * (0.15 + 0.85 * r()) + (dir < 0 ? this.speed * (K.carry[0] + (K.carry[1] - K.carry[0]) * r()) : 0); this.vel[a + 1] = Math.min(K.up * force * s, K.g ? Math.sqrt(-2 * K.g * rise) : (rise - K.grow * 0.5 * K.life[1]) * K.drag); this.vel[a + 2] = (r() * 2 - 1) * K.side * force;
      this._c.setHex(colors[(r() * colors.length) | 0]); this.col[a] = this._c.r * (T?.r ?? 1); this.col[a + 1] = this._c.g * (T?.g ?? 1); this.col[a + 2] = this._c.b * (T?.b ?? 1);
      this.life[i] = K.life[0] + (K.life[1] - K.life[0]) * r(); this.kind[i] = kind; this.spin[i] = (r() * 2 - 1) * K.spin;
      this.look[b] = size; this.look[b + 1] = r() * 6.28; this.look[b + 2] = K.tile; this.look[b + 3] = 0;
    }
  }
  // Something heavy meets the ground at (x, z). ground: the world's particles.ground. wet: 0 dry … 1 under water. more: how many times a step's amount.
  // share: how much of it fell on dry, wet and flooded ground, for whoever gets dirty.
  hit(ground, wet, x, y, z, force, more, dir) {
    const S = this.share; S[0] = 1 - ramp(0.05, 0.3, wet); S[2] = ramp(0.72, 0.92, wet); S[1] = 1 - S[0] - S[2];
    for (let g = 0; g < 3; g++) { const G = g === 0 ? ground.dry : g === 1 ? ground.wet : ground.flood; if (S[g] > 0.02) for (let k = 0; k < 3; k++) this.toss(k, G[NAMES[k]] * S[g] * more, x, y, z, G.colors, force, dir); }
    if (S[2] > 0.5) this.toss(3, Math.min(1, more), x + 0.25, 0.03, z * 0.2, ground.flood.colors, 1, dir); // the rings of both feet spread from almost one place: side by side they would draw an 8
    return S;
  }
  update(dt, scroll) {
    const p = this.pos, v = this.vel, L = this.look; let live = 0; this.speed = scroll;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue; live++; const a = i * 3, b = i * 4, K = LIST[this.kind[i]], floats = !K.g;
      this.life[i] -= dt; if (this.life[i] <= 0) { p[a + 1] = -100; L[b + 3] = 0; continue; }
      const d = Math.max(0, 1 - K.drag * dt); v[a] *= d; v[a + 1] = v[a + 1] * d + K.g * dt; v[a + 2] *= d; p[a] += (v[a] - scroll) * dt; p[a + 1] += v[a + 1] * dt; p[a + 2] += v[a + 2] * dt;
      if (p[a + 1] < 0.03 && !floats) { if (K.tile === 0) { this.life[i] = 0; p[a + 1] = -100; continue; } p[a + 1] = 0.03; v[a] = v[a + 1] = v[a + 2] = this.spin[i] = 0; } // a drop is gone when it lands, a clump stays where it fell
      L[b] += dt * K.grow; L[b + 1] = K.tile === 0 ? Math.atan2((v[a] - scroll) * RIGHT[0] + v[a + 2] * RIGHT[1], v[a + 1]) : L[b + 1] + this.spin[i] * dt; // drops lie along their path, everything else tumbles
      L[b + 3] = K.alpha * Math.min(1, this.life[i] * (floats ? 2 : 5));
    }
    const G = this.points.geometry.attributes; G.position.needsUpdate = G.color.needsUpdate = G.look.needsUpdate = true; this.live = live;
  }
}
