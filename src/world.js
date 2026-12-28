// Generic environment engine: lights, sky dome, clouds, light shafts, day/night blending, scrolling.
// Everything biome-specific (ground, parallax, props, ambient particles, presets) comes from a biome instance via setBiome().
import * as THREE from 'three';
import { CONFIG as C } from './config.js';
import { PHASE } from './biomes/schema.js';
import { HC, ATM } from './textures.js';
import { PERIOD, BAND_X, fordGap } from './ground.js';

const COLOR_KEYS = ['top', 'horizon', 'fog', 'sun', 'hemiSky', 'hemiGround', 'cloud'], NUM_KEYS = [...Object.keys(PHASE).filter(k => !COLOR_KEYS.includes(k)), 'aurora', 'cover', 'sunAz']; // aurora and cover (cloud amount) are optional in presets (default 0)
const toState = (p, az) => { const s = {}; for (const k of COLOR_KEYS) s[k] = new THREE.Color(p[k]); for (const k of NUM_KEYS) s[k] = p[k] ?? 0; s.sunAz = p.sunAz ?? az ?? -0.8; return s; }; // also clones a state. az: the world's own sun azimuth, for presets that do not set one
const preset = (def, i) => toState(def.dayNight[i], def.lighting.sunAz);

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const SKY_FRAG = `uniform vec3 top, horizon, sunColor, sunDir, cloudColor, fogTint, fogSun, ground; uniform float stars, aurora, time, uDesat, cover, disc, lower; uniform sampler2D noise; varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir); float h = clamp(d.y, 0.0, 1.0), s = max(dot(d, sunDir), 0.0);
  float low = smoothstep(0.42, 0.18, sunDir.y) * smoothstep(-0.05, 0.05, sunDir.y);      // 1 while the sun is up but close to the horizon
  float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(sunDir.xz + 1e-4));     // 1 toward the sun, 0 with the back to it
  vec3 hz = mix(horizon, mix(mix(top, cloudColor, 0.62), horizon, smoothstep(0.1, 0.8, side)), low); // opposite the sun the horizon is pink: off screen, but it is what the robot's metal mirrors
  vec3 col = mix(horizon, top, 1.0 - exp(-h * 3.2));                                     // optical depth falls off fast above the horizon
  vec3 pale = mix(hz, vec3(dot(hz, vec3(0.35, 0.45, 0.2))) * vec3(1.18, 1.0, 0.82), 0.62); // sunset: orange, then a pale warm band, then clear blue. Mixing orange straight into blue would give purple
  col = mix(col, mix(mix(hz, pale, smoothstep(0.0, 0.1, h)), top, smoothstep(0.045, 0.23, h)), low);
  col += sunColor * (pow(s, 5.0) * 0.16 * (1.0 - 0.5 * low) + pow(s, 48.0) * 0.35 + pow(s, 900.0) * 0.9 * low) * (1.0 - 0.5 * h); // forward scattering around the sun
  vec3 moonDir = normalize(vec3(0.62, 0.42, -0.66)); float m = max(dot(d, moonDir), 0.0);
  if (stars > 0.01) {
    vec3 g = d * 110.0, c = floor(g), o = fract(g) - 0.5; float r = fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453), r2 = fract(r * 917.3);
    col += vec3(0.8 + 0.2 * r2, 0.9, 1.0) * step(0.985, r) * smoothstep(0.26, 0.0, length(o)) * (0.5 + 1.8 * r2) * stars * smoothstep(0.02, 0.3, d.y);
    col += vec3(0.95, 0.95, 1.0) * (smoothstep(0.99935, 0.9995, m) * 1.6 * disc + pow(m, 60.0) * 0.10) * stars;
  }
  if (aurora > 0.0) { // curtains: two drifting sine bands, green fading to violet, only high in the sky
    float band = sin(d.x * 7.0 + time * 0.25 + sin(d.z * 5.0 + time * 0.17) * 1.8) * 0.5 + 0.5;
    float band2 = sin(d.x * 4.0 - time * 0.19 + d.z * 3.0) * 0.5 + 0.5;
    float a = smoothstep(0.03, 0.18, d.y) * smoothstep(0.95, 0.5, d.y) * (pow(band, 4.0) * 0.7 + pow(band2, 6.0) * 0.5);
    col += mix(vec3(0.2, 1.0, 0.55), vec3(0.65, 0.3, 1.0), 0.5 + 0.5 * sin(d.x * 3.0 + time * 0.1)) * a * aurora;
  }
  col += mix(sunColor * 9.0, mix(sunColor * 2.2, vec3(3.2, 2.5, 1.35), smoothstep(0.99968, 0.99992, s)) * 1.6, low) * smoothstep(0.99962, 0.99972, s) * disc; // a low sun is golden with an orange rim, not a white disc
  if (cover > 0.01 && d.y > 0.0) { // cloud deck on a plane overhead; a second lookup toward the sun gives lit rims and shaded bellies
    vec2 uv = d.xz / (d.y + 0.16) * 0.16 + vec2(time * 0.0025, 0.0);
    float n = texture2D(noise, uv).r * 0.62 + texture2D(noise, uv * 2.7 + 0.3).g * 0.38, t = 0.70 - cover * 0.30;
    float a = smoothstep(t, t + 0.17, n), n2 = texture2D(noise, uv + sunDir.xz * 0.03).r * 0.62 + n * 0.38;
    float lit = clamp(1.0 + (n - n2) * 5.0, 0.0, 1.5), glow = pow(s, 10.0) * (1.0 - a * 0.6);
    vec3 cc = cloudColor * (0.62 + 0.38 * lit) + sunColor * glow * 0.45;                  // high sun: white tops, grey bellies
    vec3 cool = mix(top, horizon, 0.22) * 0.72, pink = cloudColor * (0.72 + 0.4 * lit) + sunColor * glow * 1.1;
    cc = mix(cc, mix(cool, pink, smoothstep(0.55, 1.25, lit) * smoothstep(0.1, 0.75, side)), low); // low sun: pink where a cloud faces it, cool shade everywhere else
    col = mix(col, cc, a * 0.9 * smoothstep(0.02, mix(0.22, 0.13, low), d.y));
  }
  col = mix(mix(fogTint, fogSun, pow(s, 6.0) * 0.6), col, smoothstep(-0.02, mix(0.13, 0.07, low), d.y)); // the haze the far scenery dissolves into: the same mix as FOG_GLSL in textures.js
  col = mix(col, ground, lower * smoothstep(0.0, -0.12, d.y));                              // only when baked as an environment: light bounced off the ground
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114))), uDesat);
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // dither: no banding in the gradient
}`;
const skyUniforms = noise => ({ top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, cloudColor: { value: new THREE.Color() }, fogTint: { value: new THREE.Color() }, fogSun: { value: new THREE.Color() }, ground: { value: new THREE.Color() }, stars: { value: 0 }, aurora: { value: 0 }, cover: { value: 0 }, disc: { value: 1 }, lower: { value: 0 }, time: { value: 0 }, noise: { value: noise }, uDesat: HC.desat });
// One azimuth per mood (preset.sunAz, else the world's lighting.sunAz), used by the visible sun, the key light, the haze glow and the baked environment, so they always agree.
const sunVector = (out, elev, az) => out.set(Math.cos(az) * Math.cos(elev), Math.sin(elev), -Math.sin(az) * Math.cos(elev)).normalize();
const SHADOW_AT = new THREE.Vector3(...C.SHADOW_AT), _c = new THREE.Color();

