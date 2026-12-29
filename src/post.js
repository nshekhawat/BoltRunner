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
      vec3 tap(vec2 o) { vec3 c = texture2D(map, vUv + o * texel).rgb; return threshold < 0.0 ? c : min(c, 24.0) * smoothstep(threshold, threshold * 1.15 + 0.01, max(c.r, max(c.g, c.b))); } // by the brightest channel: a magenta or red tube glows like a white one, though the eye calls it darker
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
    this.fsq.material = this.material = screen({ depthMap: { value: null }, sun: { value: new THREE.Vector2() }, span: { value: new THREE.Vector2() } }, `uniform sampler2D depthMap; uniform vec2 sun, span; varying vec2 vUv;
      void main() {
        vec2 d = vUv - sun, far = d * span, q = mod(floor(gl_FragCoord.xy), 2.0); float first = (q.x * 2.0 + q.y * 3.0 - 4.0 * q.x * q.y) * 0.25 + 0.125, open = 0.0;
        for (int i = 0; i < ${C.RAY_TAPS}; i++) { float t = (float(i) + first) / ${C.RAY_TAPS.toFixed(1)}; open += step(0.99999, texture2D(depthMap, sun + d * t * t).r); }
        gl_FragColor = vec4(open / ${C.RAY_TAPS.toFixed(1)} / (1.0 + 2.0 * dot(far, far)), 0.0, 0.0, 1.0); // air scatters light mostly forward: brightest around the sun
      }`);
  }
  get texture() { return this.target.texture; }
  setSize(w, h) { this.target.setSize(Math.max(1, Math.round(w * C.RAY_SCALE)), Math.max(1, Math.round(h * C.RAY_SCALE))); }
  // dir: toward the sun. Returns how much it counts: 1 while it is in the picture, fading to 0 on its way out.
  aim(dir) {
    const P = this.camera.projectionMatrix.elements, v = this._v.copy(dir).transformDirection(this.camera.matrixWorldInverse); if (v.z > -0.05) return this.share = 0;
    const x = v.x / -v.z * P[0], y = v.y / -v.z * P[5], U = this.material.uniforms; U.sun.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5); U.span.value.set(2 / P[0], 2 / P[5]); // rays fade by angle, not by share of the picture: a phone held upright takes in three times the height
    return this.share = 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(y)), 1, 1.5);
  }
  render(renderer, _, scene) { if (!this.share) return; this.material.uniforms.depthMap.value = scene.depthTexture; renderer.setRenderTarget(this.target); this.fsq.render(renderer); }
}

// ---- Motion blur ----
// The camera stands still and the world scrolls past it along x, so how far a thing moves while the shutter is open follows from its place in the world
// alone. On the screen all of these paths lie on lines through one point, the vanishing point of the x axis: the line a pixel is blurred along depends
// only on where the pixel is, and only the length depends on how far away the thing in it is.
const S = C.KEEP_SHARP, f = n => n.toFixed(2);
const VIEW = `uniform sampler2D depthMap; uniform vec3 eye, along, back, pace; uniform mat3 toWorld; uniform vec2 lens, px; uniform float shift, aspect, crew; varying vec2 vUv;
  float away(float depth) { return lens.x / (lens.y - depth); }                              // distance along the view axis
  vec3 ray(vec2 uv) { return toWorld * vec3(uv * 2.0 - 1.0, 1.0); }                          // from the eye through a pixel: one unit along the view axis
  bool onTrack(vec3 p) { return p.y > ${f(S.ground)} && (abs(p.z) < ${f(S.side)} ? p.y < ${f(S.top)} || abs(p.x) < ${f(S.robot)} : p.z < 0.0 && p.z > -crew && abs(p.x) < ${f(S.robot)}); } // the robot, an obstacle, a pickup, a spark; the echoes that run beside it
  bool crisp(float d, vec3 r) { return d == 0.0 || (d < 1.0 && onTrack(eye + r * away(d))); } // depth 1: the sky wrote none, and a sliver of it would count as standing on the track. 0: the plate behind a pickup (obstacles.js)
  vec2 line(vec2 uv) { return 0.5 * (along.xy - (uv * 2.0 - 1.0) * along.z); }               // along which a pixel is blurred. Paths are given as multiples of it
  float limit(vec2 way) { return ${C.BLUR_CAP.toFixed(4)} / length(way * vec2(1.0, 1.0 / aspect)); }
  float path(float d, vec3 r) { if (d == 1.0) return 0.0; float z = away(d), at = eye.z + r.z * z, k = shift * (at > back.x ? 1.0 : at > back.y ? pace.x : at > back.z ? pace.y : pace.z); return k / (z + k * along.z); }`;

