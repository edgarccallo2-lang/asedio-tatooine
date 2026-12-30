/**
 * Sistema de destrucción refinada (sin asignaciones por frame):
 * - Escombros físicos (InstancedMesh, pool de 360 trozos con gravedad, rebote y fricción).
 * - Ondas expansivas (12 anillos TorusGeometry que se expanden y desvanecen).
 * - Bolas de fuego HDR multi-esfera (14 esferas).
 * - Marcas de chamuscado / cráteres (48 discos con textura radial de hollín).
 * - Progresión de daño de los 14 edificios destruibles de Mos Eisley
 *   (colapso animado -> ruinas con brasas + columna de humo persistente).
 * - Reparación total (`repairAll`) y explosiones de derribo para Cazas TIE.
 */
import * as THREE from 'three';
import { getHeight } from '../objects/Environment.js';
import { createFireGeometry, createFireMaterial } from '../materials/FireMaterial.js';
import { createScorchTexture } from '../utils/ProceduralTextures.js';

const MAX_DEBRIS = 360;
const MAX_RINGS = 12;
const MAX_FIREBALLS = 14;
const MAX_SCORCHES = 48;

const _m4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _scaleZero = new THREE.Vector3(0, 0, 0);
const _zeroPos = new THREE.Vector3(0, -999, 0);
const _color = new THREE.Color();

