/**
 * Tormenta de arena realista de 3 capas centradas dinámicamente en la cámara:
 * - Capa 1: Granos físicos (hasta 25 600 Points) simulados en la GPU con colisiones.
 * - Capa 2: Estelas rasantes de viento (hasta 3 000 LineSegments con alfa en cabeza y cola).
 * - Capa 3: Nubes volumétricas de polvo (hasta 380 Points con color RGBA y fade por distancia).
 *
 * También expone `storm.wind` (Vector3) para la deriva del humo y `emitDust(pos)`
 * para las estelas del Reptador Jawa y las pisadas del AT-AT.
 */
import * as THREE from 'three';
import { getHeight } from '../objects/Environment.js';
import { GrainSimulation, MAX_GRAINS } from './SandGPU.js';
import { createDustCloudTexture, createSoftDotTexture } from '../utils/ProceduralTextures.js';

/** Intensidad de tormenta al arrancar (compartida con la atmósfera y la GUI). */
export const DEFAULT_STORM_INTENSITY = 0.15;

const MAX_STREAKS = 3000;
const STREAK_HALF = 80;
const STREAK_MAX_ALT = 6;

const MAX_CLOUDS = 380;
const CLOUD_HALF = 160;
const CLOUD_MAX_ALT = 28;

/** Smoothstep escalar para atenuar nubes demasiado cercanas a la cámara. */
function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export class SandStorm {
  constructor(renderer, staticColliders = [], dynamicColliders = []) {
    this.group = new THREE.Group();
    this.group.name = 'sistemaArena';
    // Alias compatible con código que espera .points.
    this.points = this.group;

    this.qualityFactor = 1.0;
    this.wind = new THREE.Vector3(12, 0, 4);

    this.params = {
      intensity: DEFAULT_STORM_INTENSITY,
      baseSpeed: 30,
      windDir: 20,
      gusts: true,
      turbulence: 3.5,
      gravity: 9.8,
      drag: 1.5,
      restitution: 0.4,
      showClouds: true,
      showStreaks: true,
    };

    // --- Capa 1: Granos de arena físicos, simulados en la GPU (ver sandGPU.js) ---
    this.grains = new GrainSimulation(renderer, staticColliders, dynamicColliders, createSoftDotTexture());
    this.group.add(this.grains.points);

    // --- Capa 2: Estelas rasantes de viento (LineSegments con RGBA) ---
    this.sHead = new Float32Array(MAX_STREAKS * 3);
    this.sSpeedMul = new Float32Array(MAX_STREAKS);
    this.sLinePos = new Float32Array(MAX_STREAKS * 6);
    this.sLineCol = new Float32Array(MAX_STREAKS * 8);

    for (let i = 0; i < MAX_STREAKS; i++) {
      const i3 = i * 3;
      const x = (Math.random() - 0.5) * STREAK_HALF * 2;
      const z = (Math.random() - 0.5) * STREAK_HALF * 2;
      const gy = getHeight(x, z);
      this.sHead[i3] = x;
      this.sHead[i3 + 1] = gy + 0.35 + Math.random() * STREAK_MAX_ALT;
      this.sHead[i3 + 2] = z;
      this.sSpeedMul[i] = 1.15 + Math.random() * 0.45;

      const c8 = i * 8;
      // Cabeza (arena clara con alfa), cola (transparente).
      this.sLineCol[c8] = 0.88;
      this.sLineCol[c8 + 1] = 0.72;
      this.sLineCol[c8 + 2] = 0.5;
      this.sLineCol[c8 + 3] = 0.55;
      this.sLineCol[c8 + 4] = 0.88;
      this.sLineCol[c8 + 5] = 0.72;
      this.sLineCol[c8 + 6] = 0.5;
      this.sLineCol[c8 + 7] = 0.0;
    }

    this.sGeo = new THREE.BufferGeometry();
    this.sPosAttr = new THREE.Float32BufferAttribute(this.sLinePos, 3);
    this.sPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.sColAttr = new THREE.Float32BufferAttribute(this.sLineCol, 4);
    this.sColAttr.setUsage(THREE.DynamicDrawUsage);
    this.sGeo.setAttribute('position', this.sPosAttr);
    this.sGeo.setAttribute('color', this.sColAttr);

    this.sMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.streakLines = new THREE.LineSegments(this.sGeo, this.sMat);
    this.streakLines.frustumCulled = false;
    this.group.add(this.streakLines);

    // --- Capa 3: Nubes volumétricas de polvo (Points RGBA + fade por cámara) ---
    this.cPos = new Float32Array(MAX_CLOUDS * 3);
    this.cCol = new Float32Array(MAX_CLOUDS * 4);
    this.cLife = new Float32Array(MAX_CLOUDS);
    this.cMaxLife = new Float32Array(MAX_CLOUDS);
    this.cEmitted = new Uint8Array(MAX_CLOUDS);
    this.cCursor = 0;

    for (let i = 0; i < MAX_CLOUDS; i++) {
      const i3 = i * 3;
      const i4 = i * 4;
      const x = (Math.random() - 0.5) * CLOUD_HALF * 2;
      const z = (Math.random() - 0.5) * CLOUD_HALF * 2;
      this.cPos[i3] = x;
      this.cPos[i3 + 1] = getHeight(x, z) + 1.0 + Math.random() * CLOUD_MAX_ALT;
      this.cPos[i3 + 2] = z;
      this.cMaxLife[i] = 6.0 + Math.random() * 8.0;
      this.cLife[i] = Math.random() * this.cMaxLife[i];
      this.cCol[i4] = 0.86;
      this.cCol[i4 + 1] = 0.67;
      this.cCol[i4 + 2] = 0.44;
      this.cCol[i4 + 3] = 0.0;
    }

    this.cGeo = new THREE.BufferGeometry();
    this.cPosAttr = new THREE.Float32BufferAttribute(this.cPos, 3);
    this.cPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.cColAttr = new THREE.Float32BufferAttribute(this.cCol, 4);
    this.cColAttr.setUsage(THREE.DynamicDrawUsage);
    this.cGeo.setAttribute('position', this.cPosAttr);
    this.cGeo.setAttribute('color', this.cColAttr);

    this.cMat = new THREE.PointsMaterial({
      size: 34,
      sizeAttenuation: true,
      map: createDustCloudTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.cloudPoints = new THREE.Points(this.cGeo, this.cMat);
    this.cloudPoints.frustumCulled = false;
    this.group.add(this.cloudPoints);

    this.applyIntensity();
  }

  /** Ajusta los conteos visibles según la intensidad maestra y la calidad gráfica. */
  applyIntensity() {
    const t = THREE.MathUtils.clamp(this.params.intensity, 0, 1);
    const q = this.qualityFactor;

    this.grains.setActiveCount(Math.floor(MAX_GRAINS * t * q));
    this.activeStreaks = this.params.showStreaks ? Math.floor(MAX_STREAKS * t * q) : 0;
    this.activeClouds = this.params.showClouds ? Math.floor(MAX_CLOUDS * Math.min(1, 0.2 + t * 0.8) * q) : 0;

    this.sGeo.setDrawRange(0, this.activeStreaks * 2);
    this.cGeo.setDrawRange(0, this.activeClouds);

    this.grains.material.opacity = THREE.MathUtils.lerp(0.28, 0.78, t);
    this.streakLines.visible = this.activeStreaks > 0;
    this.cloudPoints.visible = this.activeClouds > 0;
  }

  /** Tiñe la arena según la luz ambiente: sus materiales no reciben iluminación. */
  setTint(tint) {
    this.grains.material.color.set('#d8b07a').multiply(tint);
    this.sMat.color.copy(tint);
    this.cMat.color.copy(tint);
  }

  setQualityFactor(factor) {
    this.qualityFactor = factor;
    this.applyIntensity();
  }

  /** Reutiliza una nube de polvo en `pos` (usado por Reptador Jawa y pisadas del AT-AT). */
  emitDust(pos) {
    if (!this.params.showClouds || this.activeClouds <= 0) return;
    const i = this.cCursor;
    this.cCursor = (this.cCursor + 1) % this.activeClouds;
    const i3 = i * 3;
    this.cPos[i3] = pos.x + (Math.random() - 0.5) * 3.0;
    this.cPos[i3 + 1] = pos.y + 1.5 + Math.random() * 2.5;
    this.cPos[i3 + 2] = pos.z + (Math.random() - 0.5) * 3.0;
    this.cMaxLife[i] = 4.5 + Math.random() * 3.0;
    this.cLife[i] = this.cMaxLife[i];
    this.cEmitted[i] = 1;
  }

  /** Avanza la simulación de las 3 capas centradas en `cameraPos`. */
  update(dt, elapsed, cameraPos) {
    if (dt <= 0) return;

    const p = this.params;
    const t = THREE.MathUtils.clamp(p.intensity, 0, 1);

    // Viento global con ráfagas suaves.
    const gust = p.gusts
      ? 1.0 + 0.35 * Math.sin(0.23 * elapsed) + 0.2 * Math.sin(0.71 * elapsed + 1.3)
      : 1.0;
    const dirDeg = p.windDir + (p.gusts ? 10.0 * Math.sin(0.05 * elapsed) : 0.0);
    const rad = THREE.MathUtils.degToRad(dirDeg);
    const speed = p.baseSpeed * t * gust;
    const windX = Math.cos(rad) * speed;
    const windZ = Math.sin(rad) * speed;
    this.wind.set(windX, 0, windZ);

    const cx = cameraPos.x;
    const cy = cameraPos.y;
    const cz = cameraPos.z;

    // 1. Capa de granos físicos (integración y colisiones en la GPU).
    const turb = p.turbulence * (0.35 + t * 0.65);
    this.grains.update(dt, elapsed, p, windX, windZ, turb, cameraPos);

    // 2. Capa de estelas rasantes de viento (LineSegments).
    if (this.activeStreaks > 0) {
      const sHead = this.sHead;
      const sPos = this.sLinePos;
      const sCol = this.sLineCol;
      const sMul = this.sSpeedMul;
      const streakAlpha = 0.55 * t;

      for (let i = 0; i < this.activeStreaks; i++) {
        const i3 = i * 3;
        const mul = sMul[i] * 1.3;
        const vx = windX * mul;
        const vz = windZ * mul;

        let hx = sHead[i3] + vx * dt;
        let hy = sHead[i3 + 1];
        let hz = sHead[i3 + 2] + vz * dt;

        if (hx - cx > STREAK_HALF) hx -= STREAK_HALF * 2;
        else if (hx - cx < -STREAK_HALF) hx += STREAK_HALF * 2;
        if (hz - cz > STREAK_HALF) hz -= STREAK_HALF * 2;
        else if (hz - cz < -STREAK_HALF) hz += STREAK_HALF * 2;

        const gy = getHeight(hx, hz);
        const relY = hy - gy;
        if (relY < 0.25 || relY > STREAK_MAX_ALT + 3.0) {
          hy = gy + 0.35 + Math.random() * STREAK_MAX_ALT;
        } else {
          hy += Math.sin(elapsed * 3.0 + i) * 0.4 * dt;
        }

        sHead[i3] = hx;
        sHead[i3 + 1] = hy;
        sHead[i3 + 2] = hz;

        const p6 = i * 6;
        sPos[p6] = hx;
        sPos[p6 + 1] = hy;
        sPos[p6 + 2] = hz;
        sPos[p6 + 3] = hx - vx * 0.12;
        sPos[p6 + 4] = hy;
        sPos[p6 + 5] = hz - vz * 0.12;

        sCol[i * 8 + 3] = streakAlpha;
      }
      this.sPosAttr.needsUpdate = true;
      this.sColAttr.needsUpdate = true;
    }

    // 3. Capa de nubes volumétricas de polvo.
    if (this.activeClouds > 0) {
      const cPos = this.cPos;
      const cCol = this.cCol;
      const cLife = this.cLife;
      const cMax = this.cMaxLife;
      const cEm = this.cEmitted;

      for (let i = 0; i < this.activeClouds; i++) {
        const i3 = i * 3;
        const i4 = i * 4;
        cLife[i] -= dt;

        if (cLife[i] <= 0) {
          cEm[i] = 0;
          cMax[i] = 6.0 + Math.random() * 8.0;
          cLife[i] = cMax[i];
          const nx = cx + (Math.random() - 0.5) * CLOUD_HALF * 2;
          const nz = cz + (Math.random() - 0.5) * CLOUD_HALF * 2;
          cPos[i3] = nx;
          cPos[i3 + 1] = getHeight(nx, nz) + 1.5 + Math.random() * CLOUD_MAX_ALT;
          cPos[i3 + 2] = nz;
        }

        let px = cPos[i3] + (windX * 0.6 + Math.sin(elapsed * 0.4 + i) * 1.1) * dt;
        let py = cPos[i3 + 1] + (cEm[i] ? 0.9 : Math.sin(elapsed * 0.5 + i * 1.3) * 0.45) * dt;
        let pz = cPos[i3 + 2] + (windZ * 0.6 + Math.cos(elapsed * 0.35 + i) * 1.1) * dt;

        if (!cEm[i]) {
          if (px - cx > CLOUD_HALF) px -= CLOUD_HALF * 2;
          else if (px - cx < -CLOUD_HALF) px += CLOUD_HALF * 2;
          if (pz - cz > CLOUD_HALF) pz -= CLOUD_HALF * 2;
          else if (pz - cz < -CLOUD_HALF) pz += CLOUD_HALF * 2;
        }

        const gy = getHeight(px, pz);
        if (py < gy + 1.2) py = gy + 1.2;

        cPos[i3] = px;
        cPos[i3 + 1] = py;
        cPos[i3 + 2] = pz;

        // Desvanecimiento suave en nacimiento/muerte y por proximidad a la cámara.
        const ageNorm = 1.0 - cLife[i] / cMax[i];
        const fadeLife = Math.sin(ageNorm * Math.PI);
        const distCam = Math.hypot(px - cx, py - cy, pz - cz);
        const fadeCam = smoothstep(8, 25, distCam);
        const baseAlpha = cEm[i] ? 0.22 : 0.13;
        cCol[i4 + 3] = baseAlpha * fadeLife * (cEm[i] ? Math.max(0.35, t) : t) * fadeCam;
      }
      this.cPosAttr.needsUpdate = true;
      this.cColAttr.needsUpdate = true;
    }
  }
}