// The paths as a small picture, half the size and one byte a pixel, because the last pass looks them up a dozen times for every pixel: 0 for what must stay
// crisp and the pixels around it (on an outline a pixel has some of the thing's colour, but may have the depth of what is behind), else from 1, no
// movement, to 255, the longest streak allowed.
class PathPass extends Pass {
  constructor(view) {
    super(); this.needsSwap = false; this.view = view; this.fsq = new FullScreenQuad(); this.target = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.fsq.material = this.material = screen(view, `${VIEW}
      void main() {
        vec3 r = ray(vUv); float far = 0.0; bool held = false;
        for (int i = 0; i < 4; i++) { vec2 o = (vec2(i & 1, i >> 1) - 0.5) * px; float d = texture2D(depthMap, vUv + o).r; held = held || crisp(d, r) || crisp(texture2D(depthMap, vUv + o * 3.0).r, r); far = max(far, path(d, r)); }
        gl_FragColor = vec4(held ? 0.0 : (1.0 + 254.0 * min(1.0, far / limit(line(vUv)))) / 255.0);
      }`);
  }
  get texture() { return this.target.texture; }
  setSize(w, h) { this.target.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); this.view.aspect.value = w / h; this.view.px.value.set(1 / w, 1 / h); }
  render(renderer) { if (!this.view.shift.value) return; renderer.setRenderTarget(this.target); this.fsq.render(renderer); }
}

// ---- The last pass ----
// Straight to the canvas: everything that needs the whole picture happens here, in one full-screen draw. In the blur a sample counts if its own path, or
// that of the pixel in the middle, reaches from one to the other. So a near tree smears over the sky behind it, but the sky stays out of the tree, and
// nothing that must stay crisp leaves a trace beside itself.
class FinalPass extends Pass {
  constructor(view) {
    super(); this.needsSwap = false; this.fsq = new FullScreenQuad();
    this.uniforms = { ...view, map: { value: null }, bloomMap: { value: null }, bloom: { value: C.BLOOM }, rayMap: { value: null }, rayColor: { value: new THREE.Color(0) }, rayTexel: { value: new THREE.Vector2() }, pathMap: { value: null }, tick: { value: 0 }, grain: { value: C.GRAIN } };
    this.fsq.material = this.material = screen(this.uniforms, `${VIEW}
      uniform sampler2D map, bloomMap, rayMap, pathMap; uniform float bloom, tick, grain; uniform vec3 rayColor; uniform vec2 rayTexel;
      bool outline(vec2 uv, vec3 r) { return crisp(texture2D(depthMap, uv + vec2(1.2, 0.0) * px).r, r) || crisp(texture2D(depthMap, uv + vec2(-0.6, 1.04) * px).r, r) || crisp(texture2D(depthMap, uv - vec2(0.6, 1.04) * px).r, r); }
      void main() {
        vec3 c = texture2D(map, vUv).rgb, r = ray(vUv); float d = texture2D(depthMap, vUv).r; bool asDrawn = d == 0.0, sharp = crisp(d, r);
        if (shift > 0.0 && !sharp && (texture2D(pathMap, vUv).r > 0.0 || !outline(vUv, r))) {
          float first = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * tick, vec2(0.06711056, 0.00583715)))); // where the samples begin: another place in every pixel and frame, so eight look like many
          vec2 way = line(vUv); float cap = limit(way), own = min(cap, path(d, r)), most = own;
          for (int i = 0; i < 4; i++) most = max(most, cap * (texture2D(pathMap, vUv + way * cap * ((float(i) + first) * 0.25 - 0.5)).r * 255.0 - 1.0) / 254.0); // is anything faster near enough to smear over this pixel?
          float len = length(way / px) * most; if (len > 0.3) { // in pixels
            float n = min(${C.BLUR_TAPS.toFixed(1)}, ceil(len) + 1.0); vec3 sum = vec3(0.0); // a pixel a step, unless that takes too many
            first = mix(0.5, first, clamp(len / n - 1.0, 0.0, 1.0)); // steps that short leave no gaps to hide, and thin bright lines stay smooth
            for (float i = 0.0; i < n; i++) {
              float s = (i + first) / n - 0.5; vec2 uv = vUv + way * most * s; float p = texture2D(pathMap, uv).r;
              if (abs(s) * 2.0 * most > max(own, cap * (p * 255.0 - 1.0) / 254.0)) { uv = vUv + way * own * s; p = texture2D(pathMap, uv).r; } // neither reaches the other: look again inside the pixel's own path
              sum += p > 0.0 ? texture2D(map, uv).rgb : c;
            }
            c = sum / n;
          }
        }
        if (!asDrawn) c += texture2D(bloomMap, vUv).rgb * bloom;
        if (rayColor.r > 0.0 && !sharp) { // none of it on the robot, obstacles and sparks: they stay dark and clear against the light
          vec2 h = vec2(rayTexel.x, -rayTexel.y); float a = (texture2D(rayMap, vUv + rayTexel).r + texture2D(rayMap, vUv - rayTexel).r + texture2D(rayMap, vUv + h).r + texture2D(rayMap, vUv - h).r) * 0.25, z = away(d);
          c += rayColor * (a * a * a) // cubed: contrast between a ray and the gap beside it
            * (1.0 - exp(-z / ${C.RAY_AIR[0].toFixed(1)})) * mix(${C.RAY_SKY.toFixed(2)}, 1.0, exp(-z / ${C.RAY_AIR[1].toFixed(1)}));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        if (!asDrawn) gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + 1.7 * tick, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
      }`);
  }
  render(renderer, _, scene) { this.uniforms.map.value = scene.texture; renderer.setRenderTarget(null); this.fsq.render(renderer); }
}

