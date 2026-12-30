/**
 * Sistema de armas optimizado con InstancedMesh (haz HDR + resplandor
 * con color por instancia: VERDE para los Cazas TIE, ROJO para el AT-AT y el Halcón),
 * ImpactPool con 4 PointLight fijas y CombatDirector (ráfagas TIE, AT-AT y defensa
 * de la torreta dorsal del Halcón Milenario).
 */
import * as THREE from 'three';
import { getHeight } from '../objects/Environment.js';
import { createFireGeometry, createFireMaterial } from '../materials/FireMaterial.js';
import { createLaserBeamMaterial, createLaserGlowMaterial } from '../materials/LaserMaterial.js';
import { createSoftDotTexture } from '../utils/ProceduralTextures.js';
import { triggerATATCannonRecoil } from '../objects/Vehicles.js';

const MAX_LASERS = 160;
const ENGAGE_RANGE_SQ = 180 * 180; // alcance de los láseres entre naves
const _swept = new THREE.Vector3();
const MAX_FLASHES = 10;
const MAX_IMPACT_LIGHTS = 4;
const MAX_SPARK_PARTICLES = 600;

// Colores puros de los láseres; el brillo HDR lo añade laserMaterial.js.
const LASER_RED = new THREE.Color(1.0, 0.02, 0.015);
const LASER_GREEN = new THREE.Color(0.03, 1.0, 0.06);
// Paletas de los destellos de impacto: núcleo caliente y llama exterior.
const FLASH_RED = { hot: new THREE.Color(3.8, 1.7, 0.35), mid: new THREE.Color(1.5, 0.24, 0.02) };
const FLASH_GREEN = { hot: new THREE.Color(1.0, 3.6, 0.9), mid: new THREE.Color(0.05, 1.1, 0.1) };

// Temporales reutilizables (cero asignaciones por frame).
const _zAxis = new THREE.Vector3(0, 0, 1);
const _origin = new THREE.Vector3();
const _target = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scaleOne = new THREE.Vector3(1, 1, 1);
const _scaleFalcon = new THREE.Vector3(1.7, 1.7, 1.5); // más grandes: el piloto los ve desde atrás
const _scaleZero = new THREE.Vector3(0, 0, 0);
const _zeroPos = new THREE.Vector3(0, -999, 0);
const _mat4 = new THREE.Matrix4();

/**
 * Pool de destellos, 4 luces puntuales fijas y chispas/humo para impactos láser.
 */
export class ImpactPool {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'impactsGroup';
    scene.add(this.group);

    // 1. Destellos de fuego procedural reutilizables.
    const flashGeo = createFireGeometry();
    this.flashes = [];
    for (let i = 0; i < MAX_FLASHES; i++) {
      const mesh = new THREE.Mesh(flashGeo, createFireMaterial());
      mesh.visible = false;
      this.group.add(mesh);
      this.flashes.push({ mesh, age: 0, duration: 0.4, maxScale: 3.5, active: false });
    }
    this.flashCursor = 0;

    // 2. Pool FIJO de 4 PointLight (nunca se añaden ni quitan en ejecución).
    this.lights = [];
    for (let i = 0; i < MAX_IMPACT_LIGHTS; i++) {
      const light = new THREE.PointLight('#ff6a2a', 0, 34, 2);
      this.group.add(light);
      this.lights.push({ light, age: 0, duration: 0.38, peakIntensity: 180, active: false });
    }
    this.lightCount = MAX_IMPACT_LIGHTS;
    this.lightCursor = 0;

    // 3. Partículas secundarias de chispas y humo.
    this.sparkPos = new Float32Array(MAX_SPARK_PARTICLES * 3);
    this.sparkVel = new Float32Array(MAX_SPARK_PARTICLES * 3);
    this.sparkCol = new Float32Array(MAX_SPARK_PARTICLES * 3);
    this.sparkLife = new Float32Array(MAX_SPARK_PARTICLES);
    this.sparkKind = new Uint8Array(MAX_SPARK_PARTICLES); // 0 = chispa, 1 = humo
    this.sparkCursor = 0;

    for (let i = 0; i < MAX_SPARK_PARTICLES; i++) {
      this.sparkPos[i * 3 + 1] = -999;
    }

