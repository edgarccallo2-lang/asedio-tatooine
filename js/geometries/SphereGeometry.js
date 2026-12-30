/**
 * Geometría esférica del Mini Motor (Paso 16).
 */
import * as THREE from 'three';

export class SphereGeometry extends THREE.SphereGeometry {
  constructor(radio = 1, longitudes = 32, latitudes = 24) {
    super(radio, longitudes, latitudes);
  }
}
