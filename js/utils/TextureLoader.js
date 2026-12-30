/**
 * Cargador de texturas del Mini Motor (Paso 16).
 * Expone load(url) y createColor(r, g, b, a) y re-exporta las texturas procedurales.
 */
import * as THREE from 'three';

export * from './ProceduralTextures.js';

export class TextureLoader {
  constructor() {
    this.loader = new THREE.TextureLoader();
  }

  load(url) {
    const texture = this.loader.load(url);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    return texture;
  }

  createColor(r, g, b, a = 255) {
    const data = new Uint8Array([r, g, b, a]);
    const texture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }
}
