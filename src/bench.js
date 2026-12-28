// Deterministic benchmark mode (?bench=1): seeded RNG (see seed.js), an autopilot that jumps for the robot, exactly `secs` seconds
// of PLAYING per biome with no user input, then a JSON report of percentiles (window.bolt.bench.result / .done promise).
// Options: secs=60 (per biome), jsecs=90 (Journey), biomes=desert,city,jungle,frostpeak,journey (journey = Journey mode, transitions counted; echo and daily
// also work), seed=1, mood=0..3 (time of day), freeze=N (stop the world on tick N of the run, for screenshots: same seed + same tick = same scene on every tier).
import { CONFIG as C, AIRTIME } from './config.js';
import { BIOME_IDS } from './biomes/registry.js';
import { dailyPlan, mulberry32 } from './daily.js';

export class Bench {
  constructor(env, params) {
    this.env = env; this.secs = +(params.get('secs') ?? 60); this.jsecs = +(params.get('jsecs') ?? this.secs * 1.5); this.seed = +(params.get('seed') ?? 1); this.mood = params.get('mood'); this.freeze = +(params.get('freeze') ?? 0); this.frozen = false;
    this.list = (params.get('biomes') ?? [...BIOME_IDS, 'journey'].join(',')).split(',').filter(Boolean);
    this.result = { hardware: navigator.userAgent, seed: this.seed, secs: this.secs, tier: env.quality(), dpr: devicePixelRatio, size: [innerWidth, innerHeight], biomes: {} };
    this.done = new Promise(r => { this.resolve = r; }); this.state = 'idle'; this.i = -1; this.t = 0; this.held = 0; this.n = 0; this.course = [];
    const O = env.game.obstacles, spawn = O.spawn; O.spawn = t => { this.course.push(`${t}@${this.n}`); return spawn.call(O, t); }; // what appeared on which tick: two runs of one seed must match exactly
  }
  // Milliseconds to draw one frame with the machine at full speed: 40 frames back to back, then wait for all of them; the second-best of five rounds.
  // Under vsync a GPU slows its clock down to what the game needs, so the timer behind `gpu` measures power saving as much as work: the same build
  // gives twice the p95 from one run to the next. This number repeats within a few per cent, so it is the one that compares two builds.
  work(N = 40) {
    const { renderer, draw } = this.env, gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), t = []; if (renderer.isWebGPURenderer) return null;
    for (let k = 0; k < 5; k++) { sync(); const t0 = performance.now(); for (let i = 0; i < N; i++) draw(); sync(); t.push((performance.now() - t0) / N); } return +t.sort((a, b) => a - b)[1].toFixed(2);
  }
  start() { this.env.game.setMode('nofail'); if (this.mood !== null) this.env.game.settings.set('mood', +this.mood); this.next(); } // No-Fail so a hit never ends the run: the workload is the same every time
  next() {
    const g = this.env.game; if (++this.i >= this.list.length) { this.state = 'done'; this.result.tier = this.env.quality(); console.log('BENCH ' + JSON.stringify(this.result)); this.resolve(this.result); return; }
    const id = this.list[this.i], biome = BIOME_IDS.includes(id) ? id : BIOME_IDS[0];
    if (this.env.biome.def.id !== biome) this.env.switchBiome(biome);
    g.journey = id === 'journey'; g.runKey = id; g.kind = id === 'echo' || id === 'daily' ? id : 'world'; if (id === 'daily') g.plan = dailyPlan('2026-01-01', BIOME_IDS);
    { const shared = Math.random; Math.random = mulberry32(this.seed); g.startRun(); Math.random = shared; } // the run keeps the generator it finds here: three.js also draws from Math.random (UUIDs) whenever Journey builds a world mid-run
    this.state = 'countdown'; this.t = 0; this.env.journey.frameMax = 0; this.env.journey.log = [];
  }
  // Called once per simulation tick (or frame before M3). Scripted input: full jump when the nearest dangerous obstacle is half an airtime away.
  tick(dt) {
    const g = this.env.game, p = g.player; if (this.state === 'done') return;
    if (this.state === 'countdown' && g.state === 'PLAYING') { this.state = 'run'; this.t = 0; this.n = 0; this.course.length = 0; this.env.perf.startRecording(); if (window.gc) gc(); this.heap0 = performance.memory?.usedJSHeapSize ?? 0; this.mem0 = { ...this.env.renderer.info.memory }; }
    if (this.state !== 'run') return;
    if (++this.n === this.freeze) { g.timeScale = 0; this.frozen = true; return; }
    if (this.freeze) g.timeScale = this.n < this.freeze - 240 ? 4 : 1; // hurry to the spot, then two seconds in real time so trails and dust look as they do in play
    this.t += dt; const speed = g.speed; let nearest = Infinity, mult = 1;
    for (const o of g.obstacles.active) { const d = o.userData.def; if (d.pickup) continue; const x = o.userData.x - d.halfW; if (x > -0.5 && x < nearest) { nearest = x; mult = d.speedMult ?? 1; } }
    const lead = speed * mult * AIRTIME * 0.5 + 0.4;
    if (nearest < lead && p.grounded && this.held <= 0) { g.jumpPressed(); this.held = 0.3; } // hold for the full arc
    if (this.held > 0) { this.held -= dt; if (this.held <= 0) p.releaseJump(); }
    if (this.t >= (this.list[this.i] === 'journey' ? this.jsecs : this.secs)) { // Journey runs longer so its transitions are covered
      if (window.gc) gc(); const s = this.env.perf.stopRecording(); const J = this.env.journey; s.memory = { start: this.mem0, end: { ...this.env.renderer.info.memory } }; if (s.heap) { s.heap.startMB = +(this.heap0 / 1048576).toFixed(1); s.heap.endMB = +((performance.memory?.usedJSHeapSize ?? 0) / 1048576).toFixed(1); }
      if (this.list[this.i] === 'journey') s.journey = { transitions: J.transitionsDone ?? 0, frameMax: +J.frameMax.toFixed(1), overruns: J.overruns, swapMs: J.swapMs ?? null };
      s.work = this.work(); s.course = this.course.join(' '); s.score = g.score; s.speed = +g.speed.toFixed(1); this.result.biomes[this.list[this.i]] = s; g.setState('MENU'); this.state = 'gap'; setTimeout(() => this.next(), 300);
    }
  }
}
