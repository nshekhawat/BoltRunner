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

// The last pass, straight to the canvas: everything that needs the whole picture happens here, in one full-screen draw.
class FinalPass extends Pass {
  constructor() {
    super(); this.needsSwap = false; this.fsq = new FullScreenQuad();
    this.fsq.material = this.material = screen({ map: { value: null }, bloomMap: { value: null }, bloom: { value: C.BLOOM } }, `uniform sampler2D map, bloomMap; uniform float bloom; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(map, vUv).rgb + texture2D(bloomMap, vUv).rgb * bloom;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`);
  }
  render(renderer, _, scene) { this.material.uniforms.map.value = scene.texture; renderer.setRenderTarget(null); this.fsq.render(renderer); }
}

// Multisampling on the scene target gives the edges; one resolve, then glow, then the final pass.
export function makePost(renderer, scene, camera) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType })), bloom = new BloomPass(), final = new FinalPass();
  final.material.uniforms.bloomMap.value = bloom.texture; for (const p of [new RenderPass(scene, camera), bloom, final]) composer.addPass(p);
  return { composer, bloom, final };
}
