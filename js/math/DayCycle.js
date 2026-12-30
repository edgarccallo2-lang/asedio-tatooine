/**
 * Mecánica celeste del ciclo día/noche de Tatooine.
 * Los dos soles giran como un cuerpo rígido alrededor de un mismo eje celeste inclinado
 * (cuaternión eje-ángulo, 15° por hora). A la hora REFERENCE_HOUR coinciden exactamente
 * con SUN1_DIR y SUN2_DIR. Las tres lunas ocupan el lado opuesto del cielo.
 */
import * as THREE from 'three';
import { SUN1_DIR, SUN2_DIR } from '../objects/Environment.js';

export const REFERENCE_HOUR = 17.2;
const AXIS_TILT = 0.25;
const DEG = Math.PI / 180;

/** Eje celeste: perpendicular a SUN1_DIR y casi horizontal, para que los soles pasen por lo alto. */
const CELESTIAL_AXIS = (() => {
  const horizontal = new THREE.Vector3(0, 1, 0).cross(SUN1_DIR).normalize();
  const vertical = new THREE.Vector3().crossVectors(SUN1_DIR, horizontal);
  return horizontal.multiplyScalar(Math.cos(AXIS_TILT)).addScaledVector(vertical, Math.sin(AXIS_TILT)).normalize();
})();

// Direcciones de las lunas a la hora de referencia (Ghomrassen, Guermessa y Chenini).
const MOON_REF = [
  SUN1_DIR.clone().negate(),
  SUN1_DIR.clone().negate().applyAxisAngle(CELESTIAL_AXIS, 24 * DEG).add(new THREE.Vector3(0.22, 0, 0)).normalize(),
  SUN1_DIR.clone().negate().applyAxisAngle(CELESTIAL_AXIS, -20 * DEG).add(new THREE.Vector3(-0.3, 0, 0)).normalize(),
];

const _q = new THREE.Quaternion();
const smooth = THREE.MathUtils.smoothstep;
const elevationDeg = (dir) => Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) / DEG;

export class DayCycle {
  constructor() {
    this.sun1Dir = new THREE.Vector3();
    this.sun2Dir = new THREE.Vector3();
    this.moonDirs = MOON_REF.map((d) => d.clone());
    /** Dirección de la luz que proyecta sombras: sol principal de día, luna mayor de noche. */
    this.keyDir = new THREE.Vector3();
    this.setHour(REFERENCE_HOUR);
  }

  setHour(hour) {
    this.hour = ((hour % 24) + 24) % 24;
    _q.setFromAxisAngle(CELESTIAL_AXIS, (this.hour - REFERENCE_HOUR) * 15 * DEG);
    this.sun1Dir.copy(SUN1_DIR).applyQuaternion(_q);
    this.sun2Dir.copy(SUN2_DIR).applyQuaternion(_q);
    this.moonDirs.forEach((dir, i) => dir.copy(MOON_REF[i]).applyQuaternion(_q));

    const e1 = elevationDeg(this.sun1Dir);
    const e2 = elevationDeg(this.sun2Dir);
    this.sun1Up = smooth(e1, -2, 9);
    this.sun2Up = smooth(e2, -2, 7);
    this.sun1Disc = smooth(e1, -5, -1);
    this.sun2Disc = smooth(e2, -4, -1);
    this.night = 1 - smooth(e1, -13, 2);
    this.twilight = 1 - smooth(Math.abs(e1), 1, 11);
    this.noon = smooth(e1, 14, 50);
    // Sol y luna nunca iluminan a la vez: el relevo ocurre con ambas intensidades a cero.
    this.moonUp = smooth(-e1, 4, 14);
    this.keyDir.copy(e1 > -3 ? this.sun1Dir : this.moonDirs[0]);
  }

  /** Nombre del momento del día para el HUD. */
  get label() {
    if (this.night > 0.95) return 'Noche';
    if (this.twilight > 0.25) return this.hour < 12 ? 'Amanecer' : 'Atardecer';
    return 'Día';
  }
}

/** Formatea una hora decimal como HH:MM. */
export function formatHour(hour) {
  const minutes = Math.floor(hour * 60) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
