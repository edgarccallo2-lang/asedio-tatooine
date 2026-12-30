/**
 * Escenarios icónicos adicionales para expandir el mapa de Tatooine (1200×1200),
 * todos fusionados con MeshBatcher para mantener los draw calls muy bajos:
 * - Palacio de Jabba el Hutt (-275, 165, meseta elevada +16 u)
 * - Gran Arena de Mos Espa y Circuito Boonta Eve (265, 175) con 2 Podracers animados
 * - Campamento Tusken con 5 tiendas urtya y fogata animada (-230, -10)
 * - Cápsula de Escape Clase-6 Estrellada con surco y humo (15, 118)
 * - Puesto de Avanzada Imperial y Lanzadera Lambda T-4a (-150, 180)
 */
import * as THREE from 'three';
import { getHeight } from './Environment.js';
import { MeshBatcher, makeArchGeo, makeStandsGeo, makeTrapezoidGeo } from '../geometries/ProceduralGeometries.js';
import { createOpeningMaterial } from '../materials/NightLights.js';
import {
  createAdobeBumpTexture,
  createAdobeTexture,
  createHideTentTexture,
  createMetalPanelTexture,
  createPalaceBumpTexture,
  createPalaceStoneTexture,
  createScorchTexture,
} from '../utils/ProceduralTextures.js';

const _podNext = new THREE.Vector3();
const _dustPos = new THREE.Vector3();

/** Palacio de Jabba el Hutt (monasterio B'omarr + torre vigía de Alkhara). */
function buildJabbasPalace(mats, geos) {
  const px = -275;
  const pz = 165;
  const py = getHeight(px, pz);

  const group = new THREE.Group();
  group.name = 'palacioJabbaGroup';
  group.userData.pickRoot = true;
  group.userData.label = 'Palacio de Jabba el Hutt';
  group.position.set(px, py, pz);
  group.rotation.y = 0.72;

  const b = new MeshBatcher();

  // Rampa de acceso inclinada por el acantilado.
  b.addTRS(geos.unitBox, 0, -4.5, 36, 0.28, 0, 0, 14, 3.2, 34, 'sandRock', true);

  // Zócalo fortificado y bastión circular inferior ataludado.
  const plinthGeo = new THREE.CylinderGeometry(24, 29, 13, 24);
  b.addTRS(plinthGeo, 0, 4.5, 0, 0, 0, 0, 1, 1, 1, 'palace', true);
  plinthGeo.dispose();

  // Contrafuertes perimetrales.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.addTRS(
      geos.unitBox,
      Math.cos(a) * 25.5, 4.2, Math.sin(a) * 25.5,
      0, -a + Math.PI / 2, 0,
      3.4, 11.5, 4.6,
      'palaceDark', true
    );
  }

  // Gran portón en arco hundido (orientado hacia la rampa +Z).
  b.addTRS(geos.unitBox, 0, 4.5, 25.0, 0, 0, 0, 11.0, 10.5, 5.2, 'palaceDark', true);
  b.addTRS(geos.unitBox, 0, 3.6, 27.2, 0, 0, 0, 6.2, 7.6, 1.4, 'opening', false);
  b.addTRS(geos.archCap, 0, 7.4, 27.2, 0, 0, 0, 3.1, 3.1, 1.4, 'opening', false);

  // Tambor superior con banda de ventanas en rendija y cornisas.
  b.addTRS(geos.unitCyl, 0, 15.2, 0, 0, 0, 0, 21.5, 9.0, 21.5, 'palace', true);
  b.addTRS(geos.unitTorus, 0, 11.0, 0, Math.PI / 2, 0, 0, 22.8, 22.8, 1.2, 'palaceDark', false);
  b.addTRS(geos.unitTorus, 0, 19.6, 0, Math.PI / 2, 0, 0, 21.8, 21.8, 1.0, 'palaceDark', false);

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    b.addTRS(
      geos.unitBox,
      Math.cos(a) * 21.4, 15.6, Math.sin(a) * 21.4,
      0, -a + Math.PI / 2, 0,
      1.1, 3.2, 0.5,
      'opening', false
    );
  }

  // Gran cúpula aplanada principal (scale.y ≈ 0.42).
  b.addTRS(geos.hemiSphere, 0, 19.6, 0, 0, 0, 0, 20.6, 9.2, 20.6, 'palace', true);
  b.addTRS(geos.unitCyl, 0, 28.4, 0, 0, 0, 0, 4.2, 2.0, 4.2, 'palaceDark', false);

  // Torre vigía alta de Alkhara (offset lateral).
  const tx = -22;
  const tz = -10;
  b.addTRS(geos.unitCyl, tx, 21.5, tz, 0, 0, 0, 5.2, 46, 5.2, 'palace', true);
  for (const ry of [18, 29, 39]) {
    b.addTRS(geos.unitCyl, tx, ry, tz, 0, 0, 0, 6.6, 1.5, 6.6, 'palaceDark', true);
  }
  b.addTRS(geos.unitSphere, tx, 45.2, tz, 0, 0, 0, 5.6, 5.0, 5.6, 'palace', true);
  b.addTRS(geos.unitCyl, tx, 52.8, tz, 0, 0, 0, 0.25, 8.5, 0.25, 'metal', false);

  // Torreta secundaria posterior.
  b.addTRS(geos.unitCyl, 19, 16, -15, 0, 0, 0, 6.8, 28, 6.8, 'palace', true);
  b.addTRS(geos.hemiSphere, 19, 30, -15, 0, 0, 0, 6.6, 4.2, 6.6, 'palaceDark', true);

  group.add(b.build(mats, true, 'palacioJabbaBatched'));
  const colliders = [
    { center: new THREE.Vector3(px, py + 12, pz), radius: 26, kind: 'landmark' },
    { center: new THREE.Vector3(px + tx * 0.7, py + 24, pz + tz * 0.7), radius: 7.5, kind: 'landmark' },
  ];
  return { group, colliders };
}

