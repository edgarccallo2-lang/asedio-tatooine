/**
 * Asentamientos secundarios y puntos icónicos de Tatooine (fusionados con MeshBatcher
 * para minimizar draw calls en el mapa ampliado 1200×1200):
 * - Anchorhead (-200, -145): 12 bloques abovedados + Estación Tosche
 * - Granja de humedad Lars (210, -165): iglú claro, foso con arcos, X-34 y vaporizadores
 * - Esqueleto de Dragón Krayt (-75, 40)
 * - Reptador de las arenas Jawa animado sobre el valle central (-10, 115)
 */
import * as THREE from 'three';
import { SETTLEMENTS, getHeight } from './Environment.js';
import { MeshBatcher, createRng, makeArchGeo } from '../geometries/ProceduralGeometries.js';
import {
  createAdobeBumpTexture,
  createAdobeTexture,
  createRustBumpTexture,
  createRustHullTexture,
  createTrackTexture,
} from '../utils/ProceduralTextures.js';

const _crawlerNext = new THREE.Vector3();
const _dustPos = new THREE.Vector3();
const _frontSample = new THREE.Vector3();
const _rearSample = new THREE.Vector3();
const _leftSample = new THREE.Vector3();
const _rightSample = new THREE.Vector3();

/** Construye Anchorhead (-200, -145) con Estación Tosche y 12 bloques abovedados. */
function createAnchorhead(mats, geos) {
  const center = SETTLEMENTS[1].center;
  const wy = getHeight(center.x, center.y);
  const group = new THREE.Group();
  group.name = 'anchorheadGroup';
  group.userData.pickRoot = true;
  group.userData.label = 'Anchorhead (Estación Tosche)';
  group.position.set(center.x, wy, center.y);

  const b = new MeshBatcher();
  const colliders = [];

  // Estación Tosche: central cilíndrica con 2 torres de energía y antena.
  b.addTRS(geos.unitCyl, 0, 2.1, 0, 0, 0, 0, 7.2, 6.6, 7.2, 'adobeDark', true);
  for (const sx of [-3.8, 3.8]) {
    b.addTRS(geos.unitCyl, sx, 5.8, -1.6, 0, 0, 0, 1.4, 12.6, 1.4, 'metal', true);
    b.addTRS(geos.unitTorus, sx, 9.5, -1.6, Math.PI / 2, 0, 0, 1.6, 1.6, 0.6, 'adobeDark', false);
  }
  colliders.push({ center: new THREE.Vector3(center.x, wy + 3.2, center.y), radius: 7.8, kind: 'settlement' });

  // 12 bloques de adobe con bóveda.
  const specs = [
    [-16, -9, 6.2, 3.2, 4.4, 0.3],
    [-18, 7, 6.6, 3.4, 4.6, 1.4],
    [-7, 17, 5.8, 3.0, 4.2, -0.5],
    [9, 16, 6.2, 3.2, 4.4, 0.7],
    [18, 5, 6.6, 3.5, 4.4, 1.9],
    [14, -12, 5.6, 3.0, 4.2, -1.1],
    [-2, -19, 6.2, 3.2, 4.6, 0.1],
    [-28, -1, 5.4, 2.8, 4.0, 2.2],
    [28, -4, 6.0, 3.0, 4.4, 0.4],
    [24, 19, 5.8, 2.9, 4.2, -0.8],
    [-22, 22, 5.6, 2.8, 4.0, 1.2],
    [-18, -24, 5.8, 3.1, 4.2, 2.7],
  ];
  for (const [ox, oz, w, h, d, ry] of specs) {
    b.addTRS(geos.unitBox, ox, (h - 1.4) * 0.5, oz, 0, ry, 0, w, h + 1.4, d, 'adobe', true);
    b.addTRS(geos.halfVault, ox, h, oz, 0, ry, 0, w * 0.48, w * 0.25, d * 0.94, 'adobe', true);
    colliders.push({ center: new THREE.Vector3(center.x + ox, wy + h * 0.5, center.y + oz), radius: Math.hypot(w, d) * 0.45, kind: 'settlement' });
  }

  group.add(b.build(mats, true, 'anchorheadBatched'));
  return { group, colliders };
}

