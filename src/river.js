// The river of a world that has one (ground.surface.water, shaped in ground.js): a flat strip of water beside the track. On High and Medium it mirrors the
// scene, which is drawn a second time as seen from below the water; on Low it mirrors the sky that was baked for reflections. It belongs to the game, not to
// a world: nothing is allocated and nothing compiles when Journey reaches the jungle.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { CONFIG as C } from './config.js';
import { injectHC } from './textures.js';
import { landOf } from './ground.js';

export class River {
  constructor(renderer, scene, camera) {
    const m = this.mesh = new Reflector(new THREE.PlaneGeometry(400, 15), { multisample: 0, textureWidth: 1, textureHeight: 1 }), { tDiffuse, textureMatrix } = m.material.uniforms;
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.target = m.getRenderTarget(); this.eye = m.getReflectionCamera(camera); this.scale = 0; this.half = 1; this._size = new THREE.Vector2(); this._view = new THREE.Matrix4(); this._lift = new THREE.Matrix4();
    this.mirror = m.onBeforeRender; m.onBeforeRender = () => {}; // three would draw the reflection in the middle of the main pass, and High's multisampled picture would have to be stored and loaded again. draw() does it before that pass instead
    m.material = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.16, metalness: 0 });
    this.uniforms = m.material.userData.uniforms = { uHills: { value: new THREE.Vector4() }, uRiver: { value: new THREE.Vector4() }, uMirrorMap: tDiffuse, uMirrorMatrix: textureMatrix, uRows: { value: new THREE.Vector2(0, 1) }, uPlanar: { value: 0 } };
    injectHC(m.material, 'water'); m.rotation.x = -Math.PI / 2; m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = -4.5; m.visible = false; scene.add(m); // after the opaque banks, before the lane and everything else that is see-through
  }
  setBiome(def) {
    const S = def.ground.surface, w = S.water, land = landOf(S), m = this.mesh; m.visible = !!w; if (!w) return;
    this.uniforms.uHills.value.set(...land.hills); this.uniforms.uRiver.value.set(...land.river); m.material.color.setHex(w.color); m.position.set(0, w.level, w.mid); this.half = w.half; m.updateMatrix(); m.updateMatrixWorld(true);
  }
  // High: half resolution, linear light, everything. Medium: quarter resolution, only the sky and the two nearest layers, and marked as a screen: three then
  // draws it with the very programs of the canvas, so nothing more has to compile (the picture holds finished colours, and the water's shader turns them back into light).
  setTier(q) {
    const T = this.target, high = q === 'high'; this.scale = C.RIVER_SCALE[q] ?? 0; this.uniforms.uPlanar.value = this.scale ? 1 : 0; this.eye.layers.set(1); if (high) this.eye.layers.enable(2);
    T.dispose(); T.texture.type = high ? THREE.HalfFloatType : THREE.UnsignedByteType; T.texture.colorSpace = high ? THREE.NoColorSpace : THREE.SRGBColorSpace; T.texture.internalFormat = high ? null : 'RGBA8'; T.isXRRenderTarget = !high;
  }
  resize() { const s = this.renderer.getDrawingBufferSize(this._size), T = this.target; T.setSize(Math.max(1, Math.round(s.x * this.scale)), Math.max(1, Math.round(s.y * this.scale))); T.scissorTest = true; this.renderer.initRenderTarget(T); } // allocated here, in every world: memory stays the same when the river comes into view

  // Seen from the track a true mirror would hold only what stands 6 to 14 degrees above the horizon: trunks and haze. Ripples that face the eye do show higher
  // parts of the sky, so the picture is stretched, starting at the far bank, where things and their reflections must meet: whole trees and the sky above them fit
  // in. On the water that is a projective map, along each line of sight: 1 / distance' = 1 / far + (1 / distance - 1 / far) * RIVER_LIFT.
  lift() {
    const { x, z } = this.camera.position, k = C.RIVER_LIFT, mid = this.mesh.position.z, eye = mid - z, b = (z > mid ? this.half : -this.half) - eye, w = k * b - (1 - k) * eye; // in the river's own plane: x as in the world, y = mid - z
    return this._lift.set(b, x * (1 - k), 0, x * (w - b), 0, eye * (1 - k) + b, 0, eye * (w - b), 0, 0, 0, 0, 0, 1 - k, 0, w);
  }
  // Is there water in the picture? If so, uRows gets the rows of the reflection that it can show, 0 (bottom) to 1. The two edges of the river are straight lines, and so
  // is what the nearer one shows: their ends decide.
  rows() {
    const e = this._view.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements, l = this.lift().elements, { y, z } = this.mesh.position, near = this.camera.position.z > z ? -7.5 : 7.5; let lo = 1, hi = -1;
    for (let k = 0; k < 3; k++) {
      if (k === 2 && (lo > 1 || hi <= -1 || lo > hi)) return false;
      const q = k ? near : -near, W0 = k < 2 ? 1 : l[7] * q + l[15], Z = z - (k < 2 ? q : (l[5] * q + l[13]) / W0), X = e[4] * y + e[8] * Z + e[12], Y = e[5] * y + e[9] * Z + e[13], W = e[7] * y + e[11] * Z + e[15];
      for (let i = 0; i < 4; i++) { // where the line crosses the left and the right border of the picture, and its two ends
        const s = i & 1 ? 1 : -1, end = k < 2 ? s * 200 : (l[0] * s * 200 + l[4] * q + l[12]) / W0, x = i < 2 ? -(X - s * W) / (e[0] - s * e[3]) : end, w = W + e[3] * x; if (k && w < 0.1) lo = -1; // the eye is above the water, whose near edge is out of sight below it
        if (!(w > 0.1) || i < 2 && k < 2 && Math.abs(x) > 200 || i > 1 && Math.abs(X + e[0] * x) > w) continue;
        const v = (Y + e[1] * x) / w; if (v < lo) lo = v; if (v > hi) hi = v; }
    }
    const pad = C.RIVER_REACH; this.uniforms.uRows.value.set(Math.max(0, lo / 2 + 0.5 - pad), Math.min(1, hi / 2 + 0.5 + pad)); return true;
  }
  // Draws the reflection for the next frame. sky: its dome is centred on the eye, so it moves along. all: whether or not water is in view (warm-up).
  draw(sky, all = false) {
    const m = this.mesh, shown = m.visible; if (!this.scale || !(shown || all)) return; this.camera.updateMatrixWorld(); if (!this.rows() && !all) return;
    const T = this.target, R = this.uniforms.uRows.value, from = Math.floor(R.x * T.height), y = sky.position.y; T.scissor.set(0, from, T.width, Math.ceil(R.y * T.height) - from);
    sky.position.y = 2 * m.position.y - this.camera.position.y; this.mirror.call(m, this.renderer, this.scene, this.camera); this.uniforms.uMirrorMatrix.value.multiply(this._lift); sky.position.y = y; m.visible = shown;
  }
}
