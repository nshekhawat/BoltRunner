import { BENCH, cosmetic } from './seed.js'; // must come first: seeds Math.random in benchmark mode
import * as THREE from 'three';
import { Perf } from './perf.js';
import { Bench } from './bench.js';
import { QualityController, TIERS } from './quality.js';
import { CONFIG as C } from './config.js';
import { setGrade, makePost } from './post.js'; // before any material compiles: it installs the grade in three's tone-mapping chunk
import { makeSharedMaterials } from './textures.js';
import { collectGeometries } from './obstacles.js';
import { BIOMES, BIOME_IDS, buildBiome, buildBiomeSync, disposeBiome, disposeBiomeChunked, dressGround, NOISE_LISTS } from './biomes/index.js';
import { prefetch as prefetchNoise, take } from './noise.js';
import { groundKey } from './ground.js';
import { Select, CARDS } from './select.js';
import { Journey } from './journey.js';
import { World } from './world.js';
import { River } from './river.js';
import { AIR, beamMaterial, cone } from './light.js';
import { Particles, Spray } from './fx.js';
import { Game } from './game.js';
import { hud } from './hud.js';
import { AudioEngine } from './audio.js';
import { store, save } from './store.js';
import { contrastTest, readabilityTest } from './debug.js';
import { Settings, MOODS } from './settings.js';
import { dayKey, dailyPlan } from './daily.js';
import { HC } from './textures.js';
import { setPalette } from './obstacles.js';
import { PALETTES } from './palettes.js';
import { PAINTS, TOPPERS, TRAILS, UNLOCKS, unlocked, nextUnlock, labelOf } from './cosmetics.js';
import { STYLES } from './robot.js';
import { STICKERS, earned } from './stickers.js';

const loadBar = document.getElementById('loadbar'), loadText = document.getElementById('loadtext');
const progress = (pct, text) => { loadBar.style.width = pct + '%'; loadText.textContent = text; return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); };

