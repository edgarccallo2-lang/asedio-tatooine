/**
 * Cámara base del Mini Motor (Paso 16).
 */
import * as THREE from 'three';

export class Camera extends THREE.Camera {
  constructor() {
    super();
    this.target = new THREE.Vector3(0, 0, 0);
  }

  updateViewMatrix() {
    this.lookAt(this.target);
    this.updateMatrixWorld();
  }
}
