// The look of the finished frame. The grade lives in three's tone-mapping chunk, so every tier gets it for free: Medium and Low apply it in each
// material as they draw to the canvas, High applies it once, in the last pass of the chain below.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CONFIG as C } from './config.js';

// ---- Grade ----------------------------------------------------------------------------------------------------------------------------------
const v3 = a => `vec3(${a.map(n => n.toFixed(4)).join(', ')})`, STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
if (!THREE.ShaderChunk.tonemapping_pars_fragment.includes(STUB)) console.error('shader hook missing: CustomToneMapping');
// three's ACES curve, then split toning: cool shadows, warm highlights. Both are multiplied in and both weights reach zero at white, so pure black
// and pure white stay neutral. Must run before the first material compiles (main.js imports this file up front).
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(STUB, `vec3 CustomToneMapping( vec3 color ) {
  color = ACESFilmicToneMapping( color );
  float t = sqrt( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), s = 1.0 - t; // roughly how bright it looks, 0 to 1
  return saturate( color * ( 1.0 + ${v3(C.GRADE_COOL)} * s * s + ${v3(C.GRADE_WARM)} * 4.0 * t * t * s ) );
}`);
// High-Contrast Mode takes the plain curve: no tint on anything the player must tell apart. (WebGPU has no hook for a custom curve.)
export const setGrade = (renderer, plain) => { renderer.toneMapping = plain || renderer.isWebGPURenderer ? THREE.ACESFilmicToneMapping : THREE.CustomToneMapping; };

// ---- High's chain ---------------------------------------------------------------------------------------------------------------------------
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const screen = (uniforms, fragmentShader, more) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, ...more });

// Glow. The scene is halved again and again, then added back up from the smallest copy: a wide, smooth blur out of nine small draws. It keeps its
// result to itself for the final pass to add; three's own bloom blends into the multisampled scene target, which then has to be resolved twice.
class BloomPass extends Pass {
  constructor(levels = 5) {
    super(); this.needsSwap = false; this.threshold = 1.3; this.fsq = new FullScreenQuad();
    this.levels = Array.from({ length: levels }, () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.down = screen({ map: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 0 } }, `uniform sampler2D map; uniform vec2 texel; uniform float threshold; varying vec2 vUv;
      vec3 tap(vec2 o) { vec3 c = texture2D(map, vUv + o * texel).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return threshold < 0.0 ? c : min(c, 24.0) * smoothstep(threshold, threshold * 1.15 + 0.01, l); }
      void main() { gl_FragColor = vec4((tap(vec2(0.0)) * 4.0 + tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) / 8.0, 1.0); }`);
    this.up = screen({ map: { value: null }, texel: { value: new THREE.Vector2() } }, `uniform sampler2D map; uniform vec2 texel; varying vec2 vUv;
      vec3 tap(float x, float y) { return texture2D(map, vUv + vec2(x, y) * texel).rgb; }
      void main() { gl_FragColor = vec4((tap(-1.0, 0.0) + tap(1.0, 0.0) + tap(0.0, -1.0) + tap(0.0, 1.0) + 2.0 * (tap(-0.5, 0.5) + tap(0.5, 0.5) + tap(-0.5, -0.5) + tap(0.5, -0.5))) / 12.0, 1.0); }`, { blending: THREE.AdditiveBlending, transparent: true });
  }
  get texture() { return this.levels[0].texture; }
  setSize(w, h) { for (const t of this.levels) t.setSize(w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)); }
  render(renderer, _, scene) {
    const auto = renderer.autoClear, L = this.levels, D = this.down.uniforms, U = this.up.uniforms; renderer.autoClear = false; let src = scene;
    this.fsq.material = this.down; for (let i = 0; i < L.length; i++) { D.map.value = src.texture; D.texel.value.set(1 / src.width, 1 / src.height); D.threshold.value = i ? -1 : this.threshold; renderer.setRenderTarget(L[i]); renderer.clear(); this.fsq.render(renderer); src = L[i]; }
    this.fsq.material = this.up; for (let i = L.length - 1; i > 0; i--) { U.map.value = L[i].texture; U.texel.value.set(1 / L[i].width, 1 / L[i].height); renderer.setRenderTarget(L[i - 1]); this.fsq.render(renderer); }
    renderer.autoClear = auto;
  }
}