const canvas = document.getElementById('game');
const params = new URLSearchParams(location.search);
// ?webgpu=1: evaluation only (see perf/webgpu-report.md). The WebGPU build shares three.core.js with the classic build, so every class
// the game uses is the same object; only the renderer differs. Things that are WebGL-only here are skipped in that mode: the composer
// (bloom), the ShaderMaterial sky (a flat sky colour instead), the pixel readback for the pickup plate and the GL timer query.
const WEBGPU = !!params.get('webgpu'); let renderer, GPU = null;
if (WEBGPU) { GPU = await import('three/webgpu'); renderer = new GPU.WebGPURenderer({ canvas, antialias: true }); await renderer.init(); console.log('webgpu backend', renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2 fallback'); }
else renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); // antialias covers the Low tier (direct render)
renderer.setPixelRatio(Math.min(devicePixelRatio, C.MAX_PIXEL_RATIO));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
setGrade(renderer, false); renderer.toneMappingExposure = 1.0;
const perf = new Perf(renderer);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(C.FOV_BASE, 1, 0.1, 400);

await progress(10, 'Polishing the robot…');
// The first world's heavy maps are made in the Worker while the robot is built here. Ground maps are half size on Low.
const firstWorld = params.get('biome') in BIOMES ? params.get('biome') : 'desert', groundSize = tier => tier === 'low' ? C.GROUND_SIZE / 2 : C.GROUND_SIZE;
const firstSize = groundSize(TIERS.includes(params.get('q')) ? params.get('q') : TIERS.includes(store.settings?.quality) ? store.settings.quality : guessTier()), firstMaps = prefetchNoise([...(store.noise[firstWorld] ?? []), groundKey(firstWorld, firstSize)]);
const shared = makeSharedMaterials(); shared.groundSize = firstSize;
const world = new World(renderer, scene, shared, camera, WEBGPU), river = WEBGPU ? null : new River(renderer, scene, camera); // the river needs the injected shaders
if (WEBGPU) world.setShadows('medium'); // one size for every tier: its materials hold on to the first shadow map, and a new size destroys that one
const game = new Game(scene, shared); game.crew.enabled = !WEBGPU; // echoes use a ShaderMaterial
await progress(35, 'Painting the world…');
let biome = null, bgOnce = false;
let camDist = 1, quality = 'high', autoQuality = true, basePixelRatio = 1;
// Swap the whole environment. Everything the old biome owned is disposed; renderer.info.memory must return to the same numbers.
function applyBiome(next, prebuilt = null, deferDispose = false, env = null) {
  const old = biome; world.setBiome(next, !prebuilt, pmrem, env); /* only Journey hides the change behind a gateway and lets the light follow */ river?.setBiome(next.def); const oldGeos = game.setBiome(next, prebuilt); biome = next; bgOnce = true; sharpen(next);
  if (!prebuilt) warmUp(); // sync path (startup, select screen, debug): compile + first-draw every program now, not on the first obstacle of the run
  if (old) { const gen = disposeBiomeChunked(old, oldGeos); if (deferDispose) onIdle(gen); else for (const _ of gen); }
  renderer.toneMappingExposure = next.def.lighting.exposure; // per-biome exposure; bloom threshold set below (High-Contrast overrides it)
  hud.biome(next.def); audio.setBiome(next.def.audio); post.scenery(next.layers); if (!HC.desat.value) bloom.threshold = next.def.lighting.bloomThreshold; emissiveBoost(quality !== 'high'); setDetail(); return next;
}
const switchBiome = id => { const inst = applyBiome(buildBiomeSync(BIOMES[id], shared)); rememberNoise(id); return inst; }; // synchronous (startup, debug)
// Chunked build on idle time: one generator step per idle callback so the frame never stalls. Resolves with the built instance.
const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 120 }) : setTimeout(fn, 0));
const onIdle = gen => idle(function step() { if (!gen.next().done) idle(step); });
// The noise fields the build needs (listed in store.js; a build that reads others corrects the saved list) and the ground maps are computed in a Worker first, so every
// idle step is a few ms.
async function prepareBiome(id, onProgress) {
  const size = shared.groundSize; await prefetchNoise([...(NOISE_LISTS[id] ?? store.noise[id] ?? []), groundKey(id, size)]);
  return new Promise(res => { const gen = buildBiome(BIOMES[id], shared, size); let n = 0; const step = () => { const r = gen.next(); onProgress?.(Math.min(1, ++n / 12)); if (r.done) { rememberNoise(id); res(r.value); } else idle(step); }; idle(step); });
}
function rememberNoise(id) { const l = NOISE_LISTS[id]; for (const k of store.noise[id] ?? []) take(k); if (l && JSON.stringify(store.noise[id]) !== JSON.stringify(l)) { store.noise[id] = l; save(); } }
const fx = new Particles(scene, shared.textures.dot);
const spray = new Spray(scene, shared.textures.spray), sole = new THREE.Vector3();
const journey = new Journey(scene, shared), chestBeam = new THREE.Group(); chestBeam.add(cone(beamMaterial(), [0, 0, 0], [0, -0.55, 8], 1.45, 0.05, 0xa8ecff, C.LAMP)); chestBeam.visible = false; game.robot.carry(chestBeam);
const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.25, 24, 16), new THREE.MeshStandardMaterial({ color: 0x8fd0ff, emissive: 0x3080ff, emissiveIntensity: 0.6, transparent: true, opacity: 0.28, roughness: 0.2, depthWrite: false })); bubble.visible = false; scene.add(bubble);
// Programs compile on first draw (and the GPU process links them asynchronously, so even renderer.compile() leaves a stall for the first
// real frame). Draw everything hidden once into a 4×4 target: every pooled obstacle, pickup, orb, bubble, ghost and the gateway.
const warmTarget = new THREE.WebGLRenderTarget(4, 4), warmList = [];
const inAir = B => [B.beams, B.shafts].filter(Boolean); // written in GLSL, like the river and the echoes: ?webgpu=1 goes without
function warmUp() {
  warmList.length = 0; for (const list of Object.values(game.obstacles.pools)) for (const g of list) warmList.push(g); warmList.push(...game.obstacles.pickups, game.obstacles.power, bubble, game.ghost.group, journey.gate, game.sparks.mesh, game.obstacles.decals, world.sentinel); if (!WEBGPU) warmList.push(game.crew.root, game.crew.marks, ...game.crew.meshes, chestBeam, ...inAir(biome), river.mesh);
  const vis = warmList.map(g => g.visible); for (const g of warmList) { g.visible = true; g.traverse(o => { o.userData.fc = o.frustumCulled; o.frustumCulled = false; if (o.isInstancedMesh && !o.count) { o.count = 1; o.userData.none = true; } }); } // an empty instanced mesh would compile but never draw
  const t0 = performance.now(); drawHidden(camera); river?.draw(world.sky, true); world.warm(); if (usesComposer()) post.warm();
  warmList.forEach((g, i) => { g.visible = vis[i]; g.traverse(o => { o.frustumCulled = o.userData.fc ?? true; if (o.userData.none) { o.count = 0; o.userData.none = false; } }); });
  if (journey.state === 'gate' && journey.pending?.inst) { const { inst, pools } = journey.pending, B = offStage(inst, pools), all = B.parts.flat(); for (const g of all) g.traverse(o => { if (o.material) o.material.needsUpdate = true; }); B.draw(all); B.end(); } // the settings changed in a pause with the gateway in sight: the world behind it stays, but its programs changed too
  perf.note(`warm-up ${(performance.now() - t0).toFixed(1)} ms, ${renderer.info.programs?.length ?? '-'} programs`);
}
// The browser can take the GPU away and give it back: the driver restarted, or the laptop woke up. three makes everything again that it can draw. Lost for
// good are the baked sky, and with it all light from the surroundings, and a reading of the pickup's background that was under way.
canvas.addEventListener('webglcontextrestored', () => {
  perf.attach(); game.obstacles._fence = game.obstacles._pbo = null; game.needBg = true;
  world.envRT = world.nextSky = null; world.setSky(world.bakeEnvironment(pmrem, biome.def, world.phase)); journey.forget(journeyHooks); relight(); warmUp(); // the old bakes went with the old context: nothing to free
});
function drawHidden(eye) { // screen programs differ from render-target ones
  if (usesComposer()) { renderer.setRenderTarget(warmTarget); renderer.render(scene, eye); renderer.setRenderTarget(null); }
  else { renderer.setScissorTest(true); renderer.setScissor(0, 0, 4, 4); renderer.render(scene, eye); renderer.setScissorTest(false); }
  renderer.shadowMap.needsUpdate = true; // it holds the shadows of what was hidden now, and the river's reflection would use them
}
const audio = new AudioEngine();
await progress(70, 'Bouncing light around…');
const pmrem = new (WEBGPU ? GPU.PMREMGenerator : THREE.PMREMGenerator)(renderer);
// each world bakes its own sky into it (World.bakeEnvironment)
await progress(85, 'Checking your graphics…');
// Quality tier: URL override > saved choice > GPU heuristic refined by a 1-second FPS probe.
function guessTier() {
  if (WEBGPU) return 'medium';
  const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  if (/swiftshader|llvmpipe|software/i.test(gpu)) return 'low';
  if (/intel|mali|adreno|powervr/i.test(gpu) && devicePixelRatio > 1.5) return 'medium';
  return 'high';
}
async function probeFps(tier) {
  setQuality(tier, false); let frames = 0, spent = 0, gaps = 0, was = performance.now();
  while (spent < 1000) {
    await new Promise(r => requestAnimationFrame(r)); if (!window.bolt) draw(C.SPEED_CAP.normal); // once the game runs, its own loop draws
    const now = performance.now(), took = now - was; was = now; if (took > 500 && gaps++ < 3) continue; /* the tab was hidden: that says nothing about the graphics */ spent += took; frames++;
  }
  return frames * 1000 / spent;
}

