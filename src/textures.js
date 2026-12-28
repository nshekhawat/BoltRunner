// Procedural texture helpers and the biome-independent materials (robot, particles). No image files anywhere.
// Biome-specific textures live in src/biomes/*.js and are built through the ctx these helpers form.
import * as THREE from 'three';
import { CONFIG as C } from './config.js';
import { TILE, WET, WET_GLSL, slowNoise } from './ground.js';

// ---- High-Contrast Mode ----------------------------------------------------
// Shared uniforms: scenery materials desaturate by `desat`, obstacle/pickup materials gain `sat` extra saturation. Applied after
// tone mapping and fog so it works in display space. Programs are shared (same injected source), so toggling costs nothing.
export const HC = { desat: { value: 0 }, sat: { value: 0 } };
HC.zero = { value: 0 };
// ---- Atmosphere ------------------------------------------------------------
// One set of uniforms shared by every scenery / obstacle / ground material (World writes them, nothing else does).
export const ATM = { fogColor: { value: new THREE.Color() }, fogSun: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, density: { value: 0.008 }, time: { value: 0 }, scroll: { value: 0 }, noise: { value: null } };
// ---- Soft shadows ----------------------------------------------------------
// three reads its shadow map five times whatever the blur, and a wide edge breaks up into noise. Same disk of samples here, more of them on the big map (High).
// The five outermost come first: where they agree, which is everywhere but inside an edge, the rest are skipped. Shadows fade out toward the rim of the map.
{
  const K = 'shadowmap_pars_fragment', src = THREE.ShaderChunk[K], from = src.indexOf('float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;'), tail = ') * 0.2;', to = src.indexOf(tail, from);
  if (from < 0 || to < 0) console.error('shader hook missing: getShadow');
  else THREE.ShaderChunk[K] = src.slice(0, from) + `float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, n = shadowMapSize.x > 1500.0 ? ${C.SHADOW_TAPS.toFixed(1)} : 5.0; vec2 arm = vec2( cos( phi ), sin( phi ) );
				shadow = 0.0;
				for ( float i = n - 0.5; i > 0.0; i -= 1.0 ) {
					if ( i < n - 5.0 && ( shadow == 0.0 || shadow == 5.0 ) ) { shadow *= n * 0.2; break; }
					shadow += texture( shadowMap, vec3( shadowCoord.xy + arm * radius * sqrt( i / n ), shadowCoord.z ) );
					arm = vec2( -0.7373688 * arm.x - 0.6754903 * arm.y, 0.6754903 * arm.x - 0.7373688 * arm.y ); // turned by the golden angle
				}
				vec2 rim = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
				shadow = mix( 1.0, shadow / n, smoothstep( 0.0, 0.08, min( rim.x, rim.y ) ) );` + src.slice(to + tail.length);
}
const HC_GLSL = sharp => `
  vec3 hcLum = vec3(dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hcLum, uDesat);
  gl_FragColor.rgb = max(mix(hcLum, gl_FragColor.rgb, 1.0 + uSat), 0.0);
  #ifdef TONE_MAPPING
    gl_FragColor.rgb = min(gl_FragColor.rgb, 1.0);
  #elif ${sharp ? 1 : 0}
    gl_FragColor.rgb = min(gl_FragColor.rgb, 1.15); // High draws linear light here. Scenery may be brighter than white and glow; obstacles and pickups stay under every bloom threshold, so they keep their edges
  #endif`;
// Aerial perspective: denser near the ground, tinted by the sun when looking toward it. Applied in linear light BEFORE tone mapping, so
// fogged scenery meets the sky dome at exactly the same colour on every tier (three's own fog is mixed after tone mapping on the direct path).
const FOG_GLSL = `
  #ifdef USE_FOG
    vec3 aV = vWPos - cameraPosition; float aD = length(aV); aV /= aD;
    float aO = uFogDensity * aD; aO *= aO * clamp(exp(-abs(vWPos.y) * 0.035), 0.3, 1.0);
    vec3 aC = mix(uFogColor, uFogSun, pow(max(dot(aV, uSunDir), 0.0), 6.0) * 0.6);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, aC, 1.0 - exp(-aO));
  #endif
  #include <tonemapping_fragment>`;