/** Construye la Granja de humedad Lars (210, -165). */
function createLarsHomestead(mats, geos) {
  const center = SETTLEMENTS[2].center;
  const wy = getHeight(center.x, center.y);
  const group = new THREE.Group();
  group.name = 'granjaLarsGroup';
  group.userData.pickRoot = true;
  group.userData.label = 'Granja de humedad Lars';
  group.position.set(center.x, wy, center.y);

  const b = new MeshBatcher();

  const pitWall = new THREE.CylinderGeometry(7.2, 7.2, 2.2, 24, 1, true);
  b.addTRS(pitWall, 0, -0.3, 0, 0, 0, 0, 1, 1, 1, 'adobeDouble', false);
  pitWall.dispose();

  b.addTRS(geos.unitTorus, 0, 0.75, 0, Math.PI / 2, 0, 0, 7.2, 7.2, 1.0, 'adobeDark', true);
  b.addTRS(geos.unitCyl, 0, 0.05, 0, 0, 0, 0, 7.1, 0.3, 7.1, 'darkFloor', false);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    b.addTRS(geos.unitBox, Math.cos(a) * 6.95, 0.35, Math.sin(a) * 6.95, 0, -a + Math.PI / 2, 0, 2.4, 1.55, 0.45, 'larsWhite', false);
    b.addTRS(geos.unitBox, Math.cos(a) * 6.92, 0.25, Math.sin(a) * 6.92, 0, -a + Math.PI / 2, 0, 1.5, 1.15, 0.52, 'darkFloor', false);
  }

  // Iglú de entrada en piedra clara con vestíbulo y antena doméstica.
  b.addTRS(geos.hemiSphere, -10.5, -0.2, 3.5, 0, 0, 0, 3.6, 3.6, 3.6, 'larsWhite', true);
  b.addTRS(geos.unitBox, -10.5, 0.8, 6.8, 0, 0, 0, 2.2, 2.0, 2.8, 'larsWhite', true);
  b.addTRS(geos.unitCyl, -12.2, 2.8, 1.2, 0, 0, 0, 0.12, 3.2, 0.12, 'metal', false);

  // Domo-garaje.
  b.addTRS(geos.hemiSphere, 11.0, -0.2, -4.0, 0, 0, 0, 4.5, 3.4, 4.5, 'larsWhite', true);

  // Deslizador X-34 detallado frente al iglú.
  const sx = -3.5;
  const sz = 11.2;
  const sRot = 0.7;
  b.addTRS(geos.unitBox, sx, 0.55, sz, 0, sRot, 0, 2.1, 0.52, 3.9, 'speederTan', true);
  b.addTRS(geos.unitBox, sx + Math.sin(sRot) * 0.85, 0.86, sz + Math.cos(sRot) * 0.85, 0, sRot, 0, 1.9, 0.24, 1.55, 'speederStripe', false);
  b.addTRS(geos.unitBox, sx, 0.98, sz, -0.52, sRot, 0, 1.8, 0.38, 0.12, 'darkGlass', false);
  b.addTRS(geos.unitCyl, sx - 1.0, 0.58, sz - 0.9, Math.PI / 2, 0, -sRot, 0.3, 1.45, 0.3, 'metal', false);
  b.addTRS(geos.unitCyl, sx + 1.0, 0.58, sz + 0.9, Math.PI / 2, 0, -sRot, 0.3, 1.45, 0.3, 'copper', false);

  group.add(b.build(mats, true, 'granjaLarsBatched'));

  const colliders = [
    { center: new THREE.Vector3(center.x - 10.5, wy + 1.8, center.y + 3.5), radius: 3.9, kind: 'settlement' },
    { center: new THREE.Vector3(center.x + 11.0, wy + 1.6, center.y - 4.0), radius: 4.7, kind: 'settlement' },
  ];
  return { group, colliders };
}