// ---- Post-processing ---------------------------------------------------------
const post = makePost(renderer, scene, camera), { composer, bloom } = post; // vignette: a CSS radial gradient over the canvas (#vignette), composited by the browser — no full-screen pass
let plain = false, reduceMotion = false, flow = 0; // High-Contrast Mode; Reduce Motion; u/s the scenery moves past right now: 0 in a pause, in hit-stop and in photo mode
const lightAir = () => { world.air = WEBGPU || plain ? 0 : C.SHAFTS[quality] ?? 0; if (world.cur) world.applyState(); }; // light in the air: not on Low, not in High-Contrast Mode
const usesComposer = () => quality === 'high' && !WEBGPU; // only High pays for the render-target chain; Medium and Low draw straight to the canvas with browser MSAA
function draw(speed = flow) {
  world.sky.position.copy(camera.position); chestBeam.visible = AIR.lamps.value > 0.01; river?.draw(world.sky); // with the shadows of the frame before
  if (!usesComposer()) { renderer.render(scene, camera); return; }
  camera.updateMatrixWorld(); post.light(world.skyU.sunDir.value, AIR.sun.value, world.air ? C.RAYS * world.cur.shafts : 0);
  post.move(plain || reduceMotion ? 0 : speed, world.time, game.crew.reach || (game.ghost.group.visible ? C.KEEP_SHARP.ghost : 0)); composer.render();
} // the one way a frame reaches the canvas: the loop, the FPS probe, photo mode and the tests
await firstMaps; switchBiome(firstWorld);
// Emissives read without bloom: when the bloom pass is off, every emissive material glows a little harder so neon still pops.
// Scenery only: the pickup's brightness is part of its measured contrast guarantee, so obstacle-kind materials are left alone.
function emissiveBoost(on) { scene.traverse(o => { const m = o.material; if (!m || !m.emissive || !(m.emissiveIntensity > 0.5) || m.userData.hc === 'obstacle') return; if (m.userData.ei === undefined) m.userData.ei = m.emissiveIntensity; m.emissiveIntensity = m.userData.ei * (on ? 1.35 : 1); }); }
// Per-tier scenery detail: the farthest parallax strip, ground cover and the wet-street mirror are the first things Low gives up.
function setDetail(B = world.biome) {
  if (!B) return; const low = quality === 'low';
  for (let i = 0; i < B.layers.length; i++) { const a = B.layers[i].a; a.visible = !low || i < 2; const m = a.getObjectByName('mirror'); if (m) { m.visible = !low; } }
  B.cover.visible = !low; if (B.shade) B.shade.visible = !low; game.obstacles.decalsOn = !low;
  if (B.groundMat.userData.ground?.mirror) B.groundMat.transparent = !low;
}
// Everything that decides which programs a tier draws with: where its picture goes, its shadows, and what Low leaves out.
function wear(q) { quality = q; renderer.shadowMap.enabled = q !== 'low'; world.sun.castShadow = q in C.SHADOW_SIZE; setDetail(); }
// Auto steps down in the middle of a run. Forty programs in one frame would stop the game for a quarter of a second, so they are linked beforehand:
// a few at a time on idle time, while the game goes on with the tier it has.
async function linkTier(q) {
  const B = biome, P = renderer.info.programs, off = () => !qc.step || biome !== B;
  const spread = async (list, job) => { while (list.length) { await idleSlot(); if (off()) return; const end = performance.now() + 3; do job(list.pop()); while (list.length && performance.now() < end); } };
  await spread([...scene.children.filter(o => o !== B.root), ...B.root.children], part => { const was = quality; wear(q); try { compileFor(part); } finally { wear(was); } });
  while (!off() && !P.every(p => p.isReady())) await idleSlot(); // not compileAsync's promise: the next frame puts the materials back to this tier's programs, and it would look at those
  await spread([...P], p => { p.getUniforms(); p.getAttributes(); });
}
function applyTier(q) {
  if (q !== quality) journey.forget(journeyHooks); wear(q); hud.quality(q, autoQuality);
  bloom.enabled = game.obstacles.asDrawnMat.visible = q === 'high'; emissiveBoost(q !== 'high');
  river?.setTier(q); if (q !== 'high') post.free(); if (!WEBGPU) { world.setShadows(q); if (world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; } }
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  fx.budget = spray.budget = q === 'low' ? 0.4 : 1; lightAir();
  basePixelRatio = ratioFor(q); applyScale(qc.scale);
  if (biome) warmUp(); // programs differ per tier (shadows, screen vs render target): re-warm so the first frames of a run compile nothing
  shared.groundSize = groundSize(q); if (biome) sharpen(biome);
}
// A world whose ground maps were made for Low gets the full ones as soon as the Worker has them. The other way round it keeps what it has.
function sharpen(B) { const key = groundKey(B.def.id, shared.groundSize); if (B.groundSize < shared.groundSize) prefetchNoise([key]).then(() => { const maps = take(key); if (maps && biome === B && B.M) dressGround(B, shared, maps); }); }
const ratioFor = q => Math.min(devicePixelRatio, q === 'low' ? 1 : matchMedia('(pointer: coarse)').matches ? C.MOBILE_PIXEL_RATIO : C.MAX_PIXEL_RATIO);
function applyScale(s) { renderer.setPixelRatio(basePixelRatio * s); composer.setPixelRatio(renderer.getPixelRatio()); perf.counters.scale = s; resize(); } // the composer keeps its own copy of the ratio: without this, dynamic resolution never reached High
const qc = new QualityController({ perf, applyTier, applyScale, linkTier: WEBGPU ? null : linkTier, log: s => { perf.note(s); console.log('quality', s); } });
export function setQuality(q, manual = !autoQuality) { qc.setTier(q, { manual }); }

