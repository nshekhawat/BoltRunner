// The checks behind the graphics work, run on the real GPU through check.mjs. Nothing here is timed, so jobs run three at a time.
// usage: node perf/verify.mjs [smoke] [runs] [contrast] [readability] [memory] [turn] [lost] [shots=before|after] [--save]
//   smoke        every world on every tier, played by the autopilot: no exceptions, shader errors, warnings or 404s, and nothing a foot throws up rises above C.SPRAY_TOP
//   runs         what one run may not leave behind for the next: Slow-Mo, a power-up on the lane, a moving floor; whose beam it is; the break card
//   contrast     bolt.contrastTest() on High and Medium: the health pickup reaches 4.5:1 in every world, mood and palette
//   readability  bolt.readabilityTest() on every tier against perf/readability-baseline.json; --save records that file instead
//   memory       ten world switches on every tier: renderer.info.memory must come back to the same numbers
//   turn         every tier after the others and after the window changed its shape: still draws a picture, without a WebGL error
//   lost         the browser takes the GPU away and gives it back: the same picture as before, to the last pixel
//   shots=name   docs/gfx/<name>-*.jpg. Same seed and same tick every time, so two sets show the same scene
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2), WORLDS = ['desert', 'city', 'jungle', 'frostpeak'], TIERS = ['high', 'medium', 'low'], save = args.includes('--save');
const FREEZE = { desert: [3, 2557], city: [5, 2448], jungle: [9, 2220], frostpeak: [4, 2448] }; // world → [seed, tick]: the robot running, the next obstacle about ten units ahead
const BAD = /EXCEPTION|\[(error|warning|assert)\]|HTTP [45]|NETFAIL|TIMEOUT|no page target/;
let failed = false; const queue = [];
// One headless run. done(value, badLines) prints its own result.
const job = (name, query, code, done, extra = []) => queue.push(() => new Promise(next => {
  const p = spawn('node', ['check.mjs', '1', query, '--gpu', '--size=1280,807', '--timeout=100', `--eval=${code}`, ...extra]); let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', () => { const lines = out.split('\n'), bad = lines.filter(l => BAD.test(l)), e = lines.find(l => l.startsWith('[eval] ')); let v = null; try { v = JSON.parse(e.slice(7)); } catch { bad.push(e ?? '[eval] missing'); }
    if (bad.length) { failed = true; console.log(`✖ ${name}\n   ${bad.slice(0, 6).join('\n   ').slice(0, 1200)}`); } if (v) done(v, bad); next(); });
}));
const verdict = (ok, text) => { if (!ok) failed = true; console.log(`${ok ? '✔' : '✖'} ${text}`); };

