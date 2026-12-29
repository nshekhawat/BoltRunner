// Random streams. main.js imports this first, so benchmark mode is seeded before any module draws a number.
// `cosmetic` feeds everything that only decorates: particles, camera shake, blinking, sound pitch. How many of those are drawn depends on the frame
// rate and the quality tier, so they must never share a stream with the obstacle course (bench.js gives the course one of its own).
import { mulberry32 } from './daily.js';
const params = new URLSearchParams(location.search);
export const BENCH = !!params.get('bench'), SEED = (+(params.get('seed') ?? 1) >>> 0) || 1;
if (BENCH) Math.random = mulberry32(SEED);
export const cosmetic = mulberry32(BENCH ? SEED ^ 0x9e3779b9 : Date.now());
