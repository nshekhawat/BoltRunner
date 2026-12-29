// State machine: MENU → COUNTDOWN → PLAYING → CRASHED → (PLAY AGAIN) → COUNTDOWN. PAUSED overlays COUNTDOWN/PLAYING.
import * as THREE from 'three';
import { CONFIG as C } from './config.js';
import { Player } from './physics.js';
import { Robot } from './robot.js';
import { Obstacles } from './obstacles.js';
import { hud } from './hud.js';
import { store, save } from './store.js';
import { earned } from './stickers.js';
import { DEFS } from './spawn.js';
import { ECHO, EchoRun, slotOf } from './echo.js';
import { EchoCrew } from './echocrew.js';
import { Sparks } from './sparks.js';
import { mulberry32, recordDaily } from './daily.js';
import { MISSION_BONUS, finish, view } from './missions.js';

const NO_BOXES = []; // shared empty list while invulnerable (no per-frame allocation)
export class Game {
  constructor(scene, shared) {
    this.scene = scene; this.player = new Player(); this.biome = null;
    this.robot = new Robot(shared); scene.add(this.robot.group, this.robot.trail, this.robot.blob);
    this.ghost = Robot.ghost(shared); this.ghost.group.visible = false; scene.add(this.ghost.group); this.ghostOn = true; this.ghostData = null; this.rec = [];
    this.obstacles = new Obstacles(scene, shared); this.sparks = new Sparks(scene); this.crew = new EchoCrew(scene, shared); this.kind = 'world'; this.plan = null; this.echoOut = { echoJumps: [] }; // kind: world | echo | daily (plan = today's course)
    // DEBUG_HITBOXES: wireframes for the robot's three body boxes (obstacle boxes live in obstacles.js).
    const dbgMat = new THREE.MeshBasicMaterial({ color: 0x40ff40, wireframe: true });
    this.dbgBoxes = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), dbgMat); m.visible = false; scene.add(m); return m; });
    this.handlers = {}; this.ev = {}; this.mode = store.mode in C.SPEED_CAP ? store.mode : C.DIFFICULTY_DEFAULT;
    this.state = 'MENU'; this.prevState = 'MENU'; this.stateTime = 0; this.timeScale = 1; this.slowT = 0; this.tutorialDone = false; this.inPress = false; this.inRelease = false; this.renderY = 0;
    this.stickersBefore = earned(store.lifetime, store.records).map(x => x.id);
    this.select = null; this.runKey = 'desert'; this.settings = null; this.startSpeed = C.SPEED_START; this.sessionLimit = 0; this.sessionT = 0; // select carousel (set by main); records key for the current run ('journey' in Journey mode)
    this.robotState = { mode: 'idle', y: 0, vy: 0, speed: 0, ducking: false, hitFlash: 0, airtime: 0, grounded: true }; this.ghostState = { mode: 'run', y: 0, vy: 0, speed: 0, ducking: false, hitFlash: 0, airtime: 0.2, grounded: true }; // reused every frame (no allocation)
    this.resetRun();
    this.bindInput();
    this.bindMenu();
  }
  setMode(m) { this.mode = m; store.mode = m; save(); hud.mode(m); this.obstacles.setDifficulty(m); }
  // Swap the environment: obstacle art, pickup shell and robot accent follow the biome. Physics does not.
  setBiome(inst, prebuilt) { this.biome = inst; const old = this.obstacles.setBiome(inst, prebuilt); this.robot.setAccent(inst.def.robotAccent.emissive, inst.def.robotAccent.trailColor); return old; }
  on(name, fn) { (this.handlers[name] ??= []).push(fn); return this; }
  emit(name, a) { const h = this.handlers[name]; if (h) for (const f of h) f(a); }

  resetRun() {
    this.echo = this.kind === 'echo' ? new EchoRun() : null; this.obstacles.source = this.echo; this.obstacles.fixed = this.kind === 'daily'; this.obstacles.spawner.rng = this.kind === 'daily' ? mulberry32(this.plan.seed) : Math.random;
    this.sparks.reset(); this.sparksGot = 0; this.sparkRow = 0; this.arcN = 0; this.near = 0; this.cleanFrom = 0; this.cleanBest = 0; this.toldMissions = new Set(); this.missionT = 0; this.crew.hide(); hud.sparks(0); hud.modeline('');
    this.player.reset(); this.obstacles.reset(); this.obstacles.setDifficulty(this.mode);
    this.speed = 0; this.distance = 0; this.score = 0; this.time = 0; this.shields = C.SHIELDS_MAX;
    this.combo = 0; this.maxCombo = 0; this.cleared = 0; this.penalty = 0; this.bonus = 0; this.invuln = 0; this.power = null; this.bubble = false; this.rocket = false; this.slowT = 0; this.setPace(); this.powersGot = 0; this.clearedBy = {}; this.sawNight = false; this.rec = []; this.recT = 0; hud.power(null); this.nextMilestone = C.MILESTONE; this.hitFlash = 0; this.beatBest = false; this.nextTier = Math.ceil((this.startSpeed + 0.01) / C.SPEED_TIER_STEP) * C.SPEED_TIER_STEP;
    hud.score(0); hud.timer(0); hud.shields(this.shields, C.SHIELDS_MAX); hud.combo(0);
  }
  // The first health beam and Slow-Mo both slow time down, and either can end first: so the pace is worked out here, never set back by hand.
  setPace() { this.timeScale = this.slowT > 0 || this.power?.kind === 'slowmo' ? C.SLOW_PACE : 1; }
  setState(s) { this.prevState = this.state; this.state = s; this.stateTime = 0; hud.menu(s === 'MENU', store.best, store.bestTime); hud.pause(s === 'PAUSED'); if (s !== 'CRASHED') hud.end(false); this.emit('state', s); }
  startRun() {
    if (this.kind === 'daily' && store.daily.day !== this.plan.key) { delete store.records.daily; delete store.ghosts.daily; } // a new day, a new course: yesterday's best does not count
    this.resetRun(); this.ghostData = this.echo ? null : store.ghosts[this.runKey] ?? null; this.setState('COUNTDOWN'); this.countdownStep = -1; }
  pause() { if (this.state === 'PLAYING' || this.state === 'COUNTDOWN') { this.pausedFrom = this.state; this.setState('PAUSED'); } }
  resume() { if (this.state === 'PAUSED' && !this.onBreak) { this.state = this.pausedFrom; hud.pause(false); this.emit('state', this.state); } } // the break card has its own button

  jumpPressed() {
    if (!this.ready || this.settings?.visible || this.onBreak) return; // audio not unlocked yet / a settings or break card is open
    switch (this.state) {
      case 'MENU': this.setState('SELECT'); break;
      case 'SELECT': this.select?.pick(); break;
      case 'CRASHED': if (this.stateTime > 1.5) this.startRun(); break;
      case 'PAUSED': this.resume(); break;
      case 'PLAYING': case 'COUNTDOWN': this.inPress = true; if (this.slowT > 0) { this.slowT = 0; this.setPace(); hud.message('', 0); } break; // latched; consumed by the next tick. Any press skips the tutorial beat
    }
  }
  jumpReleased() { this.inRelease = true; }
  // Input is polled per tick, not per frame: press/release edges are latched so a tap between two ticks is never swallowed and never fires twice.
  consumeInput() { if (this.inPress) { this.player.pressJump(); this.inPress = false; } if (this.inRelease) { this.player.releaseJump(); this.inRelease = false; } }
  bindInput() {
    const JUMP = this.jumpKeys = new Set(['Space', 'ArrowUp', 'KeyW']);
    addEventListener('keydown', e => {
      if (this.settings?.visible) { if (e.code === 'Escape' || e.code === 'KeyP') this.emit('closeSettings'); return; }
      if (this.state === 'SELECT' && this.select?.key(e.code)) { e.preventDefault(); return; }
      if (JUMP.has(e.code)) { e.preventDefault(); if (!e.repeat) this.jumpPressed(); }
      else if (e.code === 'KeyP' || e.code === 'Escape') this.state === 'PAUSED' ? this.resume() : this.pause();
      else if (e.code === 'KeyF') this.emit('perf');
      else if (e.code === 'F3') { e.preventDefault(); this.emit('perfinfo'); }
      else if (e.code === 'KeyM') this.emit('mute');
      else if (e.code === 'KeyD' && this.state === 'MENU') { this.setMode(this.mode === 'kid' ? 'normal' : this.mode === 'normal' ? 'nofail' : 'kid'); this.emit('modeChanged', this.mode); }
      else if (e.code === 'KeyH') { C.DEBUG_HITBOXES = !C.DEBUG_HITBOXES; }
    });
    addEventListener('keyup', e => { if (JUMP.has(e.code)) this.jumpReleased(); });
    // Touch / pointer: tap = jump (hold for full height).
    const canvas = document.getElementById('game');
    canvas.addEventListener('pointerdown', e => { if (e.target.closest?.('button,select')) return; this.jumpPressed(); });
    addEventListener('pointerup', () => this.jumpReleased());
    addEventListener('pointercancel', () => this.jumpReleased());
    // Overlays: tapping their background counts as the one button; buttons handle themselves.
    for (const id of ['menu', 'pause', 'end']) document.getElementById(id).addEventListener('pointerdown', e => { if (!e.target.closest('button,select')) this.jumpPressed(); });
    addEventListener('blur', () => this.pause());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
  }

  // Remappable jump key: the defaults always work plus one extra code.
  setKeys(jump) { this.jumpKeys.clear(); for (const k of ['Space', 'ArrowUp', 'KeyW', jump]) this.jumpKeys.add(k); }
  bindMenu() {
    const H = hud.el; hud.mode(this.mode);
    H.mode.onclick = () => { this.setMode(this.mode === 'kid' ? 'normal' : this.mode === 'normal' ? 'nofail' : 'kid'); this.emit('modeChanged', this.mode); this.emit('click'); };
    H.again.onclick = () => { this.startRun(); this.emit('click'); };
    H.menuBtn.onclick = () => { this.resetRun(); this.setState('MENU'); this.emit('click'); };
    H.mute.onclick = () => this.emit('mute');
  }
  get speedCap() { return C.SPEED_CAP[this.mode]; }

  // ---- Fixed-rate simulation tick (dt = 1 / TICK_RATE, always). Physics, collision, spawning, scoring. Nothing here touches the DOM or meshes. ----
  tick(dt) {
    this.consumeInput();
    this.stateTime += dt;
    if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.setPace(); }
    const p = this.player;
    if (this.state === 'COUNTDOWN') {
      const step = Math.min(3, Math.floor(this.stateTime));
      if (step !== this.countdownStep) { this.countdownStep = step; const label = ['3', '2', '1', 'GO!'][step]; hud.message(label, 0.9); this.emit('countdown', step); }
      if (this.stateTime >= 3.4) { this.setState('PLAYING'); this.speed = this.echo ? ECHO.SPEED : this.kind === 'daily' ? C.SPEED_START : this.startSpeed; if (this.echo) { hud.message('Your jumps become echoes!', 2.4, false, true); this.lapLine(); } }
    }
    if (this.state === 'PLAYING') {
      if (this.sessionLimit > 0) { this.sessionT += dt; if (this.sessionT >= this.sessionLimit) { this.sessionT = 0; this.pause(); this.onBreak = true; this.emit('break'); return; } }
      if (this.echo) this.speed = Math.min(this.echo.speed, this.speed + dt); else this.speed = Math.min(this.speedCap, this.speed + C.SPEED_ACCEL * dt);
      if (!this.echo && this.speed + C.SPEED_ACCEL * C.ANTICIPATION_LEAD >= this.nextTier && this.nextTier <= this.speedCap) { this.emit('speedTier', this.nextTier); this.nextTier += C.SPEED_TIER_STEP; } // anticipation beat ANTICIPATION_LEAD s before each tier
      this.distance += this.speed * dt; this.time += dt;
      if (this.rocket) this.bonus += this.speed * dt * C.POINTS_PER_UNIT; // Rocket Boost: double score while flying
      this.score = Math.max(0, Math.floor((this.distance + this.bonus) * C.POINTS_PER_UNIT) - this.penalty);
      if (this.score >= this.nextMilestone) { this.nextMilestone += C.MILESTONE; hud.flashScore(); this.emit('milestone', this.score); }
      if (!this.beatBest && (store.records[this.runKey]?.best ?? 0) > 0 && this.score > store.records[this.runKey].best) { this.beatBest = true; hud.message('NEW BEST!', 1.6, true); this.emit('newbest'); }
      const e = p.update(dt); if (e.jumped) this.emit('jump'); if (e.landed) this.emit('land');
      if (this.rocket) { p.y = THREE.MathUtils.lerp(p.y, 3.6, Math.min(1, dt * 4)); p.vy = 0; p.grounded = false; }
      this.updatePower(dt); this.record(dt); if (this.echo) this.echoTick(dt, e.jumped);
      this.invuln = Math.max(0, this.invuln - dt); this.hitFlash = Math.max(0, this.hitFlash - dt);
      const boxes = this.robot.boxes(p.y, false, C.HITBOX_SCALE[this.mode]);
      this.obstacles.powerActive = !!this.power;
      this.obstacles.update(dt, this.speed, this.kind === 'daily' ? Math.floor(this.distance) : this.score, this.shields, this.ev, this.invuln > 0 || this.rocket ? NO_BOXES : boxes);
      const ev = this.ev; this.sparkTick(dt, ev); this.missionTick(dt);
      if (ev.passed) { this.combo += ev.passed; this.cleared += ev.passed; this.maxCombo = Math.max(this.maxCombo, this.combo); hud.combo(this.combo); for (const t of ev.passedTypes) this.clearedBy[t] = (this.clearedBy[t] ?? 0) + 1; }
      if (ev.nearMiss) { this.near += ev.nearMiss; this.bonus += ev.nearMiss * C.NEAR_MISS_BONUS; this.emit('nearMiss'); }
      if (ev.power) this.activatePower(ev.power);
      if (ev.hiss) this.emit('hiss'); if (ev.erupt) this.emit('erupt');
      if (ev.beam) { this.needBg = true; this.emit('beam'); if (ev.beam === 'health' && !this.tutorialDone) { this.tutorialDone = true; this.slowT = 1.0; this.setPace(); hud.message('💙 HEALTH', 1.4, true); this.emit('tutorial'); } } // first health pickup, once per session; a power-up shows its own icon
      if (ev.pickup) { this.shields = Math.min(C.SHIELDS_MAX, this.shields + 1); hud.shields(this.shields, C.SHIELDS_MAX); this.emit('pickup'); }
      if (ev.hit && this.bubble) { this.bubble = false; this.endPower(); this.invuln = C.INVULN_TIME; this.emit('bubblePop'); ev.hit = null; } // Shield Bubble absorbs one hit
      if (ev.hit) {
        if (this.mode === 'nofail') this.penalty += C.NOFAIL_HIT_COST; else this.shields--; // practice mode: hits only cost score
        this.combo = 0; this.invuln = C.INVULN_TIME; this.hitFlash = C.INVULN_TIME; if (this.kind !== 'daily') this.obstacles.spawner.hit(); // fairness: the next chunk is easy
        this.cleanBest = Math.max(this.cleanBest, this.distance - this.cleanFrom); this.cleanFrom = this.distance;
        hud.shields(this.shields, C.SHIELDS_MAX); hud.combo(0); this.emit('hit', ev.hit);
        if (this.shields <= 0) { const st = this.stats(); this.slowT = 0; this.endPower(); this.setPace(); this.setState('CRASHED'); hud.end(true, st); this.emit('crashed', st); }
      }
    }
    if (this.state === 'CRASHED') { this.hitFlash = Math.max(0, this.hitFlash - dt); this.sparks.tick(dt, this.speed, -99); this.speed = Math.max(0, this.speed - 30 * dt); this.player.update(dt); this.obstacles.update(dt, this.speed, this.score, C.SHIELDS_MAX, this.ev, NO_BOXES); }
  }
  // ---- Echo Run: replay the past laps, score jumps made together with them ----
  echoTick(dt, jumped) {
    const E = this.echo, o = this.echoOut; E.tick(dt, this.distance, jumped, this.player.jumpHeld, o);
    if (o.lap) { hud.message(E.loop === 1 ? 'Here comes your echo!' : `Lap ${E.loop + 1}`, 1.6, false, true); this.lapLine(); this.emit('lap', E.loop); }
    if (jumped) this.emit('note', { slot: slotOf(E.s), voice: -1 }); for (const k of o.echoJumps) this.emit('note', { slot: slotOf(E.s), voice: E.echoes[k].id % 3 });
    if (o.sync) { this.bonus += o.sync * ECHO.SYNC_POINTS; this.emit('sync', o.sync); this.lapLine(); }
    if (o.heart) { if (this.shields < C.SHIELDS_MAX) { this.shields++; hud.shields(this.shields, C.SHIELDS_MAX); hud.message('💙 In harmony!', 1.2, true, true); this.emit('pickup'); } else { this.bonus += 25; hud.message('In harmony! +25', 1.2, true, true); this.emit('milestone'); } }
  }
  lapLine() { const E = this.echo; hud.modeline(`Lap ${E.loop + 1}  ${'●'.repeat(E.meter)}${'○'.repeat(ECHO.SYNCS_PER_HEART - E.meter)}`); }
  sparkTick(dt, ev) {
    const d = ev.spawned && DEFS[ev.spawned]; if (d && !d.pickup && !d.telegraph && !d.speedMult && this.arcN++ % 2 === 0) this.sparks.arc(C.SPAWN_X, d, this.speed); // every other obstacle; not the ones that move on their own or erupt
    const n = this.sparks.tick(dt, this.speed, this.player.y); if (!n) return; this.sparksGot += n; this.bonus += n * 2; this.emit('spark', this.sparksGot); hud.sparks(this.sparksGot);
  }
  get runStats() { return { sparks: this.sparksGot, cleared: this.cleared, score: this.score, laps: this.echo?.loop ?? 0, syncs: this.echo?.syncs ?? 0, near: this.near, daily: this.kind === 'daily' ? 1 : 0, combo: this.maxCombo, powers: this.powersGot, clean: Math.floor(Math.max(this.cleanBest, this.distance - this.cleanFrom)) }; }
  missionTick(dt) { this.missionT += dt; if (this.missionT < 0.5) return; this.missionT = 0; for (const m of view(store.missions, this.runStats)) if (m.done && !this.toldMissions.has(m.id)) { this.toldMissions.add(m.id); hud.toast('🎯 ' + m.text); this.emit('mission'); } }
  // ---- Per-frame visuals. alpha = fraction of a tick elapsed since the last one; render transforms interpolate previous → current tick state. ----
  frame(dt, alpha) {
    hud.update(dt); const p = this.player;
    this.renderY = p.prevY + (p.y - p.prevY) * alpha;
    if (this.state === 'PLAYING') { hud.score(this.score); hud.timer(this.time); if (this.power) { const f = Math.max(0, this.power.t / this.power.dur); if (Math.abs(f - this.powerShown) > 0.004) { this.powerShown = f; hud.power(this.power.kind, f); } } }
    if (C.DEBUG_HITBOXES || this.dbgBoxes[0].visible) { const boxes = this.robot.boxes(this.renderY, false, C.HITBOX_SCALE[this.mode]); for (let i = 0; i < 3; i++) { const m = this.dbgBoxes[i]; m.visible = C.DEBUG_HITBOXES && this.state === 'PLAYING'; if (m.visible) { m.position.set(boxes[i].cx, boxes[i].cy, 0); m.scale.set(boxes[i].w, boxes[i].h, 1); } } }
    if (this.state === 'SELECT') this.select?.update(dt);
    this.updateGhost(dt); this.sparks.render(alpha, dt); if (this.echo && this.state === 'PLAYING') this.crew.render(dt, alpha, this.echo, this.speed); else this.crew.hide();
    this.obstacles.render(alpha, dt, this.speed);
    const mode = this.state === 'PLAYING' ? (this.rocket ? 'jump' : p.grounded ? 'run' : 'jump') : this.state === 'CRASHED' ? 'stumble' : this.state === 'COUNTDOWN' ? 'run' : 'idle';
    const R = this.robotState; R.mode = mode; R.y = this.renderY; R.vy = p.vy; R.speed = this.speed; R.hitFlash = this.hitFlash; R.airtime = p.airtime; R.grounded = p.grounded;
    if (this.robot.update(dt, R)) this.emit('step', this.speed);
  }
  // ---- Power-ups: 5–8 s each, on-screen timer ring, never two at once ----
  activatePower(kind) {
    this.endPower(); this.power = { kind, t: C.POWER_TIME[kind], dur: C.POWER_TIME[kind] }; this.powersGot++; this.powerShown = -1;
    if (kind === 'shield') this.bubble = true; else if (kind === 'rocket') this.rocket = true; this.setPace();
    hud.message({ shield: '🛡️ SHIELD', slowmo: '⏳ SLOW-MO', rocket: '🚀 ROCKET!' }[kind], 1.2, true, true); this.emit('power', kind);
  }
  endPower() { if (!this.power) return; const k = this.power.kind; this.power = null; if (k === 'shield') this.bubble = false; this.setPace(); if (k === 'rocket') { this.rocket = false; this.player.vy = 0; } hud.power(null); }
  updatePower(dt) { if (!this.power) return; this.power.t -= dt / this.timeScale; if (this.power.t <= 0) this.endPower(); }
  // ---- Ghost: record y at 10 Hz (quantised to 1/20 u); replay the saved best run beside the robot ----
  record(dt) { this.recT += dt; if (this.recT >= 0.1 && this.rec.length < 6000) { this.recT -= 0.1; this.rec.push(Math.min(127, Math.round(this.player.y * 20))); } }
  updateGhost(dt) {
    const d = this.ghostData, g = this.ghost, show = !!(this.ghostOn && d && d.length > 1 && this.state === 'PLAYING');
    g.group.visible = show; if (!show) return;
    const i = Math.min(d.length - 2, Math.floor(this.time * 10)), f = Math.min(1, this.time * 10 - i), y = THREE.MathUtils.lerp(d[i], d[i + 1], f) / 20;
    const G = this.ghostState; G.mode = y > 0.05 ? 'jump' : 'run'; G.y = y; G.vy = (d[i + 1] - d[i]) / 2; G.speed = this.speed; G.grounded = y <= 0.05; g.update(dt, G);
  }
  stats() {
    const r = (store.records[this.runKey] ??= { best: 0, bestTime: 0, cleared: 0, combo: 0 });
    const s = { score: this.score, time: this.time, cleared: this.cleared, mode: this.mode, key: this.runKey, newBest: this.score > r.best, newBestTime: this.time > r.bestTime, record: r, sparks: this.sparksGot, laps: this.echo?.loop, syncs: this.echo?.syncs };
    if (s.newBest) r.best = this.score; if (s.newBestTime) r.bestTime = this.time; r.cleared = Math.max(r.cleared, this.cleared); r.combo = Math.max(r.combo, this.maxCombo);
    store.best = Math.max(store.best, this.score); store.bestTime = Math.max(store.bestTime, this.time);
    if (s.newBest && !this.echo && this.rec.length > 10) store.ghosts[this.runKey] = this.rec; // ghost of the personal best
    const L = store.lifetime; L.distance += Math.round(this.distance); L.runs++; L.combo = Math.max(L.combo, this.maxCombo); L.powers += this.powersGot; if (this.sawNight) L.night++;
    for (const [t, n] of Object.entries(this.clearedBy)) L.cleared[t] = (L.cleared[t] ?? 0) + n; L.biomeRuns[this.runKey] = (L.biomeRuns[this.runKey] ?? 0) + 1;
    const run = this.runStats, had = store.missions.active?.map(a => a.id) ?? [], done = finish(store.missions, run); s.missionsDone = done.map(m => m.text); s.missions = view(store.missions).map(m => m.run && had.includes(m.id) ? { ...m, p: Math.min(m.n, run[m.stat]) } : m); // per-run goals: show how close this run came
    L.best = Math.max(L.best, this.score); L.sparks += run.sparks; L.laps += run.laps; L.syncs += run.syncs; L.missions += done.length; L.bonus += done.length * MISSION_BONUS;
    if (this.kind === 'daily') { recordDaily(store.daily, this.plan.key, this.score); L.streak = Math.max(L.streak, store.daily.streak); s.streak = store.daily.streak; }
    const before = this.stickersBefore ?? []; const after = earned(L, store.records); s.newStickers = after.filter(x => !before.includes(x.id)).map(x => x.id); this.stickersBefore = after.map(x => x.id);
    save(); return s;
  }
}