export class DestructionManager {
  constructor(scene, destructibles, smokeColumns, storm, cameraManager, onDamageChange) {
    this.scene = scene;
    this.destructibles = destructibles;
    this.smokeColumns = smokeColumns;
    this.storm = storm;
    this.cameraManager = cameraManager;
    this.onDamageChange = onDamageChange;
    this.destroyedCount = 0;

    this.group = new THREE.Group();
    this.group.name = 'destruccionGroup';
    scene.add(this.group);

    // --- 1. Pool de 360 escombros físicos (InstancedMesh) ---
    const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.9,
      metalness: 0.15,
    });
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.castShadow = true;
    this.debrisMesh.receiveShadow = true;
    this.debrisMesh.frustumCulled = false;
    this.group.add(this.debrisMesh);

    this.debris = [];
    _m4.compose(_zeroPos, _quat, _scaleZero);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debrisMesh.setMatrixAt(i, _m4);
      this.debrisMesh.setColorAt(i, _color.set('#b89a74'));
      this.debris.push({
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        size: new THREE.Vector3(0.5, 0.5, 0.5),
        active: false,
        resting: false,
      });
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.debrisCursor = 0;

    // --- 2. Ondas expansivas (12 anillos) ---
    const ringGeo = new THREE.TorusGeometry(1.0, 0.12, 8, 28);
    ringGeo.rotateX(Math.PI / 2);
    this.rings = [];
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.0, 0.72, 0.35).multiplyScalar(2.8),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, age: 0, duration: 0.55, maxScale: 16, active: false });
    }
    this.ringCursor = 0;

    // --- 3. Bolas de fuego HDR (14 esferas) ---
    const fireGeo = createFireGeometry();
    this.fireballs = [];
    for (let i = 0; i < MAX_FIREBALLS; i++) {
      const mesh = new THREE.Mesh(fireGeo, createFireMaterial());
      mesh.visible = false;
      this.group.add(mesh);
      this.fireballs.push({ mesh, age: 0, duration: 0.65, maxScale: 7.5, active: false });
    }
    this.fireCursor = 0;

    // --- 4. Marcas de chamuscado / cráteres (48 discos) ---
    const scorchGeo = new THREE.CircleGeometry(1, 16);
    scorchGeo.rotateX(-Math.PI / 2);
    const scorchTex = createScorchTexture();
    this.scorches = [];
    for (let i = 0; i < MAX_SCORCHES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: scorchTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const mesh = new THREE.Mesh(scorchGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.scorches.push({ mesh, active: false });
    }
    this.scorchCursor = 0;
  }

  /** Lanza `count` trozos de escombros físicos desde `origin`. */
  spawnDebris(origin, count, colorHex, speed = 18) {
    let any = false;
    for (let n = 0; n < count; n++) {
      const i = this.debrisCursor;
      this.debrisCursor = (this.debrisCursor + 1) % MAX_DEBRIS;
      const d = this.debris[i];

      d.active = true;
      d.resting = false;
      d.pos.set(
        origin.x + (Math.random() - 0.5) * 3.0,
        origin.y + Math.random() * 1.5,
        origin.z + (Math.random() - 0.5) * 3.0
      );
      const ang = Math.random() * Math.PI * 2;
      const horiz = (0.35 + Math.random() * 0.9) * speed;
      d.vel.set(Math.cos(ang) * horiz, (0.45 + Math.random() * 0.95) * speed, Math.sin(ang) * horiz);
      d.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      d.rotVel.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      d.size.set(
        0.35 + Math.random() * 0.85,
        0.25 + Math.random() * 0.55,
        0.35 + Math.random() * 0.75
      );

      _color.set(colorHex);
      _color.offsetHSL(0, 0, (Math.random() - 0.5) * 0.16);
      this.debrisMesh.setColorAt(i, _color);
      any = true;
    }
    if (any && this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  spawnRing(origin, maxScale = 16, duration = 0.55) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;
    r.active = true;
    r.age = 0;
    r.duration = duration;
    r.maxScale = maxScale;
    r.mesh.position.set(origin.x, origin.y + 0.6, origin.z);
    r.mesh.scale.setScalar(0.8);
    r.mesh.material.opacity = 0.88;
    r.mesh.visible = true;
  }

  spawnFireball(origin, maxScale = 7.5, duration = 0.65) {
    const f = this.fireballs[this.fireCursor];
    this.fireCursor = (this.fireCursor + 1) % MAX_FIREBALLS;
    f.active = true;
    f.age = 0;
    f.duration = duration;
    f.maxScale = maxScale;
    f.mesh.position.copy(origin);
    f.mesh.scale.setScalar(0.9);
    f.mesh.material.uniforms.uSeed.value = Math.random() * 50;
    f.mesh.material.uniforms.uProgress.value = 0;
    f.mesh.visible = true;
  }

  spawnScorch(point, radius = 3.2) {
    const s = this.scorches[this.scorchCursor];
    this.scorchCursor = (this.scorchCursor + 1) % MAX_SCORCHES;
    s.active = true;
    const gy = getHeight(point.x, point.z);
    s.mesh.position.set(point.x, Math.max(gy, point.y - 0.1) + 0.16, point.z);
    s.mesh.scale.setScalar(radius);
    s.mesh.material.opacity = 0.82;
    s.mesh.visible = true;
  }

  /** Efecto completo de gran explosión (colapso de edificio o caída de Caza TIE). */
  triggerExplosion(point, { big = true, colorHex = '#8c7458', debrisCount = 46, maxRing = 20, maxFire = 8.5 } = {}) {
    this.spawnFireball(point, maxFire, big ? 1.1 : 0.6);
    this.spawnRing(point, maxRing, big ? 0.6 : 0.4);
    this.spawnDebris(point, debrisCount, colorHex, big ? 20 : 12);
    this.spawnScorch(point, big ? 5.2 : 2.8);

    if (this.storm && typeof this.storm.emitDust === 'function') {
      const puffs = big ? 6 : 2;
      for (let i = 0; i < puffs; i++) {
        this.storm.emitDust(point);
      }
    }
    if (this.cameraManager && typeof this.cameraManager.addShake === 'function') {
      const d = this.cameraManager.camera.position.distanceTo(point);
      if (d < 130) {
        this.cameraManager.addShake((1.0 - d / 130) * (big ? 0.55 : 0.22));
      }
    }
  }

  /** Gestiona el daño progresivo y el colapso de uno de los 14 edificios destruibles. */
  handleCityHit(buildingIndex, hitPoint) {
    if (buildingIndex == null || buildingIndex < 0 || buildingIndex >= this.destructibles.length) {
      return;
    }
    const b = this.destructibles[buildingIndex];
    if (b.state !== 'intact') {
      this.spawnDebris(hitPoint, 8, '#5a4d40', 11);
      return;
    }

    b.hp--;
    if (b.hp > 0) {
      // Impactos 1–3: cráter, 18 escombros, onda mediana y humo al 3.er impacto.
      this.spawnScorch(hitPoint, 2.4);
      this.spawnDebris(hitPoint, 18, '#c2a07a', 15);
      this.spawnRing(hitPoint, 9.0, 0.4);
      this.smokeColumns.registerCityHit(buildingIndex);
    } else {
      // Impacto 4: colapso animado hacia ruinas con brasas.
      b.state = 'collapsing';
      b.collapseAge = 0;
      this.destroyedCount++;
      this.triggerExplosion(b.center, {
        big: true,
        colorHex: '#b8946e',
        debrisCount: 50,
        maxRing: 22,
        maxFire: 9.0,
      });
      this.smokeColumns.addEmitterAt(b.top, 'fire');
      if (this.onDamageChange) this.onDamageChange(this.destroyedCount, this.destructibles.length);
    }
  }

  /** Cráter en la arena y chorro de tierra/roca cuando un tiro del AT-AT cae en las dunas. */
  handleGroundHit(point) {
    this.spawnScorch(point, 2.8);
    this.spawnDebris(point, 14, '#a67b52', 13);
    this.spawnRing(point, 8.0, 0.35);
    if (this.storm && typeof this.storm.emitDust === 'function') {
      this.storm.emitDust(point);
    }
  }

  /** Restaura todos los edificios destruidos, limpia escombros/cráteres y apaga incendios. */
  repairAll() {
    for (let i = 0; i < this.destructibles.length; i++) {
      const b = this.destructibles[i];
      b.hp = b.maxHp;
      b.state = 'intact';
      b.collapseAge = 0;
      b.intactGroup.visible = true;
      b.intactGroup.position.set(0, 0, 0);
      b.intactGroup.rotation.set(0, 0, 0);
      b.ruinedGroup.visible = false;
    }
    this.destroyedCount = 0;

    _m4.compose(_zeroPos, _quat, _scaleZero);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debris[i].active = false;
      this.debris[i].resting = false;
      this.debrisMesh.setMatrixAt(i, _m4);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_SCORCHES; i++) {
      this.scorches[i].active = false;
      this.scorches[i].mesh.visible = false;
    }
    this.smokeColumns.clearNonPermanent();
    if (this.onDamageChange) this.onDamageChange(0, this.destructibles.length);
  }

  update(dt) {
    if (dt <= 0) return;

    // 1. Transición de colapso de edificios en 0.55 s.
    for (let i = 0; i < this.destructibles.length; i++) {
      const b = this.destructibles[i];
      if (b.state !== 'collapsing') continue;
      b.collapseAge += dt;
      const t = Math.min(1, b.collapseAge / 0.55);
      b.intactGroup.position.y = -t * t * 7.5;
      b.intactGroup.rotation.z = t * 0.22 * (i % 2 === 0 ? 1 : -1);
      if (t >= 1) {
        b.state = 'ruined';
        b.intactGroup.visible = false;
        b.ruinedGroup.visible = true;
      }
    }

    // 2. Escombros balísticos con gravedad 24, rebote y fricción.
    let debrisDirty = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debris[i];
      if (!d.active || d.resting) continue;
      debrisDirty = true;

      d.vel.y -= 24.0 * dt;
      d.pos.addScaledVector(d.vel, dt);
      d.rot.addScaledVector(d.rotVel, dt);

      const gy = getHeight(d.pos.x, d.pos.z) + d.size.y * 0.4;
      if (d.pos.y <= gy) {
        d.pos.y = gy;
        if (Math.abs(d.vel.y) < 1.6 && d.vel.lengthSq() < 4.5) {
          d.resting = true;
          d.vel.set(0, 0, 0);
        } else {
          d.vel.y = Math.abs(d.vel.y) * 0.32;
          d.vel.x *= 0.55;
          d.vel.z *= 0.55;
          d.rotVel.multiplyScalar(0.5);
        }
      }

      _euler.set(d.rot.x, d.rot.y, d.rot.z);
      _quat.setFromEuler(_euler);
      _m4.compose(d.pos, _quat, d.size);
      this.debrisMesh.setMatrixAt(i, _m4);
    }
    if (debrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Ondas expansivas.
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.duration) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const k = r.age / r.duration;
      r.mesh.scale.setScalar(0.8 + k * r.maxScale);
      r.mesh.material.opacity = (1.0 - k) * (1.0 - k) * 0.88;
    }

    // 4. Bolas de fuego HDR (amarillo-blanco -> naranja -> humo).
    for (let i = 0; i < MAX_FIREBALLS; i++) {
      const f = this.fireballs[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.duration) {
        f.active = false;
        f.mesh.visible = false;
        continue;
      }
      const k = f.age / f.duration;
      f.mesh.scale.setScalar(0.9 + k * f.maxScale);
      f.mesh.material.uniforms.uProgress.value = k;
    }
  }
}