    const sparkGeo = new THREE.BufferGeometry();
    this.sparkPosAttr = new THREE.Float32BufferAttribute(this.sparkPos, 3);
    this.sparkPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkColAttr = new THREE.Float32BufferAttribute(this.sparkCol, 3);
    this.sparkColAttr.setUsage(THREE.DynamicDrawUsage);
    sparkGeo.setAttribute('position', this.sparkPosAttr);
    sparkGeo.setAttribute('color', this.sparkColAttr);

    const sparkMat = new THREE.PointsMaterial({
      size: 1.4,
      sizeAttenuation: true,
      map: createSoftDotTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: true,
    });
    this.sparks = new THREE.Points(sparkGeo, sparkMat);
    this.sparks.frustumCulled = false;
    this.group.add(this.sparks);
  }

  /** Limita las luces de impacto: cada PointLight encarece todos los píxeles de la escena. */
  setLightCount(count) {
    this.lightCount = count;
    this.lightCursor = 0;
    this.lights.forEach((l, i) => {
      l.light.visible = i < count;
    });
  }

  /** Activa un destello, luz puntual fija y ráfaga de chispas según el dueño del láser. */
  spawn(point, big = true, owner = 'atat') {
    const isGreen = owner === 'tie';

    const f = this.flashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % MAX_FLASHES;
    f.active = true;
    f.age = 0;
    f.duration = big ? 0.44 : 0.28;
    f.maxScale = big ? 4.2 : 1.9;
    f.mesh.position.copy(point);
    f.mesh.scale.setScalar(0.5);
    const palette = isGreen ? FLASH_GREEN : FLASH_RED;
    const fu = f.mesh.material.uniforms;
    fu.uHot.value.copy(palette.hot);
    fu.uMid.value.copy(palette.mid);
    fu.uSeed.value = Math.random() * 50;
    fu.uProgress.value = 0;
    f.mesh.visible = true;

    if (this.lightCount > 0) {
      const l = this.lights[this.lightCursor];
      this.lightCursor = (this.lightCursor + 1) % this.lightCount;
      l.active = true;
      l.age = 0;
      l.duration = big ? 0.4 : 0.22;
      l.peakIntensity = big ? 190 : 95;
      l.light.color.set(isGreen ? '#40ff55' : '#ff6a2a');
      l.light.position.copy(point);
      l.light.intensity = l.peakIntensity;
    }

    const sparkCount = big ? 26 : 12;
    for (let i = 0; i < sparkCount; i++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARK_PARTICLES;
      const i3 = idx * 3;
      const isSmoke = big && i >= sparkCount * 0.65;

      this.sparkPos[i3] = point.x + (Math.random() - 0.5) * 0.9;
      this.sparkPos[i3 + 1] = point.y + (Math.random() - 0.5) * 0.9;
      this.sparkPos[i3 + 2] = point.z + (Math.random() - 0.5) * 0.9;

      if (isSmoke) {
        this.sparkKind[idx] = 1;
        this.sparkVel[i3] = (Math.random() - 0.5) * 4.0;
        this.sparkVel[i3 + 1] = 4.0 + Math.random() * 5.0;
        this.sparkVel[i3 + 2] = (Math.random() - 0.5) * 4.0;
        const g = 0.22 + Math.random() * 0.14;
        this.sparkCol[i3] = g;
        this.sparkCol[i3 + 1] = g * 0.92;
        this.sparkCol[i3 + 2] = g * 0.82;
        this.sparkLife[idx] = 1.6 + Math.random() * 1.1;
      } else {
        this.sparkKind[idx] = 0;
        const speed = big ? 12 + Math.random() * 16 : 7 + Math.random() * 9;
        const theta = Math.random() * Math.PI * 2;
        const elev = Math.random() * Math.PI * 0.65;
        this.sparkVel[i3] = Math.cos(theta) * Math.cos(elev) * speed;
        this.sparkVel[i3 + 1] = Math.sin(elev) * speed + 3.0;
        this.sparkVel[i3 + 2] = Math.sin(theta) * Math.cos(elev) * speed;
        if (isGreen) {
          this.sparkCol[i3] = 0.25;
          this.sparkCol[i3 + 1] = 1.0;
          this.sparkCol[i3 + 2] = 0.3;
        } else {
          this.sparkCol[i3] = 1.0;
          this.sparkCol[i3 + 1] = 0.45 + Math.random() * 0.35;
          this.sparkCol[i3 + 2] = 0.1;
        }
        this.sparkLife[idx] = 0.35 + Math.random() * 0.4;
      }
    }
  }

  update(dt) {
    for (let i = 0; i < MAX_FLASHES; i++) {
      const f = this.flashes[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.duration) {
        f.active = false;
        f.mesh.visible = false;
        continue;
      }
      const k = f.age / f.duration;
      f.mesh.scale.setScalar(0.5 + k * f.maxScale);
      f.mesh.material.uniforms.uProgress.value = k;
    }

    for (let i = 0; i < MAX_IMPACT_LIGHTS; i++) {
      const l = this.lights[i];
      if (!l.active) continue;
      l.age += dt;
      if (l.age >= l.duration) {
        l.active = false;
        l.light.intensity = 0;
        continue;
      }
      const k = 1.0 - l.age / l.duration;
      l.light.intensity = l.peakIntensity * k * k;
    }

    let dirty = false;
    for (let i = 0; i < MAX_SPARK_PARTICLES; i++) {
      if (this.sparkLife[i] <= 0) continue;
      dirty = true;
      this.sparkLife[i] -= dt;
      const i3 = i * 3;
      if (this.sparkLife[i] <= 0) {
        this.sparkPos[i3 + 1] = -999;
        continue;
      }
      if (this.sparkKind[i] === 0) {
        this.sparkVel[i3 + 1] -= 20.0 * dt;
      } else {
        this.sparkVel[i3] *= 1 - 1.2 * dt;
        this.sparkVel[i3 + 2] *= 1 - 1.2 * dt;
      }
      this.sparkPos[i3] += this.sparkVel[i3] * dt;
      this.sparkPos[i3 + 1] += this.sparkVel[i3 + 1] * dt;
      this.sparkPos[i3 + 2] += this.sparkVel[i3 + 2] * dt;
    }
    if (dirty) {
      this.sparkPosAttr.needsUpdate = true;
      this.sparkColAttr.needsUpdate = true;
    }
  }
}

