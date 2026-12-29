// Procedural texture helpers and the biome-independent materials (robot, particles). No image files anywhere.
// Biome-specific textures live in src/biomes/*.js and are built through the ctx these helpers form.
import * as THREE from 'three';
import { CONFIG as C } from './config.js';
import { TILE, WET, GRID, WET_GLSL, RELIEF_GLSL, landOf, slowNoise } from './ground.js';

// ---- High-Contrast Mode ----------------------------------------------------
// Shared uniforms: scenery materials desaturate by `desat`, obstacle/pickup materials gain `sat` extra saturation. Applied after
// tone mapping and fog so it works in display space. That part is one uniform and needs no new programs; the plain tone curve that comes with the mode does, so main.js links them when it is switched.
export const HC = { desat: { value: 0 }, sat: { value: 0 } };
HC.zero = { value: 0 };
// ---- Atmosphere ------------------------------------------------------------
// One set of uniforms shared by every scenery / obstacle / ground material (World writes them, nothing else does).
export const ATM = { fogColor: { value: new THREE.Color() }, fogSun: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, density: { value: 0.008 }, time: { value: 0 }, scroll: { value: 0 }, noise: { value: null }, fill: { value: new THREE.Color() } }; // fill: extra moonlight on obstacles only (`fill` of a preset)
// ---- Soft shadows ----------------------------------------------------------
// three reads its shadow map five times whatever the blur, and a wide edge breaks up into noise. Same disk of samples here, more of them on the big map (High).
// The five outermost come first: where they agree, which is everywhere but inside an edge, the rest are skipped. Shadows fade out toward the rim of the map.
{
  const K = 'shadowmap_pars_fragment', src = THREE.ShaderChunk[K], from = src.indexOf('float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;'), tail = ') * 0.2;', to = src.indexOf(tail, from);
  if (from < 0 || to < 0) console.error('shader hook missing: getShadow');
  else THREE.ShaderChunk[K] = src.slice(0, from) + `float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, n = shadowMapSize.x > 1500.0 ? ${C.SHADOW_TAPS.toFixed(1)} : 5.0; vec2 arm = vec2( cos( phi ), sin( phi ) );
				shadow = 0.0;
				for ( float i = n - 0.5; i > 0.0; i -= 1.0 ) {
					if ( i == n - 5.5 && ( shadow == 0.0 || shadow == 5.0 ) ) { shadow *= n * 0.2; break; } // once, after the fifth: later sums can be 5 as well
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
// Ripples on moving water: the noise texture's two channels read as slopes, in two layers that drift through each other. p includes the scroll; its x scales repeat after 200 u.
const RIPPLE_GLSL = `vec2 ripples(vec2 p) { return texture2D(uNoise, vec2(p.x * 0.085 + uTime * 0.019, p.y * 0.19 + uTime * 0.006)).rg + texture2D(uNoise, vec2(p.x * 0.145 - uTime * 0.013, p.y * 0.31 - uTime * 0.027)).gr - 1.0; }\n`;
// The ground and the lane strip share one shader. Every map is read twice, in two cuts that lie at different angles (lane: one is mirrored), and slow
// noise decides which of the two lies on top; a slow tint adds large patches. That hides the 10 u repeat. Water stands wherever the height map lies below the water
// level (WET_GLSL, the same formula as wetAt in ground.js); just above the water line the earth is damp: darker, but not shiny.
const GROUND_PARS = `uniform sampler2D uNoise; uniform float uScroll, uTime, uMirror, uDamp; uniform vec3 uLevels, uFords; uniform vec4 uLane; uniform vec3 uWetTint;\n${WET_GLSL}${RIPPLE_GLSL}`;
const GROUND_MAPS = lane => `
  vec2 gU = vec2((vWPos.x + uScroll) / ${TILE.toFixed(1)}, 3.0 - vWPos.z / ${TILE.toFixed(1)}); vec4 gSlow = texture2D(uNoise, gU * 0.05), gMid = texture2D(uNoise, gU * 0.25 + 0.13); float gCut = groundCut(gMid);
  ${lane ? 'vec2 gA = vec2(gU.x, 0.5 + (uLane.x - vWPos.z) / uLane.y + laneShift(gSlow, gMid)), gB = laneTurn(gA, uLane.zw);' : 'vec2 gA = groundLay(gU), gB = groundTurn(gU);'}
  vec4 gC = vec4(0.0), gP = gC; vec3 gN = vec3(0.0), gM = gN;                               // gP: r = occlusion, g = dry roughness, b = height
  if (gCut < 1.0) { gC = texture2D(map, gA); gP = texture2D(roughnessMap, gA); gN = texture2D(normalMap, gA).xyz * 2.0 - 1.0; } // over about half of the ground one cut hides the other completely, and that one is not read at all
  if (gCut > 0.0) { gC = mix(gC, texture2D(map, gB), gCut); gP = mix(gP, texture2D(roughnessMap, gB), gCut); gM = texture2D(normalMap, gB).xyz * 2.0 - 1.0; } // (on the border of a branch a pixel may pick a wrong mip level, with almost no weight)
  gN = mix(${lane ? 'gN, vec3(gM.x, -gM.y, gM.z)' : 'vec3(0.8 * gN.x + 0.6 * gN.y, 0.8 * gN.y - 0.6 * gN.x, gN.z), vec3(0.8 * gM.x - 0.6 * gM.y, 0.6 * gM.x + 0.8 * gM.y, gM.z)'}, gCut); // each cut's bumps turned back into the world's axes
  float gFord = groundFord(vWPos.x + uScroll, gMid, uFords), gLevel = groundLevel(groundRegion(gSlow, gMid), gFord, uLevels.xy), gOver = gLevel - gP.b, gWet = groundWet(gOver, uLevels.z, 1.5 * fwidth(gOver)), gDamp = smoothstep(0.0, 0.24, gLevel + 0.17 - gP.b), gNear = smoothstep(-5.2, -2.4, vWPos.z);
  ${lane ? '' : 'float gHill = smoothstep(0.04, 0.2, vWPos.y); gWet *= 1.0 - gHill; gDamp *= 1.0 - 0.6 * gHill; // water does not stand on a slope\n  if (uRiver.w > 0.0) { gWet = max(gWet, 1.0 - smoothstep(uRiver.z + 0.01, uRiver.z + 0.07, vWPos.y)); gDamp = max(gDamp, 1.0 - smoothstep(uRiver.z + 0.05, -0.02, vWPos.y)); } // the banks of the river: wet at the water, damp up to the top'}
  vec4 gFine = texture2D(uNoise, vec2(3.3 * gU.x - 4.4 * gU.y, 4.4 * gU.x + 3.3 * gU.y)); float gClose = smoothstep(24.0, 9.0, distance(vWPos, cameraPosition)); gN.xy += (gFine.rg - 0.5) * 0.7 * gClose; gC.rgb *= 1.0 + (0.44 * gFine.g - 0.22) * gClose; ${lane ? '' : `gN.xy *= mix(${C.LOW_SUN_BUMP.toFixed(2)}, 1.0, smoothstep(0.12, 0.5, abs(uSunDir.y)));`} // a third, fine octave: crisp grain at the player's feet. It repeats every 1.8 u, so it must be gone before a low sun can draw it as a grid
  float gShine = uMirror > 0.0 ? gWet * (1.0 - 0.88 * gNear) : gWet;                      // a mirroring street stays matte where the game is played: no glare under obstacles
  gC.rgb *= 0.62 + 0.76 * mix(gSlow.r, gMid.r, 0.35);
  diffuseColor.rgb *= mix(gC.rgb * (1.0 - uDamp * gDamp), gC.rgb * uWetTint * 2.0, gShine); ${lane ? 'diffuseColor.a *= gC.a;' : ''}`;
// The river (river.js). Murky, so its bed shows only along the banks; a thin broken line of foam where it is shallowest; its reflection comes from the picture drawn from
// below the water (uPlanar 1) or from the baked sky. A ripple shifts what is mirrored mostly up and down: that is why reflections on water are drawn out into streaks.
const WATER_PARS = `uniform sampler2D uNoise, uMirrorMap; uniform float uScroll, uTime, uPlanar; uniform vec2 uRows; varying vec4 vMirror;\n${RELIEF_GLSL}${RIPPLE_GLSL}
vec3 mirrored(vec2 slope) {
  vec2 d = normalize(vWPos.xz - cameraPosition.xz), u = vMirror.xy / vMirror.w; u += vec2(dot(slope, vec2(-d.y, d.x)) * 0.4, dot(slope, d)) * ${C.RIVER_RIPPLE.toFixed(3)};
  vec3 c = texture2D(uMirrorMap, vec2(u.x, clamp(u.y, uRows.x, uRows.y))).rgb;
  #ifdef TONE_MAPPING // Medium: a finished picture. Undo the screen's encoding, then three's ACES curve (solved for a grey)
    c = pow(c, vec3(2.2)); vec3 a = 1.0 - 0.9837 * c, b = 0.433 * c - 0.0246; c = (b + sqrt(b * b + 4.0 * a * (0.238 * c + 0.0001))) / (2.0 * a) * 0.6 / toneMappingExposure;
  #endif
  return c;
}
`;
const WATER_MAPS = `
  vec2 wP = vec2(vWPos.x + uScroll, vWPos.z), wS = ripples(wP) * 0.3; float wD = max(uRiver.z - relief(wP), 0.0); // wS: slope of the ripples, wD: depth
  float wE = max(0.045, fwidth(wD)); // soft edge of the foam. At the far bank a pixel covers more than the whole line: there it is wider and fainter instead, or it would break into dots
  float wF = (1.0 - smoothstep(0.015, 0.015 + wE, abs(wD - 0.05 - 0.025 * sin(uTime * 0.9 + wP.x * 0.75)))) * 0.045 / wE * smoothstep(0.5, 0.62, texture2D(uNoise, vec2(wP.x * 0.21, wP.y * 0.45 + uTime * 0.01)).g);
  diffuseColor = vec4(mix(diffuseColor.rgb * mix(1.7, 1.0, smoothstep(0.0, 0.5, wD)), vec3(0.62, 0.58, 0.48), wF), max(1.0 - exp(-7.0 * wD), wF * 0.8));`;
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
    { vec3 w0 = (modelMatrix * vec4(position, 1.0)).xyz; transformed.x += ${wind.toFixed(3)} * uv.y * (sin(uTime * 1.9 + w0.z * 0.7 + position.x * 0.314159) + 0.5 * sin(uTime * 4.3 + position.x * 1.570796)); }`); // whole waves in 20 u: every strip of scenery repeats after a multiple of that, so no leaf jumps when one wraps
  if (wind) f = put(f, '#include <normal_fragment_begin>', '\n normal = normalize(vNormal); nonPerturbedNormal = normal;'); // cards carry hand-set volume normals: never flip them on back faces
  if (lit && !ground && kind !== 'water') f = put(f, '#include <opaque_fragment>', `
    outgoingLight = mix(outgoingLight * mix(0.42, 1.0, smoothstep(-0.05, 0.7, abs(vWPos.y))), outgoingLight, clamp(dot(totalEmissiveRadiance, vec3(1.0)), 0.0, 1.0));\n`, false); // contact occlusion: things darken where they meet the ground
  if (lit && kind === 'obstacle') { // a night so dark that a log on the lane would vanish: it gets moonlight of its own, from above. The root lifts bark and cactus more than a bright bird
    U.uFill = ATM.fill; f = put(put(f, 'void main() {', 'uniform vec3 uFill;\n', false), '#include <opaque_fragment>', `
      outgoingLight += uFill * sqrt(diffuseColor.rgb) * (0.7 + 0.3 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));\n`, false);
  }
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
    const land = landOf(G); Object.assign(U, { uNoise: ATM.noise, uScroll: ATM.scroll, uHills: { value: new THREE.Vector4(...land.hills) }, uRiver: { value: new THREE.Vector4(...land.river) }, uFords: { value: new THREE.Vector3(...(G.water?.fords ?? [0, 0, 0])) }, uLevels: { value: new THREE.Vector3(G.levels[0], G.levels[1], G.levels[2] ?? WET.film) }, uLane: { value: new THREE.Vector4(WET.laneZ, G.width ?? 1, ...(G.turn ?? WET.turn)) }, uDamp: { value: G.damp ?? 0 }, uWetTint: { value: new THREE.Color(G.wetTint ?? 0x808080) }, uMirror: { value: G.mirror ?? 0 } });
    if (!lane) {
      v = put(v, 'void main() {', 'uniform float uScroll;' + RELIEF_GLSL, false);
      v = put(v, '#include <beginnormal_vertex>', `
        float rS = mod(uScroll, ${GRID.toFixed(1)}); vec2 rP = (modelMatrix * vec4(position, 1.0)).xz + vec2(uScroll - rS, 0.0); float rH = relief(rP); // the mesh moves along with the ground for up to one cell, then steps back by exactly one: its corners stay on the same spots of the land
        objectNormal = normalize(vec3(relief(rP - vec2(0.4, 0.0)) - relief(rP + vec2(0.4, 0.0)), relief(rP + vec2(0.0, 0.4)) - relief(rP - vec2(0.0, 0.4)), 0.8));`);
      v = put(v, '#include <begin_vertex>', '\n transformed.x -= rS; transformed.z += rH;');
    }
    v = put(v, '#include <shadowmap_vertex>', `
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * worldPosition; // the ground casts nothing, so it needs no normal bias: under a low sun that would push every shadow half a unit away from its object
      #endif`);
    f = put(f, 'void main() {', GROUND_PARS + (lane ? '' : 'uniform vec4 uRiver;\n'), false);
    f = put(f, '#include <map_fragment>', GROUND_MAPS(lane)).replace('#include <map_fragment>', '');
    f = put(f, '#include <roughnessmap_fragment>', '\n float roughnessFactor = mix(mix(gP.g, 0.5, gDamp * 0.7), 0.08, gShine);').replace('#include <roughnessmap_fragment>', '');
    f = put(f, '#include <normal_fragment_maps>', `
      { vec3 gT = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz; gT = normalize(gT - normal * dot(gT, normal)); // the maps lie flat in the world: +x is along the track, their v axis runs away from the camera
        gN = normalize(mix(gN, vec3(0.0, 0.0, 1.0), gShine * 0.95)); if (gFord > 0.0) gN.xy += ripples(vWPos.xz + vec2(uScroll, 0.0)) * 0.16 * gFord * gShine; normal = normalize(gT * gN.x + cross(normal, gT) * gN.y + normal * gN.z); }`).replace('#include <normal_fragment_maps>', '');
    f = put(f, '#include <lights_physical_fragment>', '\n { float gS = max(gShine, gDamp * (uMirror > 0.0 ? 0.35 - 0.25 * gNear : 0.35)); material.specularColor *= gS; material.specularColorBlended *= gS; material.specularF90 = gS; }'); // dry earth has no highlight at all, not even the pale sheen every rough surface gets at a low angle
    f = put(f, '#include <aomap_fragment>', '\n reflectedLight.indirectDiffuse *= gP.r; reflectedLight.indirectSpecular *= mix(gP.r, 1.0, gShine); reflectedLight.directDiffuse *= 0.55 + 0.45 * gP.r;'); // cavities: mostly the light of the sky, a little of the sun
    if (G.mirror && !lane) f = put(f, '#include <opaque_fragment>', `
      float gF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.0);
      // Only the far side of the road mirrors: upside-down signs under the robot and the obstacles made the lane hard to read.
      diffuseColor.a = 1.0 - uMirror * mix(0.30, 1.0, gWet) * (0.25 + 0.75 * gF) * (1.0 - gNear);\n`, false);
  }
  if (ground || kind === 'water') { // the lamp in the robot's eyes lights the ground but leaves no star on wet ground: it looked like something to collect
    const L = THREE.ShaderChunk.lights_fragment_begin, sun = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'; if (!L.includes(sun)) console.error('shader hook missing: directional lights');
    f = put(f, '#include <lights_fragment_begin>', L.replace(sun, 'reflectedLight.directSpecular = vec3( 0.0 );\n' + sun)).replace('#include <lights_fragment_begin>', '');
    f = put(f, '#include <aomap_fragment>', `
      { vec3 gG = reflectedLight.directSpecular; float cap = mix(${C.GLINT[0].toFixed(2)}, ${C.GLINT[1].toFixed(2)}, smoothstep(2.0, 6.5, abs(vWPos.z))); reflectedLight.directSpecular = gG * cap / max(cap, max(gG.r, max(gG.g, gG.b))); }`); // the sun in water is hundreds of times brighter than white. Uncapped, its bloom hides whatever stands beside it
    const M = THREE.ShaderChunk.lights_fragment_maps, sky = 'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', full = '/ max( envMapIntensity, 0.05 )'; if (!M.includes(sky)) console.error('shader hook missing: iblRadiance');
    f = put(f, '#include <lights_fragment_maps>', M.replace(sky, kind === 'water' ? `vec3 iblRadiance = uPlanar > 0.0 ? mirrored( wS ) : getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) ${full};` : sky.replace(';', ` * mix( 1.0, 1.0 ${full}, gFord * gShine );`))).replace('#include <lights_fragment_maps>', ''); // water shows the sky as bright as it is, however little of its light a world lets fall on everything else
  }
  if (kind === 'water') {
    Object.assign(U, material.userData.uniforms, { uNoise: ATM.noise, uScroll: ATM.scroll });
    v = put(put(v, 'void main() {', 'varying vec4 vMirror; uniform mat4 uMirrorMatrix;\n', false), '#include <begin_vertex>', '\n vMirror = uMirrorMatrix * vec4(position, 1.0);');
    f = put(put(f, 'void main() {', WATER_PARS, false), '#include <map_fragment>', WATER_MAPS);
    f = put(f, '#include <normal_fragment_maps>', '\n normal = normalize((viewMatrix * vec4(wS.x, 1.0, wS.y, 0.0)).xyz);');
    f = put(f, '#include <lights_physical_fragment>', '\n material.specularColor = material.specularColorBlended = vec3(0.14 * (1.0 - wF)); material.specularF90 = 1.0 - wF;');
  }
  f = f.replace('#include <fog_fragment>', '');
  f = f.replace('#include <tonemapping_fragment>', FOG_GLSL);
  f = put(f, '#include <premultiplied_alpha_fragment>', HC_GLSL(kind === 'obstacle') + (kind !== 'decal' ? '' : `
  #ifdef TONE_MAPPING
    gl_FragColor.a = 1.0 - pow(1.0 - gl_FragColor.a, 0.4545); // Medium blends finished colours, High blends light: the same darkening on both
  #endif`));
  shader.vertexShader = v; shader.fragmentShader = f;
}
// kind: 'scenery' | 'obstacle' | 'ground' | 'lane' | 'decal' (occlusion: a dark patch on the ground) | 'water' (river.js, with its uniforms in userData.uniforms). userData.wind = sway amplitude (needs uv.y = 0 at the root), userData.glow = [r, g, b], the colour and strength of light through the leaves, userData.ground = { relief, levels, damp, wetTint, mirror, water, width, turn }.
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