/** Construye un Podracer estilizado (2 turbinas frontales + haces energéticos + cápsula). */
function createPodracer(mats, colorHex) {
  const g = new THREE.Group();
  const binderMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex).multiplyScalar(4.0),
  });
  const engineGeo = new THREE.CylinderGeometry(0.95, 1.05, 6.2, 12);
  engineGeo.rotateX(Math.PI / 2);
  const intakeGeo = new THREE.ConeGeometry(1.1, 1.2, 12);
  intakeGeo.rotateX(-Math.PI / 2);
  const flameGeo = new THREE.CylinderGeometry(0.68, 0.22, 3.8, 10);
  flameGeo.rotateX(Math.PI / 2);
  const beamGeo = new THREE.CylinderGeometry(0.14, 0.14, 3.6, 6);
  beamGeo.rotateZ(Math.PI / 2);

  for (const side of [-1, 1]) {
    const e = new THREE.Mesh(engineGeo, mats.metal);
    e.position.set(side * 2.1, 0, 4.0);
    e.castShadow = true;
    g.add(e);

    const intake = new THREE.Mesh(intakeGeo, mats.palaceDark);
    intake.position.set(side * 2.1, 0, 7.2);
    g.add(intake);

    const flame = new THREE.Mesh(flameGeo, binderMat);
    flame.position.set(side * 2.1, 0, -0.5);
    g.add(flame);

    // Cable/haz energético hacia la cápsula trasera.
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5.4, 6), mats.dark);
    cable.rotation.x = Math.PI / 2;
    cable.rotation.z = side * 0.25;
    cable.position.set(side * 1.35, 0, -0.2);
    g.add(cable);
  }

  // Acoplador energético entre turbinas.
  const binder = new THREE.Mesh(beamGeo, binderMat);
  binder.position.set(0, 0, 6.2);
  g.add(binder);

  // Cápsula de piloto trasera.
  const pod = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 3.2), mats.palace);
  pod.position.set(0, 0, -3.5);
  pod.castShadow = true;
  g.add(pod);

  return g;
}