// Rolling relief beside the track, periodic over 200 u of scroll, exactly flat within 14 u of the lane so gameplay geometry never moves.
const RELIEF_GLSL = `
uniform float uScroll, uRelief;
float relief(vec2 p) { float k = 0.0314159265, e = smoothstep(14.0, 36.0, -p.y);
  return uRelief * e * (0.55 + 0.32 * sin(p.x * k * 4.0 + p.y * 0.17) + 0.2 * sin(p.x * k * 9.0 - p.y * 0.29) + 0.1 * sin(p.x * k * 19.0 + p.y * 0.41)); }`;
// The ground and the lane strip share one shader. Every map is read twice, in two cuts that lie at different angles (lane: one is mirrored), and slow
// noise decides which of the two lies on top; a slow tint adds large patches. That hides the 10 u repeat. Water stands wherever the height map lies below the water
// level (WET_GLSL, the same formula as wetAt in ground.js); just above the water line the earth is damp: darker, but not shiny.
const GROUND_PARS = `uniform sampler2D uNoise; uniform float uScroll, uMirror, uDamp; uniform vec2 uLevels; uniform vec4 uLane; uniform vec3 uWetTint;\n${WET_GLSL}`;
const GROUND_MAPS = lane => `
  vec2 gU = vec2((vWPos.x + uScroll) / ${TILE.toFixed(1)}, 3.0 - vWPos.z / ${TILE.toFixed(1)}); vec4 gSlow = texture2D(uNoise, gU * 0.05), gMid = texture2D(uNoise, gU * 0.25 + 0.13); float gCut = groundCut(gMid);
  ${lane ? 'vec2 gA = vec2(gU.x, 0.5 + (uLane.x - vWPos.z) / uLane.y + laneShift(gSlow, gMid)), gB = laneTurn(gA, uLane.zw);' : 'vec2 gA = groundLay(gU), gB = groundTurn(gU);'}
  vec4 gC = vec4(0.0), gP = gC; vec3 gN = vec3(0.0), gM = gN;                               // gP: r = occlusion, g = dry roughness, b = height
  if (gCut < 1.0) { gC = texture2D(map, gA); gP = texture2D(roughnessMap, gA); gN = texture2D(normalMap, gA).xyz * 2.0 - 1.0; } // over about half of the ground one cut hides the other completely, and that one is not read at all
  if (gCut > 0.0) { gC = mix(gC, texture2D(map, gB), gCut); gP = mix(gP, texture2D(roughnessMap, gB), gCut); gM = texture2D(normalMap, gB).xyz * 2.0 - 1.0; } // (on the border of a branch a pixel may pick a wrong mip level, with almost no weight)
  gN = mix(${lane ? 'gN, vec3(gM.x, -gM.y, gM.z)' : 'vec3(0.8 * gN.x + 0.6 * gN.y, 0.8 * gN.y - 0.6 * gN.x, gN.z), vec3(0.8 * gM.x - 0.6 * gM.y, 0.6 * gM.x + 0.8 * gM.y, gM.z)'}, gCut); // each cut's bumps turned back into the world's axes
  float gRegion = groundRegion(gSlow, gMid), gWet = groundWet(gRegion, gP.b, uLevels), gDamp = smoothstep(0.0, 0.24, mix(uLevels.x, uLevels.y, gRegion) + 0.17 - gP.b), gNear = smoothstep(-5.2, -2.4, vWPos.z);
  vec4 gFine = texture2D(uNoise, vec2(3.3 * gU.x - 4.4 * gU.y, 4.4 * gU.x + 3.3 * gU.y)); float gClose = smoothstep(24.0, 9.0, distance(vWPos, cameraPosition)); gN.xy += (gFine.rg - 0.5) * 0.7 * gClose; gC.rgb *= 1.0 + (0.44 * gFine.g - 0.22) * gClose; // a third, fine octave: crisp grain at the player's feet. It repeats every 1.8 u, so it must be gone before a low sun can draw it as a grid
  float gShine = uMirror > 0.0 ? gWet * (1.0 - 0.88 * gNear) : gWet;                      // a mirroring street stays matte where the game is played: no glare under obstacles
  gC.rgb *= 0.62 + 0.76 * mix(gSlow.r, gMid.r, 0.35);
  diffuseColor.rgb *= mix(gC.rgb * (1.0 - uDamp * gDamp), gC.rgb * uWetTint * 2.0, gShine); ${lane ? 'diffuseColor.a *= gC.a;' : ''}`;
