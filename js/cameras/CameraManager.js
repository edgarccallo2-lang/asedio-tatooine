/**
 * Gestión de cámaras predefinidas (teclas 1–8), OrbitControls con amortiguación
 * y límite sobre el relieve de las dunas, y selección interactiva mediante Raycaster.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Group } from '../core/Object3D.js';
import { BasicMaterial } from '../materials/BasicMaterial.js';
import { Mesh } from '../objects/Mesh.js';
import { CITY_CENTER, getHeight } from '../objects/Environment.js';

export const CAMERA_PRESETS = {
  1: '1 — General',
  2: '2 — Persecución Halcón',
  3: '3 — Cabina Caza TIE 1',
  4: '4 — Lateral AT-AT',
  5: '5 — Gran Mos Eisley',
  6: '6 — Cinemática',
  7: '7 — Palacio de Jabba',
  8: '8 — Arena de Mos Espa',
};

// Vectores temporales reutilizables.
const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _offsetDir = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();
const _worldPos = new THREE.Vector3();
const _noseDir = new THREE.Vector3();
const _tieUp = new THREE.Vector3();
const _cockpitMat = new THREE.Matrix4();
const _cockpitQuat = new THREE.Quaternion();

const COCKPIT_ENTER_TIME = 0.8;
const BASE_FOV = 55;
const BOOST_FOV = 14;
const _chaseEuler = new THREE.Euler(0, 0, 0, 'YXZ');

/** Marco octogonal de la cabina TIE; se cuelga de la cámara y solo se ve en la vista 3. */
function createCockpitFrame() {
  const group = new Group();
  group.name = 'cabinaTie';
  group.position.z = -1.2;
  group.visible = false;

  const panelMat = new BasicMaterial({ color: '#0b0d10', fog: false });
  const strutMat = new BasicMaterial({ color: '#23282e', fog: false });
  const windowR = 0.74;
  const hubR = 0.2;

  // RingGeometry con 8 segmentos = panel interior con ventana octogonal.
  const turn = Math.PI / 8;
  group.add(new Mesh(new THREE.RingGeometry(windowR, 4, 8, 1, turn), panelMat));
  const rim = new Mesh(new THREE.RingGeometry(windowR - 0.035, windowR + 0.01, 8, 1, turn), strutMat);
  const hub = new Mesh(new THREE.RingGeometry(hubR - 0.012, hubR + 0.012, 8, 1, turn), strutMat);
  rim.position.z = 0.002;
  hub.position.z = 0.002;
  group.add(rim, hub);

  // 8 nervaduras radiales entre el octógono central y el marco.
  const strutGeo = new THREE.PlaneGeometry(windowR - hubR, 0.02);
  for (let i = 0; i < 8; i++) {
    const a = turn + (i * Math.PI) / 4;
    const strut = new Mesh(strutGeo, strutMat);
    const mid = (windowR + hubR) / 2;
    strut.position.set(Math.cos(a) * mid, Math.sin(a) * mid, 0.001);
    strut.rotation.z = a;
    group.add(strut);
  }
  return group;
}

