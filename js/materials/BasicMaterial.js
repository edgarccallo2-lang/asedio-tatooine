/**
 * Material básico del Mini Motor (Paso 16) compatible con THREE.MeshBasicMaterial.
 * Desestructura `texture` y `emissive` antes de llamar a super() para evitar avisos en Three.js.
 */
import * as THREE from 'three';

export class BasicMaterial extends THREE.MeshBasicMaterial {
  constructor(params = {}) {
    const { texture = null, emissive = false, ...rest } = params;
    super(texture ? { map: texture, ...rest } : rest);
    this.emissiveFlag = Boolean(emissive);
  }
}
