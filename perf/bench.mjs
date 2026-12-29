// Runs the deterministic benchmark (?bench=1) headless on the real GPU for every tier and writes a JSON report.
// usage: node perf/bench.mjs [--out=perf/current.json] [--tiers=high,medium,low] [--biomes=desert,city,jungle,frostpeak,journey] [--secs=60] [--jsecs=90] [--label=text] [--vsync] [--webgpu] [--against=perf/graphics-baseline.json]
// Default: vsync off (frame time = throughput; a fast GPU queues frames unboundedly, so isolated 100+ ms gaps there are queue flushes, not stutter).
// --vsync: real presentation timing; this is the mode for judging stutter (p99, max, Journey frameMax). Its GPU times follow the GPU's own clock: compare two builds by `work` (see src/bench.js).
// --against: also print every row against the graphics budgets, which are relative to that report. The viewport is a true 1280×720 (the window is 87 px taller).
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const args = process.argv.slice(2), opt = (k, d) => args.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const tiers = opt('tiers', 'high,medium,low').split(','), secs = +opt('secs', 60), biomes = opt('biomes', ''), out = opt('out', 'perf/current.json');
const jsecs = +opt('jsecs', secs * 1.5), against = opt('against', '');
const report = { date: new Date().toISOString(), label: opt('label', ''), vsync: args.includes('--vsync'), commit: spawnSync('git', ['rev-parse', '--short', 'HEAD']).stdout.toString().trim(), secs, tiers: {} };
for (const tier of tiers) {
  const q = `bench=1&q=${tier}&secs=${secs}&jsecs=${jsecs}${biomes ? '&biomes=' + biomes : ''}${args.includes('--webgpu') ? '&webgpu=1' : ''}`;
  process.stderr.write(`▶ ${tier} (${q})\n`); if (tier !== tiers[0]) spawnSync('sleep', ['5']); // let the previous Chrome exit fully
  const r = spawnSync('node', ['check.mjs', '1', q, '--gpu', '--size=1280,807', ...(args.includes('--vsync') ? [] : ['--uncapped']), ...(args.includes('--webgpu') ? ['--webgpu'] : []), '--eval=bolt.bench.done'], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: (secs * 9 + jsecs * 2 + 180) * 1000 });
  const line = r.stdout.split('\n').find(l => l.startsWith('[eval] '));
  if (!line) { console.error(r.stdout, r.stderr); process.exit(1); }
  report.tiers[tier] = JSON.parse(line.slice(7));
  const bad = r.stdout.split('\n').filter(l => /EXCEPTION|\[error\]|HTTP 4|NETFAIL/.test(l)); if (bad.length) console.error(bad.join('\n'));
}
if (report.tiers.medium) report.hardware = report.tiers.medium.hardware; else report.hardware = Object.values(report.tiers)[0].hardware;
writeFileSync(out, JSON.stringify(report, null, 1)); console.log(table(report)); if (against) console.log('\n' + budgets(report, JSON.parse(readFileSync(against, 'utf8'))));
if (out.startsWith('perf/')) { // append a compact line to the history
  const h = existsSync('perf/history.json') ? JSON.parse(readFileSync('perf/history.json', 'utf8')) : [];
  h.push({ date: report.date, commit: report.commit, label: report.label, tiers: Object.fromEntries(Object.entries(report.tiers).map(([t, r]) => [t, Object.fromEntries(Object.entries(r.biomes).map(([b, s]) => [b, { p50: s.frame.p50, p95: s.frame.p95, p99: s.frame.p99, low1: s.low1, cpu95: s.cpu.p95, calls: s.calls.p50 }]))])) });
  writeFileSync('perf/history.json', JSON.stringify(h, null, 1));
}
export function table(rep) {
  const rows = [['tier', 'biome', 'fps', '1% low', 'p50', 'p95', 'p99', 'max', 'cpu p50', 'cpu p95', 'gpu p50', 'gpu p95', 'work', 'calls', 'max', 'tris', 'heap 0→60', 'gc>5ms', 'geo/tex']];
  for (const [t, r] of Object.entries(rep.tiers)) for (const [b, s] of Object.entries(r.biomes)) rows.push([t, b, s.fps, s.low1, s.frame.p50, s.frame.p95, s.frame.p99, s.frame.max, s.cpu.p50, s.cpu.p95, s.gpu?.p50 ?? '-', s.gpu?.p95 ?? '-', s.work ?? '-', s.calls.p50, s.calls.max, s.triangles, s.heap ? `${s.heap.startMB}→${s.heap.endMB}` : '-', s.heap?.gcOver5ms ?? '-', `${s.memory.end.geometries}/${s.memory.end.textures}` + (s.journey ? ` J:${s.journey.transitions}t max${s.journey.frameMax}` : '')]);
  return grid(rows);
}
function grid(rows) { const w = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length))); return rows.map(r => r.map((c, i) => String(c).padEnd(w[i])).join('  ')).join('\n'); }
// The graphics pass's budgets: High is absolute, Medium and Low are relative to the baseline of the same world. Draw calls are the typical frame (p50).
// work (ms per frame at full clock, see Bench.work) has no budget; it shows what changed when the GPU's own timer moves with its clock.
export function budgets(rep, base) {
  const rows = [['tier', 'world', 'work', 'before', 'gpu p95', 'limit', '', 'draws', 'limit', '', 'frame p99', 'limit', '', 'journey max', 'limit', '']], ok = (v, max) => v <= max ? 'ok' : `OVER by ${+(v - max).toFixed(2)}`;
  for (const [t, r] of Object.entries(rep.tiers)) for (const [b, s] of Object.entries(r.biomes)) {
    const B = base.tiers[t].biomes[b], gpu = t === 'high' ? 15 : +(B.gpu.p95 + (t === 'medium' ? 2.5 : 0.5)).toFixed(2), calls = t === 'high' ? 160 : t === 'medium' && b !== 'city' ? 100 : B.calls.p50;
    rows.push([t, b, s.work ?? '-', B.work ?? '-', s.gpu.p95, gpu, ok(s.gpu.p95, gpu), s.calls.p50, calls, ok(s.calls.p50, calls), s.frame.p99, 16.9, ok(s.frame.p99, 16.9), ...(s.journey ? [s.journey.frameMax, 20, ok(s.journey.frameMax, 20)] : ['', '', ''])]);
  }
  return grid(rows);
}
