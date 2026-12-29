// Debug/verification helpers exposed on window.bolt. Not used by gameplay.
import * as THREE from 'three';
import { CONFIG as C } from './config.js';
import { BIOME_IDS } from './biomes/registry.js';
import { PALETTE_IDS } from './palettes.js';
import { setPalette } from './obstacles.js';
import { DEFS } from './spawn.js';
import { ATM } from './textures.js';

const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const TOP = C.SPEED_CAP.normal; // both tests draw the world as blurred as it ever gets

// Renders every biome in all four moods under every palette, through the pipeline the current tier uses (composer on High), samples the pixels
// behind the health pickup and the pickup itself, and reports the WCAG luminance contrast ratio. The pickup must reach 4.5:1 everywhere; brighten the halo, never darken the biome.
export function contrastTest(env, { palette = 'normal' } = {}) {
  const { renderer, camera, world, game, switchBiome, draw, jumpMood } = env, gl = renderer.getContext(), results = [];
  const startBiome = env.biome.def.id, pick = game.obstacles.pickups[0], hud = document.getElementById('hud'), hudWas = hud.hidden;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()), v = new THREE.Vector3();
  const sample = (cx, cy, r) => { // per-pixel luminance of the disc of radius r around canvas pixel (cx, cy), y up
    const w = 2 * r + 1, buf = new Uint8Array(w * w * 4); gl.readPixels(cx - r, cy - r, w, w, gl.RGBA, gl.UNSIGNED_BYTE, buf); const out = [];
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if ((x - r) ** 2 + (y - r) ** 2 <= r * r) { const i = (y * w + x) * 4; out.push(lum(buf[i], buf[i + 1], buf[i + 2])); }
    return out;
  };
  for (const id of BIOME_IDS) {
    switchBiome(id);
    for (const phase of [0, 1, 2, 3]) {
      jumpMood(phase);
      for (const pal of PALETTE_IDS) {
        setPalette(pal);
        pick.visible = true; pick.position.set(11, 0, 0); pick.userData.x = pick.userData.px = 11; pick.getObjectByName('body').position.y = C.PICKUP_HEIGHT; game.obstacles.beamMat.opacity = 0.55; pick.userData.t = 0.4;
        game.obstacles.active.push(pick); game.obstacles.render(0, 0, 0); game.obstacles.active.pop(); // runs the pulse/halo animation once at a fixed time
        v.set(11, C.PICKUP_HEIGHT, 0).project(camera); const cx = Math.round((v.x + 1) / 2 * size.x), cy = Math.round((v.y + 1) / 2 * size.y);
        v.set(11, C.PICKUP_HEIGHT + 0.5, 0).project(camera); const r = Math.max(3, Math.round(Math.abs((v.y + 1) / 2 * size.y - cy))); // footprint: core + inner halo
        pick.visible = false; draw(TOP); const bg = sample(cx, cy, r);
        game.obstacles.measureBackgroundSync(renderer, camera); game.obstacles.applyPlate(0); // exactly what the runtime does when a pickup's beam appears
        pick.visible = true; draw(TOP); const fg = sample(cx, cy, r);
        pick.visible = false; game.obstacles.beamMat.opacity = 0;
        const ratios = fg.map((f, i) => (Math.max(f, bg[i]) + 0.05) / (Math.min(f, bg[i]) + 0.05)).sort((a, b) => a - b), ratio = ratios[ratios.length >> 1]; // median pixel
        const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
        results.push({ biome: id, phase: world.phaseName, palette: pal, fg: +mean(fg).toFixed(3), bg: +mean(bg).toFixed(3), ratio: +ratio.toFixed(2), pass: ratio >= 4.5, plateL: +game.obstacles.sceneL.toFixed(3), plate: game.obstacles.haloMat.color.getHexString() });
      }
    }
  }
  setPalette(palette); switchBiome(startBiome); jumpMood(world.phaseIndex()); hud.hidden = hudWas;
  const worst = results.reduce((a, b) => (b.ratio < a.ratio ? b : a));
  return { tier: env.quality(), pass: results.every(r => r.pass), worst, results };
}