// The sun's rays. A small picture of how much open sky lies on the way from each pixel to the sun: light has to come past whatever stands there. Sky is
// where the scene wrote no depth. The samples start at one of four offsets, by pixel; the final pass reads four neighbours, which averages exactly to
// four times as many samples and leaves no pattern.
class RayPass extends Pass {
  constructor(camera) {
    super(); this.needsSwap = false; this.camera = camera; this.share = 0; this._v = new THREE.Vector3(); this.fsq = new FullScreenQuad(); this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false });
    this.fsq.material = this.material = screen({ depthMap: { value: null }, sun: { value: new THREE.Vector2() }, aspect: { value: 1 } }, `uniform sampler2D depthMap; uniform vec2 sun; uniform float aspect; varying vec2 vUv;
      void main() {
        vec2 d = vUv - sun, far = d * vec2(aspect, 1.0), q = mod(floor(gl_FragCoord.xy), 2.0); float first = (q.x * 2.0 + q.y * 3.0 - 4.0 * q.x * q.y) * 0.25 + 0.125, open = 0.0;
        for (int i = 0; i < ${C.RAY_TAPS}; i++) { float t = (float(i) + first) / ${C.RAY_TAPS.toFixed(1)}; open += step(0.99999, texture2D(depthMap, sun + d * t * t).r); }
        gl_FragColor = vec4(open / ${C.RAY_TAPS.toFixed(1)} / (1.0 + 2.0 * dot(far, far)), 0.0, 0.0, 1.0); // air scatters light mostly forward: brightest around the sun
      }`);
  }
  get texture() { return this.target.texture; }
  setSize(w, h) { this.target.setSize(Math.max(1, Math.round(w * C.RAY_SCALE)), Math.max(1, Math.round(h * C.RAY_SCALE))); this.material.uniforms.aspect.value = w / h; }
  // dir: toward the sun. Returns how much it counts: 1 while it is in the picture, fading to 0 on its way out.
  aim(dir) {
    const P = this.camera.projectionMatrix.elements, v = this._v.copy(dir).transformDirection(this.camera.matrixWorldInverse); if (v.z > -0.05) return this.share = 0;
    const x = v.x / -v.z * P[0], y = v.y / -v.z * P[5]; this.material.uniforms.sun.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5); return this.share = 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(y)), 1, 1.5);
  }
  render(renderer, _, scene) { if (!this.share) return; this.material.uniforms.depthMap.value = scene.depthTexture; renderer.setRenderTarget(this.target); this.fsq.render(renderer); }
}