/** Gran Arena de Mos Espa y Circuito Boonta Eve (265, 175) con 2 Podracers animados. */
function buildMosEspaArena(mats, geos) {
  const ax = 265;
  const az = 175;
  const ay = getHeight(ax, az);

  const group = new THREE.Group();
  group.name = 'arenaMosEspaGroup';
  group.userData.pickRoot = true;
  group.userData.label = 'Gran Arena de Mos Espa';
  group.position.set(ax, ay, az);

  const b = new MeshBatcher();

  // Graderío curvo macizo de 12 filas sobre el arco norte.
  const stands = { rInner: 68, rOuter: 99, yInner: 2.2, yOuter: 17, yBase: -9, rows: 12 };
  const standsStart = Math.PI * 0.65;
  const standsLen = Math.PI * 0.7;
  const standsGeo = makeStandsGeo({ ...stands, phiStart: standsStart, phiLength: standsLen });
  b.addTRS(standsGeo, 0, 0, 28, 0, 0, 0, 1, 1, 1, 'adobe', true);
  standsGeo.dispose();

  // Muros divisorios: siguen el mismo perfil escalonado, 1.1 u más altos.
  for (let d = 0; d < 7; d++) {
    const wallLen = 0.026;
    const wallGeo = makeStandsGeo({
      ...stands,
      rInner: stands.rInner - 0.4,
      rOuter: stands.rOuter + 0.4,
      yInner: stands.yInner + 1.1,
      yOuter: stands.yOuter + 1.1,
      // Los muros extremos sobresalen 0.005 rad para no quedar coplanares con las tapas.
      phiStart: standsStart - 0.005 + (d / 6) * (standsLen - wallLen + 0.01),
      phiLength: wallLen,
      segments: 1,
    });
    b.addTRS(wallGeo, 0, 0, 28, 0, 0, 0, 1, 1, 1, 'palaceDark', true);
    wallGeo.dispose();
  }

  // Ciudadela / Palco Real elevado con 2 torres de cúpula aplanada.
  b.addTRS(geos.unitCyl, 0, 15, -56, 0, 0, 0, 14, 28, 14, 'palace', true);
  b.addTRS(geos.hemiSphere, 0, 29, -56, 0, 0, 0, 13.5, 6.2, 13.5, 'palace', true);
  for (const sx of [-19, 19]) {
    b.addTRS(geos.unitCyl, sx, 13, -52, 0, 0, 0, 8.2, 24, 8.2, 'adobe', true);
    b.addTRS(geos.hemiSphere, sx, 25, -52, 0, 0, 0, 8.0, 4.0, 8.0, 'palaceDark', true);
  }

  // 4 torres de observación con sombrero tipo seta cerca de la pista.
  for (const [vx, vz] of [[-48, -28], [48, -28], [-64, 18], [64, 18]]) {
    b.addTRS(geos.unitCyl, vx, 9.5, vz, 0, 0, 0, 2.1, 19, 2.1, 'adobeDark', true);
    b.addTRS(geos.unitCyl, vx, 19.6, vz, 0, 0, 0, 7.6, 1.3, 7.6, 'palace', true);
    b.addTRS(geos.unitCone, vx, 21.4, vz, 0, 0, 0, 7.6, 2.6, 7.6, 'palaceDark', false);
  }

  // Hangares de boxes en la base de las gradas.
  for (let p = -3; p <= 3; p++) {
    b.addTRS(geos.unitBox, p * 11, 2.6, -34, 0, 0, 0, 8.5, 5.4, 7.5, 'adobe', true);
    b.addTRS(geos.unitBox, p * 11, 2.0, -30.1, 0, 0, 0, 5.2, 4.0, 0.5, 'opening', false);
  }

  // Puente y Arco de Salida-Meta sobre la recta sur (z = +65).
  for (const sx of [-19, 19]) {
    b.addTRS(makeTrapezoidGeo(6.4, 8.4, 8.8, 10.6, 24), sx, 11.0, 65, 0, 0, 0, 1, 1, 1, 'palace', true);
  }
  b.addTRS(geos.unitBox, 0, 22.8, 65, 0, 0, 0, 44, 4.2, 7.2, 'palaceDark', true);
  // Cabina central de los jueces/starter box.
  b.addTRS(geos.unitCyl, 0, 26.8, 65, 0, 0, 0, 4.8, 4.5, 4.8, 'metal', true);
  b.addTRS(geos.hemiSphere, 0, 29.0, 65, 0, 0, 0, 4.6, 2.4, 4.6, 'palaceDark', false);

  group.add(b.build(mats, true, 'arenaMosEspaBatched'));

  // 2 Podracers animados: el óvalo pasa frente a las gradas y bajo el Arco de Meta.
  const pod1 = createPodracer(mats, '#ff44aa');
  const pod2 = createPodracer(mats, '#33ddff');
  group.add(pod1);
  group.add(pod2);

  const racers = [
    { mesh: pod1, phase: 0.2, speed: 42, rOffset: -3.5, dustTimer: 0 },
    { mesh: pod2, phase: 1.9, speed: 44, rOffset: 3.5, dustTimer: 0.2 },
  ];

  const updatePodracers = (dt, elapsed, storm) => {
    const rx = 98;
    const rz = 35;
    const cz = 30;
    for (let i = 0; i < racers.length; i++) {
      const rc = racers[i];
      rc.phase += (rc.speed / 92.0) * dt;
      const t = rc.phase;
      const lx = Math.cos(t) * (rx + rc.rOffset);
      const lz = cz + Math.sin(t) * (rz + rc.rOffset);
      const wx = ax + lx;
      const wz = az + lz;
      const wy = getHeight(wx, wz) + 2.4 + Math.sin(elapsed * 5.0 + i * 2.1) * 0.45;

      const nlx = Math.cos(t + 0.06) * (rx + rc.rOffset);
      const nlz = cz + Math.sin(t + 0.06) * (rz + rc.rOffset);
      const nwy = getHeight(ax + nlx, az + nlz) + 2.4;

      rc.mesh.position.set(lx, wy - ay, lz);
      _podNext.set(nlx, nwy - ay, nlz);
      rc.mesh.lookAt(_podNext);
      rc.mesh.rotateZ(0.28 + Math.sin(elapsed * 3.0 + i) * 0.08);

      if (storm && typeof storm.emitDust === 'function' && dt > 0) {
        rc.dustTimer -= dt;
        if (rc.dustTimer <= 0) {
          rc.dustTimer = 0.25;
          _dustPos.set(wx, wy - 1.4, wz);
          storm.emitDust(_dustPos);
        }
      }
    }
  };
  updatePodracers(0, 0, null);

  return {
    group,
    colliders: [{ center: new THREE.Vector3(ax, ay + 14, az - 56), radius: 18, kind: 'landmark' }],
    updatePodracers,
  };
}

