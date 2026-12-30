/**
 * Luces nocturnas de los edificios: puertas y ventanas usan un material registrado aquí
 * y su emisividad cálida aumenta al anochecer. No añade PointLights, así que es casi gratis.
 */
import * as THREE from 'three';

const GLOW_INTENSITY = 1.5;
const openings = [];

/** Material oscuro para vanos (puertas y ventanas) que se encienden de noche. */
export function createOpeningMaterial(params) {
  const mat = new THREE.MeshStandardMaterial({ ...params, emissive: '#ff9a3c', emissiveIntensity: 0 });
  openings.push(mat);
  return mat;
}

/** `night` va de 0 (día) a 1 (noche cerrada). */
export function setNightGlow(night) {
  for (const mat of openings) mat.emissiveIntensity = night * GLOW_INTENSITY;
}
