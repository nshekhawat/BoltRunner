// Daily Run: one course per UTC day, the same for everybody. Pure and deterministic: world, mood and the obstacle sequence all come from the date.
export const dayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
export function mulberry32(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const hashDay = key => { let h = 2166136261; for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export function dailyPlan(key, biomes) { const r = mulberry32(hashDay(key)); r(); return { key, seed: hashDay(key + '/course'), biome: biomes[(r() * biomes.length) | 0], mood: (r() * 4) | 0 }; }
// Streak: playing on consecutive days counts up, a missed day starts again. d = store.daily (mutated).
export function recordDaily(d, key, score) {
  if (d.day !== key) { const prev = dayKey(Date.parse(key + 'T00:00:00Z') - 864e5); d.streak = d.day === prev ? (d.streak ?? 0) + 1 : 1; d.day = key; d.best = 0; }
  d.best = Math.max(d.best ?? 0, score); return d;
}
export const streakOf = (d, key) => (d.day === key || d.day === dayKey(Date.parse(key + 'T00:00:00Z') - 864e5)) ? d.streak ?? 0 : 0;