/** Campamento Tusken (5 tiendas urtya de piel oscura + fogata pulsante). */
function buildTuskenCamp(mats, geos) {
  const cx = -230;
  const cz = -10;
  const cy = getHeight(cx, cz);

  const group = new THREE.Group();
  group.name = 'campamentoTuskenGroup';
  group.userData.pickRoot = true;
  group.userData.label = 'Campamento Tusken';
  group.position.set(cx, cy, cz);

  const b = new MeshBatcher();
  const colliders = [];

  const tentSpots = [
    [-12, -8, 0.7, 1.0],
    [10, -10, -0.8, 0.92],
    [-14, 10, 1.8, 0.85],
    [12, 8, -2.0, 1.05],
    [-2, -16, 0.1, 1.1],
  ];

  for (const [tx, tz, ry, s] of tentSpots) {
    // Tienda cónica/abovedada urtya.
    b.addTRS(geos.unitSphere, tx, 0.6 * s, tz, 0, ry, 0, 3.6 * s, 4.4 * s, 3.6 * s, 'hide', true);
    b.addTRS(geos.unitCone, tx, 4.4 * s, tz, 0, ry, 0, 2.2 * s, 2.4 * s, 2.2 * s, 'hide', true);
    // Costillas y postes cruzados en la cúspide.
    for (let k = 0; k < 6; k++) {
      const a = ry + (k / 6) * Math.PI * 2;
      b.addTRS(
        geos.unitCyl,
        tx + Math.cos(a) * 1.6 * s, 3.6 * s, tz + Math.sin(a) * 1.6 * s,
        Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45,
        0.09, 6.2 * s, 0.09,
        'wood', false
      );
    }
    // Entrada oscura con faldón sostenido por 2 postes.
    const ex = tx + Math.sin(ry) * 3.1 * s;
    const ez = tz + Math.cos(ry) * 3.1 * s;
    b.addTRS(geos.unitBox, ex, 1.1 * s, ez, 0, ry, 0, 1.4 * s, 2.4 * s, 0.8 * s, 'dark', false);
    b.addTRS(geos.unitBox, ex + Math.sin(ry) * 0.8 * s, 2.2 * s, ez + Math.cos(ry) * 0.8 * s, -0.35, ry, 0, 2.0 * s, 0.14, 1.8 * s, 'hide', false);
    colliders.push({ center: new THREE.Vector3(cx + tx, cy + 2.2 * s, cz + tz), radius: 3.8 * s, kind: 'landmark' });
  }

  // Anillo de rocas de la fogata central.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.addTRS(geos.unitSphere, Math.cos(a) * 1.8, 0.3, Math.sin(a) * 1.8, 0, a, 0, 0.55, 0.4, 0.5, 'sandRock', false);
  }
  group.add(b.build(mats, true, 'campamentoTuskenBatched'));

  // Brasas animadas de la fogata (sin PointLight extra para no disparar el costo de shaders).
  const emberMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.0, 0.48, 0.1).multiplyScalar(4.8),
  });
  const emberBaseColor = emberMat.color.clone();
  const fire = new THREE.Mesh(geos.unitSphere, emberMat);
  fire.scale.set(1.1, 0.85, 1.1);
  fire.position.set(0, 0.55, 0);
  group.add(fire);

  const updateCampfire = (elapsed) => {
    const p = 0.8 + Math.sin(elapsed * 9.0) * 0.15 + Math.sin(elapsed * 17.0) * 0.08;
    emberMat.color.copy(emberBaseColor).multiplyScalar(p);
    fire.scale.set(1.05 * p, 0.85 * p, 1.05 * p);
  };

  return { group, colliders, updateCampfire };
}

