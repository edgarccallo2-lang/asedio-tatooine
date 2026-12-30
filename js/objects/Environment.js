/**
 * Gran mapa de Tatooine (1200×1200) y Gran Mos Eisley en 4 distritos:
 * - Función analítica getHeight(x, z) con 7 asentamientos/hitos aplanados
 *   (Palacio de Jabba elevado +16 u sobre una meseta rocosa).
 * - Dunas asimétricas talladas por el viento, salinas secas (Great Chott),
 *   14 buttes estratificados de Jundland, Arco de Beggar's Canyon y 280 rocas instanciadas.
 * - Gran Mos Eisley optimizado con MeshBatcher (mergeGeometries):
 *   · 14 edificios destruibles (intactGroup + ruinedGroup con brasas y muros rotos)
 *   · 4 distritos de fondo (~45 estructuras fusionadas en muy pocos draw calls):
 *     Espaciopuerto (Bahías 94 y 87 con carguero), Plaza/Cantina, Bazar de callejones
 *     curvos con arcos/puentes y Distrito Industrial con silos y tuberías elevadas.
 */
import * as THREE from 'three';
import { Group } from '../core/Object3D.js';
import { MeshBatcher, createRng, makeArchGeo, makeTrapezoidGeo } from '../geometries/ProceduralGeometries.js';
import { SphereGeometry } from '../geometries/SphereGeometry.js';
import { BasicMaterial } from '../materials/BasicMaterial.js';
import { createOpeningMaterial } from '../materials/NightLights.js';
import { Mesh } from './Mesh.js';
import {
  createAdobeBumpTexture,
  createAdobeTexture,
  createPalaceBumpTexture,
  createPalaceStoneTexture,
  createSandBumpTexture,
  createSandTexture,
} from '../utils/ProceduralTextures.js';

export const TERRAIN_SIZE = 1200;
export const CITY_CENTER = new THREE.Vector3(55, 0, 25);

// Direcciones normalizadas de los soles gemelos (bajos sobre el horizonte lejano).
export const SUN1_DIR = new THREE.Vector3(-0.28, 0.22, -1).normalize();
export const SUN2_DIR = new THREE.Vector3(-0.12, 0.16, -1).normalize();

/** Altura base de dunas asimétricas talladas por el viento (barlovento suave, sotavento marcado). */
function duneHeight(x, z) {
  const p1 = 0.024 * x + 0.65 * Math.cos(0.016 * z);
  const p2 = 0.038 * z + 0.03 * x;
  const asymmetric1 = Math.sin(p1 + 0.35 * Math.sin(p1));
  const asymmetric2 = Math.sin(p2 + 0.35 * Math.sin(p2));
  const dunes =
    6.4 * asymmetric1 +
    3.5 * asymmetric2 +
    1.1 * Math.sin(0.11 * x) * Math.cos(0.095 * z) +
    11.0;
  return Math.max(0.5, dunes);
}

/** 7 zonas de asentamientos y monumentos aplanados sobre el mapa 1200×1200. */
export const SETTLEMENTS = [
  { name: 'Mos Eisley', center: new THREE.Vector2(55, 25), inner: 85, outer: 125, elevationBoost: 0, plateau: 0 },
  { name: 'Anchorhead', center: new THREE.Vector2(-200, -145), inner: 38, outer: 68, elevationBoost: 0, plateau: 0 },
  { name: 'Granja Lars', center: new THREE.Vector2(210, -165), inner: 28, outer: 54, elevationBoost: 0, plateau: 0 },
  { name: 'Palacio de Jabba', center: new THREE.Vector2(-275, 165), inner: 36, outer: 72, elevationBoost: 16, plateau: 0 },
  { name: 'Arena de Mos Espa', center: new THREE.Vector2(265, 175), inner: 55, outer: 90, elevationBoost: 0, plateau: 0 },
  { name: 'Campamento Tusken', center: new THREE.Vector2(-230, -10), inner: 22, outer: 44, elevationBoost: 0, plateau: 0 },
  { name: 'Puesto Imperial', center: new THREE.Vector2(-150, 180), inner: 28, outer: 52, elevationBoost: 0, plateau: 0 },
];
for (const s of SETTLEMENTS) {
  s.plateau = duneHeight(s.center.x, s.center.y) + s.elevationBoost;
}

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Altura analítica y determinista del terreno en coordenadas mundiales (x, z). */
export function getHeight(x, z) {
  let h = duneHeight(x, z);
  let outsideFactor = 1.0;

  for (let i = 0; i < SETTLEMENTS.length; i++) {
    const s = SETTLEMENTS[i];
    const dist = Math.hypot(x - s.center.x, z - s.center.y);
    if (dist < s.outer) {
      const m = smoothstep(s.inner, s.outer, dist);
      h = THREE.MathUtils.lerp(s.plateau, h, m);
      if (m < outsideFactor) outsideFactor = m;
    }
  }

  if (outsideFactor > 0) {
    h += 0.55 * Math.sin(0.28 * x + 0.16 * z) * outsideFactor;
  }

  return h;
}

/**
 * Traducción a GLSL de getHeight(x, z), generada con las mismas constantes de SETTLEMENTS.
 * Si se cambia duneHeight o getHeight hay que reflejarlo aquí.
 */
const glf = (n) => n.toFixed(5);
export const TERRAIN_HEIGHT_GLSL = /* glsl */ `
  float terrainHeight(vec2 q) {
    float p1 = 0.024 * q.x + 0.65 * cos(0.016 * q.y);
    float p2 = 0.038 * q.y + 0.03 * q.x;
    float h = 6.4 * sin(p1 + 0.35 * sin(p1)) + 3.5 * sin(p2 + 0.35 * sin(p2))
            + 1.1 * sin(0.11 * q.x) * cos(0.095 * q.y) + 11.0;
    h = max(0.5, h);
    float outside = 1.0;
    float m;
    ${SETTLEMENTS.map(
      (s) => `m = smoothstep(${glf(s.inner)}, ${glf(s.outer)}, distance(q, vec2(${glf(s.center.x)}, ${glf(s.center.y)})));
    h = mix(${glf(s.plateau)}, h, m);
    outside = min(outside, m);`
    ).join('\n    ')}
    return h + 0.55 * sin(0.28 * q.x + 0.16 * q.y) * outside;
  }
`;

