/**
 * Modo piloto: vuelo libre del Halcón Milenario con el teclado.
 * - Física arcade: la actitud (guiñada, cabeceo y alabeo) se guarda en un Euler YXZ y la
 *   velocidad se integra a lo largo del vector de avance (+Z local).
 * - Al salir, el Halcón regresa a su órbita con lerp de posición y slerp de cuaterniones.
 */
import * as THREE from 'three';
import { getHeight } from '../objects/Environment.js';
import { triggerTieCrash } from '../objects/Vehicles.js';

const CRUISE_SPEED = 42;
const BOOST_SPEED = 88;
const BRAKE_SPEED = 20;
const TURN_RATE = 1.15;
const MAX_PITCH = 0.75;
const MAX_ROLL = 0.85;
const GROUND_CLEARANCE = 8;
const CEILING = 170;
const BOUNDARY = 335; // a partir de aquí hay mesetas: el Halcón vira solo hacia el centro
const HULL_RADIUS = 7;
const RAM_DISTANCE = 13;
const FIRE_INTERVAL = 0.15;
const LASER_SPEED = 260;
const LASER_RANGE = 340;
const GRACE_TIME = 4; // segundos sin recibir daño al tomar los mandos
const AIM_CONE = Math.cos(0.12);

const FLIGHT_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'Space', 'ShiftLeft', 'ShiftRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);
const MUZZLES = [new THREE.Vector3(-1.4, 0.2, 18), new THREE.Vector3(1.4, 0.2, 18)];

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _toTie = new THREE.Vector3();
const _screen = new THREE.Vector3();

export class FalconPilot {
  constructor({ falcon, ties, laserPool, colliders, cameraManager, destruction, storm, onExit }) {
    this.falcon = falcon;
    this.ties = ties;
    this.laserPool = laserPool;
    this.colliders = colliders;
    this.cameraManager = cameraManager;
    this.destruction = destruction;
    this.storm = storm;
    this.onExit = onExit;

    this.active = false;
    this.keys = new Set();
    this.forward = new THREE.Vector3(0, 0, 1);
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.speed = CRUISE_SPEED;
    this.boost = 0;
    this.shield = 100;
    this.kills = 0;

    // Regreso a la órbita: pose de partida y avance 0..1 (1 = ya en órbita).
    this.returnPos = new THREE.Vector3();
    this.returnQuat = new THREE.Quaternion();
    this.returnT = 1;
    this.returnDuration = 1;

    this.hud = document.getElementById('pilot-hud');
    this.reticle = document.getElementById('pilot-reticle');
    this.marker = document.getElementById('pilot-target');
    this.info = document.getElementById('pilot-info');

    // En fase de captura y antes que la interfaz: mientras se pilota, W no activa el wireframe.
    window.addEventListener('keydown', (e) => this.handleKey(e, true), true);
    window.addEventListener('keyup', (e) => this.handleKey(e, false), true);
    window.addEventListener('blur', () => this.keys.clear());
  }

