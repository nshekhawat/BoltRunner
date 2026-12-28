// Persistence: one JSON blob under a versioned key. Bump CONFIG.STORAGE_KEY to reset everyone's saves.
import { CONFIG as C } from './config.js';
// Per world, the noise fields its build reads: made in a Worker ahead of time. These are for a first visit; a build that reads others corrects its list.
const noise = { desert: ['256|5|5|21|1', '256|3|4|22|1', '256|8|4|61|1'], city: ['256|6|4|91|1', '256|6|3|23|1'], jungle: ['256|5|4|51|1', '256|40|2|52|1', '256|3|4|53|10'], frostpeak: ['256|5|5|71|1', '256|9|5|73|1', '256|6|3|72|1'] };
const defaults = { best: 0, bestTime: 0, mute: false, mode: C.DIFFICULTY_DEFAULT, quality: null, records: {}, biome: 'desert', lifetime: { distance: 0, runs: 0, cleared: {}, biomeRuns: {}, combo: 0, powers: 0, night: 0, best: 0, bonus: 0, sparks: 0, laps: 0, syncs: 0, missions: 0, streak: 0 }, ghosts: {}, missions: {}, daily: {}, noise }; // records: per biome (+ 'journey') { best, bestTime, cleared, combo }; ghosts: best-run y samples per key
export const store = { ...defaults };
try { const j = JSON.parse(localStorage.getItem(C.STORAGE_KEY) || '{}'); Object.assign(store, j); store.lifetime = { ...defaults.lifetime, ...(j.lifetime ?? {}) }; store.records = j.records ?? {}; store.ghosts = j.ghosts ?? {}; store.noise = { ...noise, ...(j.noise ?? {}) }; } catch { /* corrupt or blocked storage: run with defaults */ }
export function save() { try { localStorage.setItem(C.STORAGE_KEY, JSON.stringify(store)); } catch { /* private mode etc. */ } }