/**
 * Distancia² de `point` al segmento recorrido en el último paso (de `end` hacia atrás `len`).
 * Evita que un láser rápido atraviese un objetivo pequeño entre dos cuadros.
 */
function sweptDistanceSq(point, end, dir, len) {
  _swept.subVectors(end, point);
  const back = THREE.MathUtils.clamp(_swept.dot(dir), 0, len);
  return _swept.addScaledVector(dir, -back).lengthSq();
}

/**
 * Pool de proyectiles láser implementado con solo 2 InstancedMesh
 * (haz HDR + resplandor coloreado por instancia).
 */
export class LaserPool {
  constructor(scene, impactPool) {
    this.impactPool = impactPool;
    this.group = new THREE.Group();
    this.group.name = 'lasersGroup';
    scene.add(this.group);

    const coreGeo = new THREE.CapsuleGeometry(0.17, 5.6, 4, 12);
    coreGeo.rotateX(Math.PI / 2);
    const coreMat = createLaserBeamMaterial();

    const haloGeo = new THREE.CapsuleGeometry(0.62, 5.8, 6, 16);
    haloGeo.rotateX(Math.PI / 2);
    const haloMat = createLaserGlowMaterial();

    this.coreMesh = new THREE.InstancedMesh(coreGeo, coreMat, MAX_LASERS);
    this.haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, MAX_LASERS);
    this.coreMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.haloMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.coreMesh.frustumCulled = false;
    this.haloMesh.frustumCulled = false;

    this.group.add(this.coreMesh);
    this.group.add(this.haloMesh);