/** Construye el esqueleto de Dragón Krayt en (-75, 40) fusionado en 1 mesh. */
function createKraytSkeleton() {
  const kx = -75;
  const kz = 40;
  const ky = getHeight(kx, kz);
  const group = new THREE.Group();
  group.name = 'kraytSkeletonGroup';
  group.userData.pickRoot = true;
  group.userData.label = 'Esqueleto de Dragón Krayt';
  group.position.set(kx, ky, kz);
  group.rotation.y = 0.55;

  const boneMats = {
    bone: new THREE.MeshStandardMaterial({ color: '#e3d8c2', roughness: 0.8, metalness: 0.0 }),
  };
  const b = new MeshBatcher();
  const vertGeo = new THREE.SphereGeometry(1, 10, 8);
  const ribGeo = new THREE.TorusGeometry(1, 0.08, 6, 16, Math.PI * 0.82);

  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const z = -14 + t * 28;
    const x = Math.sin(t * Math.PI * 1.4) * 3.0;
    const r = 0.85 - t * 0.42;
    const y = 0.15 + Math.sin(t * Math.PI) * 0.5;
    b.addTRS(vertGeo, x, y, z, 0, 0, 0, r, r * 0.85, r * 1.15, 'bone', true);

    if (i >= 1 && i <= 8) {
      const ribR = 3.0 + Math.sin(((i - 1) / 7) * Math.PI) * 1.5;
      for (const side of [-1, 1]) {
        b.addTRS(
          ribGeo,
          x, y - 0.1, z,
          side * 0.25, Math.PI / 2, side === 1 ? -0.35 : Math.PI + 0.35,
          ribR, ribR, ribR,
          'bone', true
        );
      }
    }
  }
  const skullGeo = new THREE.BoxGeometry(2.8, 1.5, 5.2);
  const snoutGeo = new THREE.ConeGeometry(1.3, 4.4, 6);
  b.addTRS(skullGeo, -0.6, 0.9, -16.8, 0.15, 0, 0, 1, 1, 1, 'bone', true);
  b.addTRS(snoutGeo, -0.6, 0.85, -21.0, -Math.PI / 2, 0, 0, 1, 1, 1, 'bone', true);

  group.add(b.build(boneMats, true, 'kraytBatched'));
  vertGeo.dispose();
  ribGeo.dispose();
  skullGeo.dispose();
  snoutGeo.dispose();
  return { group };
}