export class CameraManager {
  constructor(camera, domElement, { falcon, ties, atat, pickables, onChange }) {
    this.camera = camera;
    this.domElement = domElement;
    this.falcon = falcon;
    this.ties = ties;
    this.atat = atat;
    this.pickables = pickables;
    this.onChange = onChange;

    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 420;

    // Estado de seguimiento y enfoque por Raycaster.
    this.preset = 1;
    this.currentLookAt = new THREE.Vector3(10, 8, 0);
    this.focusObj = null;
    this.focusTimer = 0;
    this.focusDuration = 1.5;
    this.focusDist = 30;
    this.orbitLerpTimer = 0;
    this.orbitGoalPos = new THREE.Vector3();
    this.orbitGoalTarget = new THREE.Vector3();
    this.shakeAmount = 0;
    this._prevShakeOffset = new THREE.Vector3();
    this._shakePhase = 0;

    // Cabina TIE: marco y transición de entrada (0 = fuera, 1 = acoplada al caza).
    this.cockpit = createCockpitFrame();
    camera.add(this.cockpit);
    this.cockpitBlend = 0;
    this.cockpitTie = null;
    this.pilot = null;

    // Curva CatmullRom cerrada de 8 puntos sobrevolando todo Tatooine (~75 s).
    this.cinematicCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-125, 58, 125),  // AT-AT + Reptador
        new THREE.Vector3(15, 36, 175),    // Cápsula de Escape
        new THREE.Vector3(210, 62, 235),   // Arena de Mos Espa
        new THREE.Vector3(240, 72, -110),  // Granja Lars
        new THREE.Vector3(65, 68, -115),   // Mos Eisley norte
        new THREE.Vector3(-210, 74, -120), // Anchorhead
        new THREE.Vector3(-255, 66, 20),   // Campamento Tusken
        new THREE.Vector3(-220, 78, 225),  // Palacio de Jabba
      ],
      true
    );
    this.cinematicT = 0;

    // Raycaster y detección de clic vs arrastre.
    this.raycaster = new THREE.Raycaster();
    this.downX = 0;
    this.downY = 0;

    this._onPointerDown = (e) => {
      if (e.button !== 0) return;
      this.downX = e.clientX;
      this.downY = e.clientY;
    };

    this._onPointerUp = (e) => {
      if (e.button !== 0) return;
      const move = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      if (move < 5) {
        this.pickAt(e.clientX, e.clientY);
      }
    };

    domElement.addEventListener('pointerdown', this._onPointerDown);
    domElement.addEventListener('pointerup', this._onPointerUp);

    // Posición inicial en tres cuartos mostrando los tres niveles de acción.
    this.camera.position.set(0, 52, 185);
    this.controls.target.set(0, 14, -5);
    this.controls.update();
    this.notify('Escena completa');
  }

  /** Modo piloto: la vista 2 pasa a seguir la guiñada y el cabeceo del jugador. */
  setPilot(pilot) {
    this.pilot = pilot;
    if (pilot || this.preset === 2) this.setPreset(2);
  }

  /** Cambia a una de las 8 vistas predefinidas. */
  setPreset(num, instant = false) {
    const id = Number(num);
    if (!CAMERA_PRESETS[id]) return;

    this.preset = id;
    this.focusObj = null;
    this.focusTimer = 0;
    this.cockpitTie = null;

    if (id === 1) {
      this.controls.enabled = true;
      this.orbitGoalPos.set(0, 52, 185);
      this.orbitGoalTarget.set(0, 14, -5);
      if (instant) {
        this.camera.position.copy(this.orbitGoalPos);
        this.controls.target.copy(this.orbitGoalTarget);
        this.controls.update();
        this.orbitLerpTimer = 0;
      } else {
        this.orbitLerpTimer = 1.2;
      }
      this.notify('Escena completa');
    } else if (id === 5) {
      this.controls.enabled = true;
      this.orbitGoalPos.set(30, 58, 125);
      this.orbitGoalTarget.set(55, 6, 25);
      if (instant) {
        this.camera.position.copy(this.orbitGoalPos);
        this.controls.target.copy(this.orbitGoalTarget);
        this.controls.update();
        this.orbitLerpTimer = 0;
      } else {
        this.orbitLerpTimer = 1.2;
      }
      this.notify('Gran Mos Eisley (4 distritos)');
    } else if (id === 7) {
      this.controls.enabled = true;
      this.orbitGoalPos.set(-205, 66, 240);
      this.orbitGoalTarget.set(-275, 28, 165);
      this.orbitLerpTimer = instant ? 0 : 1.4;
      if (instant) {
        this.camera.position.copy(this.orbitGoalPos);
        this.controls.target.copy(this.orbitGoalTarget);
        this.controls.update();
      }
      this.notify('Palacio de Jabba el Hutt');
    } else if (id === 8) {
      this.controls.enabled = true;
      this.orbitGoalPos.set(165, 82, 315);
      this.orbitGoalTarget.set(265, 16, 175);
      this.orbitLerpTimer = instant ? 0 : 1.4;
      if (instant) {
        this.camera.position.copy(this.orbitGoalPos);
        this.controls.target.copy(this.orbitGoalTarget);
        this.controls.update();
      }
      this.notify('Gran Arena de Mos Espa');
    } else {
      // Modos de seguimiento (2, 3, 4): desactiva OrbitControls para seguir al vehículo.
      this.controls.enabled = false;
      this.orbitLerpTimer = 0;
      if (id === 2) this.notify(this.pilot ? 'Pilotando el Halcón' : 'Halcón Milenario');
      if (id === 3) this.notify('Caza TIE 1');
      if (id === 4) this.notify('Caminante Imperial AT-AT');
      if (id === 6) this.notify('Recorrido aéreo cinematográfico');
    }
  }

  /** Selecciona el grupo raíz más cercano bajo el puntero y enfoca la cámara. */
  pickAt(clientX, clientY) {
    if (this.pilot) return;
    const rect = this.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(_pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    if (hits.length === 0) return;

    let root = hits[0].object;
    while (root && !root.userData.pickRoot) {
      root = root.parent;
    }
    if (!root) return;

    // Volver al modo orbital con transición suave hacia el elemento elegido.
    this.preset = 1;
    this.controls.enabled = true;
    this.orbitLerpTimer = 0;
    this.focusObj = root;
    this.focusTimer = this.focusDuration;
    this.focusDist =
      root.name === 'palacioJabbaGroup' ||
      root.name === 'arenaMosEspaGroup' ||
      root.name === 'puestoImperialGroup'
        ? 88
        : root.name === 'anchorheadGroup' ||
            root.name === 'granjaLarsGroup' ||
            root.name === 'sandcrawlerGroup' ||
            root.name === 'kraytSkeletonGroup' ||
            root.name === 'campamentoTuskenGroup' ||
            root.name === 'arcoBeggarsGroup'
          ? 60
          : root.name === 'atatGroup'
            ? 42
            : root.name === 'espaciopuerto' || root.name === 'hangar87'
              ? 38
              : 26;

    this.notify(root.userData.label || root.name);
  }

  /** Notifica al HUD y GUI del cambio de cámara o enfoque. */
  notify(focusLabel) {
    if (this.onChange) {
      this.onChange({
        preset: this.preset,
        presetLabel: CAMERA_PRESETS[this.preset],
        focusLabel,
      });
    }
  }

  /** Añade un micro-temblor amortiguado (ej. pisada cercana del AT-AT). */
  addShake(intensity) {
    this.shakeAmount = Math.min(0.65, this.shakeAmount + intensity);
  }

  /** Actualiza interpolación de cámara, seguimiento, temblor y límite sobre el suelo. */
  update(dt) {
    // Retirar el offset de temblor del frame anterior para no acumular deriva en OrbitControls.
    this.camera.position.sub(this._prevShakeOffset);
    this._prevShakeOffset.set(0, 0, 0);

    const alpha = 1 - Math.exp(-6.0 * dt);
    if (this.preset !== 3) this.cockpit.visible = false;

    // El turbo abre el campo de visión para dar sensación de velocidad.
    const fov = BASE_FOV + (this.pilot && this.preset === 2 ? this.pilot.boost * BOOST_FOV : 0);
    if (Math.abs(fov - this.camera.fov) > 0.02) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, fov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.preset === 2 && this.pilot) {
      // Sin alabeo: la cámara se mantiene nivelada detrás de la nave.
      _chaseEuler.set(-this.pilot.pitch * 0.6, this.pilot.yaw, 0, 'YXZ');
      _desiredPos.set(0, 13, -46).applyEuler(_chaseEuler).add(this.falcon.position);
      _desiredTarget.set(0, 6, 60).applyEuler(_chaseEuler).add(this.falcon.position);
      this.camera.position.lerp(_desiredPos, alpha);
      this.currentLookAt.lerp(_desiredTarget, 1 - Math.exp(-9.0 * dt));
      this.camera.lookAt(this.currentLookAt);
    } else if (this.preset === 2) {
      // Persecución detrás y ligeramente arriba del Halcón Milenario (escala 34 m).
      _desiredPos.set(0, 12.0, -48.0);
      this.falcon.localToWorld(_desiredPos);
      _desiredTarget.set(0, 3.0, 30.0);
      this.falcon.localToWorld(_desiredTarget);

      this.camera.position.lerp(_desiredPos, alpha);
      this.currentLookAt.lerp(_desiredTarget, alpha);
      this.camera.lookAt(this.currentLookAt);
    } else if (this.preset === 3) {
      // Cabina del primer Caza TIE en vuelo: mira hacia la proa, inclinada hacia el Halcón.
      let tie = this.ties[0];
      for (let i = 0; i < this.ties.length; i++) {
        if (this.ties[i].userData.state === 'flying') {
          tie = this.ties[i];
          break;
        }
      }
      if (tie !== this.cockpitTie) {
        this.cockpitTie = tie;
        this.cockpitBlend = 0;
      }
      this.cockpitBlend = Math.min(1, this.cockpitBlend + dt / COCKPIT_ENTER_TIME);
      // Con blend = 1 la cámara queda rígida al caza; un lerp continuo se retrasaría y lo atravesaría.
      const k = this.cockpitBlend * this.cockpitBlend;

      _desiredPos.set(0, 0.1, 2.6);
      tie.localToWorld(_desiredPos);
      _noseDir.set(0, 0, 1).applyQuaternion(tie.quaternion);
      _tieUp.set(0, 1, 0).applyQuaternion(tie.quaternion);
      _desiredTarget.subVectors(this.falcon.position, _desiredPos).normalize();
      _noseDir.lerp(_desiredTarget, 0.5);
      _desiredTarget.copy(_desiredPos).add(_noseDir);
      _cockpitMat.lookAt(_desiredPos, _desiredTarget, _tieUp);
      _cockpitQuat.setFromRotationMatrix(_cockpitMat);

      this.camera.position.lerp(_desiredPos, k);
      this.camera.quaternion.slerp(_cockpitQuat, k);
      this.currentLookAt.copy(this.falcon.position);
      this.cockpit.visible = this.cockpitBlend >= 1;
    } else if (this.preset === 4) {
      // Vista lateral del caminante AT-AT (22.5 m) para observar sus articulaciones e IK.
      _desiredPos.set(40, 16, 4);
      this.atat.localToWorld(_desiredPos);
      _desiredTarget.set(0, 13, 1);
      this.atat.localToWorld(_desiredTarget);

      this.camera.position.lerp(_desiredPos, alpha);
      this.currentLookAt.lerp(_desiredTarget, alpha);
      this.camera.lookAt(this.currentLookAt);
    } else if (this.preset === 6) {
      // Cámara cinemática: recorrido suave ~75 s por todo Tatooine.
      this.cinematicT = (this.cinematicT + dt / 75.0) % 1.0;
      this.cinematicCurve.getPointAt(this.cinematicT, _desiredPos);
      _desiredTarget.lerpVectors(this.atat.position, CITY_CENTER, 0.55);
      _desiredTarget.y += 10;

      const slowAlpha = 1 - Math.exp(-3.0 * dt);
      this.camera.position.lerp(_desiredPos, slowAlpha);
      this.currentLookAt.lerp(_desiredTarget, slowAlpha);
      this.camera.lookAt(this.currentLookAt);
    } else {
      // Modos orbitales (1 y 5).
      if (this.focusTimer > 0 && this.focusObj) {
        this.focusTimer = Math.max(0, this.focusTimer - dt);
        this.focusObj.getWorldPosition(_worldPos);
        if (this.focusObj.name === 'atatGroup') {
          _worldPos.y += 12.0;
        } else if (this.focusObj.name === 'sandcrawlerGroup') {
          _worldPos.y += 7.0;
        } else if (this.focusObj.userData.pickRoot && this.focusObj.name.startsWith('edificio')) {
          _worldPos.y += 2.5;
        } else if (this.focusObj.name.startsWith('torre')) {
          _worldPos.y += 6.0;
        }

        _offsetDir.subVectors(this.camera.position, this.controls.target);
        if (_offsetDir.lengthSq() < 1e-4) _offsetDir.set(0, 0.4, 1);
        _offsetDir.normalize();
        _desiredPos.copy(_worldPos).addScaledVector(_offsetDir, this.focusDist);

        this.controls.target.lerp(_worldPos, alpha);
        this.camera.position.lerp(_desiredPos, alpha * 0.8);
      } else if (this.orbitLerpTimer > 0) {
        this.orbitLerpTimer = Math.max(0, this.orbitLerpTimer - dt);
        this.controls.target.lerp(this.orbitGoalTarget, alpha);
        this.camera.position.lerp(this.orbitGoalPos, alpha);
      }

      this.controls.update();
      this.currentLookAt.copy(this.controls.target);
    }

    // Impedir que la cámara atraviese la superficie de las dunas en cualquier modo.
    const minY = getHeight(this.camera.position.x, this.camera.position.z) + 2.0;
    if (this.camera.position.y < minY) {
      this.camera.position.y = minY;
    }

    // Aplicar micro-temblor amortiguado (ej. pisadas pesadas del AT-AT).
    if (this.shakeAmount > 0.002) {
      this._shakePhase += dt * 48.0;
      const s = this.shakeAmount;
      this._prevShakeOffset.set(
        Math.sin(this._shakePhase * 1.1) * s * 0.45,
        Math.cos(this._shakePhase * 1.9) * s,
        Math.sin(this._shakePhase * 0.7) * s * 0.35
      );
      this.camera.position.add(this._prevShakeOffset);
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.6);
    }
  }
}
