/**
 * Raíz del grafo de escena del Mini Motor (Paso 16).
 * Configura niebla exponencial, entorno PBR y utilidades de visualización.
 */
import * as THREE from 'three';

export class Scene extends THREE.Scene {
  constructor({ fogColor = '#ecd2ab', fogDensity = 0.0022, environmentIntensity = 0.8 } = {}) {
    super();
    this.background = null;
    this.fog = new THREE.FogExp2(fogColor, fogDensity);
    this.environmentIntensity = environmentIntensity;
  }

  /** Activa o desactiva wireframe excluyendo partículas, líneas, cielo y soles. */
  setWireframe(enabled) {
    this.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      if (obj.userData.isSkyDome || obj.userData.isSun) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat.isMeshStandardMaterial || mat.isMeshBasicMaterial) {
          mat.wireframe = enabled;
        }
      }
    });
  }
}