/** Devuelve true si (x, z) cae dentro del radio exterior de algún asentamiento. */
export function isNearSettlement(x, z, extraMargin = 0) {
  for (let i = 0; i < SETTLEMENTS.length; i++) {
    const s = SETTLEMENTS[i];
    if (Math.hypot(x - s.center.x, z - s.center.y) < s.outer + extraMargin) {
      return true;
    }
  }
  return false;
}

/** Hash determinista de una posición 3D para desplazar vértices sin grietas. */
function hashPos(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Construye el gran terreno desértico 1200×1200 con colores de vértice,
 * 14 buttes estratificados de Jundland, Arco de Beggar's Canyon y 280 rocas instanciadas.
 */
export function createTerrain() {
  const terrenoGroup = new THREE.Group();
  terrenoGroup.name = 'terrenoGroup';

  const sandTex = createSandTexture(58);
  const sandBump = createSandBumpTexture(62);
  const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 360, 360);
  geometry.rotateX(-Math.PI / 2);

  const pos = geometry.attributes.position;
  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = getHeight(pos.getX(i), pos.getZ(i));
    pos.setY(i, y);
    if (y < minH) minH = y;
    if (y > maxH) maxH = y;
  }
  pos.needsUpdate = true;

  // Colores de vértice: salinas secas pálidas en valles, ocre en laderas, roca alta en mesetas.
  const colors = new Float32Array(pos.count * 3);
  const colSalt = new THREE.Color('#dfd1b6').multiplyScalar(0.95);
  const colOchre = new THREE.Color('#e6d7c3');
  const colCrest = new THREE.Color('#fff2dc');
  const colCliff = new THREE.Color('#b69273');
  const tmpCol = new THREE.Color();
  const range = Math.max(0.001, maxH - minH);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = (y - minH) / range;
    if (y > 22) {
      tmpCol.lerpColors(colOchre, colCliff, Math.min(1, (y - 22) / 10));
    } else if (t < 0.25) {
      tmpCol.lerpColors(colSalt, colOchre, t / 0.25);
    } else {
      tmpCol.lerpColors(colOchre, colCrest, (t - 0.25) / 0.75);
    }
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const sandMaterial = new THREE.MeshStandardMaterial({
    map: sandTex,
    bumpMap: sandBump,
    bumpScale: 0.34,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
  });

  const terrainMesh = new THREE.Mesh(geometry, sandMaterial);
  terrainMesh.name = 'terrenoDunas';
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  terrenoGroup.add(terrainMesh);

  // Fusionar los 14 buttes estratificados de Jundland y el Arco de Beggar's Canyon con MeshBatcher.
  const rockMats = {
    rockA: new THREE.MeshStandardMaterial({ color: '#a8643c', roughness: 0.95, metalness: 0.0 }),
    rockB: new THREE.MeshStandardMaterial({ color: '#9a5734', roughness: 0.96, metalness: 0.0 }),
    rockC: new THREE.MeshStandardMaterial({ color: '#b67449', roughness: 0.94, metalness: 0.0 }),
  };
  const rockKeys = ['rockA', 'rockB', 'rockC'];
  const stratumGeos = [
    new THREE.CylinderGeometry(0.82, 1.18, 1.0, 12),
    new THREE.CylinderGeometry(0.76, 1.02, 1.0, 11),
    new THREE.CylinderGeometry(0.68, 0.9, 1.0, 10),
  ];

  const mesaBatcher = new MeshBatcher();
  const rng = createRng(2026);
  const mesaCount = 14;
  const sunAzimuth = Math.atan2(SUN1_DIR.z, SUN1_DIR.x);

  for (let i = 0; i < mesaCount; i++) {
    let angle = (i / mesaCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const diff = Math.atan2(Math.sin(angle - sunAzimuth), Math.cos(angle - sunAzimuth));
    if (Math.abs(diff) < 0.44) {
      angle += diff >= 0 ? 0.52 : -0.52;
    }

    const dist = 430 + rng() * 115;
    const mx = Math.cos(angle) * dist;
    const mz = Math.sin(angle) * dist;
    const baseY = getHeight(mx, mz) - 5.0;
    const baseRot = rng() * Math.PI * 2;

    const layers = 2 + (i % 2);
    let curY = baseY;
    let curR = 42 + rng() * 26;
    const stretchZ = 0.8 + rng() * 0.45;

    // Faldón de talud ancho en la base.
    mesaBatcher.addTRS(
      stratumGeos[0],
      mx, curY + 5.5, mz,
      0, baseRot, 0,
      curR * 1.28, 13.0, curR * stretchZ * 1.28,
      'rockC',
      false
    );

    for (let l = 0; l < layers; l++) {
      const h = (16 + rng() * 14) * (l === 0 ? 1.15 : 0.72);
      mesaBatcher.addTRS(
        stratumGeos[l],
        mx + (rng() - 0.5) * 4, curY + h * 0.5, mz + (rng() - 0.5) * 4,
        0, baseRot + rng() * Math.PI, 0,
        curR, h, curR * stretchZ,
        rockKeys[(i + l) % 3],
        true
      );
      curY += h * 0.92;
      curR *= 0.68;
    }
  }
  terrenoGroup.add(mesaBatcher.build(rockMats, true, 'buttesJundland'));

  // Arco natural de roca en Beggar's Canyon (-195, -55).
  const archGroup = new THREE.Group();
  archGroup.name = 'arcoBeggarsGroup';
  archGroup.userData.pickRoot = true;
  archGroup.userData.label = "Arco de Beggar's Canyon";
  const ax = -195;
  const az = -55;
  const ay = getHeight(ax, az);
  archGroup.position.set(ax, ay, az);
  archGroup.rotation.y = 0.62;

  const archBatcher = new MeshBatcher();
  for (const side of [-1, 1]) {
    archBatcher.addTRS(stratumGeos[0], side * 20.5, 6.5, 0, 0, 0, 0, 10.0, 17, 9.5, 'rockB', true);
    archBatcher.addTRS(stratumGeos[1], side * 17.8, 19.0, 0, 0, 0, side * 0.16, 7.6, 13.5, 7.4, 'rockC', true);
  }
  const spanGeo = new THREE.BoxGeometry(10.8, 5.4, 8.4);
  for (let b = 0; b < 7; b++) {
    const t = b / 6;
    const ang = (t - 0.5) * Math.PI * 0.85;
    archBatcher.addTRS(
      spanGeo,
      Math.sin(ang) * 19.2, 23.0 + Math.cos(ang) * 8.6, (b % 2 - 0.5) * 0.9,
      0, 0, -ang,
      1, 1, 1,
      b % 2 === 0 ? 'rockB' : 'rockC',
      true
    );
  }
  archGroup.add(archBatcher.build(rockMats, true, 'arcoBeggarsMesh'));
  terrenoGroup.add(archGroup);

  // Rocas instanciadas (280) repartidas por el mapa 1200×1200.
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const rPos = rockGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const y = rPos.getY(i);
    const z = rPos.getZ(i);
    const n = 0.72 + hashPos(Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000, Math.round(z * 1000) / 1000) * 0.52;
    rPos.setXYZ(i, x * n, y * n * 0.75, z * n);
  }
  rPos.needsUpdate = true;
  rockGeo.computeVertexNormals();

  const rockCount = 280;
  const rockInstMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0.0 });
  const rocks = new THREE.InstancedMesh(rockGeo, rockInstMat, rockCount);
  rocks.name = 'rocasDesierto';
  rocks.castShadow = true;
  rocks.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const rockColor = new THREE.Color();
  const rockPalette = ['#a66d46', '#915737', '#b57b52', '#834e32', '#bc8559'];
  let placed = 0;
  let attempts = 0;
  while (placed < rockCount && attempts < 2200) {
    attempts++;
    const x = (rng() - 0.5) * 980;
    const z = (rng() - 0.5) * 980;
    if (isNearSettlement(x, z, -8)) continue;
    if (Math.hypot(x + 85, z + 20) < 22) continue;

    const s = 0.7 + Math.pow(rng(), 1.5) * 4.4;
    const sy = s * (0.55 + rng() * 0.55);
    const y = getHeight(x, z);

    dummy.position.set(x, y + sy * 0.14, z);
    dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
    dummy.scale.set(s * (0.85 + rng() * 0.4), sy, s * (0.85 + rng() * 0.4));
    dummy.updateMatrix();
    rocks.setMatrixAt(placed, dummy.matrix);

    rockColor.set(rockPalette[Math.floor(rng() * rockPalette.length)]);
    rockColor.offsetHSL(0, (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.08);
    rocks.setColorAt(placed, rockColor);
    placed++;
  }
  rocks.count = placed;
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  terrenoGroup.add(rocks);

  return { terrenoGroup, terrainMesh, extraPickables: [archGroup] };
}