    this.lasers = [];
    _mat4.compose(_zeroPos, _quat, _scaleZero);
    for (let i = 0; i < MAX_LASERS; i++) {
      this.coreMesh.setMatrixAt(i, _mat4);
      this.haloMesh.setMatrixAt(i, _mat4);
      this.haloMesh.setColorAt(i, LASER_RED);
      this.lasers.push({
        pos: new THREE.Vector3(),
        dir: new THREE.Vector3(0, 0, 1),
        quat: new THREE.Quaternion(),
        speed: 100,
        traveled: 0,
        maxDist: 250,
        owner: 'tie',
        active: false,
      });
    }
    this.coreMesh.instanceMatrix.needsUpdate = true;
    this.haloMesh.instanceMatrix.needsUpdate = true;
    // Haz y resplandor comparten el mismo color por instancia.
    this.coreMesh.instanceColor = this.haloMesh.instanceColor;
    this.haloMesh.instanceColor.needsUpdate = true;
    this.cursor = 0;
  }

  /** Dispara un láser reutilizando el siguiente índice del InstancedMesh. */
  fire(origin, dir, speed, owner, maxDist = 260) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_LASERS;
    const slot = this.lasers[i];

    slot.active = true;
    slot.owner = owner;
    slot.speed = speed;
    slot.traveled = 0;
    slot.maxDist = maxDist;
    slot.pos.copy(origin);
    slot.dir.copy(dir).normalize();
    slot.quat.setFromUnitVectors(_zAxis, slot.dir);

    _mat4.compose(slot.pos, slot.quat, slot.owner === 'falcon' ? _scaleFalcon : _scaleOne);
    this.coreMesh.setMatrixAt(i, _mat4);
    this.haloMesh.setMatrixAt(i, _mat4);
    this.haloMesh.setColorAt(i, owner === 'tie' ? LASER_GREEN : LASER_RED);

    this.coreMesh.instanceMatrix.needsUpdate = true;
    this.haloMesh.instanceMatrix.needsUpdate = true;
    this.haloMesh.instanceColor.needsUpdate = true;
  }

  /** Actualiza láseres activos y dispara callbacks de impacto en ciudad, TIE y dunas. */
  update(dt, { cityColliders, falcon, ties, onCityHit, onTieHit, onFalconHit, onGroundHit }) {
    const falconR = falcon.userData.colliderRadius;
    const falconRSq = falconR * falconR;
    let dirty = false;

    for (let i = 0; i < MAX_LASERS; i++) {
      const l = this.lasers[i];
      if (!l.active) continue;
      dirty = true;

      const step = l.speed * dt;
      l.pos.addScaledVector(l.dir, step);
      l.traveled += step;

      let hit = false;
      let bigImpact = false;

      if (l.owner === 'tie') {
        if (l.pos.distanceToSquared(falcon.position) <= falconRSq) {
          hit = true;
          bigImpact = false;
          if (onFalconHit) onFalconHit(l.pos);
        }
      } else if (l.owner === 'falcon') {
        for (let t = 0; t < ties.length; t++) {
          if (ties[t].userData.state !== 'flying') continue;
          const tieR = ties[t].userData.colliderRadius;
          if (sweptDistanceSq(ties[t].position, l.pos, l.dir, step) <= tieR * tieR) {
            hit = true;
            bigImpact = false;
            if (onTieHit) onTieHit(ties[t], l.pos);
            break;
          }
        }
      } else {
        // Proyectiles del AT-AT contra Mos Eisley.
        for (let c = 0; c < cityColliders.length; c++) {
          const col = cityColliders[c];
          if (col.buildingIndex == null || col.buildingIndex < 0) continue;
          if (l.pos.distanceToSquared(col.center) <= col.radius * col.radius) {
            hit = true;
            bigImpact = true;
            if (onCityHit) onCityHit(col.buildingIndex, l.pos);
            break;
          }
        }
      }

      if (!hit && l.pos.y <= getHeight(l.pos.x, l.pos.z)) {
        hit = true;
        bigImpact = l.owner === 'atat';
        if (l.owner === 'atat' && onGroundHit) onGroundHit(l.pos);
      }

      if (hit || l.traveled >= l.maxDist) {
        if (hit) this.impactPool.spawn(l.pos, bigImpact, l.owner);
        l.active = false;
        _mat4.compose(_zeroPos, l.quat, _scaleZero);
      } else {
        _mat4.compose(l.pos, l.quat, l.owner === 'falcon' ? _scaleFalcon : _scaleOne);
      }
      this.coreMesh.setMatrixAt(i, _mat4);
      this.haloMesh.setMatrixAt(i, _mat4);
    }

    if (dirty) {
      this.coreMesh.instanceMatrix.needsUpdate = true;
      this.haloMesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/**
 * Director de combate: ráfagas verdes de los 3 Cazas TIE, defensa roja de la torreta
 * dorsal del Halcón cada 2.5 s y bombardeo rojo alternado de los cañones del AT-AT.
 */
export class CombatDirector {
  constructor(laserPool, cityTargets) {
    this.laserPool = laserPool;
    this.cityTargets = cityTargets;
    this.tieStates = [
      { cooldown: 0.5, burstLeft: 0, burstTimer: 0 },
      { cooldown: 1.2, burstLeft: 0, burstTimer: 0 },
      { cooldown: 1.8, burstLeft: 0, burstTimer: 0 },
    ];
    this.falconTimer = 2.0;
    this.atatTimer = 0.7;
    this.atatBarrelIdx = 0;
  }

  update(dt, ties, falcon, atat) {
    // 1. Cazas TIE (doble láser verde paralelo) persiguiendo al Halcón.
    for (let i = 0; i < ties.length; i++) {
      if (ties[i].userData.state !== 'flying') continue;
      const st = this.tieStates[i];
      if (st.burstLeft > 0) {
        st.burstTimer -= dt;
        if (st.burstTimer <= 0) {
          _target.copy(falcon.position);
          _target.x += (Math.random() - 0.5) * 18.0;
          _target.y += (Math.random() - 0.5) * 9.0;
          _target.z += (Math.random() - 0.5) * 18.0;

          const tips = ties[i].userData.cannonTips || [ties[i].userData.cannonTip];
          for (let b = 0; b < tips.length; b++) {
            tips[b].getWorldPosition(_origin);
            _dir.subVectors(_target, _origin).normalize();
            this.laserPool.fire(_origin, _dir, 140, 'tie', 180);
          }
          st.burstLeft--;
          st.burstTimer = 0.14;
        }
      } else {
        st.cooldown -= dt;
        if (st.cooldown <= 0 && ties[i].position.distanceToSquared(falcon.position) < ENGAGE_RANGE_SQ) {
          st.burstLeft = 3;
          st.burstTimer = 0;
          st.cooldown = 1.2 + Math.random() * 0.8;
        }
      }
    }

    // 2. Torreta dorsal del Halcón (láser rojo defensivo hacia el TIE más cercano en vuelo).
    this.falconTimer -= dt;
    if (this.falconTimer <= 0 && ties.length > 0) {
      let nearest = null;
      let bestDistSq = ENGAGE_RANGE_SQ;
      for (let i = 0; i < ties.length; i++) {
        if (ties[i].userData.state !== 'flying') continue;
        const dSq = falcon.position.distanceToSquared(ties[i].position);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearest = ties[i];
        }
      }
      if (nearest) {
        this.falconTimer = 2.5;
        falcon.userData.turretTip.getWorldPosition(_origin);
        _target.copy(nearest.position);
        _target.x += (Math.random() - 0.5) * 6.0;
        _target.y += (Math.random() - 0.5) * 3.5;
        _target.z += (Math.random() - 0.5) * 6.0;
        _dir.subVectors(_target, _origin).normalize();
        this.laserPool.fire(_origin, _dir, 150, 'falcon', 180);
      }
    }

    // 3. Cañones frontales del AT-AT (láser rojo + retroceso axial individual).
    this.atatTimer -= dt;
    if (this.atatTimer <= 0 && this.cityTargets.length > 0) {
      this.atatTimer = 1.35;
      const barrelIdx = this.atatBarrelIdx;
      const tips = atat.userData.cannonTips;
      tips[barrelIdx].getWorldPosition(_origin);
      this.atatBarrelIdx = (barrelIdx + 1) % tips.length;

      const idx = Math.floor(Math.random() * this.cityTargets.length);
      _target.copy(this.cityTargets[idx]);
      _target.x += (Math.random() - 0.5) * 2.5;
      _target.y += (Math.random() - 0.5) * 1.5;
      _target.z += (Math.random() - 0.5) * 2.5;
      _dir.subVectors(_target, _origin).normalize();
      this.laserPool.fire(_origin, _dir, 95, 'atat', 280);

      // Disparar retroceso del cañón y orientar sutilmente la cabeza hacia el objetivo.
      triggerATATCannonRecoil(atat, barrelIdx);
      atat.userData.headTargetYaw = THREE.MathUtils.clamp((idx / this.cityTargets.length - 0.5) * 0.8, -0.35, 0.35);
    }
  }
}