  handleKey(e, down) {
    if (!this.active || !FLIGHT_KEYS.has(e.code)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (down) this.keys.add(e.code);
    else this.keys.delete(e.code);
  }

  axis(positiveA, positiveB, negativeA, negativeB) {
    const k = this.keys;
    return (k.has(positiveA) || k.has(positiveB) ? 1 : 0) - (k.has(negativeA) || k.has(negativeB) ? 1 : 0);
  }

  enter() {
    if (this.active) return;
    this.active = true;
    this.keys.clear();
    document.activeElement?.blur?.();

    // Partir de la pose actual para que no haya salto.
    _euler.setFromQuaternion(this.falcon.quaternion, 'YXZ');
    this.pitch = -_euler.x;
    this.yaw = _euler.y;
    this.roll = _euler.z;
    this.speed = CRUISE_SPEED;
    this.boost = 0;
    this.shield = 100;
    this.kills = 0;
    this.fireTimer = 0;
    this.sinceHit = 99;
    this.grace = GRACE_TIME;
    this.hud.hidden = false;
    this.cameraManager.setPilot(this);
  }

  /** `instant` coloca el Halcón directamente en la órbita (tras perder los escudos). */
  exit(instant = false) {
    if (!this.active) return;
    this.active = false;
    this.keys.clear();
    this.hud.hidden = true;
    this.returnPos.copy(this.falcon.position);
    this.returnQuat.copy(this.falcon.quaternion);
    this.returnDuration = THREE.MathUtils.clamp(this.returnPos.length() / 70, 2.5, 6);
    this.returnT = instant ? 1 : 0;
    this.cameraManager.setPilot(null);
    this.onExit?.();
  }

  /** Mezcla la pose de vuelo libre con la de la órbita, que ya está aplicada al Halcón. */
  blendToOrbit(dt) {
    if (this.returnT >= 1) return;
    this.returnT = Math.min(1, this.returnT + dt / this.returnDuration);
    const k = 1 - THREE.MathUtils.smootherstep(this.returnT, 0, 1);
    this.falcon.position.lerp(this.returnPos, k);
    this.falcon.quaternion.slerp(this.returnQuat, k);
    const minY = getHeight(this.falcon.position.x, this.falcon.position.z) + GROUND_CLEARANCE;
    this.falcon.position.y = Math.max(this.falcon.position.y, minY);
  }

  fly(dt) {
    const pos = this.falcon.position;
    const damp = THREE.MathUtils.damp;
    let turn = this.axis('KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight');
    const climb = this.axis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown');

    // Límite del mapa: viraje automático hacia el centro.
    if (Math.hypot(pos.x, pos.z) > BOUNDARY) {
      const toCenter = Math.atan2(-pos.x, -pos.z) - this.yaw;
      const diff = Math.atan2(Math.sin(toCenter), Math.cos(toCenter));
      if (Math.abs(diff) > 0.5) turn = Math.sign(diff) * 1.6;
    }

    // Actitud: el alabeo sigue al giro y la nave gira en proporción a su alabeo.
    this.roll = damp(this.roll, THREE.MathUtils.clamp(-turn, -1, 1) * MAX_ROLL, 3.5, dt);
    this.yaw += (-this.roll / MAX_ROLL) * TURN_RATE * Math.max(1, Math.abs(turn)) * dt;
    let pitchGoal = climb * MAX_PITCH;
    if (pos.y > CEILING) pitchGoal = Math.min(pitchGoal, -0.15);
    this.pitch = damp(this.pitch, pitchGoal, 2.4, dt);

    // Empuje.
    const boosting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const goal = boosting ? BOOST_SPEED : this.keys.has('KeyQ') ? BRAKE_SPEED : CRUISE_SPEED;
    this.speed = damp(this.speed, goal, 1.8, dt);
    this.boost = THREE.MathUtils.clamp((this.speed - CRUISE_SPEED) / (BOOST_SPEED - CRUISE_SPEED), 0, 1);

    _euler.set(-this.pitch, this.yaw, this.roll, 'YXZ');
    this.falcon.quaternion.setFromEuler(_euler);
    this.forward.set(0, 0, 1).applyQuaternion(this.falcon.quaternion);
    pos.addScaledVector(this.forward, this.speed * dt);

    this.collide(dt);

    // Escudos: se regeneran tras 3 s sin recibir daño.
    this.grace -= dt;
    this.sinceHit += dt;
    if (this.sinceHit > 3) this.shield = Math.min(100, this.shield + 8 * dt);

    this.fireTimer -= dt;
    if (this.keys.has('Space') && this.fireTimer <= 0) {
      this.fireTimer = FIRE_INTERVAL;
      this.fire();
    }
  }

  collide(dt) {
    const pos = this.falcon.position;

    // Terreno: el Halcón rebota suavemente y levanta polvo.
    const minY = getHeight(pos.x, pos.z) + GROUND_CLEARANCE;
    if (pos.y < minY) {
      pos.y = minY;
      this.pitch = Math.max(this.pitch, 0.12);
      this.storm.emitDust(pos);
      this.damage(12 * dt);
    }

    // Edificios: esferas de colisión que empujan la nave hacia fuera.
    for (const { center, radius } of this.colliders) {
      const r = radius + HULL_RADIUS;
      _dir.subVectors(pos, center);
      const dSq = _dir.lengthSq();
      if (dSq >= r * r || dSq < 1e-6) continue;
      pos.addScaledVector(_dir, r / Math.sqrt(dSq) - 1);
      this.cameraManager.addShake(0.12);
      this.damage(20 * dt);
      if (!this.active) return;
    }

    // Embestir a un Caza TIE lo derriba, pero cuesta escudos.
    for (const tie of this.ties) {
      if (tie.userData.state !== 'flying') continue;
      if (pos.distanceToSquared(tie.position) > RAM_DISTANCE * RAM_DISTANCE) continue;
      triggerTieCrash(tie);
      this.kills++;
      this.cameraManager.addShake(0.5);
      this.damage(25);
      if (!this.active) return;
    }
  }

  /** Dispara los dos cañones de proa, con ayuda de puntería si hay un TIE casi centrado. */
  fire() {
    let target = null;
    let bestDot = AIM_CONE;
    for (const tie of this.ties) {
      if (tie.userData.state !== 'flying') continue;
      _toTie.subVectors(tie.position, this.falcon.position);
      const dist = _toTie.length();
      const dot = _toTie.dot(this.forward) / dist;
      if (dist < LASER_RANGE && dot > bestDot) {
        bestDot = dot;
        target = tie;
      }
    }
    for (const muzzle of MUZZLES) {
      _origin.copy(muzzle);
      this.falcon.localToWorld(_origin);
      if (target) _dir.subVectors(target.position, _origin);
      else _dir.copy(this.forward);
      this.laserPool.fire(_origin, _dir, LASER_SPEED, 'falcon', LASER_RANGE);
    }
  }

  registerKill() {
    if (this.active) this.kills++;
  }

  damage(amount) {
    if (!this.active || this.grace > 0) return;
    this.sinceHit = 0;
    this.shield -= amount;
    if (this.shield > 0) return;
    this.destruction.triggerExplosion(this.falcon.position, { colorHex: '#8d8f92', maxRing: 30, maxFire: 14 });
    this.exit(true);
  }

  /** Coloca la mira y el marcador del TIE más cercano; se llama tras mover la cámara. */
  updateHUD(camera) {
    if (!this.active) return;
    _screen.copy(this.falcon.position).addScaledVector(this.forward, 200);
    this.placeOnScreen(this.reticle, camera, false);

    let nearest = null;
    let best = Infinity;
    for (const tie of this.ties) {
      if (tie.userData.state !== 'flying') continue;
      const d = tie.position.distanceToSquared(this.falcon.position);
      if (d < best) {
        best = d;
        nearest = tie;
      }
    }
    this.marker.hidden = !nearest;
    if (nearest) {
      _screen.copy(nearest.position);
      this.placeOnScreen(this.marker, camera, true);
      this.marker.dataset.distance = `${Math.round(Math.sqrt(best))} m`;
    }

    const altitude = this.falcon.position.y - getHeight(this.falcon.position.x, this.falcon.position.z);
    this.info.textContent =
      `Escudos ${Math.ceil(this.shield)} %  ·  Velocidad ${Math.round(this.speed * 3.6)} km/h  ·  ` +
      `Altura ${Math.round(altitude)} m  ·  TIE derribados ${this.kills}`;
  }

  /** Proyecta `_screen` a píxeles; con `clampToEdge` lo fija al borde si queda fuera de la vista. */
  placeOnScreen(el, camera, clampToEdge) {
    _screen.applyMatrix4(camera.matrixWorldInverse);
    const behind = _screen.z > 0;
    _screen.applyMatrix4(camera.projectionMatrix);
    let { x, y } = _screen;
    if (behind) {
      x = -x;
      y = -y;
    }
    const overflow = Math.max(Math.abs(x), Math.abs(y));
    const outside = behind || overflow > 0.92;
    if (clampToEdge && outside && overflow > 0) {
      x *= 0.92 / overflow;
      y *= 0.92 / overflow;
    }
    el.style.opacity = !clampToEdge && outside ? '0' : '1';
    el.classList.toggle('offscreen', clampToEdge && outside);
    const px = (x * 0.5 + 0.5) * window.innerWidth;
    const py = (-y * 0.5 + 0.5) * window.innerHeight;
    el.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`;
  }
}