/* -------------------------------------------------------------------------- */
/* Helpers arquitectónicos reutilizables que escriben directo en MeshBatcher  */
/* -------------------------------------------------------------------------- */

function addArchedDoorBatched(b, geos, wx, wy, wz, rotY, w, h, zLocal) {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const px = wx + zLocal * sin;
  const pz = wz + zLocal * cos;
  b.addTRS(geos.unitBox, px, wy + h * 0.36, pz, 0, rotY, 0, w, h * 0.72, 0.35, 'doorDark', false);
  b.addTRS(geos.archCap, px, wy + h * 0.72, pz, 0, rotY, 0, w * 0.5, w * 0.5, 0.35, 'doorDark', false);
}

/** Complejo/casa domo realista de Tatooine (base ataludada, costillas, opcional multidomo y 2.º piso). */
function addCompoundOrDomeToBatch(b, geos, wx, wy, wz, rotY, spec) {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const toW = (lx, lz) => [wx + lx * cos + lz * sin, wz - lx * sin + lz * cos];

  if (spec.kind === 'dome' || spec.kind === 'cantina') {
    const r = spec.r;
    const bh = spec.bh;
    b.addTRS(geos.unitCyl, wx, wy + (bh - 1.6) * 0.5, wz, 0, rotY, 0, r, bh + 1.6, r, 'adobe', true);
    b.addTRS(geos.hemiSphere, wx, wy + bh, wz, 0, rotY, 0, r * 0.99, r * (spec.squash || 0.78), r * 0.99, 'adobe', true);
    b.addTRS(geos.unitTorus, wx, wy + bh, wz, Math.PI / 2, 0, 0, r * 1.0, r * 1.0, 0.55, 'adobeDark', false);

    // Costillas radiales y contrafuertes exteriores.
    const ribs = spec.kind === 'cantina' ? 10 : 6;
    for (let k = 0; k < ribs; k++) {
      const a = rotY + (k / ribs) * Math.PI * 2;
      b.addTRS(
        geos.unitBox,
        wx + Math.cos(a) * (r + 0.12), wy + bh * 0.45, wz + Math.sin(a) * (r + 0.12),
        0, -a + Math.PI / 2, 0,
        0.4, bh * 0.92, 0.55,
        'adobeDark', false
      );
    }

    // Sub-domos adosados (multidomo).
    if (spec.multi) {
      for (let m = 0; m < spec.multi; m++) {
        const ang = m === 0 ? 1.85 : -1.95;
        const sr = r * (0.58 - m * 0.08);
        const sbh = bh * 0.8;
        const [sx, sz] = toW(Math.cos(ang) * r * 0.86, Math.sin(ang) * r * 0.86);
        b.addTRS(geos.unitCyl, sx, wy + (sbh - 1.4) * 0.5, sz, 0, rotY, 0, sr, sbh + 1.4, sr, 'adobe', true);
        b.addTRS(geos.hemiSphere, sx, wy + sbh, sz, 0, rotY, 0, sr * 0.99, sr * 0.82, sr * 0.99, 'adobe', true);
      }
    }

    // Vestíbulo y puerta en arco.
    const [tx, tz] = toW(0, r * 0.9);
    b.addTRS(geos.unitBox, tx, wy + r * 0.28, tz, 0, rotY, 0, r * 0.62, r * 0.6, r * 0.72, 'adobe', true);
    addArchedDoorBatched(b, geos, wx, wy, wz, rotY, r * 0.34, r * 0.48, r * 1.25);

    // Respiradero o antena superior.
    const [vx, vz] = toW(r * 0.35, -r * 0.25);
    b.addTRS(geos.unitCyl, vx, wy + bh + r * 0.68, vz, 0, 0, 0, 0.28, 2.2, 0.28, 'metal', false);
    if (spec.antenna) {
      const [ax, az] = toW(-r * 0.25, 0);
      b.addTRS(geos.unitCyl, ax, wy + bh + r * 0.82 + 2.2, az, 0, 0, 0, 0.1, 4.8, 0.1, 'metal', false);
    }

    // Arena acumulada en la base.
    const [dx, dz] = toW(-r * 0.72, -r * 0.35);
    b.addTRS(geos.hemiSphere, dx, wy - 0.15, dz, 0, rotY, 0, r * 0.55, r * 0.14, r * 0.5, 'sandDrift', false);
  } else if (spec.kind === 'tower') {
    const r = spec.r;
    const h = spec.h;
    b.addTRS(geos.taperedTower, wx, wy + (h - 1.5) * 0.5, wz, 0, 0, 0, r, h + 1.5, r, 'adobe', true);
    b.addTRS(geos.unitTorus, wx, wy + h * 0.72, wz, Math.PI / 2, 0, 0, r * 0.92, r * 0.92, 0.55, 'adobeDark', false);
    b.addTRS(geos.hemiSphere, wx, wy + h, wz, 0, 0, 0, r * 0.75, r * 0.75, r * 0.75, 'metal', true);
    b.addTRS(geos.unitCyl, wx, wy + h + r * 0.7 + 3.4, wz, 0, 0, 0, 0.14, 7.6, 0.14, 'metal', false);
  } else {
    // Complejo multinivel tipo Tatooine (base ataludada + 2.º nivel retranqueado + bóveda/cúpula + escalera + parapeto).
    const w = spec.w;
    const h = spec.h;
    const d = spec.d;
    const baseGeo = makeTrapezoidGeo(w * 0.94, d * 0.94, w * 1.04, d * 1.04, h + 1.5);
    b.addTRS(baseGeo, wx, wy + (h - 1.5) * 0.5, wz, 0, rotY, 0, 1, 1, 1, 'adobe', true);
    baseGeo.dispose();

    // Parapeto perimetral superior.
    b.addTRS(geos.unitBox, wx, wy + h + 0.25, wz, 0, rotY, 0, w * 0.96, 0.52, d * 0.96, 'adobeDark', false);

    // 2.º nivel o bóveda.
    if (spec.twoStory) {
      const w2 = w * 0.62;
      const d2 = d * 0.62;
      const h2 = h * 0.72;
      const [ux, uz] = toW(-w * 0.1, -d * 0.08);
      b.addTRS(geos.unitBox, ux, wy + h + h2 * 0.5, uz, 0, rotY, 0, w2, h2, d2, 'adobe', true);
      b.addTRS(geos.hemiSphere, ux, wy + h + h2, uz, 0, rotY, 0, w2 * 0.42, w2 * 0.28, d2 * 0.42, 'adobe', true);
      // Tubería lateral y condensador.
      const [px, pz] = toW(w2 * 0.55, 0);
      b.addTRS(geos.unitCyl, px, wy + h + h2 * 0.45, pz, 0, 0, 0, 0.14, h2 * 0.95, 0.14, 'metal', false);
    } else {
      b.addTRS(geos.halfVault, wx, wy + h + 0.15, wz, 0, rotY, 0, w * 0.44, w * 0.24, d * 0.88, 'adobe', true);
    }

    // Ventanas en rendija oscuras y puerta en arco.
    for (const sx of [-w * 0.28, w * 0.28]) {
      const [wxp, wzp] = toW(sx, d * 0.49);
      b.addTRS(geos.unitBox, wxp, wy + h * 0.66, wzp, 0, rotY, 0, 0.55, 1.0, 0.22, 'doorDark', false);
    }
    addArchedDoorBatched(b, geos, wx, wy, wz, rotY, Math.min(2.1, w * 0.3), Math.min(2.8, h * 0.66), d * 0.5);

    // Escalera exterior escalonada.
    for (let s = 0; s < 5; s++) {
      const sh = (h / 5) * (s + 1);
      const [sx, sz] = toW(w * 0.52, -d * 0.3 + s * (d * 0.14));
      b.addTRS(geos.unitBox, sx, wy + sh * 0.5 - 0.1, sz, 0, rotY, 0, 0.85, sh, 0.68, 'adobeDark', false);
    }

    const [dx, dz] = toW(-w * 0.48, 0);
    b.addTRS(geos.hemiSphere, dx, wy - 0.15, dz, 0, rotY, 0, w * 0.3, w * 0.12, d * 0.4, 'sandDrift', false);
  }
}