if (args.includes('smoke')) for (const t of TIERS) for (const w of WORLDS) job(`smoke ${t} ${w}`, `bench=1&q=${t}&biomes=${w}&secs=8&seed=3`, `(async()=>{const S=bolt.spray,update=S.update;let top=0;S.update=(...a)=>{update.apply(S,a);for(let i=0;i<S.max;i++)if(S.life[i]>0&&S.kind[i]<3)top=Math.max(top,S.pos[i*3+1]+S.look[i*4]/2)};const r=await bolt.bench.done;return{n:Object.values(r.biomes)[0].frames,programs:bolt.renderer.info.programs.length,top}})()`, (v, bad) => bad.length || verdict(v.n > 60 && v.top > 0 && v.top <= 1.2, `smoke ${t} ${w}: ${v.n} frames, ${v.programs} programs, clean console, spray up to ${v.top.toFixed(2)} u (limit 1.2)`));
if (args.includes('runs')) job('runs', 'q=low&biome=desert', `(async()=>{const b=bolt,g=b.game,O=g.obstacles,out={},T=1/120,key=c=>dispatchEvent(new KeyboardEvent('keydown',{code:c}));b.renderer.setAnimationLoop(null);if(!g.ready)key('Space');
const run=()=>{g.setMode('kid');g.startRun();for(let i=0;i<600&&g.state!=='PLAYING';i++)g.tick(T);O.hold(true)},put=(t,x)=>{const o=O.spawn(t);o.userData.x=o.userData.px=x;return o},crash=()=>{g.shields=1;g.invuln=0;g.bubble=false;put('small',0.2);for(let i=0;i<30&&g.state==='PLAYING';i++)g.tick(T);return g.state==='CRASHED'};
run();put('power',14);for(let i=0;i<20;i++)g.tick(T);out['the beam of a power-up is not called HEALTH']=!g.tutorialDone&&g.timeScale===1;
run();g.activatePower('slowmo');put('pickup',14);for(let i=0;i<20;i++)g.tick(T);const beat=g.tutorialDone&&g.slowT>0;for(let i=0;i<140;i++)g.tick(T);out['Slow-Mo outlasts the first health beam']=beat&&g.slowT<=0&&g.power?.kind==='slowmo'&&g.timeScale<1;
run();g.activatePower('slowmo');const slow=g.timeScale<1,c=crash();out['a crash in Slow-Mo ends it']=slow&&c&&g.timeScale===1&&!g.power;
const moving=g.speed>0;document.getElementById('menubtn').click();const y=g.player.y;out['Menu after a crash stands still']=moving&&g.state==='MENU'&&g.speed===0&&y===0&&!O.active.length;
run();const p=put('power',30);b.switchBiome('city');const kept=O.active.includes(p)&&p.parent===b.scene;run();out['a power-up survives a change of world']=kept&&O.pools.power.length===1&&p.parent===b.scene;
run();g.sessionLimit=1;g.sessionT=1;g.tick(T);const card=g.onBreak;key('KeyP');const held=g.state==='PAUSED';document.getElementById('breakbtn').click();out['P does not start the game behind the break card']=card&&held&&g.state==='PLAYING';
return out})()`, v => { for (const [k, ok] of Object.entries(v)) verdict(ok, `runs: ${k}`); });
if (args.includes('contrast')) for (const t of TIERS.slice(0, 2)) job(`contrast ${t}`, `q=${t}`, 'bolt.contrastTest()', v => { for (const w of WORLDS) { const R = v.results.filter(r => r.biome === w), m = R.reduce((a, b) => (b.ratio < a.ratio ? b : a)); verdict(R.every(r => r.pass), `contrast ${v.tier} ${w}: ${R.length} cases, worst ${m.ratio}:1 (${m.phase}, ${m.palette})`); } });
const base = {};
if (args.includes('readability')) for (const t of TIERS) job(`readability ${t}`, `q=${t}`, `bolt.readabilityTest({raw:${save}})`, v => {
  if (save) { base[t] = v.results; console.log(`● readability ${t}: ${v.results.length} values recorded`); return; }
  for (const w of WORLDS) { const R = v.results.filter(r => r.biome === w), m = R.reduce((a, b) => (b.keep < a.keep ? b : a)), n = R.reduce((a, b) => (b.dL < a.dL ? b : a)); verdict(R.every(r => r.pass), `readability ${v.tier} ${w}: ${R.filter(r => r.pass).length}/${R.length} pass, lowest ${Math.round(m.keep * 100)} % of its baseline (${m.phase} ${m.type}: ${m.d} against ${m.ref}), least visible ${n.dL} L* (${n.phase} ${n.type}, floor 9)`); for (const r of R.filter(r => !r.pass)) console.log(`   ✖ ${r.phase} ${r.type}: ${r.d} against ${r.ref} = ${Math.round(r.keep * 100)} %, ${r.dL} L*`); }
});
if (args.includes('memory')) for (const t of TIERS) job(`memory ${t}`, `q=${t}&biome=desert`, `(async()=>{const o=[],ids=['city','jungle','frostpeak','desert'],rest=()=>new Promise(r=>setTimeout(r,250));for(const id of ids){bolt.switchBiome(id);await rest()}const m=()=>({...bolt.renderer.info.memory});for(let i=0;i<=10;i++){o.push([bolt.biome.def.id,m().geometries,m().textures]);bolt.switchBiome(ids[i%4]);await rest()}return o})()`, v => {
  const by = {}; let ok = true; for (const [w, g, x] of v) { if (by[w] && by[w] !== `${g}/${x}`) ok = false; by[w] ??= `${g}/${x}`; } verdict(ok, `memory ${t}: geometries/textures over ten switches ${v.map(r => `${r[0].slice(0, 2)} ${r[1]}/${r[2]}`).join(', ')}`); });
