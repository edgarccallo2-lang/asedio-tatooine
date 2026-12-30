/**
 * Utilidades geométricas compartidas para mantener el renderizado fluido y
 * con pocos draw calls sobre la GPU dedicada:
 * - `makeTrapezoidGeo`: prismas trapezoidales exactos con normales planas.
 * - `MeshBatcher`: normaliza atributos y fusiona mallas estáticas por material
 *   mediante `mergeGeometries` (1 solo Mesh por material y flag de sombra).
 * - `createRng`: generador pseudoaleatorio determinista con semilla.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Group } from '../core/Object3D.js';
import { Matrix4 } from '../math/Matrix4.js';
import { Mesh } from '../objects/Mesh.js';

const _m4 = new Matrix4();
const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

/** Generador pseudoaleatorio determinista (Mulberry32). */
export function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Crea un prisma trapezoidal exacto con caras independientes y normales planas. */
export function makeTrapezoidGeo(wTop, dTop, wBot, dBot, h) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const w = y > 0 ? wTop : wBot;
    const d = y > 0 ? dTop : dBot;
    pos.setXYZ(i, x * w, y * h, z * d);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Medio cilindro unitario con la curva hacia +Y y el eje a lo largo de Z.
 * Al venir ya orientado basta un giro en Y para alinearlo con su edificio.
 * Escala: x = semiancho, y = altura del arco, z = profundidad.
 */
export function makeArchGeo(segments = 16) {
  const geo = new THREE.CylinderGeometry(1, 1, 1, segments, 1, false, Math.PI / 2, Math.PI);
  geo.rotateX(Math.PI / 2);
  return geo;
}

/**
 * Graderío curvo macizo: perfil escalonado revolucionado (LatheGeometry) y cerrado
 * con dos tapas laterales. Ángulos medidos como en CylinderGeometry (0 = +Z).
 */
export function makeStandsGeo({ rInner, rOuter, yInner, yOuter, yBase, rows, phiStart, phiLength, segments = 40 }) {
  const dr = (rOuter - rInner) / rows;
  const dy = (yOuter - yInner) / (rows - 1);
  // Perfil antihorario: muro exterior hacia arriba y escalones bajando hacia el centro.
  const profile = [new THREE.Vector2(rOuter, yBase)];
  for (let i = rows - 1; i >= 0; i--) {
    const y = yInner + dy * i;
    profile.push(new THREE.Vector2(rInner + dr * (i + 1), y), new THREE.Vector2(rInner + dr * i, y));
  }
  profile.push(new THREE.Vector2(rInner, yBase));

  const body = new THREE.LatheGeometry(profile, segments, phiStart, phiLength).toNonIndexed();
  body.computeVertexNormals(); // normales planas: cada escalón conserva su arista

  const makeCap = (phi, flip) => {
    const cap = new THREE.ShapeGeometry(new THREE.Shape(profile)).toNonIndexed();
    cap.rotateY(phi - Math.PI / 2);
    if (flip) {
      const p = cap.attributes.position;
      for (let i = 0; i < p.count; i += 3) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
        p.setXYZ(i + 1, x, y, z);
      }
      cap.computeVertexNormals();
    }
    // UV de la tapa a la misma escala aproximada que el cuerpo.
    const uv = cap.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 32, uv.getY(i) / 32);
    return cap;
  };
  const parts = [body, makeCap(phiStart, false), makeCap(phiStart + phiLength, true)];
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

/**
 * Normaliza una geometría para fusión segura: no-indexada, con únicamente
 * `position`, `normal` y `uv` (todos Float32BufferAttribute), transformada por `matrix`.
 */
function normalizeForMerge(sourceGeo, matrix) {
  let g = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();

  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }

  // Conservar estrictamente los 3 atributos estándar para que mergeGeometries no devuelva null.
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }

  if (matrix) {
    g.applyMatrix4(matrix);
  }
  return g;
}