// ---- Camera -------------------------------------------------------------------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camTarget = new THREE.Vector3(...C.CAMERA_POS), lookTarget = new THREE.Vector3(...C.CAMERA_LOOK);
camPos.copy(camTarget); camLook.copy(lookTarget); let trauma = 0, hitstop = 0, anticip = 0, nextTier = 0, boost = 0; // trauma model: amplitude = trauma², decays TRAUMA_DECAY/s
let fovBase = C.FOV_BASE;
export function applyFov(base = fovBase) {
  fovBase = base;
  const a = camera.aspect; // keep the horizontal field of view constant on narrow (portrait) screens
  camera.fov = a >= C.MIN_ASPECT_FOV ? base : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(base / 2)) * C.MIN_ASPECT_FOV / a));
  camera.updateProjectionMatrix();
}
let orbitT = 0;
function updateCamera(dt) {
  const py = game.renderY, norm = Math.min(1, Math.max(0, (game.speed - C.SPEED_START) / (C.SPEED_CAP.normal - C.SPEED_START)));
  const narrow = Math.max(0, 1 - camera.aspect); // portrait: pull the framing toward the robot so it is not cut off at the left edge
  if (photo) { camTarget.set(Math.cos(photoA) * 7 * camDist, photoH, Math.sin(photoA) * 7 * camDist); lookTarget.set(0, 1.0 + py * 0.5, 0); }
  else if (game.state === 'SELECT') { orbitT += dt * 0.22; camTarget.set(Math.cos(orbitT) * 6.5, 2.0 + narrow, Math.sin(orbitT) * 6.5); lookTarget.set(0, 0.2 - narrow * 0.6, 0); } // select screen: slow orbit around the idle robot
  else { camTarget.set((C.CAMERA_POS[0] + narrow * 3) * camDist, (C.CAMERA_POS[1] + py * 0.25) * camDist, (C.CAMERA_POS[2] + narrow * 2) * camDist); lookTarget.set(C.CAMERA_LOOK[0] - narrow * 4, C.CAMERA_LOOK[1] + py * 0.35, C.CAMERA_LOOK[2]); }
  const k = 1 - Math.exp(-C.CAMERA_SPRING * dt);
  camPos.lerp(camTarget, k); camLook.lerp(lookTarget, k);
  trauma = Math.max(0, trauma - C.TRAUMA_DECAY * dt);
  const sh = reduceMotion ? 0 : trauma * trauma * C.SHAKE_MAX;
  camera.position.set(camPos.x + (cosmetic() - 0.5) * sh, camPos.y + (cosmetic() - 0.5) * sh, camPos.z);
  camera.lookAt(camLook);
  anticip = Math.max(0, anticip - dt); const pull = anticip <= 0 ? 0 : C.FOV_PULLBACK * Math.sin(Math.min(1, anticip / C.ANTICIPATION_LEAD) * Math.PI); // narrows then releases as the tier is crossed
  boost += ((game.rocket ? 1 : 0) - boost) * (1 - Math.exp(-5 * dt));
  applyFov(reduceMotion ? C.FOV_BASE : C.FOV_BASE + C.FOV_PUSH * norm - pull + C.FOV_ROCKET * boost);
}

// ---- Effects hooks ----------------------------------------------------------------
const CONFETTI = [0xff5c8a, 0x40e8ff, 0xffe27a, 0x7dff7a, 0xc07dff], SYNC_COLORS = [0x40e8ff, 0xff7ad0, 0xffd23f], SPARK_COLORS = [0xffd040, 0xffffff], ROCKET_COLORS = [0xff9a3a, 0xffe27a, 0xffffff];
// A foot meets the ground: it throws up whatever lies there, and some of that sticks to the robot.
function tread(x, z, force, more, wet = world.wetNear(x, z)) {
  const G = biome.def.particles.ground, R = game.robot, ford = world.inFord(x), S = spray.hit(G, ford ? 1 : wet, x, 0.05, z, force, more, -1);
  if (ford) R.soil(-C.DIRT_RINSE * more); else R.soil((S[0] * C.DIRT_DRY + S[1] * C.DIRT_WET) * more, G.soil);
}
function rolling(dt) { // boulder, trolley, tumbleweed and snowball fling it out behind them, on the far side: it must not hide where they touch the ground
  if (game.state !== 'PLAYING') return; const A = game.obstacles.active; for (let i = 0; i < A.length; i++) { const o = A[i], u = o.userData; if (!u.def.speedMult || !o.visible || u.hit) continue; u.flung = (u.flung ?? 0) + dt * C.SPRAY_ROLL; for (; u.flung >= 1; u.flung--) spray.hit(biome.def.particles.ground, world.wetAt(o.position.x, 0), o.position.x + 0.7, 0.05, -0.3, 0.9, 1, 1); }
}
game.on('hit', o => { const P = biome.def.particles.impact; trauma = Math.min(1, trauma + C.TRAUMA_HIT); hitstop = C.HITSTOP_MS / 1000; fx.emit(0.2, 1.1, 0.3, P.n, P.colors, P.speed, P.gravity, P.life); audio.shieldLost(); audio.impact(biome.def.obstacles[o.userData.def.arch].impact); })
    .on('milestone', () => { fx.emit(0, 1.5, 0.2, 60, CONFETTI, 7, -12, 1.4); audio.milestone(); })
    .on('pickup', () => { fx.emit(0, 1.4, 0.3, 30, [0xffffff, 0x40e8ff], 5, -6, 0.9); audio.pickup(); })
    .on('land', () => { trauma = Math.min(1, trauma + C.TRAUMA_LAND); const [force, more] = C.SPRAY_LAND, wet = Math.max(world.wetNear(-0.1, -0.2), world.wetNear(-0.1, 0.2)); tread(-0.1, -0.2, force, more, wet); tread(-0.1, 0.2, force, more, wet); audio.land(biome.def.audio.footstepTimbre); })
    .on('nearMiss', () => { audio.whoosh(); hud.message('close!', 0.5, false, true); })
    .on('speedTier', () => { anticip = C.ANTICIPATION_LEAD; audio.sweep(C.ANTICIPATION_LEAD); })
    .on('erupt', () => { const v = game.obstacles.active.find(o => o.userData.def.telegraph && o.userData.phase === 2); if (v) fx.emit(v.position.x, 0.5, 0, 30, [0xffffff, 0xe0f0ff], 4, 3, 1.2, 0.3); audio.erupt(); })
    .on('tutorial', () => audio.pickup())
    .on('jump', () => audio.jump()).on('step', s => { audio.step(s, biome.def.audio.footstepTimbre); if (game.player.grounded && game.state !== 'MENU') { game.robot.planted(sole); tread(Math.min(sole.x, 0.1), sole.z, 1, 1); } }).on('hiss', () => audio.hiss())
    .on('countdown', i => audio.countdown(i)).on('click', () => audio.uiClick()).on('newbest', () => audio.newBest())
    .on('state', s => { if (s === 'PLAYING') audio.startMusic(); else if (s === 'CRASHED' || s === 'MENU') audio.stopMusic(); console.log('state', s); })
    .on('crashed', s => console.log('crashed', JSON.stringify(s)));

