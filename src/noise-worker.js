// Worker: computes noise fields and ground maps off the main thread (see noise.js, ground.js). Module worker with no bare imports, so no import map is needed.
import { computeNoise, parseKey } from './noise.js';
import { buildGroundSync } from './ground.js';
import { BIOMES } from './biomes/registry.js';
onmessage = ({ data: key }) => {
  if (key.startsWith('ground|')) { const [, id, size] = key.split('|'), data = buildGroundSync(BIOMES[id], +size); postMessage({ key, data }, Object.values(data).flatMap(m => [m.color.buffer, m.normal.buffer, m.pack.buffer])); return; }
  const { size, opts } = parseKey(key), data = computeNoise(size, opts); postMessage({ key, data }, [data.buffer]);
};
