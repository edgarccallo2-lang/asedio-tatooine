/**
 * Sombra solar que acompaña a la cámara. Un único shadow map no puede cubrir con
 * nitidez el mapa 1200×1200, así que su volumen ortográfico se recentra en la zona
 * observada. El centro se ajusta a la rejilla de téxeles para que no "tiemble".
 */
import * as THREE from 'three';

const LIGHT_DIST = 280;
const MAX_FOCUS_DIST = 150;

const _focus = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

/** Recentra `light` (dirección `sunDir`) entre la cámara y el punto que observa. */
export function followSunShadow(light, sunDir, cameraPos, lookAt) {
  _focus.subVectors(lookAt, cameraPos).setY(0).clampLength(0, MAX_FOCUS_DIST).add(cameraPos);
  _focus.y = 10; // altura media de las dunas

  // Ejes del plano del shadow map.
  _right.crossVectors(_worldUp, sunDir).normalize();
  _up.crossVectors(sunDir, _right);
  const cam = light.shadow.camera;
  const texel = (cam.right - cam.left) / light.shadow.mapSize.x;
  const r = _focus.dot(_right);
  const u = _focus.dot(_up);
  _focus.addScaledVector(_right, Math.round(r / texel) * texel - r);
  _focus.addScaledVector(_up, Math.round(u / texel) * texel - u);

  light.target.position.copy(_focus);
  light.position.copy(_focus).addScaledVector(sunDir, LIGHT_DIST);
}