/**
 * Fusiona in situ las mallas de `root` que no se mueven entre sí. Los nodos de `dynamicNodes`
 * (articulaciones) conservan su transformación y se fusionan por dentro por separado.
 * No toca InstancedMesh, materiales múltiples ni nodos vacíos (puntos de disparo).
 */
export function mergeStaticMeshes(root, dynamicNodes = []) {
  const dynamic = new Set(dynamicNodes);
  // Una sola pasada por nodo: el grupo raíz y cada articulación.
  for (const node of [root, ...dynamic]) mergeWithin(node, dynamic);
}

function mergeWithin(root, dynamic) {
  const buckets = new Map();
  const merged = [];

  const visit = (node, parentMatrix) => {
    for (const child of node.children) {
      if (dynamic.has(child)) continue;
      child.updateMatrix();
      const matrix = new Matrix4().multiplyMatrices(parentMatrix, child.matrix);
      if (child.isMesh && !child.isInstancedMesh && !Array.isArray(child.material)) {
        const key = `${child.material.uuid}_${child.castShadow}_${child.receiveShadow}`;
        if (!buckets.has(key)) buckets.set(key, { sample: child, geos: [] });
        buckets.get(key).geos.push(normalizeForMerge(child.geometry, matrix));
        merged.push(child);
      }
      visit(child, matrix);
    }
  };
  visit(root, new Matrix4());

  for (const mesh of merged) mesh.removeFromParent();
  for (const { sample, geos } of buckets.values()) {
    const mesh = new Mesh(mergeGeometries(geos, false), sample.material);
    mesh.castShadow = sample.castShadow;
    mesh.receiveShadow = sample.receiveShadow;
    root.add(mesh);
    for (const g of geos) g.dispose();
  }
}

/**
 * Agrupa primitivas estáticas por clave de material (`matKey`) y `castShadow`,
 * devolviendo un `THREE.Group` con un mínimo de draw calls.
 */
export class MeshBatcher {
  constructor() {
    this.buckets = new Map();
  }

  /** Añade una geometría transformada por una `Matrix4` al lote `(matKey, castShadow)`. */
  add(geometry, matrix, matKey, castShadow = true) {
    const key = `${matKey}__${castShadow ? '1' : '0'}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { matKey, castShadow, geos: [] };
      this.buckets.set(key, bucket);
    }
    bucket.geos.push(normalizeForMerge(geometry, matrix));
  }

  /** Añade una geometría especificando posición, rotación Euler y escala. */
  addTRS(
    geometry,
    px = 0, py = 0, pz = 0,
    rx = 0, ry = 0, rz = 0,
    sx = 1, sy = 1, sz = 1,
    matKey,
    castShadow = true
  ) {
    _pos.set(px, py, pz);
    _euler.set(rx, ry, rz);
    _quat.setFromEuler(_euler);
    _scale.set(sx, sy, sz);
    _m4.compose(_pos, _quat, _scale);
    this.add(geometry, _m4, matKey, castShadow);
  }

  /**
   * Fusiona cada lote en un único `THREE.Mesh`, libera las copias intermedias
   * y desactiva `matrixAutoUpdate` para ahorrar CPU en objetos estáticos.
   */
  build(materialsMap, receiveShadow = true, groupName = 'batchedGroup') {
    const group = new Group();
    group.name = groupName;

    for (const bucket of this.buckets.values()) {
      const mat = materialsMap[bucket.matKey];
      if (!mat || bucket.geos.length === 0) {
        for (const g of bucket.geos) g.dispose();
        continue;
      }
      const merged =
        bucket.geos.length === 1
          ? bucket.geos[0]
          : mergeGeometries(bucket.geos, false);

      if (bucket.geos.length > 1) {
        for (const g of bucket.geos) g.dispose();
      }
      if (!merged) continue;

      const mesh = new Mesh(merged, mat);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }

    this.buckets.clear();
    return group;
  }
}