const put = (src, at, code, after = true) => { if (!src.includes(at)) console.error(`shader hook missing: ${at}`); return src.replace(at, after ? at + code : code + at); }; // a three upgrade that renames a chunk must be loud
function patch(shader, material, kind) {
  const U = shader.uniforms, wind = material.userData.wind ?? 0, glow = material.userData.glow, lit = !!material.isMeshStandardMaterial, ground = kind === 'ground' || kind === 'lane', G = material.userData.ground ?? {};
  Object.assign(U, { uDesat: kind === 'obstacle' ? HC.zero : HC.desat, uSat: kind === 'obstacle' ? HC.sat : HC.zero, uFogColor: ATM.fogColor, uFogSun: ATM.fogSun, uSunDir: ATM.sunDir, uFogDensity: ATM.density, uTime: ATM.time });
  let v = put(shader.vertexShader, 'void main() {', 'varying vec3 vWPos; uniform float uTime;\n', false), f = put(shader.fragmentShader, 'void main() {', 'varying vec3 vWPos; uniform float uDesat, uSat, uFogDensity; uniform vec3 uFogColor, uFogSun, uSunDir;\n', false);
  if (!material.isSpriteMaterial) v = put(v, '#include <project_vertex>', `
    vec4 wP = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wP = instanceMatrix * wP;
    #endif
    vWPos = (modelMatrix * wP).xyz;`);
  if (wind) v = put(v, '#include <begin_vertex>', `
    { vec3 w0 = (modelMatrix * vec4(position, 1.0)).xyz; transformed.x += ${wind.toFixed(3)} * uv.y * (sin(uTime * 1.9 + w0.z * 0.7 + position.x * 0.35) + 0.5 * sin(uTime * 4.3 + position.x * 1.7)); }`);
  if (wind) f = put(f, '#include <normal_fragment_begin>', '\n normal = normalize(vNormal); nonPerturbedNormal = normal;'); // cards carry hand-set volume normals: never flip them on back faces
  if (lit && !ground) f = put(f, '#include <opaque_fragment>', `
    outgoingLight = mix(outgoingLight * mix(0.42, 1.0, smoothstep(-0.05, 0.7, abs(vWPos.y))), outgoingLight, clamp(dot(totalEmissiveRadiance, vec3(1.0)), 0.0, 1.0));\n`, false); // contact occlusion: things darken where they meet the ground
  // Leaf glow: seen against the sun, a leaf lets light through. Strongest around the sun, on the rim of a crown (its normals point away from its middle) and on the
  // outer leaves (vertex colour, part of diffuseColor). directLight still holds the sun, shadow included: the directional lights are the last ones three works through.
  if (glow) {
    U.uGlow = { value: new THREE.Vector3(...glow) }; f = put(f, 'void main() {', 'uniform vec3 uGlow;\n', false);
    f = put(f, '#include <lights_fragment_begin>', `
      { float lG = pow(max(dot(normalize(vWPos - cameraPosition), uSunDir), 0.0), ${C.GLOW_FOCUS.toFixed(1)}), lE = 1.0 - abs(dot(normal, geometryViewDir));
        #ifndef USE_SHADOWMAP
          lG *= 0.45; // Low has no shadows, so nothing keeps the light from the inside of a crown: without this the whole tree lights up
        #endif
        reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * uGlow * (lG * (0.15 + 0.85 * lE * lE) * smoothstep(0.0, 0.08, uSunDir.y)); }`);
  }
  if (ground) {
    const lane = kind === 'lane';
    Object.assign(U, { uNoise: ATM.noise, uScroll: ATM.scroll, uRelief: { value: G.relief ?? 0 }, uLevels: { value: new THREE.Vector2(...G.levels) }, uLane: { value: new THREE.Vector4(WET.laneZ, G.width ?? 1, ...(G.turn ?? WET.turn)) }, uDamp: { value: G.damp ?? 0 }, uWetTint: { value: new THREE.Color(G.wetTint ?? 0x808080) }, uMirror: { value: G.mirror ?? 0 } });
    if (!lane) {
      v = put(v, 'void main() {', RELIEF_GLSL + '\n', false);
      v = put(v, '#include <beginnormal_vertex>', `
        vec2 rP = (modelMatrix * vec4(position, 1.0)).xz + vec2(uScroll, 0.0); float rH = relief(rP);
        objectNormal = normalize(vec3(rH - relief(rP + vec2(1.0, 0.0)), relief(rP + vec2(0.0, 1.0)) - rH, 1.0));`);
      v = put(v, '#include <begin_vertex>', '\n transformed.z += rH;');
    }
    v = put(v, '#include <shadowmap_vertex>', `
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * worldPosition; // the ground casts nothing, so it needs no normal bias: under a low sun that would push every shadow half a unit away from its object
      #endif`);
    f = put(f, 'void main() {', GROUND_PARS, false);
    f = put(f, '#include <map_fragment>', GROUND_MAPS(lane)).replace('#include <map_fragment>', '');
    f = put(f, '#include <roughnessmap_fragment>', '\n float roughnessFactor = mix(mix(gP.g, 0.5, gDamp * 0.7), 0.08, gShine);').replace('#include <roughnessmap_fragment>', '');
    f = put(f, '#include <normal_fragment_maps>', `
      { vec3 gT = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz; gT = normalize(gT - normal * dot(gT, normal)); // the maps lie flat in the world: +x is along the track, their v axis runs away from the camera
        gN = normalize(mix(gN, vec3(0.0, 0.0, 1.0), gShine * 0.95)); normal = normalize(gT * gN.x + cross(normal, gT) * gN.y + normal * gN.z); }`).replace('#include <normal_fragment_maps>', '');
    f = put(f, '#include <lights_physical_fragment>', '\n { float gS = max(gShine, gDamp * (uMirror > 0.0 ? 0.35 - 0.25 * gNear : 0.35)); material.specularColor *= gS; material.specularColorBlended *= gS; material.specularF90 = gS; }'); // dry earth has no highlight at all, not even the pale sheen every rough surface gets at a low angle
    f = put(f, '#include <aomap_fragment>', '\n reflectedLight.indirectDiffuse *= gP.r; reflectedLight.indirectSpecular *= mix(gP.r, 1.0, gShine); reflectedLight.directDiffuse *= 0.55 + 0.45 * gP.r;'); // cavities: mostly the light of the sky, a little of the sun
    if (G.mirror && !lane) f = put(f, '#include <opaque_fragment>', `
      float gF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.0);
      // Only the far side of the road mirrors: upside-down signs under the robot and the obstacles made the lane hard to read.
      diffuseColor.a = 1.0 - uMirror * mix(0.30, 1.0, gWet) * (0.25 + 0.75 * gF) * (1.0 - gNear);\n`, false);
  }
  f = f.replace('#include <fog_fragment>', '');
  f = f.replace('#include <tonemapping_fragment>', FOG_GLSL);
  f = put(f, '#include <premultiplied_alpha_fragment>', HC_GLSL(kind === 'obstacle') + (kind !== 'decal' ? '' : `
  #ifdef TONE_MAPPING
    gl_FragColor.a = 1.0 - pow(1.0 - gl_FragColor.a, 0.4545); // Medium blends finished colours, High blends light: the same darkening on both
  #endif`));
  shader.vertexShader = v; shader.fragmentShader = f;
}
// kind: 'scenery' | 'obstacle' | 'ground' | 'lane' | 'decal' (occlusion: a dark patch on the ground). userData.wind = sway amplitude (needs uv.y = 0 at the root), userData.glow = [r, g, b], the colour and strength of light through the leaves, userData.ground = { relief, levels, damp, wetTint, mirror, width }.
export function injectHC(material, kind = 'scenery') {
  if (material.isShaderMaterial || material.isSpriteMaterial || material.userData.hc) return material;
  material.userData.hc = kind; material.onBeforeCompile = s => patch(s, material, kind);
  material.customProgramCacheKey = () => `atm|${kind}|${material.userData.wind ?? 0}|${material.userData.glow ? 1 : 0}|${material.userData.ground?.mirror ? 1 : 0}`; material.needsUpdate = true; return material;
}