// The last pass, straight to the canvas: everything that needs the whole picture happens here, in one full-screen draw.
class FinalPass extends Pass {
  constructor(camera) {
    super(); this.needsSwap = false; this.camera = camera; this.fsq = new FullScreenQuad();
    this.uniforms = { map: { value: null }, bloomMap: { value: null }, bloom: { value: C.BLOOM }, rayMap: { value: null }, rayColor: { value: new THREE.Color(0) }, rayTexel: { value: new THREE.Vector2() }, depthMap: { value: null }, lens: { value: new THREE.Vector2() }, eye: { value: new THREE.Vector3() }, toWorld: { value: new THREE.Matrix3() } };
    const S = C.KEEP_SHARP, f = n => n.toFixed(2);
    this.fsq.material = this.material = screen(this.uniforms, `uniform sampler2D map, bloomMap, rayMap, depthMap; uniform float bloom; uniform vec3 rayColor, eye; uniform mat3 toWorld; uniform vec2 lens, rayTexel; varying vec2 vUv;
      float away(float depth) { return lens.x / (lens.y - depth); }                                  // distance along the view axis
      vec3 place(vec2 uv, float z) { return eye + z * (toWorld * vec3(uv * 2.0 - 1.0, 1.0)); }       // where in the world a pixel is
      bool onTrack(vec3 p) { return abs(p.z) < ${f(S.side)} && p.y > ${f(S.ground)} && (p.y < ${f(S.top)} || abs(p.x) < ${f(S.robot)}); } // the robot, an obstacle, a pickup, a spark
      void main() {
        vec3 c = texture2D(map, vUv).rgb; float d = texture2D(depthMap, vUv).r, z = away(d);
        bool sharp = d < 1.0 && onTrack(place(vUv, z)), asDrawn = d == 0.0; // the sky wrote no depth: without the first test a sliver of it would count as standing on the track. 0: the plate behind a pickup (obstacles.js)
        if (!asDrawn) c += texture2D(bloomMap, vUv).rgb * bloom;
        if (rayColor.r > 0.0 && !sharp && !asDrawn) { // none of it on the robot, obstacles and sparks: they stay dark and clear against the light
          vec2 h = vec2(rayTexel.x, -rayTexel.y); float r = (texture2D(rayMap, vUv + rayTexel).r + texture2D(rayMap, vUv - rayTexel).r + texture2D(rayMap, vUv + h).r + texture2D(rayMap, vUv - h).r) * 0.25;
          c += rayColor * (r * r * r) // cubed: contrast between a ray and the gap beside it
            * (1.0 - exp(-z / ${C.RAY_AIR[0].toFixed(1)})) * mix(${C.RAY_SKY.toFixed(2)}, 1.0, exp(-z / ${C.RAY_AIR[1].toFixed(1)}));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`);
  }
  render(renderer, _, scene) {
    const U = this.uniforms, c = this.camera, { near, far } = c, P = c.projectionMatrix.elements, m = c.matrixWorld.elements; U.map.value = scene.texture; U.depthMap.value = scene.depthTexture;
    U.lens.value.set(near * far / (far - near), far / (far - near)); U.eye.value.set(m[12], m[13], m[14]); U.toWorld.value.set(m[0] / P[0], m[4] / P[5], -m[8], m[1] / P[0], m[5] / P[5], -m[9], m[2] / P[0], m[6] / P[5], -m[10]); // from a pixel and its depth back to the world
    renderer.setRenderTarget(null); this.fsq.render(renderer);
  }
}

// Multisampling on the scene target gives the edges; one resolve of colour and depth, then glow and rays, then the final pass.
export function makePost(renderer, scene, camera) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType })), bloom = new BloomPass(), rays = new RayPass(camera), final = new FinalPass(camera), U = final.uniforms;
  composer.readBuffer.depthTexture = new THREE.DepthTexture(1, 1); // no pass swaps the buffers, so the scene always lands here. Not an option of the target above: the composer clones it, and three never resizes a cloned depth texture
  U.bloomMap.value = bloom.texture; U.rayMap.value = rays.texture; for (const p of [new RenderPass(scene, camera), bloom, rays, final]) composer.addPass(p);
  return { composer, bloom, rays, final,
    // Once per frame, before it is drawn. sun: toward it, color and strength: of its rays.
    light(sun, color, strength) { U.rayColor.value.copy(color).multiplyScalar(strength * (strength > 0.01 ? rays.aim(sun) : rays.share = 0)); U.rayTexel.value.set(0.5 / rays.target.width, 0.5 / rays.target.height); },
    warm() { const s = rays.share; rays.share = 1; rays.render(renderer, null, composer.readBuffer); rays.share = s; renderer.setRenderTarget(null); }, // the rays' program must exist before the sun first comes into the picture
  };
}
