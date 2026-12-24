// Three small goals are always active; finishing one brings the next. Pure: the caller owns the saved state and supplies the run's numbers.
// run: true = must happen within one run; otherwise progress adds up over runs.
export const MISSION_BONUS = 400; // metres toward the next cosmetic unlock
export const MISSIONS = [
  { id: 'spark20', stat: 'sparks', n: 20, run: true, text: 'Catch 20 sparks in one run' },
  { id: 'clear15', stat: 'cleared', n: 15, text: 'Clear 15 obstacles' },
  { id: 'dist300', stat: 'score', n: 300, run: true, text: 'Score 300 in one run' },
  { id: 'echo2', stat: 'laps', n: 2, run: true, text: 'Finish 2 laps in Echo Run' },
  { id: 'near3', stat: 'near', n: 3, text: 'Get 3 close calls' },
  { id: 'daily1', stat: 'daily', n: 1, text: "Play today's Daily Run" },
  { id: 'combo12', stat: 'combo', n: 12, run: true, text: 'Clear 12 in a row' },
  { id: 'power2', stat: 'powers', n: 2, text: 'Use 2 power-ups' },
  { id: 'sync10', stat: 'syncs', n: 10, text: 'Jump in sync 10 times in Echo Run' },
  { id: 'clean400', stat: 'clean', n: 400, run: true, text: 'Run 400 m without a bump' },
  { id: 'spark150', stat: 'sparks', n: 150, text: 'Catch 150 sparks' },
  { id: 'dist900', stat: 'score', n: 900, run: true, text: 'Score 900 in one run' },
  { id: 'echo4', stat: 'laps', n: 4, run: true, text: 'Finish 4 laps in Echo Run' },
  { id: 'clear120', stat: 'cleared', n: 120, text: 'Clear 120 obstacles' },
  { id: 'near12', stat: 'near', n: 12, text: 'Get 12 close calls' },
  { id: 'combo30', stat: 'combo', n: 30, run: true, text: 'Clear 30 in a row' },
];
const byId = Object.fromEntries(MISSIONS.map(m => [m.id, m]));
export function ensure(st) { st.active = (st.active ?? []).filter(a => byId[a.id]); st.next ??= 0; while (st.active.length < 3) { const m = MISSIONS[st.next++ % MISSIONS.length]; if (!st.active.some(a => a.id === m.id)) st.active.push({ id: m.id, p: 0 }); } return st; }
const value = (a, run) => { const m = byId[a.id], v = run?.[m.stat] ?? 0; return Math.min(m.n, m.run ? v : a.p + v); };
export const view = (st, run) => ensure(st).active.map(a => ({ ...byId[a.id], p: value(a, run), done: value(a, run) >= byId[a.id].n }));
// End of a run: bank the progress, retire what is finished. Returns the finished missions.
export function finish(st, run) { const done = []; ensure(st); st.active = st.active.filter(a => { const m = byId[a.id], v = value(a, run); if (v >= m.n) { done.push(m); return false; } if (!m.run) a.p = v; return true; }); st.total = (st.total ?? 0) + done.length; ensure(st); return done; }
