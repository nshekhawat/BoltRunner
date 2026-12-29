// Light you can see in the air: cones in front of lamps, and beams of sun that fall through the gaps between trees. High adds the rays around the sun itself,
// which come from the finished picture (RayPass in post.js). Everything here is added on top of the scene and writes no depth.
import * as THREE from 'three';
import { CONFIG as C } from './config.js';
import { ATM } from './textures.js';
import { PERIOD } from './ground.js';

export const AIR = { lamps: { value: 0 }, shafts: { value: 0 }, sun: { value: new THREE.Color() } }; // how bright lamps and sunbeams are at this hour, and the colour of sunlight in the air. World.applyState() writes them

// ---- Lamps --------------------------------------------------------------------------------------------------------------------------------------
// One material for every cone of a world; the vertex colour says how bright a lamp is. The dust hangs in the world, so a moving lamp sweeps through it.
// Only the far side of a cone is drawn: whatever stands on the track is in front of the light, a dark shape against it, and never veiled by it.
export const beamMaterial = () => new THREE.ShaderMaterial({ uniforms: { uLamps: AIR.lamps, uNoise: ATM.noise, uScroll: ATM.scroll, uTime: ATM.time, uFogDensity: ATM.density }, vertexShader: `varying vec3 vN, vW, vC; varying float vT;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; vC = color; vT = uv.y; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: `uniform float uLamps, uScroll, uTime, uFogDensity; uniform sampler2D uNoise; varying vec3 vN, vW, vC; varying float vT;
void main() {
  float deep = abs(dot(normalize(vN), normalize(cameraPosition - vW))), thin = (1.0 - vT) * (1.0 - vT) / (0.35 + vT); // the eye looks through more lit air in the middle of a cone than at its rim, and the light thins out as the cone widens
  vec2 p = vec2((vW.x + uScroll) * 0.11 + uTime * 0.01, vW.y * 0.23 + vW.z * 0.17 - uTime * 0.02);
  float dust = 0.45 + 2.2 * texture2D(uNoise, p).r * texture2D(uNoise, p * 2.5 + 0.4).g;
  float haze = uFogDensity * distance(vW, cameraPosition), glow = uLamps * 1.7 * pow(deep, 5.0) * thin * dust * smoothstep(0.0, 0.5, vW.y) * exp(-haze * haze); // steep toward the rim: the eye sees light on a curve, and a gentler fall would look like the edge of a sheet of paper
  vec3 color = vC;
  #ifdef TONE_MAPPING
    color = sqrt(color * max(color.r, max(color.g, color.b))); glow *= 0.3 + 1.7 * uLamps; // drawn straight to the canvas, light adds up in display terms: there the same light shows more on a dark night than on bright snow at dusk
  #endif
  gl_FragColor = vec4(color * glow, 1.0);
}`, vertexColors: true, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
// A cone of light from a (x, y, z) toward b. radius: at its far end, r0: at the lamp.
export function cone(material, a, b, radius, r0, color, strength) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length(), g = new THREE.CylinderGeometry(r0, radius, len, 20, 1, true), n = g.attributes.uv.count, c = new THREE.Color(color).multiplyScalar(strength), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { g.attributes.uv.setY(i, 1 - g.attributes.uv.getY(i)); col.set([c.r, c.g, c.b], i * 3); } // v: 0 at the lamp, 1 at the end
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.translate(0, -len / 2, 0); // the lamp is at the origin, the light goes down
  const m = new THREE.Mesh(g, material); m.position.copy(A); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize()); m.castShadow = false; return m;
}

// ---- Sunbeams -----------------------------------------------------------------------------------------------------------------------------------
// Thin ribbons that start in a gap between two trees, run away from the sun and always turn their flat side to the eye. They end before the track.
// Added as they are, without tone curve or display encoding: against a bright evening haze those would make a faint beam four times too strong. Where
// the scene goes straight to the canvas (TONE_MAPPING), only the colour is brought into display terms, or the light would look like embers.
export const shaftMaterial = () => new THREE.ShaderMaterial({ uniforms: { uSun: AIR.sun, uShafts: AIR.shafts, uSunDir: ATM.sunDir, uNoise: ATM.noise, uTime: ATM.time }, vertexShader: `uniform vec3 uSunDir; varying vec3 vW, vP;
void main() {
  vec3 d = -uSunDir, p = (modelMatrix * vec4(position, 1.0)).xyz + d * (uv.y * ${C.SHAFT_LENGTH.toFixed(1)}); p += normalize(cross(d, p - cameraPosition)) * uv.x;
  vW = p; vP = vec3(sign(uv.x), uv.y, fract(position.x * ${(89 / PERIOD).toFixed(6)})); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); // z: a number of its own for each beam, the same again one band later
}`, fragmentShader: `uniform vec3 uSun, uSunDir; uniform float uShafts, uTime; uniform sampler2D uNoise; varying vec3 vW, vP;
void main() {
  float a = 1.0 - vP.x * vP.x; a *= a * smoothstep(0.0, 0.2, vP.y) * (1.0 - vP.y) * smoothstep(0.0, 0.8, vW.y) * (1.0 - smoothstep(-8.0, -2.5, vW.z));
  float n = texture2D(uNoise, vec2(vP.z * 7.0, vP.y * 0.13 + uTime * 0.012)).r, face = 0.5 + 0.5 * dot(normalize(vW - cameraPosition), uSunDir); // dust drifts through it, and it is brighter against the light
  vec3 color = uSun;
  #ifdef TONE_MAPPING
    color = sqrt(color);
  #endif
  gl_FragColor = vec4(color * (uShafts * a * (0.35 + 0.65 * vP.z) * (0.4 + 1.2 * n) * mix(0.3, 1.0, face * face * face)), 1.0);
}`, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
export function shaft(material, x, y, z, half) { // all corners at one point: the shader unfolds them
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([-half, 0, half, 0, -half, 1, half, 1]), 2)); g.setIndex([0, 2, 1, 1, 2, 3]); const m = new THREE.Mesh(g, material); m.position.set(x, y, z); m.castShadow = false; return m;
}
