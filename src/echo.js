// Echo Run: the course is a loop, and every lap you have finished runs beside you as an echo that repeats your real jumps. Pure (no three,
// no DOM) so the fairness and replay rules are unit-tested. Everything is keyed by DISTANCE along the loop, never by time: when a later lap
// is faster, an echo still takes off exactly where you did.
import { Player } from './physics.js';
import { CONFIG as C } from './config.js';

export const ECHO = {
  SLOT: 26, SLOTS: 11,          // u between obstacle slots, slots per loop (the loop is 286 u ≈ 22 s on the first lap)
  SPEED: 13, SPEED_STEP: 1, SPEED_MAX: 20, // u/s: first lap, added per lap, ceiling
  FIRST: 5, FILLED_MAX: 10,     // obstacles on lap 1; one more each lap up to this (one slot always stays empty to breathe)
  ECHOES: 3,                    // how many past laps run with you
  SYNC_TIME: 0.17,              // s either side of an echo's take-off that still counts as "together"
  SYNC_POINTS: 5,               // points per matched echo
  SYNCS_PER_HEART: 8,           // synced jumps that win a heart back
};
export const LOOP = ECHO.SLOT * ECHO.SLOTS;
const EASY = ['small', 'tall'], MORE = ['small', 'tall', 'wide'], ALL = ['small', 'tall', 'wide', 'flyer_low', 'flyer_tall'];

export class EchoRun {
  constructor(rng = Math.random) {
    this.rng = rng; this.loop = 0; this.s = 0; this.echoes = []; this.rec = []; this.cur = null; this.syncs = 0; this.meter = 0; this.nextSlot = 0; this.dist = 0;
    this.course = new Array(ECHO.SLOTS).fill(null);
    const pick = a => a[(rng() * a.length) | 0]; this.pick = pick;
    // Slots 0–2 stay empty at first: obstacles need SPAWN_X of runway. Lap 1 is spread out so its rhythm is easy to remember.
    this.order = [3, 5, 7, 9, 10, 1, 4, 8, 2, 6]; for (let i = 0; i < ECHO.FIRST; i++) this.course[this.order[i]] = pick(EASY);
  }
  get speed() { return Math.min(ECHO.SPEED_MAX, ECHO.SPEED + ECHO.SPEED_STEP * this.loop); }
  // Obstacle type to spawn at SPAWN_X now, or null. Slot k of lap n reaches the robot at distance n·LOOP + k·SLOT.
  next() {
    if (this.dist + C.SPAWN_X < this.nextSlot * ECHO.SLOT) return null;
    const lap = Math.floor(this.nextSlot / ECHO.SLOTS), k = this.nextSlot % ECHO.SLOTS; if (k === 0 && lap > 0) this.grow(lap);
    this.nextSlot++; return this.course[k];
  }
  grow(lap) { // one new obstacle per lap; when the loop is full, one old one changes instead
    const kinds = lap < 2 ? MORE : ALL, i = ECHO.FIRST + lap - 1;
    if (i < ECHO.FILLED_MAX) this.course[this.order[i]] = this.pick(kinds); else this.course[this.order[(this.rng() * ECHO.FILLED_MAX) | 0]] = this.pick(kinds);
  }
  // One simulation tick. dist = run distance, jumped = the player took off this tick, held = jump still held.
  // Fills out: { lap: bool, sync: matched echoes, heart: bool, echoJumps: [index…] }.
  tick(dt, dist, jumped, held, out) {
    out.lap = false; out.sync = 0; out.heart = false; out.echoJumps.length = 0; this.dist = dist;
    const lap = Math.floor(dist / LOOP);
    if (lap > this.loop) {
      this.loop = lap; out.lap = true; this.echoes.push({ id: lap - 1, jumps: this.rec, i: 0, player: new Player(), hold: 0 }); if (this.echoes.length > ECHO.ECHOES) this.echoes.shift();
      for (const e of this.echoes) e.i = 0; this.rec = [];
    }
    const s = this.s = dist - lap * LOOP;
    if (jumped) { // compare before replaying, and across the seam of the loop
      const w = ECHO.SYNC_TIME * this.speed; for (const e of this.echoes) if (e.jumps.some(j => { const d = Math.abs(j.s - s); return Math.min(d, LOOP - d) <= w; })) out.sync++;
      this.cur = { s, hold: 0, open: true }; this.rec.push(this.cur);
      if (out.sync) { this.syncs++; if (++this.meter >= ECHO.SYNCS_PER_HEART) { this.meter = 0; out.heart = true; } }
    }
    if (this.cur?.open) { if (held) this.cur.hold += dt; else this.cur.open = false; }
    for (let k = 0; k < this.echoes.length; k++) {
      const e = this.echoes[k], p = e.player;
      while (e.i < e.jumps.length && e.jumps[e.i].s <= s) { e.hold = e.jumps[e.i++].hold; p.pressJump(); }
      if (p.jumpHeld && (e.hold -= dt) <= 0) p.releaseJump();
      if (p.update(dt).jumped) out.echoJumps.push(k);
    }
  }
}
export const slotOf = s => Math.round(s / ECHO.SLOT) % ECHO.SLOTS;