// ---- Dirt on the robot -----------------------------------------------------
// Splashes that spread from the feet up. The attribute `dirt` (robot.js) says how much of it a part can catch. The pattern is laid out in the coordinates of each joint, so it
// stays on the metal while the limbs swing. Robot.soil() says how much and what colour, Robot.settle() writes the level: one robot gets dirty, its ghost and its echoes do not.
export const DIRT = { level: { value: 0 }, color: { value: new THREE.Color() } };
function soil(o) {
  const m = new THREE.MeshStandardMaterial(o); m.customProgramCacheKey = () => 'dirt';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uNoise: ATM.noise, uDirt: DIRT.level, uDirtColor: DIRT.color });
    s.vertexShader = put(put(s.vertexShader, 'void main() {', 'attribute float dirt; varying vec4 vDirt;\n', false), '#include <begin_vertex>', `
      vDirt = vec4(position, dirt);
      #ifdef USE_SKINNING
        vDirt.xyz += skinIndex.x * 0.37; // another part of the pattern for every joint: two legs alike would look painted
      #endif`);
    s.fragmentShader = put(put(put(s.fragmentShader, 'void main() {', 'uniform sampler2D uNoise; uniform float uDirt; uniform vec3 uDirtColor; varying vec4 vDirt;\n', false), '#include <map_fragment>', `
      vec2 dU = vDirt.xy * 1.3 + vDirt.z * vec2(0.9, 0.5); float dF = texture2D(uNoise, dU * 3.7 + 0.31).g, dN = texture2D(uNoise, dU).r * 0.55 + dF * 0.45, dA = mix(0.2, ${C.DIRT_COVER.toFixed(2)}, uDirt * vDirt.w), dM = 1.0 - smoothstep(dA - 0.05, dA + 0.05, dN);
      diffuseColor.rgb = mix(diffuseColor.rgb, uDirtColor * (0.6 + 0.8 * dF), dM * 0.94);`), '#include <metalnessmap_fragment>', '\n roughnessFactor = mix(roughnessFactor, 0.85, dM); metalnessFactor *= 1.0 - dM;');
  };
  return m;
}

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
  const spray = (() => { // the shapes of Spray (fx.js), two by two: a clear drop lying along its path, with a rim and a glint; a lump lit from above; a puff of mist; rings on water. White where they are clear, so no dark rims
    const N = 128, d = new Uint8Array(N * N * 4), u = t => smooth(Math.min(1, Math.max(0, t)));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const tile = (i >> 6) + (j >> 6) * 2, a = ((i & 63) + 0.5) / 64 - 0.5, b = ((j & 63) + 0.5) / 64 - 0.5, n = cA[(j & 63) * 1024 + (i & 63) * 4], w = cB[(j & 63) * 512 + (i & 63) * 2], r = Math.hypot(a, b) * 2; let v = 1, o = 0;
      if (tile === 0) { const q = Math.hypot(a / (0.1 + 0.08 * (b + 0.45)), b / 0.45), glint = Math.hypot((a - 0.03) / 0.07, (b - 0.12) / 0.2); o = (1 - u((q - 0.7) / 0.3)) * (0.3 + 0.45 * u(q * 1.6 - 0.5)) + 0.9 * u(1 - glint); v = 0.8 + 0.2 * u(1 - glint * 0.8); }
      else if (tile === 1) { o = (1 - u((r - 0.56 - (w - 0.5) * 0.7 - (n - 0.5) * 0.5) * 9)) * u((1 - r) * 8); v = Math.min(1, Math.max(0.36, 0.76 + (b - a) * 0.7 + (n - 0.5) * 1.3)); }
      else if (tile === 2) o = Math.max(0, 1 - r) ** 1.3 * Math.min(1, Math.max(0, n * 2.8 - 0.7));
      else o = (0.35 + 0.65 * u((w - 0.36) * 4)) * (0.85 * u(1 - Math.abs(r - 0.86) / 0.1) + 0.35 * u(1 - Math.abs(r - 0.62) / 0.1) + 0.12 * u(1 - Math.abs(r - 0.4) / 0.1));
      const k = (j * N + i) * 4; d[k] = d[k + 1] = d[k + 2] = v * 255; d[k + 3] = Math.min(1, o) * 255;
    }
    const t = new THREE.DataTexture(d, N, N); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  })();
  const disc = canvasTexture(64, (x, y, u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2, a = d < 0.7 ? 1 : Math.max(0, 1 - (d - 0.7) / 0.3); return [255, 255, 255, clamp255(a * a * 255)]; }, { clamp: true }); // halo plate: solid centre, soft rim
  const shade = canvasTexture(64, (x, y, u, v) => { const d = Math.cbrt(Math.abs(u * 2.05 - 1.025) ** 3 + Math.abs(v * 2.05 - 1.025) ** 3), a = 1 - smooth(Math.min(1, Math.max(0, (d - 0.2) / 0.8))); return [255, 255, 255, clamp255(a * 255)]; }, { srgb: false, clamp: true }); // occlusion decals: nearly black in the middle, which shows only under raised things such as cars, and still dark at the edge of whatever stands on it
  const dot = canvasTexture(32, (x, y, u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2, a = Math.max(0, 1 - d); return [255, 255, 255, clamp255(a * a * 255)]; });
  const streakTex = canvasTexture(32, (x, y, u, v) => { const a = Math.max(0, 1 - Math.abs(u - 0.5) * 6) * Math.sin(v * Math.PI); return [255, 255, 255, clamp255(a * 255)]; });
  return {
    textures: { noise, smoke, spray, dot, disc, shade, streak: streakTex, metalMap, metalRough, metalNormal, paintRough, paintNormal },
    paint, blobMap: dot, slow, // slow: the noise texture's two channels as numbers, for wetAt()
    robotMetal: soil({ map: metalMap, roughnessMap: metalRough, normalMap: metalNormal, normalScale: new THREE.Vector2(0.12, 0.12), color: 0xdde2ea, roughness: 0.55, metalness: 0.95 }),
    robotAccent: soil({ map: paint(255, 138, 61, 48), roughnessMap: paintRough, normalMap: paintNormal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 1, metalness: 0.15 }),
    robotDark: soil({ color: 0x1d2128, roughness: 0.55, metalness: 0.35 }),
    robotGlass: std({ color: 0x05070a, roughness: 0.06, metalness: 0.4 }),
    robotEye: std({ color: 0x9ff8ff, emissive: 0x30e0ff, emissiveIntensity: 1.9, roughness: 0.3 }),
  };
}