/** Construye ~60 vaporizadores GX-8 alrededor de los 3 asentamientos principales. */
function createVaporators(mats) {
  const group = new THREE.Group();
  group.name = 'vaporadoresGroup';

  const rng = createRng(8821);
  const positions = [];
  const zones = [
    { cx: SETTLEMENTS[0].center.x, cz: SETTLEMENTS[0].center.y, rMin: 88, rMax: 120, count: 22 },
    { cx: SETTLEMENTS[1].center.x, cz: SETTLEMENTS[1].center.y, rMin: 36, rMax: 60, count: 16 },
    { cx: SETTLEMENTS[2].center.x, cz: SETTLEMENTS[2].center.y, rMin: 18, rMax: 46, count: 22 },
  ];
  for (const z of zones) {
    for (let i = 0; i < z.count; i++) {
      const a = (i / z.count) * Math.PI * 2 + (rng() - 0.5) * 0.4;
      const r = z.rMin + rng() * (z.rMax - z.rMin);
      positions.push([z.cx + Math.cos(a) * r, z.cz + Math.sin(a) * r]);
    }
  }

  const total = positions.length;
  const bodyGeo = new THREE.CylinderGeometry(0.18, 0.24, 4.0, 8);
  const ringsGeo = new THREE.TorusGeometry(0.32, 0.05, 6, 12);
  ringsGeo.rotateX(Math.PI / 2);
  const capGeo = new THREE.CylinderGeometry(0.08, 0.34, 0.9, 8);
  const spireGeo = new THREE.CylinderGeometry(0.025, 0.04, 1.5, 6);

  const bodies = new THREE.InstancedMesh(bodyGeo, mats.vapMetal, total);
  const ring1 = new THREE.InstancedMesh(ringsGeo, mats.metal, total);
  const ring2 = new THREE.InstancedMesh(ringsGeo, mats.metal, total);
  const caps = new THREE.InstancedMesh(capGeo, mats.metal, total);
  const spires = new THREE.InstancedMesh(spireGeo, mats.metal, total);
  bodies.castShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < total; i++) {
    const [x, z] = positions[i];
    const y = getHeight(x, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.85 + rng() * 0.35);

    dummy.position.set(x, y + 1.85, z);
    dummy.updateMatrix();
    bodies.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, y + 2.6, z);
    dummy.updateMatrix();
    ring1.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, y + 3.2, z);
    dummy.updateMatrix();
    ring2.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, y + 4.0, z);
    dummy.updateMatrix();
    caps.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, y + 4.85, z);
    dummy.updateMatrix();
    spires.setMatrixAt(i, dummy.matrix);
  }
  for (const m of [bodies, ring1, ring2, caps, spires]) {
    m.instanceMatrix.needsUpdate = true;
    group.add(m);
  }
  return group;
}

/** Construye el Reptador de las arenas Jawa fiel al cine (fusionado con MeshBatcher). */
function createSandcrawler(mats) {
  const group = new THREE.Group();
  group.name = 'sandcrawlerGroup';
  group.userData.pickRoot = true;
  group.userData.label = 'Reptador de las arenas (Jawa)';

  const b = new MeshBatcher();
  const hullGeo = new THREE.BoxGeometry(1, 1, 1);
  const hPos = hullGeo.attributes.position;
  for (let i = 0; i < hPos.count; i++) {
    const x = hPos.getX(i);
    const y = hPos.getY(i);
    const z = hPos.getZ(i);
    const w = y > 0 ? 11.4 : 8.4;
    const dFront = y > 0 ? 18.8 : 11.5;
    const dBack = y > 0 ? -13.2 : -11.0;
    hPos.setXYZ(i, x * w, y * 10.6, z > 0 ? dFront : dBack);
  }
  hPos.needsUpdate = true;
  hullGeo.computeVertexNormals();
  b.addTRS(hullGeo, 0, 8.4, 0, 0, 0, 0, 1, 1, 1, 'rust', true);
  hullGeo.dispose();

  const ribGeo = new THREE.BoxGeometry(0.32, 9.6, 0.45);
  const bayGeo = new THREE.BoxGeometry(0.4, 3.2, 4.6);
  for (const side of [-1, 1]) {
    for (let rz = -9.5; rz <= 9.5; rz += 3.8) {
      b.addTRS(ribGeo, side * 5.05, 8.2, rz, 0, 0, side * -0.14, 1, 1, 1, 'rustDark', false);
    }
    b.addTRS(bayGeo, side * 4.85, 6.4, 1.5, 0, 0, 0, 1, 1, 1, 'darkFloor', false);
  }
  ribGeo.dispose();
  bayGeo.dispose();

  const deckGeo = new THREE.BoxGeometry(10.8, 1.6, 26.5);
  b.addTRS(deckGeo, 0, 14.2, 1.4, 0, 0, 0, 1, 1, 1, 'rustDark', true);
  deckGeo.dispose();

  const stackGeo = new THREE.CylinderGeometry(0.42, 0.52, 1, 8);
  for (const [sx, sz, h] of [[-3.4, -7.0, 2.4], [2.8, -5.2, 1.8], [-1.5, 4.5, 1.4]]) {
    b.addTRS(stackGeo, sx, 15.0 + h * 0.5, sz, 0, 0, 0, 1, h, 1, 'rustDark', false);
  }
  stackGeo.dispose();

  const rampGeo = new THREE.BoxGeometry(5.6, 3.2, 0.5);
  b.addTRS(rampGeo, 0, 4.6, 11.7, 0.28, 0, 0, 1, 1, 1, 'rustDark', false);
  rampGeo.dispose();

  const winGeo = new THREE.BoxGeometry(6.4, 1.25, 0.35);
  b.addTRS(winGeo, 0, 12.1, 17.6, 0.58, 0, 0, 1, 1, 1, 'amberGlow', false);
  winGeo.dispose();

  const mullionGeo = new THREE.BoxGeometry(0.22, 1.38, 0.45);
  for (let m = -2; m <= 2; m++) {
    b.addTRS(mullionGeo, m * 1.25, 12.1, 17.66, 0.58, 0, 0, 1, 1, 1, 'rustDark', false);
  }
  mullionGeo.dispose();

  const trackGeo = new THREE.BoxGeometry(1.65, 3.2, 9.6);
  for (const [bx, bz] of [[-4.4, 6.2], [4.4, 6.2], [-4.4, -6.2], [4.4, -6.2]]) {
    for (const inner of [-0.95, 0.95]) {
      b.addTRS(trackGeo, bx + inner * 0.98, 1.6, bz, 0, 0, 0, 1, 1, 1, 'track', true);
    }
  }
  trackGeo.dispose();

  group.add(b.build(mats, true, 'sandcrawlerBatched'));
  return group;
}

