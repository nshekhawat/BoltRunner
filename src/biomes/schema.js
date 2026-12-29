// BiomeDefinition contract. validateBiome() throws one readable error listing every missing or mistyped field.
// Types: 'string' | 'number' | 'function' | 'array' | nested object | [itemSpec, minLength].
// Factories receive (ctx, M): ctx = helpers + THREE (see biomes/index.js), M = the biome's material bag from makeMaterials.

export const ARCHETYPES = ['small', 'tall', 'wide', 'flyer', 'hazard', 'chaser'];

// One lighting preset. dayNight has four of these: [dawn, noon, dusk, night]. Optional numbers: aurora, cover (cloud amount), lamps (light cones: 0 by day, 1 at night), fill (moonlight on obstacles only, for a night in which they would vanish) and sunAz, the sun's
// azimuth in this mood (default: lighting.sunAz). The camera looks along 0.71 rad and sees about 0.02 to 1.40, so 0.5 puts the sun in frame.
export const PHASE = { top: 'number', horizon: 'number', fog: 'number', sun: 'number', sunI: 'number', hemiSky: 'number', hemiGround: 'number', hemiI: 'number', env: 'number', elev: 'number', stars: 'number', shafts: 'number', eyeLight: 'number', trail: 'number', cloud: 'number' };

const OBSTACLE = { makeMesh: 'function', impact: 'string' };
const SPRAY = { colors: 'array', drops: 'number', clumps: 'number', mist: 'number' }; // how many of each kind one step throws up
const AMBIENT = { count: 'number', color: 'number', size: 'number', vel: 'array', area: { x: 'array', y: 'array', z: 'array' } };

export const SCHEMA = {
  id: 'string', displayName: 'string', tagline: 'string',
  palette: { sky: 'number', fog: 'number', ground: 'number', accent: 'number', rim: 'number', obstacleTints: 'array' },
  lighting: { keyColor: 'number', keyIntensity: 'number', hemiSky: 'number', hemiGround: 'number', fogDensity: 'number', exposure: 'number', bloomThreshold: 'number' },
  startPhase: 'number',                       // index into dayNight the biome opens on
  dayNight: [PHASE, 4],
  makeMaterials: 'function',                  // generator: yields between expensive textures so Journey can build on idle time
  ground: { surface: 'object', bump: 'number', levels: 'array', field: 'function' }, // field, bump, levels: see ground.js. surface: relief (u), gain (brightness), damp (how much darker damp ground is, 0–1), wetTint, mirror, water (a river beside the track: { mid (z of its middle), half (half its width), level, depth, color, fords: [x, x, half length] }, see ground.js and river.js)
  lane: { width: 'number', bump: 'number', levels: 'array', field: 'function' }, // optional turn, see WET in ground.js
  parallax: [{ makeLayer: 'function', speedFactor: 'number', y: 'number', z: 'number', len: 'number' }, 3], // nearest first. Optional for the nearest: front, how far (u) in front of z it begins (default 6). There motion blur changes from the ground's pace to the strip's
  props: [{ make: 'function', every: 'array', z: 'array' }, 0], // every: gap range along the track, z: depth range. Optional: scale range, cover (ground cover: not on Low), shade (height of the dark patch beneath, 0 = none), gaps (sunbeams fall between these), update(group, dt, time) for named parts
  particles: { ambient: [AMBIENT, 0], impact: { colors: 'array', n: 'number', speed: 'number', gravity: 'number', life: 'number' }, ground: { soil: 'number', dry: SPRAY, wet: SPRAY, flood: SPRAY } }, // ground: what a step throws up on dry, wet and flooded ground, and the colour of the dirt it leaves on the robot (see Spray in fx.js)
  obstacles: { small: OBSTACLE, tall: OBSTACLE, wide: OBSTACLE, flyer: OBSTACLE, hazard: OBSTACLE, chaser: OBSTACLE },
  pickup: { makePickupShell: 'function' },
  audio: { musicPreset: 'string', impactTimbre: 'string', footstepTimbre: 'string' },
  robotAccent: { emissive: 'number', trailColor: 'number' },
};

function check(spec, v, path, out) {
  if (typeof spec === 'string') {
    const ok = spec === 'array' ? Array.isArray(v) : spec === 'object' ? (v && typeof v === 'object') : typeof v === spec;
    if (!ok) out.push(`${path}: expected ${spec}, got ${v === undefined ? 'missing' : typeof v}`);
  } else if (Array.isArray(spec)) {
    const [item, min] = spec;
    if (!Array.isArray(v)) return out.push(`${path}: expected array, got ${v === undefined ? 'missing' : typeof v}`);
    if (v.length < min) out.push(`${path}: needs at least ${min} entries, has ${v.length}`);
    v.forEach((x, i) => check(item, x, `${path}[${i}]`, out));
  } else {
    if (!v || typeof v !== 'object') return out.push(`${path}: expected object, got ${v === undefined ? 'missing' : typeof v}`);
    for (const k of Object.keys(spec)) check(spec[k], v[k], `${path}.${k}`, out);
  }
}

export function validateBiome(b) {
  const out = []; check(SCHEMA, b, b?.id ?? 'biome', out);
  if (out.length) throw new Error(`Biome "${b?.id}" does not satisfy the BiomeDefinition schema:\n  - ${out.join('\n  - ')}`);
  return b;
}