// Browsers block audio until a gesture: keep the loading card up as a "tap to start" screen until then.
const loading = document.getElementById('loading');
function firstGesture(e) {
  e.stopImmediatePropagation(); audio.unlock(); game.ready = true; loading.classList.add('done'); game.setState('MENU'); hud.muted(audio.muted);
  removeEventListener('keydown', firstGesture, true); removeEventListener('pointerdown', firstGesture, true);
}

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); river?.resize(); camera.aspect = w / h; applyFov(); }
addEventListener('resize', () => { const r = ratioFor(quality); if (r === basePixelRatio) resize(); else { basePixelRatio = r; applyScale(qc.scale); } }); resize(); // the window may have moved to a sharper screen
// ---- Journey ---------------------------------------------------------------------------------------------------
// Shader programs differ between on-screen and render-target output (tone mapping lives in the shader), so compile under the target the tier renders to.
const parallelCompile = WEBGPU || !!renderer.getContext().getExtension('KHR_parallel_shader_compile');
function compileFor(obj) { renderer.setRenderTarget(usesComposer() ? composer.readBuffer : null); try { if (parallelCompile) return renderer.compileAsync(obj, camera, scene); renderer.compile(obj, camera, scene); } finally { renderer.setRenderTarget(null); } } // the promise waits for the driver
const idleSlot = () => new Promise(r => idle(r)), WARM = 9, warmEye = camera.clone(); warmEye.layers.set(WARM); // the camera layer of a world that is not on stage yet
journey.gate.position.x = 900; // parked far away; warmUp() draws it hidden with everything else
// A world that waits behind the gateway, in parts that can be drawn once each where nobody sees them.
function offStage(inst, pools) {
  setDetail(inst); const pooled = [...Object.values(pools.pools), pools.shells], root = new THREE.Group(); root.add(inst.root, ...pooled.flat()); // what this tier hides stays hidden, and Low's opaque road is another program
  for (const g of [...pooled.flat(), ...(WEBGPU ? [] : inAir(inst))]) g.visible = true; scene.traverse(o => { if (o.isLight) o.layers.enable(WARM); });
  return { parts: [...inst.root.children.map(c => [c]), ...pooled], end() { root.clear(); for (const g of Object.values(pools.pools).flat()) g.visible = false; }, // the pickups' shells stay visible: their pickup hides them
    draw(part) {
      for (const g of part) g.traverse(o => { o.userData.fc = o.frustumCulled; o.frustumCulled = false; o.layers.enable(WARM); });
      scene.add(root); drawHidden(warmEye); scene.remove(root); for (const g of part) g.traverse(o => { o.frustumCulled = o.userData.fc; o.layers.disable(WARM); });
    } };
}
// Everything the swap needs, built on idle time: biome instance, obstacle pools, and compiled shaders. The swap itself is then a few scene ops.
async function preparePending(id) {
  const inst = await prepareBiome(id);
  const pools = await new Promise(res => { const gen = game.obstacles.buildPools(inst); const step = () => { const r = gen.next(); r.done ? res(r.value) : idle(step); }; step(); });
  // Part by part, one per idle slot: link its programs without blocking, then draw it once out of sight, which uploads it. All together that took two frames.
  const B = offStage(inst, pools), links = [];
  for (const part of B.parts) { await idleSlot(); for (const g of part) links.push(compileFor(g)); }
  await Promise.all(links); for (const part of B.parts) { await idleSlot(); B.draw(part); }
  B.end(); await idleSlot(); const env = world.bakeEnvironment(pmrem, inst.def);
  return { inst, pools, env };
}
const relight = () => { const p = journey.pending; if (p?.env) { p.env.dispose(); p.env = world.bakeEnvironment(pmrem, p.inst.def); } }; // a new sky for the world that waits behind the gateway
const journeyHooks = {
  prepare: preparePending,
  swap: p => { applyBiome(p.inst, p.pools, true, p.env); hud.message(p.inst.def.displayName, 1.6, false, true); },
  discard: p => { // little by little: it can happen in the middle of a run
    p.env?.dispose(); if (!p.inst) return; const parts = []; if (p.pools) for (const g of [...Object.values(p.pools.pools).flat(), ...p.pools.shells]) collectGeometries(g, parts);
    for (const m of p.inst.hcClones?.values() ?? []) m.dispose(); onIdle(disposeBiomeChunked(p.inst, parts));
  },
  hold: (v, exitX) => game.obstacles.hold(v, exitX), last: () => game.obstacles.spawner.last, accent: id => BIOMES[id].palette.accent,
};
game.on('state', s => { if (s === 'PLAYING' && game.prevState === 'COUNTDOWN') { if (game.journey) journey.begin(biome.def.id); else journey.end(journeyHooks); } else if (s === 'CRASHED' || s === 'MENU' || s === 'SELECT') journey.end(journeyHooks); });