export function createSettlements() {
  const group = new THREE.Group();
  group.name = 'asentamientosGroup';

  const adobeTex = createAdobeTexture(2);
  const adobeBump = createAdobeBumpTexture(2);
  const rustTex = createRustHullTexture();
  const rustBump = createRustBumpTexture();
  const trackTex = createTrackTexture();

  const mats = {
    adobe: new THREE.MeshStandardMaterial({ map: adobeTex, bumpMap: adobeBump, bumpScale: 0.2, roughness: 0.88, metalness: 0.0 }),
    adobeDouble: new THREE.MeshStandardMaterial({ map: adobeTex, bumpMap: adobeBump, bumpScale: 0.2, roughness: 0.88, side: THREE.DoubleSide }),
    adobeDark: new THREE.MeshStandardMaterial({ color: '#b68e67', roughness: 0.9, metalness: 0.0 }),
    larsWhite: new THREE.MeshStandardMaterial({ color: '#dfd6c3', bumpMap: adobeBump, bumpScale: 0.14, roughness: 0.86, metalness: 0.0 }),
    darkFloor: new THREE.MeshStandardMaterial({ color: '#3b2e23', roughness: 0.95, metalness: 0.0 }),
    metal: new THREE.MeshStandardMaterial({ color: '#6b6d70', roughness: 0.46, metalness: 0.65 }),
    copper: new THREE.MeshStandardMaterial({ color: '#b0764f', roughness: 0.42, metalness: 0.72 }),
    vapMetal: new THREE.MeshStandardMaterial({ color: '#cfc4b2', roughness: 0.55, metalness: 0.45 }),
    speederTan: new THREE.MeshStandardMaterial({ color: '#c48f65', roughness: 0.42, metalness: 0.35 }),
    speederStripe: new THREE.MeshStandardMaterial({ color: '#7a3528', roughness: 0.5, metalness: 0.2 }),
    darkGlass: new THREE.MeshStandardMaterial({ color: '#1b222c', roughness: 0.15, metalness: 0.85 }),
    rust: new THREE.MeshStandardMaterial({ map: rustTex, bumpMap: rustBump, bumpScale: 0.22, roughness: 0.74, metalness: 0.35 }),
    rustDark: new THREE.MeshStandardMaterial({ color: '#4d3222', roughness: 0.78, metalness: 0.4 }),
    track: new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.82, metalness: 0.45 }),
    amberGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.65, 0.2).multiplyScalar(3.6) }),
  };

  const geos = {
    unitCyl: new THREE.CylinderGeometry(1, 1, 1, 18),
    hemiSphere: new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    halfVault: makeArchGeo(),
    unitTorus: new THREE.TorusGeometry(1, 0.09, 8, 22),
    unitBox: new THREE.BoxGeometry(1, 1, 1),
  };

  const colliders = [];
  const pickables = [];

  const anchorhead = createAnchorhead(mats, geos);
  group.add(anchorhead.group);
  colliders.push(...anchorhead.colliders);
  pickables.push(anchorhead.group);

  const lars = createLarsHomestead(mats, geos);
  group.add(lars.group);
  colliders.push(...lars.colliders);
  pickables.push(lars.group);

  const krayt = createKraytSkeleton();
  group.add(krayt.group);
  pickables.push(krayt.group);

  group.add(createVaporators(mats));

  const crawler = createSandcrawler(mats);
  group.add(crawler);
  pickables.push(crawler);

  const crawlerCollider = { center: new THREE.Vector3(), radius: 12.0, kind: 'crawler' };
  let crawlerPhase = 0.25;
  let dustTimer = 0;

  const updateCrawler = (dt, _elapsed, storm) => {
    // Valle central ampliado: centro (-10, 115), radios (155, 32).
    const avgSpeed = 3.2;
    crawlerPhase += (avgSpeed / 105.0) * dt;
    const cx = -10;
    const cz = 115;
    const rx = 155;
    const rz = 32;

    const x = cx + Math.cos(crawlerPhase) * rx;
    const z = cz + Math.sin(crawlerPhase) * rz;
    const y = getHeight(x, z);

    const nx = cx + Math.cos(crawlerPhase + 0.04) * rx;
    const nz = cz + Math.sin(crawlerPhase + 0.04) * rz;
    const ny = getHeight(nx, nz);

    crawler.position.set(x, y, z);
    _crawlerNext.set(nx, ny, nz);
    crawler.lookAt(_crawlerNext);

    _frontSample.set(0, 0, 8);
    _rearSample.set(0, 0, -8);
    _leftSample.set(4.5, 0, 0);
    _rightSample.set(-4.5, 0, 0);
    crawler.localToWorld(_frontSample);
    crawler.localToWorld(_rearSample);
    crawler.localToWorld(_leftSample);
    crawler.localToWorld(_rightSample);
    crawler.rotateX(THREE.MathUtils.clamp(-Math.atan2(getHeight(_frontSample.x, _frontSample.z) - getHeight(_rearSample.x, _rearSample.z), 16) * 0.6, -0.14, 0.14));
    crawler.rotateZ(THREE.MathUtils.clamp(Math.atan2(getHeight(_leftSample.x, _leftSample.z) - getHeight(_rightSample.x, _rightSample.z), 9) * 0.5, -0.12, 0.12));

    if (dt > 0) {
      trackTex.offset.y = (trackTex.offset.y + dt * 0.25) % 1;
    }

    crawlerCollider.center.set(x, y + 7.5, z);

    if (storm && typeof storm.emitDust === 'function' && dt > 0) {
      dustTimer -= dt;
      if (dustTimer <= 0) {
        dustTimer = 0.4;
        _dustPos.set(x + (Math.random() - 0.5) * 8, y + 1.5, z + (Math.random() - 0.5) * 8);
        storm.emitDust(_dustPos);
      }
    }
  };

  updateCrawler(0, 0, null);
  return { group, colliders, pickables, crawler, updateCrawler, crawlerCollider };
}
