import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ECHO, LOOP, EchoRun } from '../src/echo.js';
import { Player } from '../src/physics.js';
import { DEFS, MIN_GAP_TIME } from '../src/spawn.js';
import { dailyPlan, mulberry32, recordDaily, streakOf } from '../src/daily.js';
import { ensure, view, finish, MISSIONS } from '../src/missions.js';
import { Spawner } from '../src/spawn.js';

const dt = 1 / 120, out = () => ({ echoJumps: [] });
// Drives a real run: jumpAt(loopPos, lap) decides when to press.
function drive(run, laps, press, hold = 0.25) { const p = new Player(), o = out(), log = []; let d = 0, held = 0, last = -99, hearts = 0, syncs = 0; while (d < laps * LOOP) { d += run.speed * dt; const s = d % LOOP, lap = Math.floor(d / LOOP); if (p.grounded && d - last > 12 && press(s, lap)) { p.pressJump(); held = hold; last = d; } if (held > 0 && (held -= dt) <= 0) p.releaseJump(); const e = p.update(dt); run.tick(dt, d, e.jumped, p.jumpHeld, o); if (o.heart) hearts++; if (o.sync) syncs++; for (const k of o.echoJumps) log.push({ k, s: run.s, lap }); } return { log, hearts, syncs }; }

test('echo course: slots are always clearable at the top speed, across the seam too', () => {
  assert.ok(ECHO.SLOT / ECHO.SPEED_MAX >= MIN_GAP_TIME, 'slot spacing below the fairness minimum');
  for (let seed = 0; seed < 300; seed++) { const r = new EchoRun(mulberry32(seed)); let d = 0, last = -1e9, n = 0; for (; d < LOOP * 14; d += 0.15) { r.dist = d; const t = r.next(); if (t) { assert.ok(DEFS[t] && !DEFS[t].pickup && !DEFS[t].speedMult && !DEFS[t].telegraph); assert.ok(d - last >= ECHO.SLOT - 0.2); last = d; n++; } } assert.ok(r.course.filter(Boolean).length === ECHO.FILLED_MAX && n > 60); }
});
test('the first obstacle gives the full runway', () => { const r = new EchoRun(mulberry32(3)); r.dist = 0; let t; for (let i = 0; i < 5; i++) t ??= r.next(); assert.equal(t ?? null, null); });
test('an echo takes off where the player did, even when later laps are faster', () => {
  const { log, syncs } = drive(new EchoRun(mulberry32(1)), 4, s => [80, 140, 200].some(a => s >= a && s < a + 0.3));
  const later = log.filter(l => l.lap >= 1); assert.ok(later.length >= 3 + 6 + 9 - 1, `echo jumps ${later.length}`);
  for (const l of later) assert.ok([80, 140, 200].some(a => Math.abs(l.s - a) < 1), `echo jumped at ${l.s}`); assert.equal(syncs, 9);
});
test('jumping elsewhere is not a sync, eight syncs win one heart, and only three echoes run', () => {
  assert.equal(drive(new EchoRun(mulberry32(1)), 2, (s, lap) => { const a = lap ? 170 : 100; return s >= a && s < a + 0.3; }).syncs, 0);
  const r = new EchoRun(mulberry32(1)), res = drive(r, 6, s => [80, 140, 200].some(a => s >= a && s < a + 0.3)); assert.equal(res.hearts, 1); assert.equal(r.echoes.length, 3);
});
test('daily: one plan per day, days differ, and the course is identical for two players', () => {
  const ids = ['a', 'b', 'c', 'd']; assert.deepEqual(dailyPlan('2026-12-25', ids), dailyPlan('2026-12-25', ids));
  const days = Array.from({ length: 60 }, (_, i) => dailyPlan(new Date(1.8e12 + i * 864e5).toISOString().slice(0, 10), ids)); assert.equal(new Set(days.map(d => d.biome)).size, 4); assert.equal(new Set(days.map(d => d.mood)).size, 4); assert.equal(new Set(days.map(d => d.seed)).size, 60);
  const course = () => { const s = new Spawner(mulberry32(days[0].seed)), o = []; let sp = 12, d = 0; for (let i = 0; i < 120 * 90; i++) { sp = Math.min(26, sp + 0.3 * dt); d += sp * dt; const t = s.tick(dt, sp, Math.floor(d), true, true); if (t) o.push(t + i); } return o; }; assert.deepEqual(course(), course());
});
test('daily streak: next day counts up, a gap restarts, same day keeps the best', () => {
  const d = {}; recordDaily(d, '2026-12-31', 50); recordDaily(d, '2027-01-01', 80); recordDaily(d, '2027-01-01', 60); assert.deepEqual([d.streak, d.best], [2, 80]); assert.equal(streakOf(d, '2027-01-02'), 2); assert.equal(streakOf(d, '2027-01-04'), 0); recordDaily(d, '2027-01-04', 5); assert.deepEqual([d.streak, d.best], [1, 5]);
});
test('missions: three active, totals carry over, per-run goals do not, finished ones are replaced', () => {
  const st = ensure({}); assert.equal(st.active.length, 3); assert.equal(finish(st, { sparks: 10, cleared: 10, score: 100 }).length, 0); assert.deepEqual(view(st).map(m => m.p), [0, 10, 0]);
  assert.deepEqual(finish(st, { sparks: 25, cleared: 5, score: 10 }).map(m => m.id), ['spark20', 'clear15']); assert.equal(st.active.length, 3); assert.equal(new Set(st.active.map(a => a.id)).size, 3); assert.equal(new Set(MISSIONS.map(m => m.id)).size, MISSIONS.length);
});