// ---- Select screen ---------------------------------------------------------------------------------------------
let wanted = null; const builds = {};
// Puts a world on stage as soon as it is built, unless another one is asked for in the meantime. One that is being built already is waited for: a second build
// would find its ground maps taken and make them again, on the main thread.
function bring(id) {
  wanted = id; if (biome?.def.id === id) { select.progress(1); return; }
  if (!builds[id]) select.progress(0);
  return builds[id] ??= prepareBiome(id, p => { if (wanted === id) select.progress(p); }).then(inst => { if (wanted === id) { applyBiome(inst); select.progress(1); } else disposeBiome(inst); }).finally(() => { delete builds[id]; });
}
// Which world a card runs in. Echo Run and Surprise keep the one on screen once picked.
const worldFor = (id, browsing) => id in BIOMES ? id : id === 'journey' ? BIOME_IDS[0] : id === 'daily' ? dailyPlan(dayKey(), BIOME_IDS).biome : id === 'surprise' && browsing ? BIOME_IDS[(Math.random() * BIOME_IDS.length) | 0] : biome.def.id;
// Mood = time of day. The player's choice, except that a Daily Run brings its own and Echo Run moves on with every lap.
function applyMood() {
  const want = game.kind === 'daily' ? game.plan.mood : settings.s.mood; world.startPhaseOverride = want === 'auto' ? undefined : want; const i = world.phaseIndex(); if (i === world.phase) return;
  world.setPhase(i); game.needBg = true;
}
game.on('state', s => { if (s === 'COUNTDOWN' || s === 'MENU') { applyMood(); game.robot.clean(); } if (s === 'PLAYING') game.needBg = true; /* the camera is behind the robot again */ }).on('lap', n => { world.setPhase((world.phaseIndex() + n) % 4); fx.emit(0, 1.6, 0, 50, CONFETTI, 6, -10, 1.3); audio.milestone(); })
    .on('note', o => audio.echoNote(o.slot, o.voice)).on('sync', n => { audio.sync(n); fx.emit(0, 0.6, 0.4, 14 + n * 8, SYNC_COLORS, 5, -4, 0.7); })
    .on('spark', n => { audio.spark(n); fx.emit(0.2, game.sparks.gotY, 0.2, 5, SPARK_COLORS, 3, -4, 0.4); }).on('mission', () => audio.newBest());
const select = new Select({
  onHighlight(card) { // build the highlighted biome behind the card's progress bar
    const id = worldFor(card.id, true); game.kind = card.id === 'daily' ? 'daily' : 'world'; if (card.id === 'daily') game.plan = dailyPlan(dayKey(), BIOME_IDS); applyMood(); bring(id);
  },
  onPick(card) { // the run starts as soon as its world is on stage
    game.runKey = card.id; game.kind = card.id === 'echo' || card.id === 'daily' ? card.id : 'world'; if (game.kind === 'daily') game.plan = dailyPlan(dayKey(), BIOME_IDS);
    store.biome = card.id; save(); return bring(worldFor(card.id, false));
  },
  onStart(card) { applyMood(); game.journey = card.id === 'journey'; game.startRun(); audio.uiClick(); },
  onBack() { game.setState('MENU'); audio.uiClick(); },
});
game.select = select; select.i = Math.max(0, CARDS_INDEX(store.biome));
function CARDS_INDEX(id) { return CARDS.findIndex(c => c.id === id); }
game.on('state', s => { select.show(s === 'SELECT', store); hud.show(s !== 'SELECT'); if (s === 'SELECT') orbitT = Math.PI * 0.35; });