/** Cápsula de Escape Clase-6 Estrellada (15, 118) con surco en la arena y humo. */
function buildEscapePod(mats, geos) {
  const ex = 15;
  const ez = 118;
  const ey = getHeight(ex, ez);

  const group = new THREE.Group();
  group.name = 'capsulaEscapeGroup';
  group.userData.pickRoot = true;
  group.userData.label = 'Cápsula de Escape Estrellada';
  group.position.set(ex, ey, ez);
  group.rotation.y = 0.85;

  // Marca de chamuscado en la arena y surco excavado.
  const scorch = new THREE.Mesh(
    new THREE.CircleGeometry(7.2, 24),
    new THREE.MeshBasicMaterial({
      map: createScorchTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.set(0, 0.18, -2.5);
  group.add(scorch);

  const b = new MeshBatcher();
  // Montículos suaves de arena desplazada a los lados del surco de impacto.
  for (const side of [-1, 1]) {
    b.addTRS(geos.hemiSphere, side * 3.1, -0.22, -4.5, 0, side * 0.1, side * 0.08, 2.3, 0.72, 7.6, 'sandDrift', true);
  }
  b.addTRS(geos.hemiSphere, 0, -0.2, 2.6, 0, 0, 0, 3.6, 0.9, 2.8, 'sandDrift', true);
  group.add(b.build(mats, true, 'surcoCapsula'));

  // Cuerpo de dos conos truncados octogonales inclinados ~22° y semienterrados.
  const pod = new THREE.Group();
  pod.position.set(0, 1.25, 1.2);
  pod.rotation.x = 1.18;

  const pb = new MeshBatcher();
  const aftGeo = new THREE.CylinderGeometry(2.1, 1.65, 2.8, 8);
  const fwdGeo = new THREE.CylinderGeometry(1.15, 2.1, 2.2, 8);
  pb.addTRS(aftGeo, 0, -0.6, 0, 0, 0, 0, 1, 1, 1, 'podWhite', true);
  pb.addTRS(fwdGeo, 0, 1.9, 0, 0, 0, 0, 1, 1, 1, 'podWhite', true);
  pb.addTRS(geos.unitTorus, 0, 0.8, 0, Math.PI / 2, 0, 0, 2.12, 2.12, 0.35, 'dark', false);
  // Escotilla superior entreabierta.
  pb.addTRS(geos.unitCyl, 0.75, 3.05, 0.4, 0, 0, -0.65, 0.85, 0.16, 0.85, 'podWhite', true);
  // 4 toberas principales traseras.
  for (const [tx, tz] of [[-0.65, -0.65], [0.65, -0.65], [-0.65, 0.65], [0.65, 0.65]]) {
    pb.addTRS(geos.unitCyl, tx, -2.15, tz, 0, 0, 0, 0.36, 0.65, 0.36, 'dark', false);
  }
  // 6 impulsores radiales pequeños.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pb.addTRS(geos.unitCyl, Math.cos(a) * 1.95, 1.35, Math.sin(a) * 1.95, 0, -a, Math.PI / 2, 0.16, 0.55, 0.16, 'dark', false);
  }
  aftGeo.dispose();
  fwdGeo.dispose();
  pod.add(pb.build(mats, true, 'capsulaCuerpo'));
  group.add(pod);

  const smokePos = new THREE.Vector3(ex, ey + 2.2, ez);
  return {
    group,
    colliders: [{ center: new THREE.Vector3(ex, ey + 1.5, ez), radius: 3.8, kind: 'landmark' }],
    smokePos,
  };
}

/** Puesto de Avanzada Imperial (-150, 180) con Lanzadera Lambda T-4a estacionada. */
function buildImperialOutpost(mats, geos) {
  const ox = -150;
  const oz = 180;
  const oy = getHeight(ox, oz);

  const group = new THREE.Group();
  group.name = 'puestoImperialGroup';
  group.userData.pickRoot = true;
  group.userData.label = 'Puesto Imperial (Lanzadera Lambda)';
  group.position.set(ox, oy, oz);
  group.rotation.y = 2.4;

  const b = new MeshBatcher();

  // Plataforma octogonal de aterrizaje.
  b.addTRS(new THREE.CylinderGeometry(16, 17, 1.4, 8), 0, 0.2, 0, 0, 0, 0, 1, 1, 1, 'dark', true);
  // Búnker imperial trapezoidal y torre de comunicaciones.
  b.addTRS(makeTrapezoidGeo(10, 14, 13, 17, 6.2), -24, 2.6, -4, 0, 0, 0, 1, 1, 1, 'imperial', true);
  b.addTRS(geos.unitBox, -17.8, 1.8, -4, 0, 0, 0, 2.2, 3.6, 4.2, 'dark', false);
  b.addTRS(geos.unitCyl, -24, 12.5, -14, 0, 0, 0, 1.8, 16, 1.8, 'imperial', true);
  b.addTRS(geos.unitBox, -24, 21.0, -14, 0, 0, 0, 5.2, 1.2, 0.5, 'metal', false);

  // Lanzadera Lambda T-4a estacionada con alas laterales plegadas hacia arriba.
  b.addTRS(makeTrapezoidGeo(3.6, 8.2, 5.8, 11.4, 3.6), 0, 2.8, -1.0, 0, 0, 0, 1, 1, 1, 'podWhite', true);
  // Cabina triangular adelantada.
  b.addTRS(makeTrapezoidGeo(1.8, 4.2, 3.4, 5.8, 2.1), 0, 2.4, 6.2, 0, 0, 0, 1, 1, 1, 'podWhite', true);
  b.addTRS(geos.unitBox, 0, 2.7, 8.6, 0.45, 0, 0, 2.2, 0.65, 0.4, 'dark', false);
  // Gran aleta dorsal central.
  b.addTRS(makeTrapezoidGeo(0.35, 3.6, 0.55, 8.8, 12.5), 0, 10.6, -2.0, -0.08, 0, 0, 1, 1, 1, 'podWhite', true);
  // Dos alas laterales plegadas hacia arriba en modo aterrizaje.
  for (const side of [-1, 1]) {
    b.addTRS(makeTrapezoidGeo(0.32, 3.2, 0.48, 7.6, 10.8), side * 4.4, 8.2, -1.8, -0.06, 0, side * 0.24, 1, 1, 1, 'podWhite', true);
  }
  // 3 patas de aterrizaje.
  for (const [lx, lz] of [[-2.4, 2.8], [2.4, 2.8], [0, -4.8]]) {
    b.addTRS(geos.unitBox, lx, 1.1, lz, 0, 0, 0, 0.55, 1.8, 0.75, 'dark', false);
  }

  group.add(b.build(mats, true, 'puestoImperialBatched'));
  const colliders = [
    { center: new THREE.Vector3(ox, oy + 5.5, oz), radius: 10.0, kind: 'landmark' },
    { center: new THREE.Vector3(ox + 18, oy + 4.0, oz - 14), radius: 9.0, kind: 'landmark' },
  ];
  return { group, colliders };
}

/**
 * Crea todos los nuevos monumentos y escenarios de Star Wars sobre Tatooine.
 */
export function createLandmarks() {
  const group = new THREE.Group();
  group.name = 'hitosTatooineGroup';

  const palaceTex = createPalaceStoneTexture(2);
  const palaceBump = createPalaceBumpTexture(2);
  const adobeTex = createAdobeTexture(2);
  const adobeBump = createAdobeBumpTexture(2);
  const hideTex = createHideTentTexture();
  const metalTex = createMetalPanelTexture('#b8bcc0', 501, { cells: 4, contrast: 0.35 });

  const mats = {
    palace: new THREE.MeshStandardMaterial({ map: palaceTex, bumpMap: palaceBump, bumpScale: 0.24, roughness: 0.86, metalness: 0.08 }),
    palaceDark: new THREE.MeshStandardMaterial({ color: '#6d5e50', roughness: 0.9, metalness: 0.05 }),
    adobe: new THREE.MeshStandardMaterial({ map: adobeTex, bumpMap: adobeBump, bumpScale: 0.2, roughness: 0.88, metalness: 0.0 }),
    adobeDark: new THREE.MeshStandardMaterial({ color: '#b68e67', roughness: 0.9, metalness: 0.0 }),
    sandRock: new THREE.MeshStandardMaterial({ color: '#9e6b46', roughness: 0.95, metalness: 0.0 }),
    sandDrift: new THREE.MeshStandardMaterial({ color: '#cfa06c', roughness: 0.94, metalness: 0.0 }),
    hide: new THREE.MeshStandardMaterial({ map: hideTex, roughness: 0.95, metalness: 0.0 }),
    wood: new THREE.MeshStandardMaterial({ color: '#5c4634', roughness: 0.92, metalness: 0.0 }),
    podWhite: new THREE.MeshStandardMaterial({ map: metalTex, color: '#cbc4b4', roughness: 0.56, metalness: 0.32 }),
    imperial: new THREE.MeshStandardMaterial({ color: '#8f949a', roughness: 0.52, metalness: 0.48 }),
    metal: new THREE.MeshStandardMaterial({ color: '#6c7075', roughness: 0.44, metalness: 0.65 }),
    opening: createOpeningMaterial({ color: '#2b2520', roughness: 0.9, metalness: 0.05 }),
    dark: new THREE.MeshStandardMaterial({ color: '#2b2520', roughness: 0.82, metalness: 0.25 }),
  };

  const geos = {
    unitCyl: new THREE.CylinderGeometry(1, 1, 1, 18),
    unitCone: new THREE.ConeGeometry(1, 1, 16),
    hemiSphere: new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    unitSphere: new THREE.SphereGeometry(1, 14, 10),
    archCap: makeArchGeo(),
    unitTorus: new THREE.TorusGeometry(1, 0.09, 8, 24),
    unitBox: new THREE.BoxGeometry(1, 1, 1),
  };

  const colliders = [];
  const pickables = [];

  const jabba = buildJabbasPalace(mats, geos);
  group.add(jabba.group);
  colliders.push(...jabba.colliders);
  pickables.push(jabba.group);

  const arena = buildMosEspaArena(mats, geos);
  group.add(arena.group);
  colliders.push(...arena.colliders);
  pickables.push(arena.group);

  const tusken = buildTuskenCamp(mats, geos);
  group.add(tusken.group);
  colliders.push(...tusken.colliders);
  pickables.push(tusken.group);

  const escapePod = buildEscapePod(mats, geos);
  group.add(escapePod.group);
  colliders.push(...escapePod.colliders);
  pickables.push(escapePod.group);

  const outpost = buildImperialOutpost(mats, geos);
  group.add(outpost.group);
  colliders.push(...outpost.colliders);
  pickables.push(outpost.group);

  return {
    group,
    colliders,
    pickables,
    escapePodSmokePos: escapePod.smokePos,
    update(dt, elapsed, storm) {
      arena.updatePodracers(dt, elapsed, storm);
      tusken.updateCampfire(elapsed);
    },
  };
}