/** Agrega ruinas dentadas, cúpula rota y brasas interiores al MeshBatcher de un edificio destruido. */
function buildRuinedMesh(spec, mats, geos, buildingW, buildingH) {
  const b = new MeshBatcher();
  const r = Math.max(2.6, buildingW * 0.5);

  // Muros perimetrales dentados/fracturados.
  const shards = 6;
  for (let i = 0; i < shards; i++) {
    const a = (i / shards) * Math.PI * 2 + 0.3;
    const sh = buildingH * (0.28 + ((i * 19) % 10) * 0.045);
    b.addTRS(
      geos.unitBox,
      Math.cos(a) * r * 0.72, sh * 0.5 - 0.3, Math.sin(a) * r * 0.72,
      (i % 2 ? 0.12 : -0.08), -a, (i % 3 ? 0.1 : -0.1),
      r * 0.55, sh, 0.85,
      i % 2 === 0 ? 'charredAdobe' : 'adobeDark',
      true
    );
  }

  // Escombros oscuros / vigas caídas.
  for (let k = 0; k < 4; k++) {
    const a = k * 1.55 + 0.2;
    b.addTRS(
      geos.unitBox,
      Math.cos(a) * r * 0.35, 0.65, Math.sin(a) * r * 0.35,
      0.35, a, 0.5,
      r * 0.85, 0.28, 0.36,
      'doorDark', false
    );
  }

  // Trozo de techo/cúpula colapsado e inclinado.
  b.addTRS(
    geos.hemiSphere,
    r * 0.15, 0.4, -r * 0.1,
    0.55, 0.4, -0.45,
    r * 0.55, r * 0.28, r * 0.55,
    'charredAdobe', true
  );

  // Brasas naranjas emisivas en el núcleo.
  b.addTRS(geos.unitBox, 0, 0.22, 0, 0, 0.4, 0, r * 0.65, 0.38, r * 0.65, 'ember', false);

  return b.build(mats, true, `ruinas_${spec.id}`);
}