// ---- Settings ------------------------------------------------------------------------------------------------------
let settingsFrom = null; const moodBtn = document.getElementById('moodbtn');
moodBtn.onclick = e => { e.stopPropagation(); const i = MOODS.findIndex(m => m[0] === settings.s.mood); settings.set('mood', MOODS[(i + 1) % MOODS.length][0]); select.idle = 0; audio.uiClick(); };
let probes = 0;
async function autoTier() { const mine = ++probes; let tier = guessTier(); if (tier !== 'low') { const fps = await probeFps(tier); if (mine !== probes) return; /* picked by hand in the meantime */ if (fps < 30) tier = 'low'; else if (fps < 50 && tier === 'high') tier = 'medium'; } autoQuality = true; setQuality(tier, false); }
const ladder = () => store.lifetime.distance + store.lifetime.bonus; // metres toward unlocks: distance run plus finished goals
const settings = new Settings({
  apply(key, v, initial, S) {
    switch (key) {
      case 'difficulty': game.setMode(v); break;
      case 'startSpeed': game.startSpeed = v; break;
      case 'quality': if (initial) break; if (v === 'auto') autoTier(); else { probes++; autoQuality = false; setQuality(v, true); } break;
      case 'dynamicRes': qc.setDynamic(v); break;
      case 'reduceMotion': reduceMotion = v; break;
      case 'highContrast': HC.desat.value = v ? 0.6 : 0; HC.sat.value = v ? 0.6 : 0; game.obstacles.setOutline(v); document.body.classList.toggle('hc', v); plain = v; lightAir(); post.final.uniforms.grain.value = v ? 0 : C.GRAIN; setGrade(renderer, v); if (!initial) { journey.forget(journeyHooks); warmUp(); } /* the other tone curve means other programs */ bloom.threshold = v ? 3 : biome.def.lighting.bloomThreshold; break; // bloom off for scenery: only the sun, its glint on water and the street lamps' bulbs exceed 3
      case 'palette': setPalette(v); document.documentElement.style.setProperty('--heart', PALETTES[v].heart); document.documentElement.style.setProperty('--accent', PALETTES[v].accent); break;
      case 'showFps': perf.panel.hidden = !v; break;
      case 'cameraDistance': camDist = v; break;
      case 'mute': audio.setMuted(v); hud.muted(v); break;
      case 'music': case 'sfx': audio.setVolumes(S.s.music, S.s.sfx); break;
      case 'jumpKey': game.setKeys(v); break;
      case 'character': game.robot.setStyle(v); game.ghost.setStyle(v); game.crew.setStyle(v); break;
      case 'mood': moodBtn.textContent = '🌗 ' + (v === 'auto' ? 'Mood' : MOODS.find(m => m[0] === v)[1]); if (!initial) { applyMood(); relight(); } break;
      case 'holdSensitivity': C.JUMP_MIN_HEIGHT = { short: 0.6, normal: 1.0, long: 1.6 }[v] ?? 1.0; break;
      case 'sessionMinutes': game.sessionLimit = v * 60; break;
      case 'ghost': game.ghostOn = v; break;
      case 'paint': game.robot.setPaint(unlocked('paint', v, ladder()) ? v : 'silver'); break;
      case 'topper': game.robot.setTopper(unlocked('topper', v, ladder()) ? v : 'ball'); break;
      case 'trail': game.robot.setTrail(unlocked('trail', v, ladder()) ? v : 'biome'); break;
    }
  },
  close() { settings.show(false); audio.uiClick(); },
  reset() { if (confirm('Reset ALL progress? Records, unlocks and settings will be cleared.')) { try { localStorage.removeItem(C.STORAGE_KEY); } catch { /* blocked storage */ } location.reload(); } },
});
game.settings = settings;
const openSettings = () => { settingsFrom = game.state; if (game.state === 'PLAYING' || game.state === 'COUNTDOWN') game.pause(); settings.show(true); audio.uiClick(); };
document.getElementById('settingsbtn').onclick = openSettings; document.getElementById('pausesettings').onclick = openSettings;
game.on('modeChanged', m => settings.set('difficulty', m));
game.on('closeSettings', () => settings.hooks.close());
game.on('break', () => { document.getElementById('break').hidden = false; audio.milestone(); });
document.getElementById('breakbtn').onclick = () => { document.getElementById('break').hidden = true; game.onBreak = false; game.resume(); audio.uiClick(); };
game.on('mute', () => settings.set('mute', !settings.s.mute)); // M key / speaker icon route through settings so it persists there
game.on('perf', () => perf.toggle()).on('perfinfo', () => perf.toggleInfo());
if (params.get('latency')) { perf.enableLatency(); addEventListener('keydown', e => { if (!e.repeat) perf.press(e.timeStamp); }, true); addEventListener('pointerdown', e => perf.press(e.timeStamp), true); }
{
  const urlQ = params.get('q');
  if (urlQ && TIERS.includes(urlQ)) { autoQuality = false; setQuality(urlQ, true); }
  else if (settings.s.quality !== 'auto') { autoQuality = false; setQuality(settings.s.quality, true); }
  else await autoTier();
}
// ---- My robot (cosmetics) + sticker book + photo mode ----------------------------------------------------------------
const robotCard = document.getElementById('robotcard'), robotBody = robotCard.querySelector('.body'), robotBar = document.getElementById('robotbar');
function renderRobotCard() {
  const D = ladder(), row = (kind, items, cur) => `<div class="row"><div class="lbl">${{ character: 'Character', paint: 'Paint', topper: 'Antenna topper', trail: 'Trail' }[kind]}</div><div class="ctl">${Object.entries(items).map(([id, it]) => { const ok = unlocked(kind, id, D), u = UNLOCKS.find(x => x.kind === kind && x.id === id); return `<button class="pill ${id === cur ? 'on' : ''} ${ok ? '' : 'lock'}" data-kind="${kind}" data-id="${id}" ${ok ? '' : 'disabled'}>${ok ? '' : '🔒 '}${typeof it === 'string' ? it : it.label}${ok ? '' : ` · ${u.at.toLocaleString()} m`}</button>`; }).join('')}</div></div>`;
  robotBody.innerHTML = row('character', STYLES, settings.s.character) + row('paint', PAINTS, settings.s.paint) + row('topper', TOPPERS, settings.s.topper) + row('trail', TRAILS, settings.s.trail);
  const nx = nextUnlock(D); robotBar.querySelector('.txt').textContent = nx ? `Next unlock: ${labelOf(nx)} at ${nx.at.toLocaleString()} m (${D.toLocaleString()} m so far)` : 'Every cosmetic unlocked!'; robotBar.querySelector('.bar div').style.width = nx ? (100 * D / nx.at) + '%' : '100%';
}
robotBody.addEventListener('click', e => { const b = e.target.closest('button[data-kind]'); if (!b || b.disabled) return; settings.set(b.dataset.kind, b.dataset.id); renderRobotCard(); audio.uiClick(); });
document.getElementById('robotbtn').onclick = e => { e.stopPropagation(); renderRobotCard(); robotCard.hidden = false; audio.uiClick(); };
// Title screen: pick a character before playing.
const charRow = document.getElementById('charrow'); charRow.innerHTML = Object.entries(STYLES).map(([id, s]) => `<button class="pill" data-char="${id}">${s.label}</button>`).join('');
const renderChars = () => charRow.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.char === settings.s.character)); renderChars();
charRow.addEventListener('click', e => { const b = e.target.closest('button[data-char]'); if (!b) return; settings.set('character', b.dataset.char); renderChars(); audio.uiClick(); });
document.getElementById('robotclose').onclick = () => { robotCard.hidden = true; audio.uiClick(); };
game.on('state', s => { if (s === 'SELECT') renderRobotCard(); });
document.getElementById('statsbtn').onclick = () => { hud.stats(true, store.lifetime, store.records, earned(store.lifetime, store.records), STICKERS); audio.uiClick(); };
document.getElementById('statsclose').onclick = () => { hud.stats(false); audio.uiClick(); };
game.on('crashed', st => { if (st.newStickers?.length) setTimeout(() => hud.message('⭐ New sticker!', 2, true, true), 1800); });
// Photo mode: pause → hide the HUD, drag to orbit, save a PNG straight from the canvas.
let photo = false, photoA = 0.6, photoH = 2.4; const photoBar = document.getElementById('photo');
function setPhoto(v) { photo = v; document.body.classList.toggle('photo', v); photoBar.hidden = !v; if (v) { hud.pause(false); } else if (game.state === 'PAUSED') hud.pause(true); }
document.getElementById('photobtn').onclick = e => { e.stopPropagation(); setPhoto(true); audio.uiClick(); };
document.getElementById('photoback').onclick = e => { e.stopPropagation(); setPhoto(false); audio.uiClick(); };
document.getElementById('photosave').onclick = e => { e.stopPropagation(); draw(); canvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `bolt-runner-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }); audio.milestone(); };
addEventListener('pointermove', e => { if (photo && e.buttons) { photoA += e.movementX * 0.01; photoH = THREE.MathUtils.clamp(photoH - e.movementY * 0.02, 0.6, 6); } });
game.on('state', () => { if (photo) setPhoto(false); });
// Shield Bubble + power-up feedback
game.on('power', k => { fx.emit(0, 1.4, 0.3, 40, [0xffffff, 0xffe27a, 0x40e8ff], 6, -6, 1); audio.newBest(); }).on('bubblePop', () => { fx.emit(0, 1.2, 0.3, 50, [0x8fd0ff, 0xffffff], 8, -10, 0.8); audio.impact('ice'); });

hud.el.quality.onclick = () => { // Auto → High → Medium → Low → Auto
  const i = autoQuality ? -1 : TIERS.indexOf(quality); const next = i + 1;
  settings.set('quality', next >= TIERS.length ? 'auto' : TIERS[next]); audio.uiClick();
};
await progress(100, 'Tap or press SPACE to start');
hud.show(true); loading.classList.add('ready');
addEventListener('keydown', firstGesture, true); addEventListener('pointerdown', firstGesture, true);

// ---- The loop: fixed 120 Hz simulation on an accumulator, render interpolated between ticks ----------------------------------------
// Real time × timeScale feeds the accumulator (slow-mo = fewer ticks per second, the tick itself never changes). The accumulator is
// clamped so a backgrounded tab catches up by at most MAX_ACCUM of simulation. Visual updates (scrolling, particles, camera) advance by
// exactly the time added to the accumulator, so they stay in lock-step with the interpolated obstacles.
const TICK = 1 / C.TICK_RATE; let acc = 0;
let last = performance.now(), breathT = 0, cpuMs = 0, moodT = 0;
renderer.setAnimationLoop(now => {
  perf.begin(now);
  const raw = (now - last) / 1000, dt = Math.min(raw, C.MAX_DT); last = now; journey.frame(raw, cpuMs); const cpu0 = performance.now();
  const paused = game.state === 'PAUSED'; let ticks = 0;
  qc.tick(raw, game.state === 'PLAYING', journey.state === 'gate' || !!journey.pending);
  if (!paused) {
    let adv = Math.min(raw, C.MAX_ACCUM) * game.timeScale; if (hitstop > 0) { hitstop -= raw; adv = 0; } // hit-stop: the world freezes for HITSTOP_MS, the camera, particles and audio do not
    acc = Math.min(acc + adv, C.MAX_ACCUM);
    while (acc >= TICK) { acc -= TICK; ticks++; if (bench) { bench.tick(TICK); if (bench.frozen) { acc = 0; break; } } game.tick(TICK); if (game.state === 'PLAYING') journey.tick(TICK, game.score, game.speed, journeyHooks); }
    const alpha = acc / TICK;
    game.frame(adv, alpha); journey.render(alpha, adv);
    world.update(adv, game.speed, game.score); flow = raw > 0 ? game.speed * adv / raw : 0; game.robot.trailBright = world.trailBright;
    fx.update(adv > 0 ? adv : dt, game.speed); spray.tint = world.dustTint; rolling(adv); spray.update(adv, game.speed); game.robot.settle(adv); updateCamera(dt);
    const br = biome.def.particles.breath; if (br && game.state === 'PLAYING') { breathT += dt; if (breathT > br.every) { breathT = 0; fx.emit(0.4, game.renderY + 1.55, 0.3, 5, br.colors, 0.8, 0.6, 0.9, 0.3); } }
    moodT += raw; if (moodT > 0.1) { moodT = 0; audio.setMood(Math.min(1, Math.max(0, (game.speed - C.SPEED_START) / (C.SPEED_CAP.normal - C.SPEED_START))), world.cur.stars); } // AudioParam automation ten times a second, not per frame
  }
  if (paused) { flow = 0; if (photo) updateCamera(dt); }
  bubble.visible = game.bubble; if (bubble.visible) { bubble.position.set(0, game.renderY + 0.95, 0); bubble.rotation.y += dt; }
  if (game.rocket && !paused) fx.emit(-0.5, game.renderY + 0.3, 0.2, 3, ROCKET_COLORS, 4, 2, 0.4, 0.3);
  if (world.phaseName === 'night' && game.state === 'PLAYING') game.sawNight = true;
  draw(); perf.flash(now);
  // Pickup contrast plate: read the real background once per pickup (when its beam telegraphs, 2 s ahead), at the start of a run and after a change of world or mood — a readback is a pipeline flush, so never on a timer.
  if (!WEBGPU) { if (!paused && (game.needBg || bgOnce)) { game.needBg = false; bgOnce = false; game.obstacles.measureBackground(renderer, camera); } game.obstacles.pollBackground(renderer); }
  cpuMs = performance.now() - cpu0;
  const pc = perf.counters; pc.ticks = ticks; pc.obstacles = game.obstacles.active.length; pc.particles = fx.live + spray.live; pc.pooled = game.obstacles.pooledCount; pc.tier = quality; perf.end();
});
window.bolt = { game, world, river, spray, post, renderer, scene, camera, journey, perf, shared, qc, setQuality, switchBiome, get biome() { return biome; }, quality: () => quality, draw, applyFov, jumpMood: i => { world.setSky(world.bakeEnvironment(pmrem, biome.def, i)); world.jumpToPhase(i); }, contrastTest: o => contrastTest(window.bolt, o), readabilityTest: o => readabilityTest(window.bolt, o) }; // debug handle
// ---- Benchmark mode: no gesture needed, scripted input, JSON report on bolt.bench.done ----
let bench = null;
if (BENCH) { audio.muted = true; game.ready = true; loading.classList.add('done'); game.setState('MENU'); removeEventListener('keydown', firstGesture, true); removeEventListener('pointerdown', firstGesture, true); bench = window.bolt.bench = new Bench(window.bolt, params); bench.start(); }
console.log('three', THREE.REVISION);