export class World {
  constructor(scene, shared, camera, flatSky = false) {
    this.scene = scene; this.camera = camera; this.T = shared.textures; this.speed = 0; this.biome = null; this.flatSky = flatSky; // flatSky: no ShaderMaterial (WebGPU evaluation) → background = horizon colour
    scene.fog = new THREE.FogExp2(0xd8c9a8, 0.0075);
    this.sun = new THREE.DirectionalLight(0xfff0d0, 2.6); this.sun.castShadow = true; this.sun.shadow.bias = -0.0003; this.sun.shadow.normalBias = 0.07;
    const H = C.SHADOW_HALF; Object.assign(this.sun.shadow.camera, { left: -H, right: H, top: H, bottom: -H, near: 1, far: 160 }).updateProjectionMatrix(); // deep: under a low sun, trees far ahead throw their shadow into view
    this.sunRay = new THREE.Vector3(); this.sunSide = new THREE.Vector3(); this.sunUp = new THREE.Vector3(); this.slipX = 0; this.slipY = 0; this.setShadows('high');
    this.hemi = new THREE.HemisphereLight(0xbfdfff, 0xc9915a, 1.0);
    this.eyeLight = new THREE.PointLight(0x40e8ff, 0, 18, 1.5); this.eyeLight.position.set(1.3, 1.25, 0.7);
    scene.add(this.sun, this.sun.target, this.hemi, this.eyeLight); for (const l of [this.sun, this.hemi, this.eyeLight]) { l.layers.enable(1); l.layers.enable(2); } // three filters lights by the camera's layers, and the river's reflection is drawn on 1 and 2
    // Shadow sentinel. three's shared depth material copies `map` from each caster but only refreshes its uniform when the caster HAS a map,
    // so after a biome switch the first map-less caster re-uploads the previous biome's (already disposed) texture: one leaked GL texture
    // per switch. A permanent, invisible caster with a permanent map, rendered first, keeps that uniform pointing at something alive.
    this.sentinel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), new THREE.MeshStandardMaterial({ map: this.T.metalMap })); this.sentinel.castShadow = true; this.sentinel.position.set(0, -2, 0); this.sentinel.matrixAutoUpdate = false; this.sentinel.updateMatrix();
    scene.add(this.sentinel); scene.children.unshift(scene.children.pop());
    this.skyU = skyUniforms(this.T.noise);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(240, 32, 16), new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false }));
    this.sky.renderOrder = 1; this.sky.layers.enable(1); scene.add(this.sky); // after every other opaque: the depth test rejects covered sky pixels (no overdraw)
    this.shafts = []; const sg = new THREE.PlaneGeometry(7, 46);
    for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: this.T.shaft, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.2, fog: false })); m.position.set(-30 + i * 24, 18, -22 - (i % 2) * 8); m.rotation.z = 0.32; scene.add(m); this.shafts.push(m); }
    this.phase = -1; this.phaseOffset = 0; this.blend = 1; this.time = 0; this.cur = null; this.from = null; this.to = null; this.trailBright = 1;
  }

  // Attach a built biome instance. The previous one is detached (caller disposes it). Lighting blends toward the new presets.
  setBiome(inst, immediate = false, pmrem = null, env = null) {
    if (this.biome) this.biome.root.removeFromParent();
    this.biome = inst; this.scene.add(inst.root); this.placeProps();
    this.scene.fog.density = inst.def.lighting.fogDensity;
    const i = this.phaseIndex(); this.phase = i;
    env ??= this.bakeEnvironment(pmrem, inst.def); if (env) { this.envRT?.dispose(); this.envRT = env; this.scene.environment = env.texture; } const target = preset(inst.def, i);
    if (!this.cur || immediate) { this.cur = target; this.from = toState(target); this.to = toState(target); this.blend = 1; this.applyState(); }
    else { this.from = toState(this.cur); this.to = target; this.blend = 0; }
  }
  // Image-based light baked from this world's own sky (no sun disc: the directional light already supplies it) over its own ground colour.
  // def.envGlow adds coloured panels (neon) so metal and wet surfaces pick them up. Small cube, a few ms, only on a world change.
  // Journey calls it ahead of time, on idle, and hands the result to setBiome so the swap frame only assigns a texture.
  bakeEnvironment(pmrem, def, phase = this.phaseIndex(def)) {
    if (this.flatSky || !pmrem) return null; const s = preset(def, phase);
    if (!this.envScene) { this.envU = skyUniforms(this.T.noise); this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ uniforms: this.envU, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false })));
      const panel = new THREE.BoxGeometry(9, 5, 0.5); this.envPanels = Array.from({ length: 6 }, (_, i) => { const m = new THREE.Mesh(panel, new THREE.MeshBasicMaterial()), a = i * 1.047 + 0.3; m.position.set(Math.cos(a) * 24, 4 + (i % 2) * 5, Math.sin(a) * 24); m.lookAt(0, 0, 0); this.envScene.add(m); return m; }); }
    const u = this.envU; this.fillSky(u, s); u.disc.value = 0; u.lower.value = 1; u.uDesat = HC.zero; u.ground.value.setHex(def.palette.ground).multiply(s.sun).multiplyScalar(0.12 + 0.24 * s.sunI * Math.sin(Math.max(C.SHADOW_MIN_ELEV, s.elev)));
    this.envPanels.forEach((m, i) => { const g = def.envGlow; m.visible = !!g; if (g) m.material.color.setHex(g[i % g.length]).multiplyScalar(1.6); });
    return pmrem.fromScene(this.envScene, 0, 0.1, 100);
  }
  fillSky(u, s) { u.top.value.copy(s.top); u.horizon.value.copy(s.horizon); u.sunColor.value.copy(s.sun); u.stars.value = s.stars; u.aurora.value = s.aurora; u.cover.value = s.cover; u.cloudColor.value.copy(s.cloud); u.fogTint.value.copy(s.fog); u.fogSun.value.copy(s.fog).lerp(s.sun, s.elev < 0 ? 0 : 0.7); sunVector(u.sunDir.value, s.elev, s.sunAz); }
  phaseIndex(def = this.biome.def) { return (((this.cycle ?? 0) + this.phaseOffset + (this.startPhaseOverride ?? def.startPhase)) % 4 + 4) % 4; } // Journey pins the start phase so time of day flows across seams
  jumpToPhase(i) { this.phase = i; this.cur = preset(this.biome.def, i); this.from = toState(this.cur); this.to = toState(this.cur); this.blend = 1; this.applyState(); } // debug: no blend
  get phaseName() { return ['dawn', 'noon', 'dusk', 'night'][this.phase]; }

  setPhase(i) {
    if (i === this.phase) return;
    this.phase = i; this.from = toState(this.cur); this.to = preset(this.biome.def, i); this.blend = 0;
  }

  applyState() {
    const s = this.cur, u = this.skyU;
    this.fillSky(u, s); const night = s.elev < 0;
    ATM.fogColor.value.copy(s.fog); ATM.fogSun.value.copy(u.fogSun.value); ATM.sunDir.value.copy(u.sunDir.value); ATM.density.value = this.scene.fog.density;
    sunVector(this.sunRay, Math.max(C.SHADOW_MIN_ELEV, night ? 0.75 : s.elev), s.sunAz); this.sunSide.set(-Math.sin(s.sunAz), 0, -Math.cos(s.sunAz)); this.sunUp.crossVectors(this.sunRay, this.sunSide); this.placeSun(0);
    this.scene.fog.color.copy(s.fog); if (this.flatSky) { this.sky.visible = false; (this.scene.background ??= new THREE.Color()).copy(s.horizon); } else this.scene.background = null;
    this.sun.color.copy(s.sun); this.sun.intensity = s.sunI; this.hemi.color.copy(s.hemiSky); this.hemi.groundColor.copy(s.hemiGround); this.hemi.intensity = s.hemiI;
    this.scene.environmentIntensity = s.env; this.eyeLight.intensity = s.eyeLight;
    for (const m of this.shafts) { m.material.opacity = 0.22 * s.shafts; m.visible = this.shaftsAllowed !== false && s.shafts > 0.02; } // invisible when off: five large additive quads of pure overdraw otherwise
    this.trailBright = s.trail; (this.dustTint ??= new THREE.Color()).copy(s.hemiSky).multiplyScalar(0.55 * s.env + 0.3 * s.hemiI + 0.12).add(_c.copy(s.sun).multiplyScalar(0.16 * s.sunI)); // unlit spray gets about the light that the ground gets: half from the sun, the rest from the sky
  }

  placeProps() { const B = this.biome; B.still.position.x = B.cover.position.x = BAND_X - ATM.scroll.value; }
  // Tier: size of the shadow map, and the blur in its texels. The caller drops the old map.
  setShadows(tier) { const S = this.sun.shadow; this.sun.castShadow = tier in C.SHADOW_SIZE; S.mapSize.setScalar(C.SHADOW_SIZE[tier] ?? 1024); this.texel = 2 * C.SHADOW_HALF / S.mapSize.x; S.radius = C.SHADOW_BLUR / this.texel; }
  // The shadow map travels with the scenery for up to one texel, then steps back by exactly one. So a shadow keeps its place on the texel grid while it
  // scrolls past, and its edge does not crawl. dx: how far the scenery has moved toward −x.
  placeSun(dx) {
    this.slipX = (this.slipX + dx * this.sunSide.x) % this.texel; this.slipY = (this.slipY + dx * this.sunUp.x) % this.texel;
    const at = this.sun.target.position.copy(SHADOW_AT).addScaledVector(this.sunSide, -this.slipX).addScaledVector(this.sunUp, -this.slipY); this.sun.position.copy(at).addScaledVector(this.sunRay, 100);
  }

  // How wet the ground is at a world position, 0 (dry) to 1 (standing water): the mask the ground shader draws.
  wetAt(x, z) { return this.biome ? this.biome.wetAt(x + ATM.scroll.value, z) : 0; }
  wetNear(x, z) { return (this.wetAt(x, z) + this.wetAt(x + 0.22, z + 0.25) + this.wetAt(x - 0.22, z + 0.25) + this.wetAt(x + 0.22, z - 0.25) + this.wetAt(x - 0.22, z - 0.25)) / 5; } // under a whole foot: beside a wet rut it is partly wet
  inFord(x) { return !!this.biome && fordGap(this.biome.def.ground.surface, x + ATM.scroll.value) < 0; }

  // score drives the day cycle; speed drives scrolling.
  update(dt, speed, score) {
    this.time += dt; this.speed = speed; const B = this.biome; if (!B) return;
    this.cycle = 0; // lighting stays at the world's start phase (Journey blends to the next world's when it swaps)
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / C.DAY_LERP_TIME); const t = this.blend * this.blend * (3 - 2 * this.blend);
      for (const k of COLOR_KEYS) this.cur[k].lerpColors(this.from[k], this.to[k], t); for (const k of NUM_KEYS) this.cur[k] = THREE.MathUtils.lerp(this.from[k], this.to[k], t);
      this.applyState();
    }
    const dx = speed * dt;
    this.placeSun(dx); ATM.scroll.value = (ATM.scroll.value + dx) % PERIOD; ATM.time.value = this.time; // every scale the ground shader samples also repeats after PERIOD: no precision drift on long runs
    if (this.flatSky) for (const m of [B.groundMat, B.laneMat]) for (const t of [m.map, m.normalMap, m.roughnessMap]) t.offset.x = ATM.scroll.value / 10; // WebGPU runs none of the injected shaders: scroll the textures themselves
    for (let i = 0; i < B.layers.length; i++) { const L = B.layers[i], m = L.a; m.position.x -= dx * L.par; if (m.position.x < -20 - L.len) m.position.x += L.len; if (L.def.update) L.def.update(L, dt, this.time); }
    this.placeProps(); for (let i = 0; i < B.live.length; i++) B.live[i].def.update(B.live[i].g, dt, this.time);
    for (const A of B.ambient) {
      const p = A.pos, s = A.spec, ax = s.area.x, ay = s.area.y, az = s.area.z, v = s.vel, sway = s.sway ?? 0, wx = ax[1] - ax[0], wy = ay[1] - ay[0];
      for (let i = 0; i < A.n; i++) {
        p[i * 3] += (v[0] - speed * (s.scroll ?? 0.9)) * dt + Math.sin(this.time * 1.1 + A.seed[i]) * sway * dt; p[i * 3 + 1] += v[1] * dt + Math.sin(this.time * 1.3 + A.seed[i]) * sway * dt; p[i * 3 + 2] += v[2] * dt;
        if (p[i * 3] < ax[0]) p[i * 3] += wx; else if (p[i * 3] > ax[1]) p[i * 3] -= wx;
        if (p[i * 3 + 1] < ay[0]) p[i * 3 + 1] += wy; else if (p[i * 3 + 1] > ay[1]) p[i * 3 + 1] -= wy;
      }
      if (s.blink) A.pts.material.opacity = (s.opacity ?? 0.6) * (0.35 + 0.65 * Math.max(0, Math.sin(this.time * s.blink.rate + s.blink.phase)));
      A.pts.geometry.attributes.position.needsUpdate = true;
    }
    if (this.shafts[0].visible) for (const s of this.shafts) { s.position.x -= dx * 0.5; if (s.position.x < -50) s.position.x += 120; }
    this.sky.position.copy(this.camera.position); this.skyU.time.value = this.time;
  }
}