// How far each obstacle stands out from what is behind it. For every world, mood and obstacle: put it on the lane at x = 15, draw the frame with
// and without it through the tier's own pipeline, and average the luminance difference over its silhouette. Four scroll positions are averaged, so
// one bush behind the obstacle does not decide the result. d is the difference in relative luminance (0–1), dL the same in perceived lightness (0–100).
// Compared with perf/readability-baseline.json (recorded before the graphics pass): every value must keep at least 90 % of its baseline; the
// rebuilt dusk is held against that world's weakest baseline mood instead. And because 90 % of nearly nothing is nothing, every dL must reach READ_FLOOR too. raw: skip the comparison (used to record the baseline). x: somewhere else on the lane.
const READ_X = 15, READ_SCROLL = [0, 29, 47, 71], READ_KEEP = 0.9, READ_FLOOR = 9, PHASES = ['dawn', 'noon', 'dusk', 'night'];
export async function readabilityTest(env, { worlds = BIOME_IDS, raw = false, scroll = READ_SCROLL, x = READ_X } = {}) {
  const { renderer, scene, camera, world, game, switchBiome, draw, jumpMood } = env, gl = renderer.getContext(), O = game.obstacles, size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const startBiome = env.biome.def.id, types = Object.keys(DEFS).filter(t => !DEFS[t].pickup), v = new THREE.Vector3(), box = new THREE.Box3(), results = [];
  const read = r => { const b = new Uint8Array(r.w * r.h * 4); gl.readPixels(r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; }, Lstar = y => y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
  const stand = (g, on) => { g.visible = on; if (!on) return O.render(0, 0, 0); const u = g.userData; u.x = u.px = x; u.phase = 2; u.t = 0.4; u.hit = false; O.active.push(g); O.render(0, 0, 0); O.active.pop(); if (u.anim.plume) u.anim.plume.scale.y = 1; g.updateMatrixWorld(true); }; // a hazard is judged erupted: that is what must be jumped
  // Coverage of the obstacle alone, from one draw on black and one on white: works for cut-out and see-through parts without touching materials.
  const silhouette = (g, r) => {
    const hidden = scene.children.filter(o => o !== g && !o.isLight && o.visible); for (const o of hidden) o.visible = false; const decals = []; g.traverse(o => { if (o.userData.decal && o.visible) { o.visible = false; decals.push(o); } });
    const old = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 1); renderer.render(scene, camera); const k = read(r); renderer.setClearColor(0xffffff, 1); renderer.render(scene, camera); const w = read(r); renderer.setClearColor(old, a);
    for (const o of [...hidden, ...decals]) o.visible = true; const m = []; for (let i = 0; i < k.length; i += 4) if (w[i] + w[i + 1] + w[i + 2] - k[i] - k[i + 1] - k[i + 2] < 382) m.push(i); return m; };
  for (const id of worlds) {
    switchBiome(id); world.time = 0; ATM.scroll.value = 0; camera.position.set(...C.CAMERA_POS); camera.lookAt(...C.CAMERA_LOOK); env.applyFov(C.FOV_BASE); camera.updateMatrixWorld(true);
    const spots = types.map(t => {
      const g = O.pools[t][0]; stand(g, true); box.setFromObject(g); let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const px = (n, s) => Math.max(0, Math.min(s, Math.round((n + 1) / 2 * s))), r = { x: px(x0, size.x), y: px(y0, size.y) }; r.w = Math.max(1, px(x1, size.x) - r.x); r.h = Math.max(1, px(y1, size.y) - r.y);
      const mask = silhouette(g, r); stand(g, false); return { t, g, r, mask, sum: PHASES.map(() => [0, 0]) };
    });
    let at = 0; for (const s of scroll) {
      world.update(1, s - at, 0); at = s;
      for (let p = 0; p < 4; p++) {
        jumpMood(p); draw(TOP); const bare = spots.map(S => read(S.r));
        spots.forEach((S, i) => {
          stand(S.g, true); draw(TOP); const a = read(S.r), b = bare[i]; stand(S.g, false); let d = 0, dL = 0;
          for (const k of S.mask) { const y1 = lum(a[k], a[k + 1], a[k + 2]), y2 = lum(b[k], b[k + 1], b[k + 2]); d += Math.abs(y1 - y2); dL += Math.abs(Lstar(y1) - Lstar(y2)); }
          S.sum[p][0] += d / S.mask.length / scroll.length; S.sum[p][1] += dL / S.mask.length / scroll.length;
        });
      }
    }
    for (const S of spots) for (let p = 0; p < 4; p++) results.push({ biome: id, phase: PHASES[p], type: S.t, d: +S.sum[p][0].toFixed(5), dL: +S.sum[p][1].toFixed(2), px: S.mask.length });
  }
  switchBiome(startBiome); jumpMood(world.phaseIndex());
  const out = { tier: env.quality(), size: [size.x, size.y], results }; if (raw) return out;
  const base = (await (await fetch('perf/readability-baseline.json')).json())[out.tier]; if (!base) throw new Error(`no readability baseline for ${out.tier}`);
  for (const r of results) { const B = base.filter(b => b.biome === r.biome && b.type === r.type), ref = r.phase === 'dusk' ? Math.min(...B.map(b => b.d)) : B.find(b => b.phase === r.phase).d; r.ref = ref; r.keep = +(r.d / ref).toFixed(2); r.pass = r.d >= READ_KEEP * ref && r.dL >= READ_FLOOR; }
  return { ...out, pass: results.every(r => r.pass), worst: results.reduce((a, b) => (b.keep < a.keep ? b : a)) };
}
