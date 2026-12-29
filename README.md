# Bolt Runner

**Play it: https://bolt-runner-delta.vercel.app**

A friendly 3D endless runner in the spirit of the Chrome offline T-Rex game, built with
Three.js. The runner is a chunky robot called Bolt. Designed for a seven-year-old: three
shields instead of instant death, generous timing windows, a hard speed cap, and no scary
failure states.

| | |
|:---|:---|
| ![Sunset Canyon: Bolt at the top of a jump over a cluster of cacti, a low sun over eroded red mesas, long shadows across a rutted track](docs/desert.jpg)<br>**Sunset Canyon** — a cactus cluster, cleared at the top of the arc | ![Neon City: Bolt hurdling a delivery drone on wet asphalt at night, lit shopfronts mirrored in the wet pavement, cones of light under the street lamps](docs/city.jpg)<br>**Neon City** — rain, street lamps and a delivery drone to hurdle |
| ![Temple Jungle: Bolt above a boulder that rolls through a shallow ford, a low sun over a river that mirrors the sky, sunbeams between the trees](docs/jungle.jpg)<br>**Temple Jungle** — a boulder that rolls faster than the world scrolls | ![Frost Peak: Bolt jumping an icicle spike beside snowy pines, two sled ruts in the snow, mountain peaks in the haze](docs/frostpeak.jpg)<br>**Frost Peak** — an icicle spike between the pines |

Every picture of a run is reproducible: `sh docs/capture.sh` replays the same seeded runs and
freezes each one on the same frame.

v2 adds four selectable worlds (desert canyon, neon city, temple jungle, frost peak), a
Journey mode that runs through all of them, a health pickup that is recognisable in every
world, a full settings screen, and progression (records, cosmetics, ghost, power-ups,
sticker book, photo mode). No ads, purchases or accounts, and nothing about a player is stored
anywhere but their own browser. The only network requests are three.js at load and, on the
deployed site, an anonymous page-view beacon (see Analytics); opened on `localhost`, even that
is absent.

## Run it

No build step, no `npm install`. Serve the folder with any static server:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Three.js (`0.188.0`, pinned in the import map in `index.html`) is the only thing loaded from
the network, once, from jsDelivr. Every texture, model and sound is generated in code.

## Deploying

The game is static files, so any static host works. It is deployed on Vercel's free (Hobby)
tier; `vercel.json` sets the project to no framework, no build command and the repository root
as the output directory.

```sh
npx vercel deploy --prod --token "$VERCEL_TOKEN"
```

Two things about that setup are deliberate:

- **Nothing is cached beyond a revalidation** (`Cache-Control: public, max-age=0,
  must-revalidate` for every path). With no build step there are no hashed filenames, so a
  cached `src/main.js` served against a fresh `index.html` would break the import map. ETags
  still make repeat visits `304`s.
- **`.vercelignore` replaces `.gitignore`** for CLI uploads rather than adding to it, so `.env`
  is listed there explicitly. Without that line the file would be uploaded and served at
  `/.env`. The dev tooling and the README screenshots (`test/`, `perf/`, `docs/`, `check.mjs`)
  are excluded too: they belong in the repository, not on the site.

Every address in the game is relative, the Worker's (`src/noise-worker.js`) included, so the site
also runs from a sub-folder. Only the analytics script expects the root of a Vercel domain.

### Analytics

The deployed site counts page views with Vercel Web Analytics: no cookies, no `localStorage`, no
cross-site identifier, nothing that follows a visitor anywhere else. `index.html` appends
`/_vercel/insights/script.js`, which is a path Vercel serves from the deployment itself.

That is deliberately *not* `npm i @vercel/analytics`. The package exists to be bundled — it reads
`process.env.NODE_ENV` — and installing it would give this project its first `node_modules` and its
first build step, which is the one thing the whole codebase is arranged to avoid. What the package's
`inject()` does at runtime is append exactly that script tag, so the tag is the same feature without
the toolchain.

The tag is skipped on `localhost`, where the path does not exist: it would 404 into the console on
every local run and into `check.mjs`'s error report, where a real 404 needs to stand out. On any
other host of your own, that harmless 404 does appear. Turning analytics off is deleting the script
block at the foot of `index.html`.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Jump (hold for a higher jump) | Space, ↑, W (+ one remappable key) | Tap anywhere |
| Pause / resume | P, Escape | Leaving the page or opening the settings pauses; tap the overlay to resume |
| Browse worlds | ← → then Space / Enter | Swipe the cards, tap to pick |
| Mute | M | Speaker icon |

One-button play: on the select screen the highlight walks along by itself after a few
quiet seconds, so a single button (or tap) can pick a world and play.