// ---- Noise (see noise.js: pure, cached, Worker-prefetched) ----------------
import { fbm, smooth, getNoise } from './noise.js';
export { fbm, smooth };
export const makeNoiseTexture = (size, opts = {}) => getNoise(size, opts);

// Generic canvas → texture. fn(x, y, u, v) returns [r,g,b] in 0..255 (or [r,g,b,a]).
export function canvasTexture(size, fn, { srgb = true, repeat = 1, clamp = false } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const p = fn(x, y, x / size, y / size), i = (y * size + x) * 4; d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = p[3] ?? 255; }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t;
}

// Hand-painted RGBA card (leaves, needles, grass). draw(ctx2d, size). Fully transparent texels take `bleed` so mipmaps never pull in a dark fringe.
export function cardTexture(size, draw, bleed = [60, 80, 40]) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }); draw(g, size);
  const src = g.getImageData(0, 0, size, size).data, d = new Uint8Array(src.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, o = ((size - 1 - y) * size + x) * 4, a = src[i + 3]; for (let k = 0; k < 3; k++) d[o + k] = a > 8 ? src[i + k] : bleed[k]; d[o + 3] = a; }
  const t = new THREE.DataTexture(d, size, size); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// Height field → tangent-space normal map (Sobel). strength ≈ bump depth.