/** Construye un hangar/bahía circular hueco dentro de un MeshBatcher. */
function addCircularBayToBatch(b, geos, wx, wy, wz, radius, wallH, withShip = false) {
  const wallGeo = new THREE.CylinderGeometry(radius, radius + 0.65, wallH + 1.5, 32, 1, true);
  b.addTRS(wallGeo, wx, wy + (wallH - 1.5) * 0.5, wz, 0, 0, 0, 1, 1, 1, 'adobeDouble', true);
  wallGeo.dispose();

  b.addTRS(geos.unitTorus, wx, wy + wallH, wz, Math.PI / 2, 0, 0, radius, radius, 1.0, 'adobeDark', true);
  b.addTRS(geos.unitCyl, wx, wy + 0.2, wz, 0, 0, 0, radius - 0.15, 0.5, radius - 0.15, 'padMetal', false);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.addTRS(
      geos.unitBox,
      wx + Math.cos(a) * (radius + 1.08), wy + wallH * 0.38, wz + Math.sin(a) * (radius + 1.08),
      0, -a + Math.PI / 2, 0,
      1.2, wallH * 0.82, 0.85,
      'adobeDark', true
    );
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    b.addTRS(
      geos.unitBox,
      wx + Math.cos(a) * (radius - 0.14), wy + wallH * 0.28, wz + Math.sin(a) * (radius - 0.14),
      0, -a + Math.PI / 2, 0,
      2.3, wallH * 0.54, 0.28,
      'doorDark', false
    );
  }

  // Compuerta blindada, placa roja, tuberías y 2 tanques exteriores.
  b.addTRS(geos.unitBox, wx, wy + 1.7, wz + radius + 0.7, 0, 0, 0, 3.4, 3.6, 1.4, 'adobeDark', true);
  b.addTRS(geos.unitBox, wx, wy + 1.4, wz + radius + 1.32, 0, 0, 0, 2.4, 2.8, 0.3, 'doorDark', false);
  b.addTRS(geos.unitBox, wx, wy + 3.05, wz + radius + 1.42, 0, 0, 0, 1.5, 0.7, 0.15, 'bayRed', false);

  for (const side of [-1, 1]) {
    b.addTRS(geos.unitCyl, wx + side * 2.15, wy + (wallH + 0.6) * 0.5, wz + radius + 0.92, 0, 0, 0, 0.22, wallH + 1.6, 0.22, 'metal', false);
    b.addTRS(geos.unitCyl, wx + side * 3.8, wy + 1.3, wz + radius + 1.35, 0, 0, 0, 0.95, 2.8, 0.95, 'metal', true);
    b.addTRS(geos.unitTorus, wx + side * 3.8, wy + 1.9, wz + radius + 1.35, Math.PI / 2, 0, 0, 0.98, 0.98, 0.45, 'adobeDark', false);
  }

  // Carguero ligero estacionado dentro de Bahía 87.
  if (withShip) {
    b.addTRS(geos.unitCyl, wx, wy + 1.6, wz, 0, 0, 0, 4.2, 1.1, 4.2, 'palaceStone', true);
    b.addTRS(geos.unitBox, wx, wy + 1.5, wz + 3.8, 0, 0, 0, 1.6, 0.85, 3.4, 'palaceStone', true);
    b.addTRS(geos.unitBox, wx - 3.6, wy + 1.6, wz + 1.6, 0, -0.4, 0, 1.4, 1.0, 2.4, 'metal', false);
    b.addTRS(geos.unitCyl, wx, wy + 0.9, wz, 0, 0, 0, 0.6, 1.2, 0.6, 'doorDark', false);
  }
}

/**
 * Construye Gran Mos Eisley en 4 distritos:
 * - 14 edificios destruibles en el frente oeste y plaza central.
 * - ~45 estructuras de fondo fusionadas en 1 único MeshBatcher (~10 draw calls).
 */
