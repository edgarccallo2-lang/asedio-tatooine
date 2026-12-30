/**
 * Efectos volumétricos secundarios: columnas de fuego y humo (hasta 14 emisores
 * simultáneos, 960 partículas) para edificios dañados/colapsados de Mos Eisley,
 * la Cápsula de Escape estrellada y estelas de Cazas TIE derribados.
 */
import * as THREE from 'three';
import { createDustCloudTexture } from '../utils/ProceduralTextures.js';

const MAX_SMOKE = 960;
const MAX_EMITTERS = 14;
const HITS_TO_IGNITE = 3;

export class SmokeColumns {
  constructor(scene, buildingTops) {
    this.buildingTops = buildingTops;
    this.hitCounts = new Int32Array(buildingTops.length);
    this.emitters = []; // { pos: Vector3, timer: number, permanent: boolean, kind: 'fire'|'smoke' }

    this.positions = new Float32Array(MAX_SMOKE * 3);
    this.velocities = new Float32Array(MAX_SMOKE * 3);
    this.colors = new Float32Array(MAX_SMOKE * 4);
    this.life = new Float32Array(MAX_SMOKE);
    this.maxLife = new Float32Array(MAX_SMOKE);
    this.isFire = new Uint8Array(MAX_SMOKE);
    this.cursor = 0;

    for (let i = 0; i < MAX_SMOKE; i++) {
      this.positions[i * 3 + 1] = -999;
    }

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.Float32BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.Float32BufferAttribute(this.colors, 4);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);

    const mat = new THREE.PointsMaterial({
      size: 7.5,
      sizeAttenuation: true,
      map: createDustCloudTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      fog: true,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.name = 'columnasHumo';
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  /** Oscurece el humo de noche, conservando parte del brillo de las llamas. */
  setTint(tint) {
    this.points.material.color.setRGB(1, 1, 1).lerp(tint, 0.75);
  }

  /** Añade un emisor permanente suave (ej. Cápsula de Escape estrellada). */
  addPermanentEmitter(pos, kind = 'smoke') {
    this.emitters.push({ pos: pos.clone(), timer: 0, permanent: true, kind });
  }

  /** Añade una columna de fuego/humo en una posición arbitraria (ej. edificio colapsado). */
  addEmitterAt(pos, kind = 'fire') {
    if (this.emitters.length >= MAX_EMITTERS) return;
    // Evitar duplicados en el mismo punto.
    for (let i = 0; i < this.emitters.length; i++) {
      if (this.emitters[i].pos.distanceToSquared(pos) < 16) return;
    }
    this.emitters.push({ pos: pos.clone(), timer: 0, permanent: false, kind });
  }

  /** Registra un impacto sobre un edificio; tras 3 impactos enciende humo/fuego. */
  registerCityHit(buildingIndex) {
    if (buildingIndex == null || buildingIndex < 0 || buildingIndex >= this.buildingTops.length) {
      return;
    }
    this.hitCounts[buildingIndex]++;
    if (this.hitCounts[buildingIndex] >= HITS_TO_IGNITE) {
      this.addEmitterAt(this.buildingTops[buildingIndex], 'fire');
    }
  }

  /** Apaga los incendios de edificios al reparar Mos Eisley (conserva los permanentes). */
  clearNonPermanent() {
    this.hitCounts.fill(0);
    this.emitters = this.emitters.filter((e) => e.permanent);
  }

  /** Emite una partícula individual (útil para Cazas TIE cayendo en espiral). */
  spawnFrom(origin, kind = 'fire') {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_SMOKE;
    const i3 = i * 3;
    const i4 = i * 4;

    this.positions[i3] = origin.x + (Math.random() - 0.5) * 2.2;
    this.positions[i3 + 1] = origin.y + Math.random() * 0.6;
    this.positions[i3 + 2] = origin.z + (Math.random() - 0.5) * 2.2;

    this.velocities[i3] = (Math.random() - 0.5) * 1.4;
    this.velocities[i3 + 1] = kind === 'fire' ? 3.2 + Math.random() * 2.4 : 2.6 + Math.random() * 1.8;
    this.velocities[i3 + 2] = (Math.random() - 0.5) * 1.4;

    this.maxLife[i] = kind === 'fire' ? 4.2 + Math.random() * 2.2 : 5.0 + Math.random() * 2.2;
    this.life[i] = this.maxLife[i];
    this.isFire[i] = kind === 'fire' ? 1 : 0;

    if (kind === 'fire') {
      this.colors[i4] = 2.6;
      this.colors[i4 + 1] = 0.85;
      this.colors[i4 + 2] = 0.2;
      this.colors[i4 + 3] = 0.68;
    } else {
      this.colors[i4] = 0.36;
      this.colors[i4 + 1] = 0.32;
      this.colors[i4 + 2] = 0.28;
      this.colors[i4 + 3] = 0.42;
    }
  }

  update(dt, windVec) {
    if (dt <= 0) return;

    for (let e = 0; e < this.emitters.length; e++) {
      const em = this.emitters[e];
      em.timer -= dt;
      if (em.timer <= 0) {
        em.timer = em.permanent ? 0.28 : 0.14;
        this.spawnFrom(em.pos, em.kind);
      }
    }

    const wx = windVec ? windVec.x * 0.45 : 0;
    const wz = windVec ? windVec.z * 0.45 : 0;
    let dirty = false;

    for (let i = 0; i < MAX_SMOKE; i++) {
      if (this.life[i] <= 0) continue;
      dirty = true;
      this.life[i] -= dt;
      const i3 = i * 3;
      const i4 = i * 4;

      if (this.life[i] <= 0) {
        this.positions[i3 + 1] = -999;
        this.colors[i4 + 3] = 0;
        continue;
      }

      const age = 1.0 - this.life[i] / this.maxLife[i];
      this.positions[i3] += (this.velocities[i3] + wx * (0.3 + age * 0.9)) * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += (this.velocities[i3 + 2] + wz * (0.3 + age * 0.9)) * dt;

      if (this.isFire[i]) {
        if (age < 0.22) {
          const f = age / 0.22;
          this.colors[i4] = THREE.MathUtils.lerp(2.6, 0.28, f);
          this.colors[i4 + 1] = THREE.MathUtils.lerp(0.85, 0.24, f);
          this.colors[i4 + 2] = THREE.MathUtils.lerp(0.2, 0.2, f);
          this.colors[i4 + 3] = THREE.MathUtils.lerp(0.68, 0.56, f);
        } else {
          const fade = 1.0 - (age - 0.22) / 0.78;
          this.colors[i4] = 0.28;
          this.colors[i4 + 1] = 0.24;
          this.colors[i4 + 2] = 0.2;
          this.colors[i4 + 3] = Math.max(0, 0.56 * fade);
        }
      } else {
        const fade = 1.0 - age;
        this.colors[i4 + 3] = Math.max(0, 0.42 * fade);
      }
    }

    if (dirty) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
  }
}