export function heightToNormal(h, size, strength = 2, repeat = 1) {
  return canvasTexture(size, (x, y) => {
    const g = (dx, dy) => h[((y + dy + size) % size) * size + (x + dx + size) % size];
    const dX = (g(1, 0) - g(-1, 0)) * strength, dY = (g(0, 1) - g(0, -1)) * strength;
    const len = Math.hypot(dX, dY, 1);
    return [(-dX / len * 0.5 + 0.5) * 255, (dY / len * 0.5 + 0.5) * 255, (1 / len * 0.5 + 0.5) * 255];
  }, { srgb: false, repeat });
}

export const clamp255 = v => Math.max(0, Math.min(255, v));
export const mix = (a, b, t) => a + (b - a) * t;

// Brushed metal + scratched paint used by the robot (and available to biomes through ctx.shared).
export function makeSharedMaterials() {
  const S = 256, std = o => new THREE.MeshStandardMaterial(o);
  const streak = makeNoiseTexture(S, { scale: 3, octaves: 4, seed: 5, stretchY: 40 });
  const scratches = makeNoiseTexture(S, { scale: 40, octaves: 2, seed: 9, stretchY: 0.15 });
  const metalMap = canvasTexture(S, (x, y) => { const v = clamp255(196 + (streak[y * S + x] - 0.5) * 22); return [v, v + 3, v + 8]; });
  const metalRough = canvasTexture(S, (x, y) => { const v = clamp255(62 + streak[y * S + x] * 46 + scratches[y * S + x] * 30); return [v, v, v]; }, { srgb: false });
  const metalNormal = heightToNormal(streak, S, 0.6);
  const paint = (r, g, b, seam = 64) => canvasTexture(S, (x, y) => {
    const s = scratches[y * S + x], sc = s > 0.72 ? (s - 0.72) * 260 : 0;
    const k = ((x % seam < 2) || (y % seam < 2)) ? 0.55 : 1;
    return [clamp255((r + sc) * k), clamp255((g + sc) * k), clamp255((b + sc) * k)];
  });
  const paintRough = canvasTexture(S, (x, y) => { const v = clamp255(120 + scratches[y * S + x] * 60); return [v, v, v]; }, { srgb: false });
  const paintNormal = heightToNormal(makeNoiseTexture(S, { scale: 40, octaves: 1, seed: 9, stretchY: 0.15 }).map(v => v > 0.72 ? v : 0.5), S, 1.2);
  const slow = slowNoise(), { r: cA, g: cB } = slow;
  const noise = canvasTexture(256, (x, y) => { const i = y * 256 + x; return [cA[i] * 255, cB[i] * 255, 0]; }, { srgb: false }); ATM.noise.value = noise; // sky clouds + ground macro variation
  const smoke = canvasTexture(128, (x, y, u, v) => { const n = cB[(y * 2) * 256 + x * 2], ex = Math.sin(u * Math.PI), up = Math.min(1, (1 - v) * 5) * Math.min(1, v * 2.2), a = Math.max(0, n * 2.1 - 0.62) * ex * ex * up; return [255, 255, 255, clamp255(a * 255)]; }, { clamp: true });
  const puff = canvasTexture(64, (x, y, u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2, n = cA[(y * 4) * 256 + x * 4]; return [255, 255, 255, clamp255(Math.max(0, 1 - d) * Math.min(1, n * 1.7) * 255)]; }, { clamp: true });
  const shaft = canvasTexture(64, (x, y, u, v) => { const a = Math.sin(u * Math.PI) ** 2 * (1 - v) * v * 4; return [255, 240, 200, clamp255(a * 255)]; }, { clamp: true });
  const disc = canvasTexture(64, (x, y, u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2, a = d < 0.7 ? 1 : Math.max(0, 1 - (d - 0.7) / 0.3); return [255, 255, 255, clamp255(a * a * 255)]; }, { clamp: true }); // halo plate: solid centre, soft rim
  const shade = canvasTexture(64, (x, y, u, v) => { const d = Math.cbrt(Math.abs(u * 2.05 - 1.025) ** 3 + Math.abs(v * 2.05 - 1.025) ** 3), a = 1 - smooth(Math.min(1, Math.max(0, (d - 0.2) / 0.8))); return [255, 255, 255, clamp255(a * 255)]; }, { srgb: false, clamp: true }); // occlusion decals: nearly black in the middle, which shows only under raised things such as cars, and still dark at the edge of whatever stands on it
  const dot = canvasTexture(32, (x, y, u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2, a = Math.max(0, 1 - d); return [255, 255, 255, clamp255(a * a * 255)]; });
  const streakTex = canvasTexture(32, (x, y, u, v) => { const a = Math.max(0, 1 - Math.abs(u - 0.5) * 6) * Math.sin(v * Math.PI); return [255, 255, 255, clamp255(a * 255)]; });
  return {
    textures: { noise, smoke, puff, shaft, dot, disc, shade, streak: streakTex, metalMap, metalRough, metalNormal, paintRough, paintNormal },
    paint, blobMap: dot, slow, // slow: the noise texture's two channels as numbers, for wetAt()
    robotMetal: std({ map: metalMap, roughnessMap: metalRough, normalMap: metalNormal, normalScale: new THREE.Vector2(0.12, 0.12), color: 0xdde2ea, roughness: 0.55, metalness: 0.95 }),
    robotAccent: std({ map: paint(255, 138, 61, 48), roughnessMap: paintRough, normalMap: paintNormal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 1, metalness: 0.15 }),
    robotDark: std({ color: 0x1d2128, roughness: 0.55, metalness: 0.35 }),
    robotGlass: std({ color: 0x05070a, roughness: 0.06, metalness: 0.4 }),
    robotEye: std({ color: 0x9ff8ff, emissive: 0x30e0ff, emissiveIntensity: 1.9, roughness: 0.3 }),
  };
}