if (args.includes('turn')) for (const t of TIERS) job(`turn ${t}`, `q=${t}&biome=desert`, `(async()=>{const b=bolt,gl=b.renderer.getContext(),out=[];b.renderer.setAnimationLoop(null);const size=(w,h)=>{for(const[k,v]of[['innerWidth',w],['innerHeight',h]])Object.defineProperty(window,k,{value:v,configurable:true});dispatchEvent(new Event('resize'))};const mean=()=>{const{width:w,height:h}=gl.canvas,p=new Uint8Array(w*h*4);b.draw(26);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);let s=0;for(let i=0;i<p.length;i+=4)s+=p[i]+p[i+1]+p[i+2];return s/p.length*4/3};while(gl.getError());out.push([b.quality(),mean(),gl.getError()]);for(const[q,w,h]of[['low',900,700],['high',700,900],['medium',1280,720],['high',640,800]]){b.setQuality(q);out.push([b.quality(),mean(),gl.getError()]);size(w,h);b.setQuality(q==='high'?'medium':'high');out.push([b.quality(),mean(),gl.getError()])}return out})()`, v => {
  verdict(v.every(([, m, e]) => m > 60 && !e), `turn ${t}: mean brightness ${v.map(([q, m, e]) => `${q} ${m.toFixed(0)}${e ? ` (GL error ${e})` : ''}`).join(', ')}`); });
if (args.includes('lost')) for (const t of TIERS) job(`lost ${t}`, `q=${t}&biome=jungle`, `(async()=>{const b=bolt,gl=b.renderer.getContext(),X=gl.getExtension('WEBGL_lose_context'),rest=ms=>new Promise(r=>setTimeout(r,ms)),{width:w,height:h}=gl.canvas;b.renderer.setAnimationLoop(null);const look=()=>{const p=new Uint8Array(w*h*4);b.draw(26);b.draw(26);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);return p};const A=look();X.loseContext();await rest(300);X.restoreContext();await rest(500);const B=look();let s=0,d=0;for(let i=0;i<A.length;i++){if(i%4<3)s+=A[i]*4/3;d+=Math.abs(A[i]-B[i])}return{mean:s/A.length,diff:d/A.length,err:gl.getError()}})()`, v => {
  verdict(v.mean > 60 && v.diff < 0.01 && !v.err, `lost ${t}: picture ${v.diff.toFixed(3)} levels away from the one before (mean ${v.mean.toFixed(0)})${v.err ? `, GL error ${v.err}` : ''}`); });
const set = args.find(a => a.startsWith('shots='))?.slice(6);
if (set) { mkdirSync('docs/gfx', { recursive: true });
  const shot = (w, t, mood, name) => job(`shot ${name}`, `bench=1&q=${t}&biomes=${w}&secs=400&seed=${FREEZE[w][0]}&freeze=${FREEZE[w][1]}${mood === null ? '' : '&mood=' + mood}`, `new Promise(r=>{const t=setInterval(()=>{if(bolt.bench.frozen){clearInterval(t);setTimeout(()=>r({tick:bolt.bench.n,phase:bolt.world.phaseName}),700)}},20)})`, v => verdict(true, `shot docs/gfx/${set}-${name}.jpg (${v.phase}, tick ${v.tick})`), [`--shot=docs/gfx/${set}-${name}.jpg`]);
  for (const w of WORLDS) { shot(w, 'high', null, w); shot(w, 'high', 2, `${w}-dusk`); } shot('jungle', 'medium', 2, 'jungle-dusk-medium'); shot('jungle', 'low', 2, 'jungle-dusk-low'); }

if (!queue.length) { console.log('nothing to do: name at least one of smoke, contrast, readability, memory, turn, lost, shots=<name>'); process.exit(1); }
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await queue.shift()(); }));
if (save && Object.keys(base).length === 3) { writeFileSync('perf/readability-baseline.json', JSON.stringify(Object.fromEntries(TIERS.map(t => [t, base[t]]))).replace(/\{"biome/g, '\n{"biome') + '\n'); console.log('saved perf/readability-baseline.json'); }
process.exit(failed ? 1 : 0);
