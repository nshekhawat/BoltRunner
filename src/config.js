// Every tunable number lives here. Units: "u" = world units (robot ≈ 1.8 u tall), seconds, u/s.
export const CONFIG = {
  // ---- Physics ------------------------------------------------------------
  GRAVITY: -55,          // u/s². Chrome-dino-like snappy arc.
  JUMP_VELOCITY: 19,     // u/s initial upward speed → apex ≈ 3.3 u, airtime ≈ 0.69 s.
  JUMP_MIN_HEIGHT: 1.0,  // u. Releasing the key above this height while rising clamps velocity...
  JUMP_CUT_VELOCITY: 8,  // u/s ...to this, giving a short hop for a tap and a full arc for a hold.
  FAST_FALL_MULT: 3,     // Down while airborne multiplies downward velocity by this.
  TICK_RATE: 120,        // Hz. Fixed simulation step (physics, collision, spawning, scoring). Render interpolates between ticks.
  MAX_ACCUM: 0.25,       // s. Accumulator clamp: a backgrounded tab never runs a death spiral of catch-up ticks.
  MAX_DT: 0.05,          // s. Clamp for per-frame visual updates (scrolling, particles, camera).
  GROUND_Y: 0,           // u. Robot feet rest here.

  // ---- Speed / difficulty --------------------------------------------------
  SPEED_START: 12,       // u/s scroll speed at the start of a run.
  SPEED_ACCEL: 0.30,     // u/s gained per second of play.
  SPEED_CAP: { kid: 26, normal: 34, nofail: 26 }, // u/s. The promise: hard, never impossible. nofail = practice: hits only cost score.
  DIFFICULTY_DEFAULT: 'kid',

  // ---- Forgiveness (Kid mode) ---------------------------------------------
  COYOTE_TIME: 0.120,    // s. Jump still fires shortly after running off the ground.
  INPUT_BUFFER: 0.150,   // s. Jump pressed just before landing fires on touchdown.
  HITBOX_SCALE: { kid: 0.8, normal: 0.9, nofail: 0.8 }, // Collision boxes as a fraction of visual size.
  NOFAIL_HIT_COST: 25,   // Points lost per hit in No-Fail practice mode.
  INVULN_TIME: 0.5,      // s of invulnerability (flashing) after a hit.
  SHIELDS_MAX: 3,        // Hearts. Hit = lose one; zero = run ends.

  // ---- Scoring -------------------------------------------------------------
  POINTS_PER_UNIT: 1,    // Points per world unit. 1 ≈ the Chrome dino's ~10-25 pts/s. (10 = 1 pt per 0.1 u, but that
                         // scores 120+ pts/s and unlocks everything in seconds — bump MILESTONE etc. ×10 if you want it.)
  MILESTONE: 100,        // Points between chime + confetti.
  DAY_CYCLE_POINTS: 700, // Journey: points per world change. Lighting itself stays at each world's start phase.
  DAY_LERP_TIME: 4,      // s to blend lighting when the world changes.
  STORAGE_KEY: 'boltrunner.v2', // localStorage key (bump the version to reset saves).

  // ---- Obstacles -----------------------------------------------------------
  GAP_FACTOR: 1.4,       // Min spacing = GAP_FACTOR × speed × airtime → always clearable.
  GAP_RANDOM: 1.6,       // Max spacing = min spacing × this.
  SPAWN_X: 55,           // u ahead of the robot where obstacles appear.
  DESPAWN_X: -14,        // u behind the robot where obstacles are recycled.
  REACTION_TIME: 0.45,   // s a child needs to see an obstacle before it can hit them (asserted).
  ROBOT_X: 0,            // Robot's fixed world x.
  ROBOT_TURN: 0.45,      // rad the robot is turned toward the camera (0 = pure side view, for the 3/4 look).
  POOL_PER_TYPE: 6,      // Pre-allocated meshes per obstacle type.
  CHASER_SPEED_MULT: 1.15, // Chaser archetype (tumbleweed, trolley, boulder, snowball) moves at scroll speed × this.
  HAZARD_TELEGRAPH: 0.6, // s of warning (hiss/rumble) before a hazard erupts.
  PICKUP_EVERY: 12,      // Roughly one health pickup per this many obstacles (only while a shield is missing).
  PICKUP_HEIGHT: 1.2,    // u. Pickup centre height: always in the jump path, never on the ground.
  PICKUP_BEAM_LEAD: 2,   // s before arrival that the vertical light beam telegraphs a pickup.
  POWER_EVERY: 22,       // Roughly one power-up per this many obstacles (never two at once).
  POWER_TIME: { shield: 8, slowmo: 5, rocket: 6 }, // s each power-up lasts.
  SLOW_PACE: 0.6, // speed of time during Slow-Mo and the first health beam.

  // ---- Camera --------------------------------------------------------------
  CAMERA_POS: [-3.5, 3.8, 9.5],   // u, chase offset from the robot (behind, above, to the side).
  CAMERA_LOOK: [7.5, 1.4, 0],     // u, look-at target ahead of the robot so upcoming obstacles are visible early.
  MIN_ASPECT_FOV: 1.5,            // Below this aspect ratio (portrait), widen the vertical FOV to keep the same horizontal view.
  FOV_BASE: 50, FOV_PUSH: 10,     // deg; FOV rises by FOV_PUSH at speed cap.
  FOV_ROCKET: 3,                  // deg on top of that during Rocket Boost. Reduce Motion holds the view at FOV_BASE.
  CAMERA_SPRING: 6,               // Higher = stiffer follow.
  // ---- Game feel ("juice"): every player action gets a simultaneous visual, audio and motion response, all specified here ----
  HITSTOP_MS: 70,              // ms the simulation freezes on an obstacle impact (audio keeps playing). Weight.
  SQUASH_LAUNCH: [1.15, 0.9],  // [vertical, horizontal] scale at jump launch …
  SQUASH_LAUNCH_MS: 80,        // … reached over this many ms, then eased back over SQUASH_RELEASE_MS.
  SQUASH_LAND: [0.85, 1.15],   // inverted on landing …
  SQUASH_LAND_MS: 80,          // … over this long …
  SQUASH_RELEASE_MS: 120,      // … then eased back.
  TRAUMA_HIT: 0.55,            // trauma (0–1) added by an obstacle impact. Shake amplitude = trauma² × SHAKE_MAX.
  TRAUMA_LAND: 0.12,           // trauma added by a landing (barely felt: a thump, not a quake).
  TRAUMA_DECAY: 1.5,           // trauma lost per second.
  SHAKE_MAX: 0.22,             // u. Camera offset at trauma 1. Reduce Motion disables shake entirely.
  SPEED_TIER_STEP: 4,          // u/s between "speed tiers" (16, 20, 24 …): each gets an anticipation beat …
  ANTICIPATION_LEAD: 0.5,      // … this many seconds before the tier: a FOV pull-back and a rising audio sweep.
  FOV_PULLBACK: 4,             // deg the FOV narrows during the anticipation, released as the tier is crossed.
  NEAR_MISS_DIST: 0.2,         // u. Clearing an obstacle by less than this = a near miss: soft whoosh + bonus.
  NEAR_MISS_BONUS: 10,         // points per near miss.
  PITCH_VARIATION: 0.02,       // ±fraction of random pitch on every sound layer so repeats never machine-gun.

  // ---- Audio ---------------------------------------------------------------
  VOLUME: 0.5,           // Default master volume (0..1).
  MUSIC_BPM: 128,        // Fallback tempo; each biome names a music preset in audio.js (tempo, voice, key) nudged up with speed.

  // ---- Look ----------------------------------------------------------------
  GRADE_COOL: [-0.08, 0.0, 0.14],   // split toning: tint multiplied into the shadows (r, g, b), fading out toward the highlights …
  GRADE_WARM: [0.07, 0.0, -0.12],    // … and into the highlights, fading out toward pure white. Both are close to neutral in brightness.
  BLOOM: 0.12,                       // glow added per blur level (High only). What may glow is set by each world's bloomThreshold.

  GROUND_SIZE: 512,                  // px per 10 u of ground (High and Medium; Low uses half).

  // ---- Shadows (High and Medium) --------------------------------------------
  SHADOW_MIN_ELEV: 0.2,              // rad. The key light never drops below this, so a shadow is at most five times as long as its object is tall.
  SHADOW_AT: [12, 0, -3], SHADOW_HALF: 26, // u. The shadow map covers a square of this half-width, seen from the sun, centred on this point.
  SHADOW_SIZE: { high: 2048, medium: 1024 }, // px
  SHADOW_TAPS: 16,                   // samples inside a soft edge on High (Medium keeps three's five).
  SHADOW_BLUR: 0.11,                 // u. Radius of the soft edge across the light. On the ground a low sun stretches it, as it does in reality.

  // ---- Leaves ----------------------------------------------------------------
  GLOW_FOCUS: 9,                     // how closely the glow of a leaf seen against the sun follows the sun: higher = only the trees right beside it. Colour and strength: the leafy materials of each world.

  LOW_SUN_BUMP: 0.4,                // how much of the open ground's bumps is left when the sun stands low. It never reaches their far side: at full height they turn sand and asphalt into a field of dark spots. The ruts keep all of theirs
  GLINT: [1.2, 4],                   // brightest the sun may shine back from wet ground (1 = white): along the lane, where the next obstacle must stay clear, and from 6.5 u beside it (it rises from 2 u on).

  // ---- Spray and dirt --------------------------------------------------------
  SPRAY_TOP: 1.2,                    // u. Nothing thrown up by a foot rises higher, so it never hides what comes next. How much flies: particles.ground of each world.
  SPRAY_LAND: [1.65, 2.3],           // a landing against a step: speed, and amount per foot
  SPRAY_ROLL: 20,                    // times per second a rolling chaser throws something up behind it
  DIRT_COVER: 0.5,                  // how far up the noise the dirt reaches on a boot that is as dirty as it can be. 0.5 hides a bit less than half of it: the paint must stay recognizable, and the feet show when to jump
  DIRT_DRY: 0.005, DIRT_WET: 0.025, DIRT_RINSE: 0.3, // how much dirtier the robot gets per step on dry and on wet ground (1 = as dirty as it can be), and how much of it a step in a ford takes off

  // ---- Light in the air (High and Medium) --------------------------------------
  LIGHT_PALE: 0.4,                   // how far sunlight in the air goes from the sun's colour to grey. In a gold haze gold sparks disappear; this leaves them 89 % of their colour difference where it matters most (jungle at dusk)
  RAYS: 3,   RAY_SCALE: 0.25,        // High: strength of the sun's rays, and the size of their picture against the screen (the second thing to cut when High is over budget). At 5 the jungle's dusk haze behind the pickup is exactly as bright as makes a black and a white plate equally weak (4.3:1)
  RAY_TAPS: 24,                      // samples on the way from a pixel to the sun, most of them close to the sun: what stands around it shapes the rays
  RAY_AIR: [14, 38], RAY_SKY: 0.09,  // u. Rays show in the air between the eye and a thing: hardly any in front of near things, most from the first distance on. Past the second they fade to the sky's share, because fog and sky are painted with sunlight already
  SHAFTS: { high: 0.85, medium: 0.4 }, SHAFT_LENGTH: 30, // strength and length (u) of the sunbeams between trees. High adds them before the tone curve, which takes half of them away
  LAMP: 0.4,                         // strength of the cone of light in front of the robot's chest

  // ---- The last pass (High) ------------------------------------------------------
  SHUTTER: 1 / 120, BLUR_TAPS: 8, BLUR_CAP: 0.025, // motion blur: s the shutter is open, whatever the frame rate; samples per pixel (the last thing to cut when High is over budget); longest streak, as a share of the screen's width
  GRAIN: 0.024,                      // film grain, darkest to brightest, as a share of white
  KEEP_SHARP: { side: 1.3, ground: 0.05, top: 4.6, robot: 1.8, ghost: 2.8, echo: 2.7 }, // u. High: what is this close to the middle of the track, off the ground and not above the highest spark is an obstacle, a pickup or a spark; the robot may be higher, this close to x = 0. Its ghost and the first echo run beside it, up to this far behind the track with their arms out in a jump (EchoCrew.reach adds the other echoes). The last pass keeps all of it crisp and clear

  // ---- River -----------------------------------------------------------------
  RIVER_SCALE: { high: 0.5, medium: 0.25 }, // size of the reflection against the picture. The first thing to cut when High is over budget. Low mirrors the baked sky only.
  RIVER_LIFT: 2.6,                   // how much more height the river shows than a flat mirror would (1): whole trees and the sky above them, not just trunks and haze. Things still meet their reflection at the far bank.
  RIVER_RIPPLE: 0.16,                // how far ripples shift the reflection up and down (sideways: 0.4 times that). Above about 0.3 nothing can be recognised in it.
  RIVER_REACH: 0.04,                 // room for that shift, as a part of the picture's height: only that much more than the river needs is drawn.

  // ---- Performance ---------------------------------------------------------
  MAX_PIXEL_RATIO: 2, MOBILE_PIXEL_RATIO: 1.5, // caps; phones/tablets get the lower one (fill-rate is the bottleneck there)
  // Adaptive quality thresholds (dropped-frame ratio, cooldowns, render-scale steps) live in src/quality.js next to the policy.
  DEBUG_HITBOXES: false, // Render wireframe collision boxes.
};

// Derived helpers (don't tune these, tune the inputs above).
export const AIRTIME = 2 * CONFIG.JUMP_VELOCITY / -CONFIG.GRAVITY;                     // ≈ 0.69 s
export const APEX = CONFIG.JUMP_VELOCITY * CONFIG.JUMP_VELOCITY / (2 * -CONFIG.GRAVITY); // ≈ 3.28 u
