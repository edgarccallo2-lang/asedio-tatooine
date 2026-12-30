/**
 * Cámara de perspectiva del Mini Motor (Paso 16).
 */
import * as THREE from 'three';

export class PerspectiveCamera extends THREE.PerspectiveCamera {
  constructor(fov = 55, aspect = window.innerWidth / window.innerHeight, near = 0.5, far = 1150) {
    super(fov, aspect, near, far);
    this.target = new THREE.Vector3(0, 0, 0);
  }

  setAspect(aspect) {
    this.aspect = aspect;
    this.updateProjectionMatrix();
  }

  updateViewMatrix() {
    this.lookAt(this.target);
    this.updateMatrixWorld();
  }
}