export function createCity() {
  const ciudadGroup = new THREE.Group();
  ciudadGroup.name = 'ciudadGroup';

  const adobeTex = createAdobeTexture(2);
  const adobeBump = createAdobeBumpTexture(2);
  const palaceTex = createPalaceStoneTexture(2);
  const palaceBump = createPalaceBumpTexture(2);

  const mats = {
    adobe: new THREE.MeshStandardMaterial({ map: adobeTex, bumpMap: adobeBump, bumpScale: 0.2, roughness: 0.88, metalness: 0.0 }),
    adobeDouble: new THREE.MeshStandardMaterial({ map: adobeTex, bumpMap: adobeBump, bumpScale: 0.2, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide }),
    adobeDark: new THREE.MeshStandardMaterial({ color: '#b68e67', roughness: 0.9, metalness: 0.0 }),
    charredAdobe: new THREE.MeshStandardMaterial({ color: '#4c3e32', roughness: 0.95, metalness: 0.05 }),
    palaceStone: new THREE.MeshStandardMaterial({ map: palaceTex, bumpMap: palaceBump, bumpScale: 0.22, roughness: 0.86, metalness: 0.08 }),
    sandDrift: new THREE.MeshStandardMaterial({ color: '#cfa06c', roughness: 0.94, metalness: 0.0 }),
    doorDark: createOpeningMaterial({ color: '#2b1e16', roughness: 0.95, metalness: 0.05 }),
    bayRed: new THREE.MeshStandardMaterial({ color: '#8f3a2e', roughness: 0.78, metalness: 0.1 }),
    metal: new THREE.MeshStandardMaterial({ color: '#6b6d70', roughness: 0.48, metalness: 0.6 }),
    padMetal: new THREE.MeshStandardMaterial({ color: '#75685b', roughness: 0.82, metalness: 0.25 }),
    awningRed: new THREE.MeshStandardMaterial({ color: '#8e4b32', roughness: 0.9, side: THREE.DoubleSide }),
    awningTan: new THREE.MeshStandardMaterial({ color: '#c4a87c', roughness: 0.9, side: THREE.DoubleSide }),
    awningBlue: new THREE.MeshStandardMaterial({ color: '#4f5d6b', roughness: 0.9, side: THREE.DoubleSide }),
    ember: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.36, 0.08).multiplyScalar(4.0) }),
  };

  const geos = {
    unitCyl: new THREE.CylinderGeometry(1, 1, 1, 20),
    taperedTower: new THREE.CylinderGeometry(0.68, 1.0, 1.0, 16),
    hemiSphere: new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    unitSphere: new THREE.SphereGeometry(1, 18, 12),
    archCap: makeArchGeo(),
    halfVault: makeArchGeo(),
    unitTorus: new THREE.TorusGeometry(1, 0.09, 8, 24),
    unitBox: new THREE.BoxGeometry(1, 1, 1),
    awningPlane: new THREE.PlaneGeometry(4.6, 3.4),
  };

  const colliders = [];
  const pickables = [];
  const targets = [];
  const buildingTops = [];
  const destructibles = [];

  // --- A. 14 edificios destruibles (frente oeste y plaza central) ---
  const destructibleSpecs = [
    { id: 1, label: 'Cantina de Chalmun', x: -24, z: -10, rotY: -0.7, kind: 'cantina', r: 6.4, bh: 3.0, multi: 2, squash: 0.72 },
    { id: 2, label: 'Vivienda Domo Oeste', x: -46, z: 6, rotY: -1.4, kind: 'dome', r: 4.5, bh: 2.2, multi: 1 },
    { id: 3, label: 'Posada del Borde', x: -48, z: -18, rotY: 0.4, kind: 'compound', w: 8.2, h: 3.8, d: 5.8, twoStory: true },
    { id: 4, label: 'Almacén Comercial', x: -30, z: 18, rotY: 2.3, kind: 'dome', r: 5.0, bh: 2.5 },
    { id: 5, label: 'Depósito Jawa', x: -54, z: 22, rotY: 1.1, kind: 'compound', w: 6.8, h: 3.2, d: 5.0, twoStory: false },
    { id: 6, label: 'Vivienda Domo Norte', x: -16, z: -32, rotY: 0.3, kind: 'dome', r: 4.6, bh: 2.2, antenna: true },
    { id: 7, label: 'Bazar de Especias', x: -36, z: -32, rotY: -0.5, kind: 'compound', w: 8.4, h: 4.0, d: 6.0, twoStory: true },
    { id: 8, label: 'Torre de Vigía Oeste', x: -28, z: -22, rotY: 0, kind: 'tower', r: 2.0, h: 14.2 },
    { id: 9, label: 'Residencia de la Plaza', x: -8, z: 18, rotY: 2.8, kind: 'dome', r: 4.4, bh: 2.0, multi: 1 },
    { id: 10, label: 'Taller de Droides', x: -18, z: 34, rotY: 2.1, kind: 'compound', w: 7.4, h: 3.4, d: 5.2, twoStory: true },
    { id: 11, label: 'Casa de los Mercaderes', x: -42, z: -4, rotY: 1.6, kind: 'compound', w: 7.2, h: 3.5, d: 5.4, twoStory: false },
    { id: 12, label: 'Torre de Control Oeste', x: -6, z: -16, rotY: 0, kind: 'tower', r: 2.2, h: 16.0 },
    { id: 13, label: 'Depósito de Agua', x: -34, z: 40, rotY: 0.9, kind: 'dome', r: 4.2, bh: 2.3 },
    { id: 14, label: 'Refugio del Callejon', x: -12, z: -4, rotY: -1.1, kind: 'compound', w: 6.8, h: 3.2, d: 5.0, twoStory: false },
  ];

  for (let i = 0; i < destructibleSpecs.length; i++) {
    const spec = destructibleSpecs[i];
    const wx = CITY_CENTER.x + spec.x;
    const wz = CITY_CENTER.z + spec.z;
    const wy = getHeight(wx, wz);

    const root = new THREE.Group();
    root.name = `edificioDestruible_${spec.id}`;
    root.userData.pickRoot = true;
    root.userData.label = spec.label;
    root.position.set(wx, wy, wz);

    const ib = new MeshBatcher();
    addCompoundOrDomeToBatch(ib, geos, 0, 0, 0, spec.rotY, spec);
    const intactGroup = ib.build(mats, true, `intacto_${spec.id}`);
    root.add(intactGroup);

    const bWidth = spec.r ? spec.r * 2 : spec.w;
    const bHeight = spec.h ? spec.h : spec.bh + spec.r * 0.8;
    const ruinedGroup = buildRuinedMesh(spec, mats, geos, bWidth, bHeight);
    ruinedGroup.visible = false;
    root.add(ruinedGroup);

    ciudadGroup.add(root);

    const centerY = wy + (spec.kind === 'tower' ? spec.h * 0.45 : bHeight * 0.48);
    const radius = spec.kind === 'tower' ? spec.r * 1.3 : Math.max(3.6, bWidth * 0.56);
    const collider = { center: new THREE.Vector3(wx, centerY, wz), radius, kind: 'city', buildingIndex: i };
    colliders.push(collider);
    pickables.push(root);
    targets.push(collider.center.clone());
    const top = new THREE.Vector3(wx, wy + bHeight, wz);
    buildingTops.push(top);

    destructibles.push({
      id: spec.id,
      label: spec.label,
      root,
      intactGroup,
      ruinedGroup,
      center: collider.center,
      top,
      radius,
      hp: 4,
      maxHp: 4,
      state: 'intact', // 'intact' | 'collapsing' | 'ruined'
      collapseAge: 0,
      baseY: wy,
    });
  }

  // --- B. Fondo urbano de los 4 distritos (fusionado en 1 MeshBatcher global) ---
  const cityBatcher = new MeshBatcher();
  const rng = createRng(7744);

  // Distrito 1: Espaciopuerto (Bahía 94, Bahía 87 con carguero ligero y Torre Principal).
  const bay94X = CITY_CENTER.x + 12;
  const bay94Z = CITY_CENTER.z - 2;
  const bay94Y = getHeight(bay94X, bay94Z);
  addCircularBayToBatch(cityBatcher, geos, bay94X, bay94Y, bay94Z, 11.2, 5.6, false);

  const bay87X = CITY_CENTER.x + 42;
  const bay87Z = CITY_CENTER.z - 28;
  const bay87Y = getHeight(bay87X, bay87Z);
  addCircularBayToBatch(cityBatcher, geos, bay87X, bay87Y, bay87Z, 10.5, 5.2, true);

  // PickRoots invisibles sencillos (solo cajas/grupos) para Bahía 94 y Bahía 87.
  const b94Pick = new THREE.Mesh(
    new THREE.CylinderGeometry(11.5, 11.5, 5.8, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  b94Pick.name = 'espaciopuerto';
  b94Pick.position.set(bay94X, bay94Y + 2.8, bay94Z);
  b94Pick.userData.pickRoot = true;
  b94Pick.userData.label = 'Espaciopuerto — Bahía 94';
  ciudadGroup.add(b94Pick);
  pickables.push(b94Pick);

  const b87Pick = new THREE.Mesh(
    new THREE.CylinderGeometry(10.8, 10.8, 5.4, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  b87Pick.name = 'hangar87';
  b87Pick.position.set(bay87X, bay87Y + 2.6, bay87Z);
  b87Pick.userData.pickRoot = true;
  b87Pick.userData.label = 'Bahía 87 (Carguero)';
  ciudadGroup.add(b87Pick);
  pickables.push(b87Pick);

  // Colliders del anillo de Bahía 94 y 87 para granos de tormenta.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    colliders.push({ center: new THREE.Vector3(bay94X + Math.cos(a) * 11.2, bay94Y + 2.8, bay94Z + Math.sin(a) * 11.2), radius: 3.0, kind: 'city', buildingIndex: -1 });
    colliders.push({ center: new THREE.Vector3(bay87X + Math.cos(a) * 10.5, bay87Y + 2.6, bay87Z + Math.sin(a) * 10.5), radius: 2.8, kind: 'city', buildingIndex: -1 });
  }

  // Torre de control principal del espaciopuerto.
  addCompoundOrDomeToBatch(cityBatcher, geos, CITY_CENTER.x + 26, getHeight(CITY_CENTER.x + 26, CITY_CENTER.z - 12), CITY_CENTER.z - 12, 0, { kind: 'tower', r: 2.9, h: 21.5 });

  // Distrito 3: Bazar y Callejones Curvos (~26 complejos/domos en anillo urbano).
  const bgSpecs = [
    [10, -28, 'compound', 8.2, 3.8, 5.8, true],
    [24, -44, 'dome', 5.2, 2.4, 1],
    [8, -50, 'compound', 7.6, 3.6, 5.6, false],
    [-12, -52, 'dome', 4.8, 2.3, 1],
    [-32, -54, 'compound', 8.0, 3.4, 5.6, true],
    [40, -52, 'compound', 7.8, 3.8, 5.8, true],
    [56, -42, 'dome', 5.0, 2.5, 0],
    [64, -14, 'compound', 8.6, 4.0, 6.2, true],
    [58, 4, 'dome', 5.4, 2.6, 2],
    [34, 14, 'compound', 7.8, 3.6, 5.6, true],
    [20, 24, 'dome', 5.2, 2.4, 1],
    [4, 26, 'compound', 7.2, 3.4, 5.2, false],
    [12, 42, 'compound', 8.4, 3.8, 5.8, true],
    [32, 38, 'dome', 4.9, 2.2, 0],
    [48, 32, 'compound', 7.8, 3.6, 5.4, true],
    [62, 22, 'dome', 4.6, 2.2, 1],
    [46, 52, 'compound', 8.2, 3.5, 5.6, false],
    [24, 58, 'dome', 5.1, 2.4, 1],
    [-2, 54, 'compound', 7.4, 3.4, 5.2, true],
    [-24, 56, 'dome', 4.7, 2.3, 0],
    [-46, 48, 'compound', 7.6, 3.6, 5.4, true],
    [-62, 36, 'dome', 4.8, 2.2, 1],
    [-64, -36, 'dome', 4.5, 2.1, 0],
    [-48, -46, 'compound', 7.4, 3.4, 5.2, false],
    [68, -2, 'tower', 2.1, 15.0, 0],
    [4, 62, 'tower', 2.0, 14.0, 0],
  ];
  for (const s of bgSpecs) {
    const wx = CITY_CENTER.x + s[0];
    const wz = CITY_CENTER.z + s[1];
    const wy = getHeight(wx, wz);
    const ry = rng() * Math.PI * 2;
    if (s[2] === 'dome') {
      addCompoundOrDomeToBatch(cityBatcher, geos, wx, wy, wz, ry, { kind: 'dome', r: s[3], bh: s[4], multi: s[5], antenna: rng() > 0.6 });
      colliders.push({ center: new THREE.Vector3(wx, wy + s[4], wz), radius: s[3] * 1.1, kind: 'city', buildingIndex: -1 });
    } else if (s[2] === 'tower') {
      addCompoundOrDomeToBatch(cityBatcher, geos, wx, wy, wz, 0, { kind: 'tower', r: s[3], h: s[4] });
      colliders.push({ center: new THREE.Vector3(wx, wy + s[4] * 0.4, wz), radius: s[3] * 1.2, kind: 'city', buildingIndex: -1 });
    } else {
      addCompoundOrDomeToBatch(cityBatcher, geos, wx, wy, wz, ry, { kind: 'compound', w: s[3], h: s[4], d: s[5], twoStory: s[6] });
      colliders.push({ center: new THREE.Vector3(wx, wy + s[4] * 0.5, wz), radius: Math.hypot(s[3], s[5]) * 0.44, kind: 'city', buildingIndex: -1 });
    }
  }

  // Distrito 4: Industrial / Energía (4 silos + tuberías elevadas + 2 torres de enfriamiento).
  const indX = CITY_CENTER.x + 62;
  const indZ = CITY_CENTER.z + 48;
  const indY = getHeight(indX, indZ);
  for (let i = 0; i < 4; i++) {
    const sx = indX + (i % 2) * 12;
    const sz = indZ + Math.floor(i / 2) * 12;
    const sy = getHeight(sx, sz);
    if (i < 2) {
      cityBatcher.addTRS(geos.unitSphere, sx, sy + 4.4, sz, 0, 0, 0, 4.4, 4.4, 4.4, 'palaceStone', true);
      cityBatcher.addTRS(geos.unitTorus, sx, sy + 4.4, sz, Math.PI / 2, 0, 0, 4.5, 4.5, 0.5, 'metal', false);
      cityBatcher.addTRS(geos.unitCyl, sx, sy + 1.8, sz, 0, 0, 0, 3.2, 4.0, 3.2, 'metal', true);
    } else {
      cityBatcher.addTRS(geos.unitCyl, sx, sy + 4.6, sz, 0, 0, 0, 3.6, 10.2, 3.6, 'palaceStone', true);
      cityBatcher.addTRS(geos.unitTorus, sx, sy + 6.8, sz, Math.PI / 2, 0, 0, 3.7, 3.7, 0.45, 'metal', false);
      cityBatcher.addTRS(geos.unitTorus, sx, sy + 3.4, sz, Math.PI / 2, 0, 0, 3.7, 3.7, 0.45, 'metal', false);
    }
    colliders.push({ center: new THREE.Vector3(sx, sy + 4.0, sz), radius: 4.6, kind: 'city', buildingIndex: -1 });
  }
  // Tuberías aéreas uniendo silos.
  cityBatcher.addTRS(geos.unitCyl, indX + 6, indY + 6.2, indZ, 0, 0, Math.PI / 2, 0.42, 12, 0.42, 'metal', false);
  cityBatcher.addTRS(geos.unitCyl, indX + 6, indY + 6.2, indZ + 12, 0, 0, Math.PI / 2, 0.42, 12, 0.42, 'metal', false);
  cityBatcher.addTRS(geos.unitCyl, indX, indY + 6.2, indZ + 6, Math.PI / 2, 0, 0, 0.42, 12, 0.42, 'metal', false);

  // 6 arcos/puentes aéreos cruzando callejones + muros curvos de callejón.
  const bridgeSpots = [
    [22, -2, 0.3, 9],
    [-10, 12, 1.1, 8.5],
    [18, 28, -0.5, 9.5],
    [40, 22, 0.7, 9],
    [2, -34, 0.0, 9.5],
    [48, -14, 1.4, 8.5],
  ];
  for (const [bx, bz, ry, span] of bridgeSpots) {
    const wx = CITY_CENTER.x + bx;
    const wz = CITY_CENTER.z + bz;
    const wy = getHeight(wx, wz);
    cityBatcher.addTRS(geos.unitBox, wx, wy + 5.2, wz, 0, ry, 0, span, 1.15, 2.2, 'adobe', true);
    cityBatcher.addTRS(geos.unitBox, wx, wy + 5.9, wz, 0, ry, 0, span, 0.35, 2.4, 'adobeDark', false);
  }
  const wallArcs = [
    { x: -10, z: 0, r: 22, h: 2.4, start: 0.2, len: 1.05 },
    { x: 26, z: 8, r: 26, h: 2.3, start: -1.1, len: 1.05 },
    { x: 6, z: -20, r: 30, h: 2.2, start: 2.1, len: 1.0 },
    { x: 18, z: 36, r: 24, h: 2.1, start: 0.5, len: 0.95 },
  ];
  for (const w of wallArcs) {
    const geo = new THREE.CylinderGeometry(w.r, w.r, w.h + 1.2, 20, 1, true, w.start, w.len);
    const wx = CITY_CENTER.x + w.x;
    const wz = CITY_CENTER.z + w.z;
    cityBatcher.addTRS(geo, wx, getHeight(wx, wz) + (w.h - 1.2) * 0.5, wz, 0, 0, 0, 1, 1, 1, 'adobeDouble', true);
    geo.dispose();
  }

  // 18 toldos de mercado fusionados + postes/cajas instanciados.
  const awningKeys = ['awningRed', 'awningTan', 'awningBlue'];
  const awningSpots = [
    [-16, -20], [-20, -2], [-2, 10], [26, 20], [16, 14], [-6, 24],
    [-34, 6], [34, 2], [44, 18], [52, -2], [12, -38], [-22, -40],
    [32, -36], [52, -26], [2, 38], [26, 48], [-16, 46], [-38, 32],
  ];
  const poles = new THREE.InstancedMesh(geos.unitCyl, mats.metal, awningSpots.length * 4);
  const crates = new THREE.InstancedMesh(geos.unitBox, mats.adobeDark, awningSpots.length * 2);
  crates.castShadow = true;
  crates.receiveShadow = true;
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  let cIdx = 0;

  for (let i = 0; i < awningSpots.length; i++) {
    const [ax, az] = awningSpots[i];
    const wx = CITY_CENTER.x + ax;
    const wz = CITY_CENTER.z + az;
    const wy = getHeight(wx, wz);
    const ry = (i * 1.1) % Math.PI;
    cityBatcher.addTRS(geos.awningPlane, wx, wy + 2.6, wz, Math.PI / 2 - 0.14, 0, ry, 1, 1, 1, awningKeys[i % 3], true);

    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    for (const [lx, lz] of [[-2.0, -1.4], [2.0, -1.4], [-2.0, 1.4], [2.0, 1.4]]) {
      dummy.position.set(wx + lx * cos - lz * sin, wy + 1.25, wz + lx * sin + lz * cos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.06, 2.7, 0.06);
      dummy.updateMatrix();
      poles.setMatrixAt(pIdx++, dummy.matrix);
    }
    for (let c = 0; c < 2; c++) {
      const cw = 0.7 + rng() * 0.55;
      const ch = 0.55 + rng() * 0.45;
      dummy.position.set(wx + (rng() - 0.5) * 2.5, wy + ch * 0.5, wz + (rng() - 0.5) * 1.8);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.set(cw, ch, cw * 0.85);
      dummy.updateMatrix();
      crates.setMatrixAt(cIdx++, dummy.matrix);
    }
  }
  poles.instanceMatrix.needsUpdate = true;
  crates.instanceMatrix.needsUpdate = true;
  ciudadGroup.add(poles);
  ciudadGroup.add(crates);

  ciudadGroup.add(cityBatcher.build(mats, true, 'mosEisleyFondoBatched'));

  return { ciudadGroup, colliders, pickables, targets, buildingTops, destructibles };
}

/** Soles gemelos (Tatoo I y Tatoo II) en el infinito con colores HDR y fog: false. */
export function createSuns(scene) {
  const solesGroup = new Group();
  solesGroup.name = 'solesGemelosGroup';
  const dist = 780;

  const sun1BaseColor = new THREE.Color(1.0, 0.85, 0.5).multiplyScalar(6.0);
  const sun1Mat = new BasicMaterial({ color: sun1BaseColor.clone(), fog: false, emissive: true });
  const sun1 = new Mesh(new SphereGeometry(28, 32, 24), sun1Mat);
  sun1.name = 'tatooI';
  sun1.userData.isSun = true;
  sun1.position.copy(SUN1_DIR).multiplyScalar(dist);
  solesGroup.add(sun1);

  const sun2BaseColor = new THREE.Color(1.0, 0.44, 0.18).multiplyScalar(5.0);
  const sun2Mat = new BasicMaterial({ color: sun2BaseColor.clone(), fog: false, emissive: true });
  const sun2 = new Mesh(new SphereGeometry(17, 32, 24), sun2Mat);
  sun2.name = 'tatooII';
  sun2.userData.isSun = true;
  sun2.position.copy(SUN2_DIR).multiplyScalar(dist);
  solesGroup.add(sun2);

  scene.add(solesGroup);
  return { solesGroup, sun1, sun2, sun1BaseColor, sun2BaseColor };
}