// Multisampling on the scene target gives the edges; one resolve of colour and depth, then glow, rays and paths, then the last pass.
export function makePost(renderer, scene, camera) {
  const view = { depthMap: { value: null }, lens: { value: new THREE.Vector2() }, eye: { value: new THREE.Vector3() }, toWorld: { value: new THREE.Matrix3() }, along: { value: new THREE.Vector3() }, px: { value: new THREE.Vector2() }, aspect: { value: 1 }, shift: { value: 0 }, back: { value: new THREE.Vector3() }, pace: { value: new THREE.Vector3() }, crew: { value: 0 } };
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType })), bloom = new BloomPass(), rays = new RayPass(camera), paths = new PathPass(view), final = new FinalPass(view), U = final.uniforms;
  view.depthMap.value = composer.readBuffer.depthTexture = new THREE.DepthTexture(1, 1); // no pass swaps the buffers, so the scene always lands here. Not an option of the target above: the composer clones it, and three never resizes a cloned depth texture
  U.bloomMap.value = bloom.texture; U.rayMap.value = rays.texture; U.pathMap.value = paths.texture; for (const p of [new RenderPass(scene, camera), bloom, rays, paths, final]) composer.addPass(p);
  return { composer, bloom, rays, paths, final,
    // Once per frame, before it is drawn. sun: toward it, color and strength: of its rays.
    light(sun, color, strength) { U.rayColor.value.copy(color).multiplyScalar(strength * (strength > 0.01 ? rays.aim(sun) : rays.share = 0)); U.rayTexel.value.set(0.5 / rays.target.width, 0.5 / rays.target.height); },
    // Once per frame too. speed: how fast the scenery moves past, u/s. time: the simulation's. crew: how far behind the track figures run that must stay crisp as well.
    move(speed, time, crew) {
      const { near, far } = camera, P = camera.projectionMatrix.elements, m = camera.matrixWorld.elements, V = camera.matrixWorldInverse.elements; view.shift.value = speed * C.SHUTTER; view.crew.value = crew; U.tick.value = Math.floor(time * 60) % 64;
      view.lens.value.set(near * far / (far - near), far / (far - near)); view.eye.value.set(m[12], m[13], m[14]); view.toWorld.value.set(m[0] / P[0], m[4] / P[5], -m[8], m[1] / P[0], m[5] / P[5], -m[9], m[2] / P[0], m[6] / P[5], -m[10]); // from a pixel and its depth back to the world
      view.along.value.set(P[0] * V[0], P[5] * V[1], -V[2]); // what one step along the world's x axis does to a point in clip space
    },
    // The far strips scroll slower than the ground, each at a pace of its own. layers: of a biome instance.
    scenery(layers) { const [a, b, c] = layers; view.back.value.set(a.def.z + (a.def.front ?? 6), (a.def.z + b.def.z) / 2, (b.def.z + c.def.z) / 2); view.pace.value.set(a.par, b.par, c.par); },
    free() { for (const t of [composer.renderTarget1, composer.renderTarget2, rays.target, paths.target, ...bloom.levels]) t.dispose(); }, // Medium and Low draw nothing here: at 1440 x 900 on a sharp screen that is 300 MB they get back. three makes the targets again when High draws
    warm() { renderer.initRenderTarget(composer.readBuffer); const s = rays.share; rays.share = 1; rays.render(renderer, null, composer.readBuffer); rays.share = s; const v = view.shift.value; view.shift.value = 1; paths.render(renderer); view.shift.value = v; renderer.setRenderTarget(null); }, // both programs must exist before the sun first comes into the picture and the run begins. They read the scene's depth: a depth texture that is read before its target exists can never be drawn into
  };
}