Debug keys: `F` shows the frame-time panel (FPS, p50/p95 frame, CPU and GPU ms, render
scale, rolling graph); `F3` the debug overlay (`renderer.info` draw calls, triangles,
geometries, textures, programs, active obstacles, particles, pooled objects, ticks per
frame, render scale, tier, and the quality controller's log); `H` toggles wireframe
hitboxes; `D` cycles Kid / Normal / No-Fail on the title screen. URL parameters:
`?q=low|medium|high` forces a quality tier, `?biome=city` puts a world behind the title screen, `?bench=1`
runs the benchmark (see Performance), `?latency=1` measures press-to-pixel latency,
`?webgpu=1` renders with the WebGPU renderer (evaluation only, see
`perf/webgpu-report.md`).
`window.bolt` exposes `game`, `world`, `biome`, `river`, `spray`, `post`, `journey`, `perf`, `renderer`, `qc` (quality
controller), `quality()`, `switchBiome(id)`, `jumpMood(0–3)` (dawn, noon, dusk, night, without a blend),
`setQuality(tier)`, `draw(speed)` (one frame, blurred as at that speed), `contrastTest()` and
`readabilityTest()` in the console (the last one needs a local copy: its baseline in `perf/` is not on the deployed site).

## Worlds

![The world-select carousel: cards for Sunset Canyon, Neon City, Temple Jungle, Frost Peak and Surprise Me, with the robot standing on the highlighted card and an unlock progress bar underneath](docs/select.jpg)

The carousel builds the highlighted world in the background while you browse, so picking one
starts immediately. Each card carries that world's records, and the bar underneath tracks the
next cosmetic unlock. After a few quiet seconds the highlight walks along by itself, so a single
button can pick a world and play.

| id | World | Obstacles (small · tall · wide · flyer · hazard · chaser) |
|---|---|---|
| `desert` | Sunset Canyon | cactus · saguaro · cactus cluster · vulture · steam vent · tumbleweed |
| `city` | Neon City | traffic cone · hydrant + post box · oil drums · delivery drone · manhole steam · runaway trolley |
| `jungle` | Temple Jungle | mossy log · stone idol · fallen trunk · parrot flock · spore geyser · rolling boulder |
| `frostpeak` | Frost Peak | ice chunk · icicle spike · snow-buried car · snowy owl · cracking ice plume · snowball |

**The six archetypes keep identical hitboxes, spawn timing and clearance maths in every
world.** Only mesh, texture, colour, particles and sound change. Timing learned in the
desert transfers to the city.

| Archetype | Hitbox (w × h) | Action | Unlocks at |
|---|---|---|---|
| `small` | 0.9 × 1.0 | hop | 0 |
| `tall` | 0.8 × 1.9 | full jump | 0 |
| `wide` | 2.4 × 1.2 | full jump | 250 |
| `flyer` | 1.0 × 0.8 at 0.85 / 1.45 u | hop / full jump | 500 |
| `hazard` | 1.2 × 2.0, telegraphed 0.6 s | full jump (only while erupting) | 800 |
| `chaser` | 1.1 × 1.1, moves at speed × 1.15 | hop | 1000 |

**Journey** switches world every 700 points. The next world (textures, materials, obstacle
pools, compiled shaders) is built on idle callbacks during the previous segment — its noise
fields and ground maps come from a Worker first, so each idle step is a few milliseconds — then every new
mesh is drawn once, hidden, into 4×4 pixels so the swap frame compiles and uploads
nothing; the robot then runs through an enclosed gateway of light and the swap happens
while the view is enclosed (about 2 ms of scene operations). The gateway does not appear before that world is ready. With Mood on Auto each world keeps its own
fixed lighting (its `startPhase` preset), and the swap blends between them; a chosen mood holds in all of them.
Frame time is asserted during every transition (`console.assert` if a frame exceeds 20 ms;
`bolt.journey.frameMax` and `.log` hold the numbers).

### Echo Run

The road is a loop (286 u, about 22 s at first). Every lap you finish joins you as a hologram **echo** that repeats your
own jumps, up to three at a time. Coloured marks on the road show where each echo will take off: jump inside a mark
(±0.17 s) and you are in sync. Synced jumps score, play in harmony with the echoes, and every eighth one wins a heart back.
Each lap adds or changes one obstacle, gets a little faster and moves the time of day on. Echoes only help: they cannot
bump you, and a missed sync costs nothing.

Echoes are keyed by distance along the loop, not time, so they still jump in the right place when a later lap is faster.
They run the same `Player` physics as the robot. Obstacles sit on 26 u slots, which keeps the fairness gap even at the
mode's top speed (20 u/s); hazards and chasers are left out because they do not repeat predictably.

### Daily Run

One course per UTC day: world, mood and obstacle order all come from the date (`src/daily.js`). For a given difficulty the
order never depends on how the run is going, so power-ups and hearts also arrive on a fixed schedule. Playing on
consecutive days builds a streak. Nothing is sent anywhere; there is no leaderboard.

### The health pickup

![A health pickup ahead on the road at night: a bright white disc with a ring turning at its rim, a pink pool of light beneath it, and one of the three hearts in the HUD already lost](docs/pickup.jpg)

A constant recognition layer plus a decorative shell:

- Invariant everywhere: pulsing white → cyan core (0.27 u sphere), a spinning ring with
  knobs facing the camera, fixed height 1.2 u (always in the jump path), 1.2 Hz bob, a
  vertical light beam two seconds before arrival, the same chime and burst.
- Contrast guarantee: a backing plate behind the core, drawn with depth test off (visible
  through fog, rain, snow, dust). The plate is pure black or pure white depending on the
  measured luminance of what is actually behind the lane (the median of a 44×44 pixel block, read
  back once per pickup, when its beam telegraphs, and once after a world or mood change — a
  readback is a pipeline flush, so never on a timer — and asynchronous through a pixel-pack
  buffer either way). On High the last pass leaves the plate exactly as drawn: no light, glow or
  grain on top of it. A rim sprite around
  the plate and the beam carry the biome palette's complementary hue.
- Per-world shells never cross the core: brass fins (desert), open neon frame (city),
  crystal petals in glowing vine loops (jungle), ice rings with frost crystals (frost peak).
- `bolt.contrastTest()` renders every world in all four moods under every colour palette,
  through the same passes as the game and as blurred as it ever gets, samples the pixels behind
  the pickup and the pickup itself, and reports the median per-pixel WCAG contrast ratio. All
  64 combinations are at or above 4.5:1 on High and on Medium.
- First-seen tutorial beat: the first light beam of a session slows the world to 60 % for a moment
  (1.7 s) with a big "HEALTH" label. Any press skips it. A power-up's beam does not set it off.

## Settings

Everything on the settings screen persists in `localStorage` under `boltrunner.v2`.

- Gameplay: Kid / Normal / No-Fail practice (hits only cost points), starting speed.
- Visual: mood (each world's own time of day, or dawn / day / sunset / night everywhere; also on the select screen), quality tier, Reduce motion (no screen shake, camera pulses or motion blur, and the view does not widen with
  speed), Dynamic resolution (the render scale drops for a moment when frames are dropped),
  High-Contrast Mode (scenery desaturated 60 %, obstacles and pickup saturated; no motion blur,
  scenery bloom, grain, colour tint or light in the air),
  colourblind palettes (deuteranopia / protanopia / tritanopia), FPS, camera distance.
- Audio: music and SFX sliders, master mute.
- Controls: extra jump key, hold-to-jump sensitivity.
- Parent: break reminder at 15 / 30 / 45 minutes (pauses with a gentle card, never locks),
  Reset All Progress behind a confirm.

## Progression

- Per-world records on the select cards: best score and longest time.
- Cosmetics unlock by lifetime distance: paints, antenna toppers, trail colours. The select
  screen shows the next unlock and a progress bar. Nothing is for sale.
- Ghost: a translucent robot replays your best run in that world (y sampled at 10 Hz,
  stored per world). Toggle in settings.
- Power-ups (5–8 s, on-screen timer ring, never two at once, same beam telegraph):
  Shield Bubble, Slow-Mo, Rocket Boost.
- Characters: Bolt, Cubo, Pip and Tank share one rig and the same hitboxes; pick one on
  the title screen or in the robot panel.
- Sparks: strung along the arc of a good jump over every other obstacle, worth 2 points each.
- Goals: three small ones are always active (title and end cards); finishing one counts as 400 m toward the next unlock.
- Sticker book: lifetime numbers, obstacles cleared by type, and badges.
- Photo mode on pause: HUD hidden, drag to orbit, saves a PNG from the canvas.

## Adding a fifth biome

An environment is data. For the game two files change; the checks need to hear of it as well:

1. Create `src/biomes/<id>.js` exporting one object that satisfies the schema in
   `src/biomes/schema.js`. `validateBiome` runs at load time and throws a readable list of
   everything missing.
2. Import it in `src/biomes/registry.js` and add it to the array.
3. For the checks: add its rut distance to `RUT` in `test/ground.test.js`, add its id to `WORLDS` and `FREEZE` in
   `perf/verify.mjs`, and give it rows in `perf/readability-baseline.json` (`node perf/verify.mjs readability --save`
   records them, but for every world again, so keep the old rows of the others).

The contract (`SCHEMA` in `schema.js`):

```js
{
  id, displayName, tagline,
  palette:  { sky, fog, ground, accent, rim, obstacleTints[] },       // hex numbers
  lighting: { keyColor, keyIntensity, hemiSky, hemiGround, fogDensity, exposure, bloomThreshold, sunAz? },   // sunAz: azimuth of the sun in radians, for the moods that set none
  envGlow?: [hex, ...],                        // coloured panels baked into the environment (neon)
  startPhase,                                  // index into dayNight the world opens on
  dayNight: [dawn, noon, dusk, night],         // lighting presets: top, horizon, fog, sun, sunI, hemiSky, hemiGround, hemiI, env, elev, stars, shafts (light in the air), eyeLight, trail, cloud
                                               //   optional: aurora, cover (cloud amount), lamps (light cones, 0 to 1), fill (moonlight on obstacles only), sunAz. The camera sees azimuths from about 0.02 to 1.40: 0.5 puts the sun in the picture
  *makeMaterials(ctx),                         // generator: `yield` between expensive textures; returns the material bag M
  ground:   { *field(o, S), bump, levels,      // one height field for 10 × 10 u of ground: fill o.H (height), o.C (colour), o.Q (roughness). Everything else is derived from it (src/ground.js)
              surface: { relief?, swell?, gain?, damp?, wetTint?, mirror?, water? } },  // far hills (u), mounds right beside the track (u), brightness, how dark damp ground gets, tint of the water, wet-street reflection, a river beside the track
  lane:     { *field(o, W, H, w), bump, levels, width, turn? },  // the same for the strip along the lane (ruts, tread, road markings), with cover in o.A
  parallax: [ { makeLayer(ctx, M, i), speedFactor, y, z, len, front?, update?(layer, dt, t) }, ... ],  // ≥ 3, nearest first. front: how far the nearest begins in front of its z, for the motion blur
  props:    [ { make(ctx, M, i), every: [min, max], z: [min, max], scale?, cover?, shade?, gaps?, update?(g, dt, t) }, ... ],  // every: gap along the track (u). shade: height of the dark patch beneath. gaps: sunbeams fall through the gaps between these
  particles: { ambient: [ { count, color, size, vel, area: {x, y, z}, opacity?, texture?, sway?, scroll?, blink?, additive? } ],
               impact: { colors, n, speed, gravity, life }, breath?: { colors, every },
               ground: { soil, dry, wet, flood } },          // what a step throws up on each kind of ground: { colors, drops, clumps, mist }, and the colour of the dirt it leaves on the robot
  obstacles: { small, tall, wide, flyer, hazard, chaser },   // each { makeMesh(ctx, M, type), impact: timbre }
  pickup:   { makePickupShell(ctx, M) },
  audio:    { musicPreset, impactTimbre, footstepTimbre },
  robotAccent: { emissive, trailColor },
  chunkWeights?: { jump, timing, rhythm },     // how often each skill comes up here
}
```

`keyColor`, `keyIntensity`, `hemiSky`, `hemiGround`, `palette.fog`, `palette.obstacleTints` and `audio.impactTimbre` are
required but have no effect today: light and fog come from `dayNight`, impact sounds from each obstacle's `impact`.
`levels: [dry, wet]` says how high the water stands on dry and on wet stretches, in units of the height map; below 0 nothing
is ever wet. A third number sets how wide the border between wet and dry is (0.07 if left out; Frost Peak uses 0.28).
`shade: 0` means no dark patch.

`ctx` gives every factory `THREE`, mesh primitives (`prim.box/cyl/cone/sphere/plane/group`),
texture helpers (`tex.canvasTexture/cardTexture/heightToNormal/makeNoiseTexture/clone`, tracked for
disposal, and the plain functions `fbm/smooth/clamp255/mix`), `std`/`basic` material constructors, `cone` (the light of a
lamp), `puffy` (steam, dust), `shared` textures and materials, `S` (texture size), a seeded
`rnd(seed)`, and `viewDir` (the chase camera's direction, for camera-facing decor). Every mesh must wear a material from `M`.

Rules the engine enforces for you:

- Obstacle meshes are auto-scaled to the archetype box at build time. A warning is logged
  when more than 15 % scaling is needed (`bolt.game.obstacles.fit` lists the factors).
- Named children get archetype animation: `spin` (rotors), `flap` (wings, `userData.side`
  and `userData.base`), `roll` (wheels, `userData.r`), `plume` (hazard eruption),
  `flicker` (blinking part).
- `userData.noOutline` skips the rim outline (in `palette.rim`) for a mesh. Outlines are only drawn in High-Contrast Mode, except
  the thin one around the pickup's core and ring.
- `ctx.geo` has the natural shapes: `rock`, `range` (tileable mountain strip), `crown` / `tuft` / `conifer` (foliage cards),
  `ribbed`, `pebbles`, `log`, `wing`, `smoke`, `car`; `ctx.street` has the built ones (`house`, `tower`, `shopBay`, `pavement`, `furniture`, `lathe`, …). `ctx.leafy(map, { wind, glow })` is the matching foliage material, and `glow: [r, g, b]` is the colour of a leaf with
  the sun behind it. `cover: true` props are hidden on Low.
- Everything the instance creates is disposed on switch; `renderer.info.memory` returns to
  the same numbers.

One rule nobody checks for you: keep ambient particles behind or beside the lane (`area.z` ≤ −1.5). The thin dust of
Sunset Canyon is the one exception.

## Tuning

Every number lives in `src/config.js`, each with a comment. The ones that matter most:

| Constant | Default | Effect |
|---|---|---|
| `GRAVITY` / `JUMP_VELOCITY` | -55 / 19 | Full-hold apex ≈ 3.3 u, airtime ≈ 0.69 s |
| `JUMP_MIN_HEIGHT` / `JUMP_CUT_VELOCITY` | 1.0 / 8 | Variable jump (hold sensitivity setting changes the first) |
| `COYOTE_TIME` / `INPUT_BUFFER` | 120 ms / 150 ms | Forgiveness windows (coyote time has no effect yet: the track has no pits) |
| `SPEED_START` / `SPEED_ACCEL` / `SPEED_CAP` | 12 / 0.30 / kid 26, normal 34, nofail 26 | Difficulty curve |
| `HITBOX_SCALE` | kid 0.8, normal 0.9 | Collision boxes as a fraction of visual size |
| `GAP_FACTOR` | 1.4 | Minimum spacing = 1.4 × speed × airtime |
| `DAY_CYCLE_POINTS` | 700 | Journey: points per world. The light does not depend on it |
| `PICKUP_EVERY` / `POWER_EVERY` | 12 / 22 | Obstacles between pickups / power-ups |
| `TICK_RATE` / `MAX_ACCUM` | 120 Hz / 250 ms | Fixed simulation step and the accumulator clamp |
| `HITSTOP_MS`, `SQUASH_*`, `TRAUMA_*`, `SHAKE_MAX`, `ANTICIPATION_LEAD`, `FOV_PULLBACK`, `NEAR_MISS_*`, `PITCH_VARIATION` | see file | Game feel: every response is a number here, none is a vibe |
| `CHUNK_RULES` (`src/chunks.js`) | | Difficulty band, easy-after-hit cap, repeat/skill caps, rest beat cadence |

## Level generation and how fairness is enforced

Obstacles come from **authored chunks**, not per-obstacle randomness. `src/chunks.js` holds 30
short patterns (archetype + gap pairs, gaps in units of the minimum clearable spacing so they
are valid at every speed), each tagged with a difficulty 1–10 and a skill (`jump`, `timing`,
`rhythm`). Because hitboxes and physics are identical in every world, one library serves all
four; a world weights the skills (`chunkWeights` in its definition).

The `Spawner` in `src/spawn.js` draws from a weighted bag inside a difficulty band that
widens with score (`band = 1 + score / 110`), only from chunks whose archetypes are unlocked.
Rules: the same chunk never repeats within the last two; a skill tag never runs more than
twice; **after every hit the next chunk has difficulty ≤ 2**; a health pickup arrives on its
fixed cadence whenever a shield is missing (a Daily Run is the exception: its course is fixed, so no easy chunk
follows a hit and hearts come on schedule either way); a rest beat (an empty 1.5–2 s) lands every
~20 s. `checkChunks()` expands every chunk at every speed cap through the pattern validator at
load time and the game refuses to start if any fails.

`src/spawn.js` is pure JavaScript with no Three.js so it can be unit-tested:

- `canSpawn` works in the *time* domain, so a chaser that moves faster than the scroll can
  never close the gap behind a static obstacle. It remains the safety net under the chunks.
- `checkClearable` verifies every archetype's hitbox against the hop apex or full-jump apex
  for its declared action.
- `leadTime` is asserted at startup for every archetype at every speed cap.
- The tests drive the real `Spawner` for 10,000 sequences per world per difficulty, validate
  every arrival pattern, and check chunk coverage (every chunk of the band is reached, rest
  beats occur, the easy-after-hit and repeat rules hold).

```sh
node --test test/*.test.js      # 55 tests: physics + fixed tick, spacing maths, chunks, schema, game modes, ground maps, quality controller, noise cache, 4 worlds × 3 difficulties × 10,000 sequences
node check.mjs         # headless Chrome smoke test (console errors, 404s, screenshots)
node perf/verify.mjs smoke runs contrast readability memory   # every world: clean consoles, pickup contrast (High and Medium), obstacle readability, memory across ten world switches
```

The browser checks need Node 22 or newer, `python3` and Google Chrome in `/Applications` (on another system, change the path
in `check.mjs`). `docs/capture.sh` also uses `sips`, which only macOS has.

`check.mjs` options: `[seconds]`, `[query string]`, `--keys=Space,Space,ArrowRight`,
`--js="…"` (runs after the keys), `--eval="…"` (result printed, promises awaited),
`--shot=out.png` (or `.jpg`), `--size=W,H`, `--mobile` (Galaxy S24 Ultra viewport + touch),
`--touch` (drives a whole run by touch), `--gpu` (real GPU instead of SwiftShader, for
frame-time checks), `--uncapped` (vsync off), `--heap` (live allocations by call site at the
end: the leak hunter), `--cpuprofile` (self time by function), `--webgpu`,
`--timeout=seconds` (hard cap: a page that never answers prints its log and exits 3), `--url=https://host` (smoke-test a deployed site instead of this working copy — no local server
is started). Every run gets a free HTTP port and its own DevTools port (from Chrome's
`DevToolsActivePort` file), so runs can overlap and a stray Chrome can never be picked up by
mistake. WebGL's own errors are printed too: a broken framebuffer draws black and throws nothing.

`perf/verify.mjs` takes any of `smoke`, `runs` (what one run may not leave behind for the next), `contrast`, `readability`, `memory`, `turn` (tier changes and a window that changes
its shape), `lost` (the browser takes the GPU away and gives it back) and `shots=before|after`.
`readability` puts every obstacle on the lane in every world and mood, draws the frame with and without
it, and averages the difference in luminance over its silhouette. Each must keep at least 90 % of what
`perf/readability-baseline.json` holds from before the graphics pass; the dusk moods were rebuilt, so
they are held against that world's weakest baseline mood. And because 90 % of nearly nothing is nothing, every obstacle must
also differ by at least 9 steps of perceived lightness (L*, of 100). `readability --save` records that file again, all worlds
and tiers at once. Example verification commands:

```sh
node check.mjs 6 "q=low" --keys=Space --eval="JSON.stringify(bolt.contrastTest().pass)"
node check.mjs 10 --gpu --keys=Space --js="for(let i=0;i<10;i++)bolt.switchBiome(['city','jungle','frostpeak','desert'][i%4])" --eval="JSON.stringify(bolt.renderer.info.memory)"
node check.mjs 14 "q=medium" --gpu --url=https://bolt-runner-delta.vercel.app --keys=Space,Space,Space --shot=/tmp/live.png   # the deployed site
```

## Files

```
index.html          import map, canvas, CSS vignette, HUD, overlays (title, select, settings, robot, stickers, pause, photo, end)
style.css           HUD and card styles, perf panels
src/config.js       every tunable constant (physics, tick rate, difficulty, camera, game feel, look, performance)
src/main.js         renderer (WebGL / WebGPU eval), camera, tier appliers, warm-up, biome loading, journey hooks, settings hooks, the loop
src/quality.js      adaptive quality controller: tier + dynamic render scale policy
src/perf.js         frame/CPU/GPU ring buffers, percentiles, F panel, F3 overlay, latency probe, benchmark recording
src/bench.js        deterministic benchmark mode (?bench=1): autopilot, per-biome report
src/seed.js         seeded Math.random for benchmark determinism (imported first), and a second generator for everything cosmetic
src/game.js         state machine, latched input, fixed tick / frame split, scoring, shields, power-ups, ghost, records
src/physics.js      player jump controller (pure, tested)
src/spawn.js        archetype table, gap maths, pattern validator, chunk Spawner, checkChunks (pure, tested)
src/chunks.js       the 30 authored level chunks and the generator rules
src/merge.js        mergeStatic / doubleAlongX: static geometry → one mesh per material (+ merged outline)
src/noise.js        tileable fBm, noise cache, Worker prefetch, the list of fields that a build reads
src/noise-worker.js module Worker computing noise fields and ground maps off the main thread (nothing it imports may import three)
src/obstacles.js    pooled obstacle meshes fitted to archetypes, collision, health pickup recognition layer, power orb
src/journey.js      Journey scheduling, gateway of light, frame-time assertion
src/echo.js         Echo Run rules: looping course, echo replay, sync scoring (pure, tested)
src/echocrew.js     Echo Run visuals: instanced hologram robots and sync marks
src/daily.js        Daily Run plan and streak (pure, tested)
src/missions.js     the three active goals (pure, tested)
src/sparks.js       collectible sparks
src/select.js       run carousel: worlds, Surprise Me, Journey, Daily Run, Echo Run
src/settings.js     settings schema, DOM, persistence
src/cosmetics.js    paints, toppers, trails, unlock ladder
src/stickers.js     sticker definitions
src/palettes.js     pickup/heart colours incl. colourblind variants
src/robot.js        procedural robot rig, animations, cosmetics, ghost variant
src/world.js        lights, shadow map, sky shader (sun, moon, stars, aurora, clouds), baked sky environment, day/night blending, scrolling
src/ground.js       one height field per ground → colour, normal, roughness, occlusion and water, and wetAt() for the CPU (pure, tested)
src/textures.js     canvas textures, foliage cards, shared materials, the shared shader patch (haze, ground, leaves, wind, dirt, soft shadows, High-Contrast)
src/river.js        the river: its surface and its planar reflection
src/light.js        sunbeams between trees, light cones of lamps
src/post.js         tone curve and grade (every tier); High's chain: bloom, sun rays, blur paths, the last pass
src/fx.js           pooled particles; what feet and chasers throw up
src/audio.js        Web Audio synth SFX, impact timbres, music presets
src/hud.js          DOM HUD, power ring, sticker page
src/store.js        localStorage persistence (versioned key)
src/debug.js        contrast and readability tests
src/biomes/         schema.js, registry.js, index.js (loader/disposal), geo.js (eroded rock, mountains, foliage cards, car, wings, logs), street.js (houses, shops, street furniture), desert.js, city.js, jungle.js, frostpeak.js
test/               node:test unit tests
check.mjs           headless Chrome harness
perf/               bench.mjs (benchmark), verify.mjs (checks in the real game), baselines and results
docs/gfx/           before and after pictures of the graphics pass, and shapes-*: the same worlds in plain grey, old and new
```

## Performance

### Budgets (per frame, Medium tier, integrated graphics)

| Metric | Budget |
|---|---|
| frame time | p95 under 16.6 ms, p99 under 25 ms, 1 % low above 50 FPS |
| JS main thread | under 6 ms |
| draw calls | under 100 (every biome, shadow pass included) |
| GC pauses over 5 ms | zero during a 60 s run |
| heap / `renderer.info.memory` | flat between 0 s and 60 s; flat across ten biome switches |
| press-to-pixel latency | under 2 frames, measured (`?latency=1`) |
| Journey transition | never over 20 ms per frame |

### How the frame works

- **Fixed 120 Hz simulation** (`TICK_RATE`) on an accumulator clamped to 250 ms: physics,
  collision, spawning and scoring run in `Game.tick`; the render transform interpolates
  between the previous and current tick (`Game.frame`, `Obstacles.render`, the Journey gate),
  so the jump arc is bit-identical on every machine and motion is smooth at 144 Hz and at
  45 FPS. Input is polled per tick with latched press/release edges, so a tap between two
  ticks is never swallowed and never fires twice. Coyote time and the input buffer are
  counted down per tick (14 and 18 ticks at 120 Hz). Slow-mo scales the time fed to the accumulator;
  hit-stop starves it for 70 ms.
- **Zero allocation in the loop**: scratch vectors and state objects are module-level, the
  HUD only touches a DOM node when its value changes, robot/ghost/trail/world updates are
  plain loops, obstacle part animation uses lists cached at build time (no `traverse`).
- **Draw calls**: everything static is merged per material (`mergeStatic`): each obstacle
  and pickup shell is one mesh per material plus one merged back-face outline; each parallax
  layer is one mesh per material that holds two periods; all props of a world are merged into two bands that scroll with the
  ground (what stands there, and the ground cover that Low leaves out); clouds live in the
  sky shader; the parallax strips cast no shadow; sunbeams and light cones are hidden when off;
  the river's reflection is drawn only while water is in the picture; the sky is
  drawn after every other opaque object.
- **Programs are warmed** at biome apply and at every tier change: every pooled mesh is drawn
  once, hidden, into a 4×4 target (or a 4×4 scissor on the direct path). This removed the
  150–280 ms stalls on the first obstacle of each new type. Journey prepares the next biome
  with `compileAsync` first, then draws it part by part, one per idle slot, on a camera layer of its own.
  When Auto steps down in the middle of a run, the programs of the next tier are linked on idle time first.
- **Textures**: noise fields (the expensive part of every procedural texture) and the ground maps are computed in
  a module Worker. The list of fields that each world reads ships with the game (`src/store.js`), so a
  build (Journey, select screen) finds them ready and every idle step is a few ms. A build that
  reads other fields, because a texture was changed, corrects the saved list.
- **Fill rate**: only High uses a render-target chain (4× MSAA target with depth → bloom, sun rays at a
  quarter of the size, blur paths at half → one last pass that puts them together); Medium and Low draw
  straight to the canvas with browser MSAA. The vignette is CSS. Shadows: one directional light,
  2048 / 1024 px maps, off on Low; the robot has a blob shadow on every tier. `shadowMap.autoUpdate` stays on because the whole world scrolls every frame — a
  frozen shadow map would be visibly wrong within one frame. Particles write no depth: sparks, rain and
  fireflies are additive; what feet throw up, dust, snow and leaves are blended normally. The pickup's background
  readback (a pipeline flush) happens once per pickup telegraph, at the start of a run and after a world or mood change,
  never on a timer.
- **Adaptive quality** (`src/quality.js`): one controller owns tier (shadows, post chain,
  particle budget, parallax layer count, pixel-ratio cap) and dynamic render scale
  (1 → 0.85 → 0.7). If p95 exceeds 1.5× the display frame for 2 s it lowers the render scale
  when GPU-bound or steps the tier when CPU-bound; after 5 s clean it raises the scale. A
  scale that fails within 10 s of being raised is not tried again until the run pauses or the world
  changes, so a GPU at its limit does not swing between two sizes. Tiers
  never change more than once per 5 s, never during a Journey transition, never when the user
  picked a tier; every change is logged to the F3 overlay with its reason.
- **Audio**: one lookahead scheduler (25 ms interval, 120 ms ahead on the `AudioContext`
  clock); AudioParam automation for the mood filter runs at 10 Hz, not per frame.

### How it looks real on that budget

The picture to aim for is late afternoon in a real place: a low warm sun ahead of the robot, long soft shadows across the track, leaves lit from
behind, a river holding the sky. Sunset Canyon and Temple Jungle open like that, Neon City at night and Frost Peak at noon; the setting
Mood gives any hour to any world. All of it is generated in code. Most of it lives in the normal materials (`patch()` in `src/textures.js`
adds to three's own shaders), so every tier gets it without an extra pass; only High adds full-screen passes (`src/post.js`).

**Shapes come first.** Every world, obstacle and the robot is modelled so that it still reads in plain grey, with no colour, texture or light effect
to help it: windows are set into the wall and have sills, a shop has a room behind its glass, the robot has joints, boots and hands, and the land
rises and falls beside the track. A texture only adds what is too small to model. Look at a new shape in grey before colouring it. Two rules keep the
game itself out of it: the ground stays exactly flat within `FLAT` (2.4 u, `src/ground.js`) of the lane, and an obstacle is always fitted to the box
of its archetype, so jumps and collisions do not depend on how it looks.

| | Feature | Where | High | Medium | Low |
|---|---|---|---|---|---|
| 1 | Noise: wet and dry ground, dirt on the robot | `field()` in each world's file, `src/ground.js`; `soil()` in `src/textures.js`, amounts from `Robot.soil()` in `src/robot.js` | yes | yes | yes |
| 2 | Normal maps with real ruts | `derive()` in `src/ground.js` | 512 px | 512 px | 256 px |
| 3 | Roughness that agrees with height and water | `derive()`, `WET_GLSL` in `src/ground.js` | yes | yes | yes |
| 4 | Ambient occlusion | `derive()` in `src/ground.js`; soft dark patches: `groundShade()` in `src/biomes/geo.js`, `decals` in `src/obstacles.js` | yes | yes | ruts, and the robot's own patch |
| 5 | Sky as HDR light | `SKY_FRAG`, `bakeEnvironment()` in `src/world.js` | yes | yes | yes |
| 6 | Long soft shadows | `setShadows()`, `placeSun()` in `src/world.js`; 16 taps in `src/textures.js` | 2048 px | 1024 px, 5 taps | off |
| 7 | River | `src/river.js` | half resolution | quarter, sky and two layers | sky only |
| 8 | Leaves lit from behind | `leafy({ glow })`, `patch()` | yes | yes | weaker |
| 9 | Mud, water, dust, snow | `Spray` in `src/fx.js` | all | all | 40 % |
| 10 | Light in the air | `RayPass` in `src/post.js`, `src/light.js` | rays, beams, lamps | beams, lamps | off |
| 11 | Motion blur | `FinalPass` in `src/post.js` | yes | off | off |
| 12 | Grade | `CustomToneMapping` in `src/post.js`; bloom and grain in the last pass | all | tone curve | tone curve |

- **One light story.** Each mood sets the sun's place once (`sunAz`, `elev`), and the visible sun, key light, shadows, haze, rays and the
  sky baked into the environment map all follow it. The key light never stands lower than 0.2 rad, so a shadow is at most five times as
  long as its object is tall. When the mood changes, the newly baked sky is laid over the old one level by level while the light blends.
- **One height field per ground** (`src/ground.js`). Colour, normal, roughness and occlusion are all derived from it, so a rut is dark,
  dented, wet and shiny in the same place. Water stands where the ground lies lower than a slowly varying water level; `wetAt(x, z)` gives
  the same answer to the CPU, which is how a step knows whether to throw up dust, mud or water.
- **The ground stays flat where the game happens**: within 14 u of the lane, or 6 u in a world with a river, whose bed is carved beyond that.
  Hills and river bed rise and fall in the vertex shader, so gameplay never changes.
- **River** (`src/river.js`, Temple Jungle): `ground.surface.water` in a world's file shapes the bed, the banks and two shallow fords per 200 u. High and
  Medium draw the scene a second time as seen from below the water, only the rows that show it, and only while it is in the picture. The reflection is
  stretched away from the far bank (`RIVER_LIFT`): a true mirror would show trunks and haze from this camera, never the sky. From the game's own
  cameras the robot cannot appear in it, because the water lies behind the robot.
- **Wet street**: the nearest building strip is drawn again upside down under a see-through road. No render target.
- **Haze before tone mapping** (`FOG_GLSL`), thicker near the ground and tinted toward the sun. Scenery meets the sky at the same colour
  on every tier.
- **Foliage** is alpha-tested cards with volume normals, dark insides and vertex-shader wind.
- **Motion blur follows the scroll, not the camera.** The camera stands still and the world moves along one axis, so a pixel's streak follows
  from its place and depth alone. The shutter is fixed at 1/120 s, whatever the frame rate. Everything that stands on the track (robot,
  obstacles, pickups, sparks, echoes, the ghost) is left out, both as a blurred pixel and as a sample. Only the steam of a hazard is not: it is
  too soft to have a depth, so it blurs a few pixels along with what is behind it.
- **Readability first.** Obstacles never glow, no light in the air falls on them, their shadows and patches stay lighter than they are, and
  `perf/verify.mjs readability` measures all of it. In a night too dark for them they catch some moonlight that nothing else gets (`fill`).
  Sparks have a dark edge, or gold would melt into gold at sunset. Dirt hides at most half of a boot (`DIRT_COVER`).
- An obstacle that hits the robot is knocked away in a tumble (a hazard, which stands in the ground, is not). It is cosmetic; the collision is
  already resolved.

### Results of the graphics pass

December 2026, Apple M3, headless Chrome with the real GPU and vsync, 1280×720, 20 s per world and 75 s of Journey. "Before" is the build
this pass started from (`perf/graphics-baseline.json`), "now" is `perf/graphics.json`. A number in bold is over its limit.

| | GPU work per frame, before → now | GPU p95 with vsync, before → now (limit) | draw calls, before → now (limit) | frame p99 / longest |
|---|---|---|---|---|
| High, Sunset Canyon | 3.9 → 3.5 ms | 12.1 → **16.6** ms (15.0) | 95 → 63 (160) | 16.8 / 16.8 ms |
| High, Neon City | 3.6 → 3.5 ms | 12.6 → **17.0** ms (15.0) | 131 → 96 (160) | 16.8 / 16.8 ms |
| High, Temple Jungle | 3.8 → 6.0 ms | 16.6 → **19.2** ms (15.0) | 118 → 115 (160) | 16.8 / 16.8 ms |
| High, Frost Peak | 4.1 → 3.7 ms | 19.3 → **18.2** ms (15.0) | 93 → 60 (160) | 16.8 / 16.8 ms |
| High, Journey | – | 18.6 → **18.7** ms (15.0) | 100 → 69 (160) | 16.8 / 16.8 ms |
| Medium, Sunset Canyon | 1.0 → 1.6 ms | 5.5 → 6.5 ms (8.0) | 81 → 51 (100) | 16.8 / 16.8 ms |
| Medium, Neon City | 0.9 → 1.6 ms | 5.7 → 6.3 ms (8.2) | 118 → 85 (118) | 16.8 / 16.8 ms |
| Medium, Temple Jungle | 1.1 → 2.4 ms | 6.3 → **9.4** ms (8.8) | 104 → 79 (100) | 16.8 / 16.8 ms |
| Medium, Frost Peak | 1.2 → 1.9 ms | 7.2 → 7.8 ms (9.8) | 79 → 49 (100) | 16.8 / 16.8 ms |
| Medium, Journey | – | 8.4 → 8.5 ms (10.9) | 86 → 57 (100) | 16.8 / 16.8 ms |
| Low, Sunset Canyon | 1.2 → 1.2 ms | 7.2 → 3.9 ms (7.7) | 58 → 32 (58) | 16.8 / 16.8 ms |
| Low, Neon City | 1.0 → 0.9 ms | 7.4 → 2.9 ms (7.9) | 87 → 57 (87) | 16.8 / 16.8 ms |
| Low, Temple Jungle | 1.2 → 1.3 ms | 7.5 → 5.4 ms (8.0) | 70 → 43 (70) | 16.8 / 33.4 ms |
| Low, Frost Peak | 1.5 → 1.3 ms | 5.0 → 5.3 ms (5.5) | 58 → 32 (58) | 16.8 / 16.8 ms |
| Low, Journey | – | 4.6 → **5.6** ms (5.1) | 61 → 35 (61) | 16.8 / 16.8 ms |

- **What the pass costs is the first column**: the time one frame takes with the GPU at full clock. It repeats far better than the p95, mostly within a
  few percent; the widest gap was Temple Jungle on High, which read 5.2 ms on another run of nearly the same code.
- **GPU p95 with vsync follows the clock the GPU picks for itself, not the work**, so a miss in that column does not mean a slower build, nor a hit a
  faster one. The untouched old build, measured twice on one day, read 21.7 and 12.6 ms in Sunset Canyon, 20.6 and 11.2 ms in Neon City.
- **The cuts planned for High were tried** one after the other: reflection at a quarter of the size instead of half, sun rays at an eighth instead of a
  quarter, 5 shadow samples instead of 16, 4 blur samples instead of 8. All four together save 0.4 ms of work in Temple Jungle and nothing that can be
  measured elsewhere, and the p95 did not follow them. So the full quality stays, and the misses stand as measured. The four numbers are
  `RIVER_SCALE`, `RAY_SCALE`, `SHADOW_TAPS` and `BLUR_TAPS` in `src/config.js`.
- Medium in Temple Jungle and Low in Journey are 0.6 ms over their p95 limits. Low dropped one frame (33.4 ms) in 20 s of Temple Jungle; no frame of the
  three Journeys took longer than 16.8 ms.
- Pictures of the same moments are in `docs/gfx/`: `before-*` and `after-*` are whole scenes, `pair-*` shows one feature, the old build on the left.

What each feature costs on High, at full clock, in the most expensive scene (Temple Jungle at dusk with everything in view), found by leaving out
one at a time; differences below 0.1 ms are noise:

| Feature | ms per frame |
|---|---|
| Ground and lane: noise, normals, roughness, ruts, water (1 to 4) | 1.0 (the old ground: 0.3) |
| Dark patches under things (4) | under 0.1 |
| Sky as light (5) | nothing per frame: baked once per world and mood |
| Shadow map (6) | 0.3 (before: 0.4) |
| 16 shadow samples instead of 5 (6) | 0.4 |
| River with its reflection (7) | 0.4 |
| Leaves lit from behind (8) | under 0.1 |
| Mud, water, dust, snow (9) | under 0.1 |
| Sun rays, beams, lamps (10) | under 0.1 |
| Motion blur at top speed (11) | 0.3 |
| Bloom (12) | under 0.1; tone curve and grain are part of the last pass and were not measured apart |
| **The whole frame** | **4.8 (before: 3.7)** |

### Results of the shapes pass

December 2026, the pass after the graphics pass, against the build before it, both measured on the same evening. Apple M3, 1280×720, vsync, 6 s per
world. `work` is ms per frame at the GPU's full clock, old / new; no frame took longer than 16.8 ms in either, in Journey and Echo Run (new build) neither:

| | desert | city | jungle | frost |
|---|---|---|---|---|
| High | 3.5 / 3.8 | 3.5 / 4.3 | 5.0 / 5.5 | 3.7 / 4.0 |
| Medium | 1.6 / 1.8 | 1.6 / 2.4 | 2.4 / 2.8 | 1.8 / 2.2 |
| Low | 1.1 / 1.3 | 0.9 / 1.5 | 1.5 / 1.7 | 1.2 / 1.4 |

- The worlds draw 1.3 to 2 times as many triangles as before in nature and 4 times as many in Neon City. `mergeStatic` now shares corners between
  triangles (`weld()` in `src/merge.js`), which cuts the vertices by a third to a half.
- Draw calls stay within budget on every tier. The GPU p95 does not: High is over its 15 ms in every world, as it already was, and Medium is about
  1.5 to 2 ms over its limit in Neon City and Temple Jungle.
- In `docs/gfx/`, `shapes-*` show each world in grey and in colour, the old build on the left.

### Results of the realism pass

December 2026, the pass before this one, against the build before it. Apple M3, vsync, 5 s per world. GPU p50 / p95 ms; no frame
over 16.8 ms in either:

| | desert | city | jungle | frost |
|---|---|---|---|---|
| Medium, 2560×1440, before | 5.8 / 8.5 | 5.6 / 9.8 | 5.4 / 9.9 | 5.3 / 8.8 |
| Medium, 2560×1440, after | 6.3 / 10.8 | 7.6 / 12.9 | 7.7 / 10.7 | 5.9 / 9.7 |
| High, 1280×720, before | 7.4 / 12.4 | 10.3 / 13.5 | 7.5 / 11.7 | 7.3 / 13.3 |
| High, 1280×720, after | 8.0 / 12.2 | 12.1 / 13.6 | 8.8 / 13.0 | 8.4 / 14.1 |

An integrated GPU still has not been measured, in any of the passes.

### Running the benchmark

```sh
node perf/bench.mjs                       # all tiers, 4 biomes × 60 s + Journey 90 s, vsync off → perf/current.json
node perf/bench.mjs --vsync               # real presentation timing: the mode for judging stutter (p99, max, Journey)
node perf/bench.mjs --vsync --secs=20 --out=/tmp/x.json --against=perf/graphics-baseline.json   # and every row against the graphics budgets
node perf/bench.mjs --tiers=medium --secs=20 --biomes=city,jungle --out=/tmp/x.json
node perf/bench.mjs --webgpu --tiers=medium --secs=20
node check.mjs 60 "bench=1&q=low&secs=300&biomes=city" --gpu --uncapped --heap       # leak hunt
node check.mjs 30 "bench=1&q=medium&secs=300&biomes=jungle" --gpu --uncapped --cpuprofile
```

Without `--out` every run overwrites `perf/current.json`.

`?bench=1` seeds `Math.random`, drives the robot with an autopilot (full jump half an airtime
before the nearest obstacle), plays No-Fail so the workload is identical every run, records
every frame for exactly 60 s of PLAYING per biome (Journey 90 s), and reports percentiles:
p50/p95/p99/max frame time, 1 % low FPS, CPU p50/p95/p99, GPU p50/p95 (timer query), draw
calls, triangles, heap at 0 s and 60 s after a forced GC, GC events (heap drops) and how
many coincided with a frame over 5 ms, `renderer.info.memory` at start and end, Journey
transition count and worst frame. `work` is the time for one frame at the GPU's full clock: the number to compare two
builds by. `?bench=1` also takes `jsecs`, `seed`, `mood=0..3`, `freeze=N` (stop on that tick, for pictures) and the runs `echo` and
`daily` among its `biomes`. Two modes matter:

- **vsync off** (default): frame time = throughput. A fast GPU queues frames without bound,
  so isolated 100+ ms gaps with ~1 ms of CPU are queue flushes, not stutter, and GL calls
  absorb GPU back-pressure (CPU numbers inflate when the GPU is the bottleneck).
- **`--vsync`**: real presentation. On a 60 Hz headless display every clean frame reads
  16.7 ms, so p50/p95 pin there and only spikes, max and 1 % low carry information. Its GPU times follow the
  GPU's clock, which drops until the work just fits: the same build can read 12 ms on one run and 24 on the next.

### Results of the v3 performance pass

September 2026, before the realism and graphics passes, whose milestones have names of their own. Apple M3, Chrome headless
with the real GPU, a 1280×720 window (the picture itself 1280×633). `perf/baseline.json` is v2.1
(vsync off, 60 s); `perf/current.json` is the finished v3 pass. Medium tier, per milestone
(20 s runs for the intermediate rows, vsync off):

| Milestone | draw calls (desert / city / jungle / frost) | CPU p95 ms | GPU p50 ms | worst frame ms | 1 % low FPS |
|---|---|---|---|---|---|
| v2.1 baseline (60 s) | 172 / 210 / 445 / 477 | 4.8 / 5.4 / 6.6 / 6.8 | 3.1 / 3.4 / 3.6 / 3.4 | 161 / 90 / 70 / 58 | 46 / 48 / 44 / 47 |
| M3 fixed timestep | — | 3.2 / — / 4.3 / — | | | 65 / — / 85 / — |
| M4 draw-call collapse | 66 / 92 / 81 / 70 | 3.1 / 3.1 / 3.2 / 3.8 | 2.8 / 2.8 / 2.6 / 3.1 | 222 / 153 / 188 / 216 | 33 / 41 / 31 / 25 |
| M5 warm-up, worker noise, hygiene | 65 / 92 / 82 / 69 | 3.0 / 3.1 / 3.6 / — | | 6.8 / 7.7 / 14 / — | 173 / 172 / 158 / — |
| M6–M9 fill rate, controller, juice, chunks | 62 / 92 / 81 / 68 | 2.6 / 2.6 / 2.7 / 2.5 | 1.6 / 1.6 / 1.1 / 1.2 | 114 / 86 / 83 / 98 | 140 / 189 / 203 / 230 |
| **v3 final (60 s, `perf/current.json`)** | 63 / 91 / 81 / 70 | 2.9 / 2.6 / 2.6 / 2.5 | 1.4 / 1.3 / 0.9 / 0.8 | 394 / 81 / 66 / 67 | 111 / 239 / 172 / 215 |

Definition-of-done run with **vsync** (`perf/current-vsync.json`, 60 s per biome + 90 s Journey, all
three tiers): every one of the 15 tier × biome combinations reports frame p50 / p95 / p99 / max =
16.7 / 16.7 or 16.8 / 16.8 / 16.8 ms, 1 % low 59.5 FPS, zero frames over 25 ms, zero GC frames over 5 ms,
`renderer.info.memory` identical at 0 s and 60 s, Journey worst frame 16.8 ms across two
transitions. CPU p95 is 2.8–3.4 ms on every tier; GPU p50 is 1.5–1.9 ms (Low), 2.1–2.6 ms
(Medium), 6.5–9.3 ms (High, at that time bloom + 1024 px shadows). Draw calls: 52–77 (Low), 64–91 (Medium),
78–104 (High; the bloom chain alone is 12).

(The M4 worst frames are the first-draw shader stalls that M5 removed; the M6–M9 worst
frames are uncapped queue flushes — with vsync the same runs have no frame over 16.8 ms.)
Journey with vsync: 90 s, two transitions, worst frame 16.8 ms, swap 2.2 ms.

The v2.1 baseline **with vsync** (`perf/baseline-vsync.json`) is the honest comparison, and it
shows what this hardware hides: on the M3 the old build already presented cleanly at 60 Hz
(p99 16.8 ms everywhere, a handful of 33 ms frames, Journey worst 16.8 ms — the 66–116 ms
transition frames in the uncapped baseline were queue flushes). What changed is headroom, which
is the whole story on an integrated GPU that has a quarter of this one's fill rate:

| Medium tier, vsync, 60 s | v2.1 | v3 |
|---|---|---|
| GPU per frame p50 (desert / city / jungle / frost) | 5.0 / 5.2 / 5.3 / 5.2 ms | 2.1 / 2.4 / 2.6 / 2.4 ms |
| draw calls | 176 / 209 / 445 / 492 | 64 / 91 / 79 / 68 |
| CPU p95 | 3.5 / 3.9 / 4.0 / 4.3 ms | 3.1 / 3.3 / 3.4 / 3.0 ms |
| frames over 25 ms in 60 s | 1 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| High tier GPU p50 | 9.6 / 10.6 / 10.6 / 10.6 ms | 8.9 / 9.3 / 6.5 / 6.7 ms |

At four times the per-pixel cost, v2.1 Medium would sit at ~20 ms of GPU time per frame on an
integrated part and v3 at ~10 ms; that is the difference between the p95 budget and a
permanently dropped frame. **This has not yet been measured on such a device** — the
benchmark is ready for it (`node perf/bench.mjs --vsync`). Press-to-pixel: 1 frame (`?latency=1`, keydown to render
submit 4–20 ms at 60 Hz). Heap: the sampling profiler finds no per-frame retention in game
code; the remaining slow growth (~0.1 MB/s, flattening) is V8 code/feedback space attributed
to three.js internals. `renderer.info.memory` returns to identical numbers every cycle of
four biome switches (it drifted before: three's shared shadow depth material re-uploaded a
disposed texture through a stale `map` uniform; a permanent shadow sentinel fixes it).

### What from the standard checklist does not apply here

This game generates every asset in code. Do not re-add:

- **KTX2 / Basis, Draco / Meshopt** — there are no texture or model files to compress.
- **Baked lightmaps** — no external tooling; lighting is three lights and a sky shader.
- **`LOD` swapping** — geometry is built in code: 80,000 (city) to 240,000 triangles (desert) a frame on Medium, shadows and the
  river's reflection included. The cost was draw calls and fill rate, never vertex count.
- **A frozen shadow map** (`shadowMap.autoUpdate = false`) — the world scrolls every frame.
- **A texture atlas / material family consolidation** — after merging, a biome renders in
  50–90 draw calls on Medium with 30–40 textures resident; texture binds are not on the profile.
- **A vignette pass** — it is a CSS gradient (not in photo-mode PNGs, by design).

Applied from that checklist: draw-call reduction, DPR cap (2 desktop, 1.5 touch, 1 on
Low, times the dynamic render scale), shadow discipline, `matrixAutoUpdate = false` for
static objects, object pooling, transparency/overdraw control, disposal.

### Quality tiers

High (2048 px shadows with 16 samples, half-resolution river reflection, bloom, sun rays, motion blur and grain through a
4× MSAA target, all particles, all layers), Medium (1024 px shadows, quarter-resolution river reflection, sunbeams and lamp
cones, direct render with browser MSAA, no post), Low (no shadows, direct render, the river mirrors only the sky, no light in the
air, 40 % particles, two parallax layers, no ground cover, contact shade or street reflection, ground maps at half the size, pixel ratio 1).
Wet ground, ruts, leaf glow, the sky's light and the tone curve are on all three. Auto picks a tier from the GPU string
and a one-second FPS probe; the controller above adapts from there. The settings screen or
the title-screen button overrides it.
