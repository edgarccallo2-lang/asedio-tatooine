/**
 * Vehículos construidos con primitivas nativas de Three.js a escala cinematográfica
 * (1 u ≈ 1 m), pulidos según referencias oficiales de Star Wars y la imagen de
 * referencia del AT-AT (AT-AT_2_Fathead.png):
 * - Halcón Milenario (~34.5 m, casco radial con bumpMap, 6 respiraderos, motor
 *   segmentado azul-blanco, cabina nervada a estribor -X y torreta dorsal activa)
 * - Escuadrón de 3 Cazas TIE/ln (gris-azulado imperial, retícula de 6 radios +
 *   2 travesaños horizontales y cañones gemelos de barbilla con disparo verde)
 * - Caminante Imperial AT-AT (22.5 m, 3 corazas trapezoidales en gris claro #c3c6c4,
 *   cabeza bunker con aletas laterales, patas en perfil "I", tambores concéntricos,
 *   horquilla en "U" con barra hidráulica, pies acampanados con 4 dedos cardinales,
 *   IK de 2 eslabones, retroceso de cañones y balanceo dinámico del cuerpo)
 *
 * Convención global: +Z = proa; visto desde atrás (+Z adelante, +Y arriba), -X es estribor.
 */
import * as THREE from 'three';
import { CITY_CENTER, getHeight } from './Environment.js';
import { makeTrapezoidGeo, mergeStaticMeshes } from '../geometries/ProceduralGeometries.js';
import {
  createATATBumpTexture,
  createATATPanelTexture,
  createFalconBumpTexture,
  createFalconHullTexture,
  createMetalPanelTexture,
  createTiePanelTexture,
} from '../utils/ProceduralTextures.js';

// Constantes orbitales del combate aéreo.
export const ORBIT_CENTER = new THREE.Vector3(10, 0, 10);
export const ORBIT_RADIUS = 95;
export const ORBIT_BASE_HEIGHT = 48;
export const ORBIT_ANGULAR_SPEED = 0.28;
const ORBIT_INITIAL_PHASE = -Math.PI * 0.56;

// Constantes del AT-AT (escala real y geometría exacta de piernas: 5.8 + 6.2 + 2.0 = 14.0).
export const ATAT_START = new THREE.Vector3(-85, 0, -20);
const ATAT_SPEED = 2.0;
const ATAT_STOP_DIST = 55;
const ATAT_HIP_Y = 14.0;
const ATAT_L1 = 5.8;
const ATAT_L2 = 6.2;
const ATAT_FOOT_H = 2.0;
const ATAT_STRIDE = 5.4;
const ATAT_LIFT = 1.45;
const ATAT_DUTY = 0.75;

// Vectores temporales reutilizables (cero asignaciones por frame).
const _pos = new THREE.Vector3();
const _next = new THREE.Vector3();
const _prevPos = new THREE.Vector3();
const _toCity = new THREE.Vector3();
const _footWorld = new THREE.Vector3();
const _dustPos = new THREE.Vector3();
const _localTarget = new THREE.Vector3();

/** Crea un segmento cilíndrico alineado entre dos puntos locales p0 y p1. */
function makeTubeBetween(p0, p1, rTop, rBot, segs, mat) {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, segs), mat);
  mesh.position.copy(p0).add(p1).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/**
 * Halcón Milenario fiel al modelo YT-1300 (~34.5 m de largo, casco de 26 m).
 * Orientado hacia +Z local; cabina nervada en estribor (-X).
 */
export function createFalcon() {
  const halconGroup = new THREE.Group();
  halconGroup.name = 'halconGroup';
  halconGroup.userData.pickRoot = true;
  halconGroup.userData.label = 'Halcón Milenario';

  const hullCapTex = createFalconHullTexture();
  const hullBumpTex = createFalconBumpTexture();
  const hullSideTex = createMetalPanelTexture('#b8b5ad', 1977, { cells: 4, contrast: 0.48 });

  const hullCapMat = new THREE.MeshStandardMaterial({
    map: hullCapTex,
    bumpMap: hullBumpTex,
    bumpScale: 0.14,
    roughness: 0.56,
    metalness: 0.35,
  });
  const hullSideMat = new THREE.MeshStandardMaterial({
    map: hullSideTex,
    roughness: 0.54,
    metalness: 0.42,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#58595b',
    roughness: 0.5,
    metalness: 0.6,
  });
  const trenchMat = new THREE.MeshStandardMaterial({
    color: '#323438',
    roughness: 0.72,
    metalness: 0.45,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: '#8f4739',
    roughness: 0.65,
    metalness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#17202b',
    roughness: 0.14,
    metalness: 0.88,
  });
  const engineGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.75, 0.92, 1.0).multiplyScalar(4.8),
    side: THREE.DoubleSide,
  });
  const engineBaseColor = new THREE.Color(0.75, 0.92, 1.0).multiplyScalar(4.8);

  // Casco superior e inferior con UV radial y relieve en tapas.
  const topDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(11.5, 13.0, 1.6, 64),
    [hullSideMat, hullCapMat, hullSideMat]
  );
  topDisc.position.y = 0.8;
  topDisc.castShadow = true;
  topDisc.receiveShadow = true;
  halconGroup.add(topDisc);

  const botDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(13.0, 11.5, 1.6, 64),
    [hullSideMat, hullSideMat, hullCapMat]
  );
  botDisc.position.y = -0.8;
  botDisc.castShadow = true;
  botDisc.receiveShadow = true;
  halconGroup.add(botDisc);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(13.0, 0.5, 12, 96), trimMat);
  rim.rotation.x = Math.PI / 2;
  rim.castShadow = true;
  halconGroup.add(rim);

  // 6 respiraderos circulares de escape (2×3) en la cubierta trasera superior.
  const ventRimGeo = new THREE.TorusGeometry(0.92, 0.14, 8, 18);
  ventRimGeo.rotateX(Math.PI / 2);
  const ventCoreGeo = new THREE.CylinderGeometry(0.84, 0.84, 0.2, 18);
  for (let row = 0; row < 2; row++) {
    for (let col = -1; col <= 1; col++) {
      const vx = col * 3.1;
      const vz = -5.6 - row * 2.55;
      const vRim = new THREE.Mesh(ventRimGeo, trimMat);
      vRim.position.set(vx, 1.64, vz);
      halconGroup.add(vRim);

      const vCore = new THREE.Mesh(ventCoreGeo, trenchMat);
      vCore.position.set(vx, 1.56, vz);
      halconGroup.add(vCore);
    }
  }

  // Joroba central y torreta dorsal cuádruple ARTICULADA (+ torreta ventral).
  const centerHub = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.2, 2.2, 24), hullSideMat);
  centerHub.castShadow = true;
  halconGroup.add(centerHub);

  const barrelGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.8, 6);
  barrelGeo.rotateX(Math.PI / 2);

  const dorsalTurret = new THREE.Group();
  dorsalTurret.name = 'torretaDorsalHalcon';
  dorsalTurret.position.y = 1.95;
  const dorsalBase = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 0.75, 16), trimMat);
  dorsalTurret.add(dorsalBase);
  for (let b = 0; b < 4; b++) {
    const barrel = new THREE.Mesh(barrelGeo, trimMat);
    barrel.position.set(b < 2 ? -0.45 : 0.45, 0.36 + (b % 2) * 0.22, 1.35);
    dorsalTurret.add(barrel);
  }
  const turretTip = new THREE.Object3D();
  turretTip.position.set(0, 0.45, 2.8);
  dorsalTurret.add(turretTip);
  halconGroup.add(dorsalTurret);
  halconGroup.userData.dorsalTurret = dorsalTurret;
  halconGroup.userData.turretTip = turretTip;

  // Torreta ventral fija.
  const ventralTurret = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 0.75, 16), trimMat);
  ventralTurret.position.y = -1.95;
  halconGroup.add(ventralTurret);
  for (let b = 0; b < 4; b++) {
    const barrel = new THREE.Mesh(barrelGeo, trimMat);
    barrel.position.set(b < 2 ? -0.45 : 0.45, -2.35 - (b % 2) * 0.22, 1.3);
    halconGroup.add(barrel);
  }

  // Mandíbulas frontales hacia +Z con fosos técnicos de mantenimiento y tuberías.
  const mandibleGeo = new THREE.BoxGeometry(3.6, 1.4, 10.0);
  const wedgeGeo = new THREE.BoxGeometry(3.1, 0.75, 8.6);
  const stripeGeo = new THREE.BoxGeometry(1.4, 0.18, 6.2);
  const pitGeo = new THREE.BoxGeometry(1.4, 0.24, 2.1);
  const pipeGeo = new THREE.CylinderGeometry(0.11, 0.11, 9.0, 6);
  pipeGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(mandibleGeo, hullSideMat);
    m.position.set(side * 2.9, 0.0, 13.5);
    m.castShadow = true;
    m.receiveShadow = true;
    halconGroup.add(m);

    const wedge = new THREE.Mesh(wedgeGeo, hullSideMat);
    wedge.position.set(side * 2.9, 0.9, 12.6);
    wedge.rotation.x = 0.08;
    wedge.castShadow = true;
    halconGroup.add(wedge);

    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.position.set(side * 2.9, 1.3, 12.6);
    stripe.rotation.x = 0.08;
    halconGroup.add(stripe);

    // Fosos oscuros de mantenimiento en las mandíbulas.
    const pit = new THREE.Mesh(pitGeo, trenchMat);
    pit.position.set(side * 2.9, 1.24, 14.8);
    pit.rotation.x = 0.08;
    halconGroup.add(pit);

    // Tubería lateral interna dentro del hueco de mandíbulas.
    const pipe = new THREE.Mesh(pipeGeo, trenchMat);
    pipe.position.set(side * 1.15, 0.05, 13.5);
    halconGroup.add(pipe);
  }

  const frontNotch = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.3, 4.0), trimMat);
  frontNotch.position.set(0, 0.0, 10.2);
  halconGroup.add(frontNotch);

  // Anillos de atraque laterales en x = ±13.
  const dockGeo = new THREE.CylinderGeometry(2.1, 2.3, 1.6, 18);
  dockGeo.rotateZ(Math.PI / 2);
  const dockRimGeo = new THREE.TorusGeometry(2.15, 0.22, 8, 18);
  dockRimGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const dock = new THREE.Mesh(dockGeo, trimMat);
    dock.position.set(side * 13.0, 0.0, 0.0);
    dock.castShadow = true;
    halconGroup.add(dock);

    const dRim = new THREE.Mesh(dockRimGeo, hullSideMat);
    dRim.position.set(side * 13.75, 0.0, 0.0);
    halconGroup.add(dRim);
  }

  // Cabina en ESTRIBOR (-X vista desde atrás) con nervaduras en el cono de cristal.
  const accessTube = makeTubeBetween(
    new THREE.Vector3(-10.0, 0.3, 6.0),
    new THREE.Vector3(-14.8, 0.4, 11.0),
    1.15,
    1.28,
    16,
    hullSideMat
  );
  accessTube.castShadow = true;
  halconGroup.add(accessTube);

  const cockpitBody = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.65, 4.0, 20), hullSideMat);
  cockpitBody.rotation.x = Math.PI / 2;
  cockpitBody.position.set(-14.8, 0.4, 11.0);
  cockpitBody.castShadow = true;
  halconGroup.add(cockpitBody);

  const cockpitCone = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.6, 16), glassMat);
  cockpitCone.rotation.x = Math.PI / 2;
  cockpitCone.position.set(-14.8, 0.4, 14.3);
  halconGroup.add(cockpitCone);

  const cockpitRing = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.16, 8, 16), trimMat);
  cockpitRing.position.set(-14.8, 0.4, 13.0);
  halconGroup.add(cockpitRing);

  const canopyRibGeo = new THREE.BoxGeometry(0.08, 0.08, 2.7);
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const rib = new THREE.Mesh(canopyRibGeo, trimMat);
    rib.position.set(
      -14.8 + Math.cos(a) * 0.78,
      0.4 + Math.sin(a) * 0.78,
      14.25
    );
    rib.rotation.y = Math.cos(a) * -0.45;
    rib.rotation.x = Math.sin(a) * 0.45;
    halconGroup.add(rib);
  }

  // Antena parabólica articulada (pre-Endor, circular).
  const antenaGroup = new THREE.Group();
  antenaGroup.name = 'antenaHalcon';
  antenaGroup.position.set(4.5, 1.65, 5.2);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 1.6, 10), trimMat);
  mast.position.y = 0.8;
  antenaGroup.add(mast);

  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.36),
    hullSideMat
  );
  dish.rotation.x = Math.PI * 0.65;
  dish.position.set(0, 1.9, 0.5);
  antenaGroup.add(dish);

  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 6), trimMat);
  pin.rotation.x = Math.PI * 0.45;
  pin.position.set(0, 1.95, 1.15);
  antenaGroup.add(pin);

  halconGroup.add(antenaGroup);
  halconGroup.userData.antenna = antenaGroup;

  // Motor curvo trasero Girodyne segmentado por 9 costillas divisorias verticales.
  const engineArc = new THREE.Mesh(
    new THREE.CylinderGeometry(13.05, 13.05, 0.92, 48, 1, true, Math.PI - 0.9, 1.8),
    engineGlowMat
  );
  halconGroup.add(engineArc);

  const dividerGeo = new THREE.BoxGeometry(0.22, 1.08, 0.45);
  for (let i = 0; i < 9; i++) {
    const theta = Math.PI - 0.82 + (i / 8) * 1.64;
    const rib = new THREE.Mesh(dividerGeo, trenchMat);
    rib.position.set(Math.sin(theta) * 13.08, 0, Math.cos(theta) * 13.08);
    rib.rotation.y = theta;
    halconGroup.add(rib);
  }

  // Luz puntual fija para los propulsores traseros (con sutil parpadeo en update).
  const engineLight = new THREE.PointLight('#70c8ff', 120, 52, 2);
  engineLight.position.set(0, 0.0, -15.0);
  halconGroup.add(engineLight);
  halconGroup.userData.engineGlowMat = engineGlowMat;
  halconGroup.userData.engineBaseColor = engineBaseColor;
  halconGroup.userData.engineLight = engineLight;

  // Greebles instanciados (~120 cajitas) repartidos en anillos sobre el casco.
  const greebleGeo = new THREE.BoxGeometry(1, 1, 1);
  const greebleMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.58,
    metalness: 0.48,
  });
  const greebleCount = 120;
  const greebles = new THREE.InstancedMesh(greebleGeo, greebleMat, greebleCount);
  const dummy = new THREE.Object3D();
  const gColor = new THREE.Color();
  for (let i = 0; i < greebleCount; i++) {
    const side = i < 88 ? 1 : -1;
    const ring = 4.6 + ((i * 7) % 6) * 1.18;
    const angle = (i * 2.39996) % (Math.PI * 2);
    const w = 0.55 + ((i * 13) % 10) * 0.11;
    const d = 0.45 + ((i * 17) % 10) * 0.1;
    const h = 0.14 + ((i * 11) % 6) * 0.04;
    dummy.position.set(Math.sin(angle) * ring, side * (1.58 + h * 0.25), Math.cos(angle) * ring);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    greebles.setMatrixAt(i, dummy.matrix);

    const gray = 0.52 + ((i * 29) % 10) * 0.032;
    gColor.setRGB(gray, gray * 0.99, gray * 0.96);
    greebles.setColorAt(i, gColor);
  }
  greebles.instanceMatrix.needsUpdate = true;
  if (greebles.instanceColor) greebles.instanceColor.needsUpdate = true;
  halconGroup.add(greebles);

  halconGroup.userData.colliderRadius = 15.0;
  mergeStaticMeshes(halconGroup, [dorsalTurret, antenaGroup]);
  return halconGroup;
}

/**
 * Escuadrón de 3 Cazas TIE/ln (gris-azulado imperial #7d8a98),
 * retícula solar de 6 radios + 2 travesaños horizontales y cañones gemelos.
 */
export function createTieSquadron() {
  const escuadronTieGroup = new THREE.Group();
  escuadronTieGroup.name = 'escuadronTieGroup';

  const tiePanelTex = createTiePanelTexture();
  const hullMat = new THREE.MeshStandardMaterial({
    color: '#7d8a98',
    roughness: 0.42,
    metalness: 0.65,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#8c97a4',
    roughness: 0.4,
    metalness: 0.68,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#161e28',
    roughness: 0.16,
    metalness: 0.88,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    map: tiePanelTex,
    color: '#1c222b',
    roughness: 0.25,
    metalness: 0.8,
  });
  const ionGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.45, 0.85, 1.0).multiplyScalar(3.2),
  });

  const podGeo = new THREE.SphereGeometry(1.5, 24, 18);
  const visorGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.16, 8);
  visorGeo.rotateX(Math.PI / 2);
  const visorRimGeo = new THREE.TorusGeometry(0.95, 0.08, 6, 8);
  const visorSpokeGeo = new THREE.BoxGeometry(0.06, 1.85, 0.1);
  const hatchGeo = new THREE.CylinderGeometry(0.62, 0.68, 0.28, 12);
  const strutGeo = new THREE.CylinderGeometry(0.3, 0.72, 2.2, 12);
  strutGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.58, 0.58, 0.48, 6);
  hubGeo.rotateZ(Math.PI / 2);
  hubGeo.rotateX(Math.PI / 6);

  // Hexágono con vértices arriba (+Y) y abajo (-Y): rotateZ(PI/2) + rotateX(PI/6).
  const wingGeo = new THREE.CylinderGeometry(3.6, 3.6, 0.12, 6);
  wingGeo.rotateZ(Math.PI / 2);
  wingGeo.rotateX(Math.PI / 6);

  const wingFrameGeo = new THREE.TorusGeometry(3.6, 0.14, 6, 6);
  wingFrameGeo.rotateY(Math.PI / 2);
  wingFrameGeo.rotateX(Math.PI / 6);

  const spokeGeo = new THREE.BoxGeometry(0.22, 3.6, 0.14);
  const crossBarGeo = new THREE.BoxGeometry(0.2, 0.15, 6.22);
  const cannonGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.0, 6);
  cannonGeo.rotateX(Math.PI / 2);
  const ionGeo = new THREE.SphereGeometry(0.16, 8, 8);

  const ties = [];
  for (let i = 0; i < 3; i++) {
    const tie = new THREE.Group();
    tie.name = `tieFighter_${i + 1}`;
    tie.userData.pickRoot = true;
    tie.userData.label = `Caza TIE ${i + 1}`;

    const pod = new THREE.Mesh(podGeo, hullMat);
    pod.castShadow = true;
    tie.add(pod);

    const visor = new THREE.Mesh(visorGeo, darkMat);
    visor.position.set(0, 0.05, 1.42);
    tie.add(visor);

    const visorRim = new THREE.Mesh(visorRimGeo, frameMat);
    visorRim.position.set(0, 0.05, 1.5);
    tie.add(visorRim);

    for (let s = 0; s < 4; s++) {
      const sp = new THREE.Mesh(visorSpokeGeo, frameMat);
      sp.position.set(0, 0.05, 1.49);
      sp.rotation.z = (s * Math.PI) / 4;
      tie.add(sp);
    }

    const hatch = new THREE.Mesh(hatchGeo, frameMat);
    hatch.position.y = 1.45;
    tie.add(hatch);

    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(strutGeo, hullMat);
      strut.position.set(side * 2.1, 0, 0);
      strut.rotation.y = side === 1 ? 0 : Math.PI;
      strut.castShadow = true;
      tie.add(strut);

      const hub = new THREE.Mesh(hubGeo, frameMat);
      hub.position.set(side * 3.2, 0, 0);
      tie.add(hub);

      const wing = new THREE.Mesh(wingGeo, panelMat);
      wing.position.set(side * 3.2, 0, 0);
      wing.castShadow = true;
      wing.receiveShadow = true;
      tie.add(wing);

      const frame = new THREE.Mesh(wingFrameGeo, frameMat);
      frame.position.set(side * 3.2, 0, 0);
      frame.castShadow = true;
      tie.add(frame);

      // 6 largueros radiales desde el cubo hasta los vértices del hexágono.
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + Math.PI / 2;
        const spoke = new THREE.Mesh(spokeGeo, frameMat);
        spoke.position.set(side * 3.2, Math.sin(a) * 1.8, Math.cos(a) * 1.8);
        spoke.rotation.x = a - Math.PI / 2;
        tie.add(spoke);
      }

      // 2 travesaños horizontales característicos de las alas TIE.
      for (const cy of [-1.25, 1.25]) {
        const bar = new THREE.Mesh(crossBarGeo, frameMat);
        bar.position.set(side * 3.2, cy, 0);
        tie.add(bar);
      }
    }

    // Cañones gemelos frontales y sus dos puntos de salida paralelos.
    const cannonTips = [];
    for (const side of [-0.42, 0.42]) {
      const cannon = new THREE.Mesh(cannonGeo, darkMat);
      cannon.position.set(side, -0.95, 1.25);
      tie.add(cannon);

      const tip = new THREE.Object3D();
      tip.position.set(side, -0.95, 1.82);
      tie.add(tip);
      cannonTips.push(tip);

      // Doble escape iónico trasero (azul-cian sutil en las películas).
      const ion = new THREE.Mesh(ionGeo, ionGlowMat);
      ion.position.set(side * 0.78, 0, -1.48);
      tie.add(ion);
    }

    tie.userData.cannonTip = cannonTips[0];
    tie.userData.cannonTips = cannonTips;
    tie.userData.colliderRadius = 4.0;
    tie.userData.hp = 3;
    tie.userData.state = 'flying'; // 'flying' | 'crashing' | 'respawning'
    tie.userData.respawnTimer = 0;
    tie.userData.crashVel = new THREE.Vector3();
    tie.userData.crashSmokeTimer = 0;
    mergeStaticMeshes(tie);
    escuadronTieGroup.add(tie);
    ties.push(tie);
  }

  return { escuadronTieGroup, ties };
}

/** Construye un tambor circular concéntrico en gris claro (caderas y rodillas AT-AT). */
function makeConcentricDrum(outerR, thickness, armorMat, recessMat) {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR, outerR, thickness, 22),
    armorMat
  );
  outer.rotation.z = Math.PI / 2;
  outer.castShadow = true;
  outer.receiveShadow = true;
  g.add(outer);

  const innerRing = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR * 0.76, outerR * 0.76, thickness + 0.06, 20),
    recessMat
  );
  innerRing.rotation.z = Math.PI / 2;
  g.add(innerRing);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR * 0.56, outerR * 0.56, thickness + 0.14, 18),
    armorMat
  );
  cap.rotation.z = Math.PI / 2;
  g.add(cap);

  const slot = new THREE.Mesh(
    new THREE.BoxGeometry(thickness + 0.2, outerR * 0.18, outerR * 0.72),
    recessMat
  );
  g.add(slot);

  return g;
}

/**
 * Caminante Imperial AT-AT (22.5 m) reconstruido fielmente según AT-AT_2_Fathead.png:
 * - Blindaje gris imperial claro unificado (#c3c6c4) con bumpMap de paneles y remaches
 * - 3 secciones trapezoidales segmentadas (hombros, tropa central, popa motores)
 * - Escotillas laterales biseladas, fila vertical de peldaños, ranuras de escape y 3 tanques
 * - Cabeza bunker con visera frontal, discos circulares, blásters con aleta vertical y
 *   2 cañones pesados de barbilla con retroceso axial
 * - Patas en perfil "I", tambores concéntricos, horquilla en "U", barra hidráulica exterior
 *   y pies acampanados grises con 4 placas de dedos cardinales articuladas
 */
export function createATAT() {
  const atatGroup = new THREE.Group();
  atatGroup.name = 'atatGroup';
  atatGroup.userData.pickRoot = true;
  atatGroup.userData.label = 'Caminante Imperial AT-AT';

  const armorTex = createATATPanelTexture();
  const armorBump = createATATBumpTexture();
  const armorMat = new THREE.MeshStandardMaterial({
    map: armorTex,
    bumpMap: armorBump,
    bumpScale: 0.16,
    roughness: 0.55,
    metalness: 0.35,
  });
  const strutCoreMat = new THREE.MeshStandardMaterial({
    color: '#9fa4a8',
    roughness: 0.62,
    metalness: 0.38,
  });
  const recessMat = new THREE.MeshStandardMaterial({
    color: '#565b60',
    roughness: 0.68,
    metalness: 0.52,
  });
  const gunMat = new THREE.MeshStandardMaterial({
    color: '#3e4247',
    roughness: 0.44,
    metalness: 0.75,
  });
  const visorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.92, 0.16, 0.1).multiplyScalar(3.8),
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'atatBodyGroup';
  atatGroup.add(bodyGroup);

  // --- A. Cuerpo segmentado en 3 corazas trapezoidales ---
  // 1. Sección central de tropa (la más alta y ancha).
  const centerShell = new THREE.Mesh(
    makeTrapezoidGeo(4.7, 6.6, 7.2, 7.3, 6.2),
    armorMat
  );
  centerShell.position.set(0, 17.8, -0.3);
  centerShell.castShadow = true;
  centerShell.receiveShadow = true;
  bodyGroup.add(centerShell);

  // Cresta dorsal sobre la sección central.
  const dorsalRidge = new THREE.Mesh(
    makeTrapezoidGeo(2.7, 5.8, 3.6, 6.2, 0.55),
    armorMat
  );
  dorsalRidge.position.set(0, 21.15, -0.3);
  dorsalRidge.castShadow = true;
  bodyGroup.add(dorsalRidge);

  // Escotillas laterales biseladas, fila vertical de peldaños y ranuras de faldón.
  const hatchFrameGeo = new THREE.BoxGeometry(0.18, 1.55, 1.25);
  const hatchInnerGeo = new THREE.BoxGeometry(0.24, 1.28, 0.98);
  const smallHatchGeo = new THREE.BoxGeometry(0.18, 0.78, 0.72);
  const rungGeo = new THREE.BoxGeometry(0.2, 0.12, 0.56);
  const ventSlotGeo = new THREE.BoxGeometry(0.22, 0.52, 0.2);

  for (const side of [-1, 1]) {
    // Ángulo de inclinación lateral del casco central (~11.4°).
    const slopeZ = side * 0.198;

    // Escotilla central principal de embarque.
    const hFrame = new THREE.Mesh(hatchFrameGeo, recessMat);
    hFrame.position.set(side * 3.04, 18.0, 0.6);
    hFrame.rotation.z = slopeZ;
    bodyGroup.add(hFrame);

    const hInner = new THREE.Mesh(hatchInnerGeo, armorMat);
    hInner.position.set(side * 3.08, 18.0, 0.6);
    hInner.rotation.z = slopeZ;
    bodyGroup.add(hInner);

    // 2 escotillas menores flanqueando.
    for (const hz of [-1.2, 2.2]) {
      const sh = new THREE.Mesh(smallHatchGeo, recessMat);
      sh.position.set(side * 3.0, 17.7, hz);
      sh.rotation.z = slopeZ;
      bodyGroup.add(sh);
    }

    // Fila vertical de 8 peldaños/rejillas cerca del borde trasero lateral.
    for (let r = 0; r < 8; r++) {
      const ry = 15.6 + r * 0.52;
      const rx = side * (3.44 - (ry - 15.6) * 0.19);
      const rung = new THREE.Mesh(rungGeo, recessMat);
      rung.position.set(rx, ry, -2.75);
      rung.rotation.z = slopeZ;
      bodyGroup.add(rung);
    }

    // Faldón inferior inclinado con 3 ranuras oscuras de escape.
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.0, 6.9), armorMat);
    skirt.position.set(side * 3.38, 15.1, -0.3);
    skirt.rotation.z = side * -0.22;
    bodyGroup.add(skirt);

    for (let v = 0; v < 3; v++) {
      const slot = new THREE.Mesh(ventSlotGeo, recessMat);
      slot.position.set(side * 3.5, 15.0, -1.6 + v * 1.1);
      bodyGroup.add(slot);
    }
  }

  // 2. Coraza frontal de hombros.
  const frontShell = new THREE.Mesh(
    makeTrapezoidGeo(4.1, 3.3, 6.6, 3.9, 5.3),
    armorMat
  );
  frontShell.position.set(0, 17.35, 5.0);
  frontShell.castShadow = true;
  frontShell.receiveShadow = true;
  bodyGroup.add(frontShell);

  // Mamparo frontal oscuro hundido donde se acopla el cuello.
  const frontBulkhead = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 3.3, 0.7),
    recessMat
  );
  frontBulkhead.position.set(0, 16.0, 6.55);
  bodyGroup.add(frontBulkhead);

  // 3. Coraza trasera de motores.
  const rearShell = new THREE.Mesh(
    makeTrapezoidGeo(3.9, 3.7, 6.5, 4.4, 5.1),
    armorMat
  );
  rearShell.position.set(0, 17.25, -5.7);
  rearShell.castShadow = true;
  rearShell.receiveShadow = true;
  bodyGroup.add(rearShell);

  // 3 tanques cilíndricos de combustible bajo el voladizo trasero.
  const tankGeo = new THREE.CylinderGeometry(0.56, 0.56, 2.8, 14);
  tankGeo.rotateX(Math.PI / 2);
  for (const tx of [-1.45, 0, 1.45]) {
    const tank = new THREE.Mesh(tankGeo, recessMat);
    tank.position.set(tx, 14.55, -6.4);
    tank.castShadow = true;
    bodyGroup.add(tank);
  }

  // Chasis ventral oscuro (KDY FW62) con tambor central y aletas sensoras.
  const bellyBox = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.0, 11.4), recessMat);
  bellyBox.position.set(0, 13.9, -0.3);
  bellyBox.castShadow = true;
  bodyGroup.add(bellyBox);

  const bellyDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 5.6, 16),
    recessMat
  );
  bellyDrum.rotation.z = Math.PI / 2;
  bellyDrum.position.set(0, 13.5, 2.1);
  bodyGroup.add(bellyDrum);

  // --- B. Cuello corrugado y Cabeza Bunker ---
  const cuelloHeadGroup = new THREE.Group();
  cuelloHeadGroup.name = 'cuelloHeadGroup';
  cuelloHeadGroup.position.set(0, 15.7, 6.6);
  bodyGroup.add(cuelloHeadGroup);

  // Collar blindado gris claro pegado al mamparo.
  const neckCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.58, 1.72, 0.75, 16),
    armorMat
  );
  neckCollar.rotation.x = Math.PI / 2;
  neckCollar.position.set(0, 0, 0.35);
  cuelloHeadGroup.add(neckCollar);

  // Núcleo flexible corrugado con 5 anillos oscuros.
  const neckCore = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.28, 2.8, 14),
    recessMat
  );
  neckCore.rotation.x = Math.PI / 2;
  neckCore.position.set(0, 0, 1.5);
  neckCore.castShadow = true;
  cuelloHeadGroup.add(neckCore);

  const ribGeo = new THREE.TorusGeometry(1.36, 0.14, 8, 16);
  for (let r = 0; r < 5; r++) {
    const rib = new THREE.Mesh(ribGeo, gunMat);
    rib.position.set(0, 0, 0.6 + r * 0.48);
    cuelloHeadGroup.add(rib);
  }

  // Cuerpo multifacético de la cabeza bunker en gris claro unificado.
  const headMain = new THREE.Mesh(
    makeTrapezoidGeo(3.2, 4.2, 4.2, 4.8, 2.55),
    armorMat
  );
  headMain.position.set(0, 0.05, 4.5);
  headMain.castShadow = true;
  headMain.receiveShadow = true;
  cuelloHeadGroup.add(headMain);

  const headRoof = new THREE.Mesh(
    makeTrapezoidGeo(2.4, 3.3, 3.2, 4.1, 0.52),
    armorMat
  );
  headRoof.position.set(0, 1.56, 4.38);
  headRoof.castShadow = true;
  cuelloHeadGroup.add(headRoof);

  // Mandíbula inferior inclinada.
  const headChin = new THREE.Mesh(
    makeTrapezoidGeo(3.6, 3.8, 2.4, 2.9, 0.72),
    armorMat
  );
  headChin.position.set(0, -1.5, 4.55);
  cuelloHeadGroup.add(headChin);

  // Visera frontal sobresaliente enmarando la ranura roja emisiva hundida.
  const visorHood = new THREE.Mesh(
    makeTrapezoidGeo(2.45, 0.85, 2.8, 0.95, 0.34),
    armorMat
  );
  visorHood.position.set(0, 0.56, 6.72);
  visorHood.rotation.x = 0.12;
  cuelloHeadGroup.add(visorHood);

  const visorRecess = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.44, 0.25), recessMat);
  visorRecess.position.set(0, 0.22, 6.7);
  cuelloHeadGroup.add(visorRecess);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.24, 0.18), visorMat);
  visor.position.set(0, 0.22, 6.79);
  cuelloHeadGroup.add(visor);

  // Discos laterales circulares de mejilla y torretas bláster con aleta vertical.
  const cheekDiscGeo = new THREE.CylinderGeometry(1.12, 1.22, 0.36, 20);
  cheekDiscGeo.rotateZ(Math.PI / 2);
  const cheekRingGeo = new THREE.TorusGeometry(0.84, 0.08, 6, 18);
  cheekRingGeo.rotateY(Math.PI / 2);
  const cheekFinGeo = new THREE.BoxGeometry(0.14, 0.95, 0.62);
  const sideBarrelGeo = new THREE.CylinderGeometry(0.1, 0.13, 2.1, 8);
  sideBarrelGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const disc = new THREE.Mesh(cheekDiscGeo, armorMat);
    disc.position.set(side * 1.98, 0.05, 4.35);
    disc.castShadow = true;
    cuelloHeadGroup.add(disc);

    const ring = new THREE.Mesh(cheekRingGeo, recessMat);
    ring.position.set(side * 2.17, 0.05, 4.35);
    cuelloHeadGroup.add(ring);

    const mount = new THREE.Group();
    mount.position.set(side * 2.28, -0.05, 5.2);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.8), gunMat);
    mount.add(pod);

    const fin = new THREE.Mesh(cheekFinGeo, gunMat);
    fin.position.set(side * 0.28, 0.22, 0.05);
    mount.add(fin);

    const b1 = new THREE.Mesh(sideBarrelGeo, gunMat);
    b1.position.set(0, -0.1, 1.05);
    mount.add(b1);

    const b2 = new THREE.Mesh(sideBarrelGeo, gunMat);
    b2.scale.set(0.75, 0.75, 0.78);
    b2.position.set(0, 0.12, 0.85);
    mount.add(b2);

    cuelloHeadGroup.add(mount);
  }

  // 2 cañones pesados de barbilla con subgrupos independientes para retroceso axial.
  const mainJacketGeo = new THREE.CylinderGeometry(0.24, 0.28, 1.35, 10);
  mainJacketGeo.rotateX(Math.PI / 2);
  const mainBarrelGeo = new THREE.CylinderGeometry(0.14, 0.18, 2.4, 8);
  mainBarrelGeo.rotateX(Math.PI / 2);
  const muzzleGeo = new THREE.CylinderGeometry(0.2, 0.16, 0.36, 8);
  muzzleGeo.rotateX(Math.PI / 2);

  const chinCannons = [];
  const cannonTips = [];
  for (const side of [-1, 1]) {
    const cg = new THREE.Group();
    cg.position.set(side * 0.96, -1.25, 6.0);

    const jacket = new THREE.Mesh(mainJacketGeo, gunMat);
    jacket.position.z = 0.6;
    jacket.castShadow = true;
    cg.add(jacket);

    const barrel = new THREE.Mesh(mainBarrelGeo, gunMat);
    barrel.position.z = 2.0;
    barrel.castShadow = true;
    cg.add(barrel);

    const muzzle = new THREE.Mesh(muzzleGeo, recessMat);
    muzzle.position.z = 3.2;
    cg.add(muzzle);

    const tip = new THREE.Object3D();
    tip.position.set(0, 0, 3.45);
    cg.add(tip);

    cuelloHeadGroup.add(cg);
    chinCannons.push(cg);
    cannonTips.push(tip);
  }

  // --- C. 4 Patas esculpidas en perfil "I", horquilla en "U" y pies acampanados ---
  const thighCoreGeo = new THREE.BoxGeometry(1.12, ATAT_L1, 1.32);
  const thighFlangeGeo = new THREE.BoxGeometry(1.52, ATAT_L1, 0.42);
  const shinCoreGeo = new THREE.BoxGeometry(0.98, ATAT_L2, 1.18);
  const shinFlangeGeo = new THREE.BoxGeometry(1.36, ATAT_L2, 0.36);
  const pistonGeo = new THREE.CylinderGeometry(0.11, 0.11, 3.6, 8);
  const toeGeo = makeTrapezoidGeo(0.75, 0.72, 1.08, 1.28, 0.32);

  const legConfigs = [
    { name: 'BL', x: -3.25, z: -4.4, side: -1, phase: 0.0 },
    { name: 'FL', x: -3.25, z: 4.4, side: -1, phase: 0.25 },
    { name: 'BR', x: 3.25, z: -4.4, side: 1, phase: 0.5 },
    { name: 'FR', x: 3.25, z: 4.4, side: 1, phase: 0.75 },
  ];

  const legs = [];
  for (const cfg of legConfigs) {
    const hip = new THREE.Group();
    hip.name = `pata_${cfg.name}_hip`;
    hip.position.set(cfg.x, ATAT_HIP_Y, cfg.z);

    // Tambor circular concéntrico de cadera en gris claro.
    hip.add(makeConcentricDrum(1.65, 1.2, armorMat, recessMat));

    // Muslo acanalado en perfil "I" (alma central + pestañas frontal/trasera).
    const tCore = new THREE.Mesh(thighCoreGeo, strutCoreMat);
    tCore.position.y = -ATAT_L1 * 0.5;
    tCore.castShadow = true;
    tCore.receiveShadow = true;
    hip.add(tCore);

    for (const fz of [-0.72, 0.72]) {
      const fl = new THREE.Mesh(thighFlangeGeo, armorMat);
      fl.position.set(0, -ATAT_L1 * 0.5, fz);
      fl.castShadow = true;
      fl.receiveShadow = true;
      hip.add(fl);
    }

    // Articulación de rodilla con tambor circular concéntrico y protector frontal.
    const knee = new THREE.Group();
    knee.name = `pata_${cfg.name}_knee`;
    knee.position.y = -ATAT_L1;
    hip.add(knee);

    knee.add(makeConcentricDrum(1.32, 1.48, armorMat, recessMat));

    const kneeCap = new THREE.Mesh(makeTrapezoidGeo(1.3, 0.55, 1.42, 0.65, 1.45), armorMat);
    kneeCap.position.set(0, 0.1, 0.92);
    kneeCap.castShadow = true;
    knee.add(kneeCap);

    // Espinilla acanalada en perfil "I" + pequeño pistón paralelo.
    const sCore = new THREE.Mesh(shinCoreGeo, strutCoreMat);
    sCore.position.y = -ATAT_L2 * 0.5;
    sCore.castShadow = true;
    sCore.receiveShadow = true;
    knee.add(sCore);

    for (const fz of [-0.62, 0.62]) {
      const fl = new THREE.Mesh(shinFlangeGeo, armorMat);
      fl.position.set(0, -ATAT_L2 * 0.5, fz);
      fl.castShadow = true;
      fl.receiveShadow = true;
      knee.add(fl);
    }

    const shinPiston = new THREE.Mesh(pistonGeo, gunMat);
    shinPiston.position.set(cfg.side * 0.62, -ATAT_L2 * 0.52, -0.58);
    knee.add(shinPiston);

    // Tobillo con horquilla en "U", barra hidráulica exterior y pie acampanado.
    const ankle = new THREE.Group();
    ankle.name = `pata_${cfg.name}_ankle`;
    ankle.position.y = -ATAT_L2;
    knee.add(ankle);

    // Cabezal del tobillo y muñones laterales.
    const ankleHead = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.7, 1.4), armorMat);
    ankleHead.position.y = -0.15;
    ankleHead.castShadow = true;
    ankle.add(ankleHead);

    const trunnionGeo = new THREE.CylinderGeometry(0.4, 0.4, 1.88, 12);
    trunnionGeo.rotateZ(Math.PI / 2);
    const trunnion = new THREE.Mesh(trunnionGeo, recessMat);
    trunnion.position.y = -0.18;
    ankle.add(trunnion);

    // Dos brazos de la horquilla en "U" bajando hasta el cuello del pie.
    for (const sideX of [-0.88, 0.88]) {
      const arm = makeTubeBetween(
        new THREE.Vector3(sideX, -0.18, 0),
        new THREE.Vector3(sideX * 0.84, -1.18, 0),
        0.18,
        0.22,
        8,
        armorMat
      );
      arm.castShadow = true;
      ankle.add(arm);
    }

    // Barra estabilizadora hidráulica exterior diagonal (rasgo clave de la foto).
    const extRod = makeTubeBetween(
      new THREE.Vector3(cfg.side * 0.92, 0.05, 0.42),
      new THREE.Vector3(cfg.side * 1.42, -1.62, 0.58),
      0.085,
      0.095,
      8,
      gunMat
    );
    ankle.add(extRod);

    // Cuello cilíndrico del pie.
    const footNeck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.04, 0.55, 18),
      armorMat
    );
    footNeck.position.y = -1.04;
    footNeck.castShadow = true;
    ankle.add(footNeck);

    // Campana ensanchada del pie (base EXACTA en y = -2.0).
    const footBell = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.98, 0.78, 20),
      armorMat
    );
    footBell.position.y = -1.61;
    footBell.castShadow = true;
    footBell.receiveShadow = true;
    ankle.add(footBell);

    const bellRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.08, 6, 20),
      recessMat
    );
    bellRing.rotation.x = Math.PI / 2;
    bellRing.position.y = -1.25;
    ankle.add(bellRing);

    // 4 placas de dedos trapezoidales planas en direcciones cardinales (0, 90, 180, 270).
    const toes = [];
    for (let t = 0; t < 4; t++) {
      const a = (t * Math.PI) / 2;
      const toePivot = new THREE.Group();
      toePivot.position.set(Math.sin(a) * 1.56, -1.84, Math.cos(a) * 1.56);
      toePivot.rotation.y = a;

      const toeMesh = new THREE.Mesh(toeGeo, armorMat);
      toeMesh.position.set(0, 0, 0.45);
      toeMesh.castShadow = true;
      toeMesh.receiveShadow = true;
      toePivot.add(toeMesh);

      ankle.add(toePivot);
      toes.push(toePivot);
    }

    atatGroup.add(hip);
    legs.push({ hip, knee, ankle, toes, x: cfg.x, z: cfg.z, side: cfg.side, phase: cfg.phase, wasSwing: false });
  }

  // Cada pieza articulada queda como una malla por material.
  mergeStaticMeshes(atatGroup, [
    bodyGroup,
    cuelloHeadGroup,
    ...chinCannons,
    ...legs.flatMap((leg) => [leg.hip, leg.knee, leg.ankle, ...leg.toes]),
  ]);

  atatGroup.userData.bodyGroup = bodyGroup;
  atatGroup.userData.headGroup = cuelloHeadGroup;
  atatGroup.userData.legs = legs;
  atatGroup.userData.chinCannons = chinCannons;
  atatGroup.userData.cannonBaseZ = 6.0;
  atatGroup.userData.cannonRecoil = [0, 0];
  atatGroup.userData.cannonTips = cannonTips;
  atatGroup.userData.walkPhase = 0;
  atatGroup.userData.gaitBlend = 1;
  atatGroup.userData.stopped = false;
  atatGroup.userData.stopElapsed = 0;
  atatGroup.userData.heaveOffset = 0;
  atatGroup.userData.heaveVel = 0;
  atatGroup.userData.headTargetYaw = 0;

  resetATAT(atatGroup);
  return atatGroup;
}

/** Dispara el retroceso axial del cañón `barrelIdx` (0 o 1) al abrir fuego. */
export function triggerATATCannonRecoil(atat, barrelIdx) {
  if (!atat.userData.cannonRecoil) return;
  atat.userData.cannonRecoil[barrelIdx % 2] = 0.65;
}

/** Reinicia al AT-AT a su punto inicial orientado hacia Mos Eisley. */
export function resetATAT(atat) {
  const y = getHeight(ATAT_START.x, ATAT_START.z);
  atat.position.set(ATAT_START.x, y, ATAT_START.z);
  atat.lookAt(CITY_CENTER.x, y, CITY_CENTER.z);
  atat.userData.walkPhase = 0;
  atat.userData.gaitBlend = 1;
  atat.userData.stopped = false;
  atat.userData.stopElapsed = 0;
  atat.userData.heaveOffset = 0;
  atat.userData.heaveVel = 0;
  atat.userData.cannonRecoil[0] = 0;
  atat.userData.cannonRecoil[1] = 0;
  for (const leg of atat.userData.legs) {
    leg.hip.rotation.x = 0;
    leg.knee.rotation.x = 0;
    leg.ankle.rotation.x = 0;
    leg.wasSwing = false;
    for (const toe of leg.toes) toe.rotation.x = 0;
  }
}

/**
 * Actualiza el vuelo orbital del Halcón Milenario con cabeceo dinámico,
 * alabeo evasivo multicapa, parpadeo sutil de motores y torreta dorsal activa.
 */
export function updateFalcon(falcon, elapsed, ties = null, pilot = null, dt = 0) {
  if (pilot && pilot.active) {
    pilot.fly(dt);
  } else {
    placeFalconInOrbit(falcon, elapsed);
    if (pilot) pilot.blendToOrbit(dt);
  }
  animateFalconParts(falcon, elapsed, ties, pilot && pilot.active ? pilot.boost : 0);
}

function placeFalconInOrbit(falcon, elapsed) {
  const theta = ORBIT_INITIAL_PHASE + elapsed * ORBIT_ANGULAR_SPEED;
  const nextTheta = theta + 0.06;
  const prevTheta = theta - 0.03;

  _pos.set(
    ORBIT_CENTER.x + ORBIT_RADIUS * Math.cos(theta),
    ORBIT_BASE_HEIGHT + Math.sin(elapsed * 0.65) * 3.5 + Math.sin(elapsed * 1.4) * 0.8,
    ORBIT_CENTER.z + ORBIT_RADIUS * Math.sin(theta)
  );
  _next.set(
    ORBIT_CENTER.x + ORBIT_RADIUS * Math.cos(nextTheta),
    ORBIT_BASE_HEIGHT + Math.sin((elapsed + 0.2) * 0.65) * 3.5 + Math.sin((elapsed + 0.2) * 1.4) * 0.8,
    ORBIT_CENTER.z + ORBIT_RADIUS * Math.sin(nextTheta)
  );
  _prevPos.set(
    ORBIT_CENTER.x + ORBIT_RADIUS * Math.cos(prevTheta),
    ORBIT_BASE_HEIGHT + Math.sin((elapsed - 0.1) * 0.65) * 3.5,
    ORBIT_CENTER.z + ORBIT_RADIUS * Math.sin(prevTheta)
  );

  falcon.position.copy(_pos);
  falcon.lookAt(_next);

  // Alabeo interior con maniobra evasiva multicapa.
  falcon.rotateZ(0.42 + Math.sin(elapsed * 1.15) * 0.09 + Math.sin(elapsed * 2.4) * 0.04);
}

/** Antena, propulsores y torreta: comunes a la órbita automática y al modo piloto. */
function animateFalconParts(falcon, elapsed, ties, boost) {
  falcon.userData.antenna.rotation.y = Math.sin(elapsed * 1.4) * 0.75;

  // Sutil parpadeo de potencia en los propulsores Girodyne.
  const flicker = (0.94 + Math.sin(elapsed * 19.0) * 0.04 + Math.sin(elapsed * 31.0) * 0.03) * (1 + boost * 1.4);
  falcon.userData.engineGlowMat.color.copy(falcon.userData.engineBaseColor).multiplyScalar(flicker);
  falcon.userData.engineLight.intensity = 120 * flicker;

  // Apuntar la torreta dorsal cuádruple hacia el Caza TIE más cercano.
  if (ties && ties.length > 0 && falcon.userData.dorsalTurret) {
    let nearest = ties[0];
    let bestDSq = falcon.position.distanceToSquared(ties[0].position);
    for (let i = 1; i < ties.length; i++) {
      const dSq = falcon.position.distanceToSquared(ties[i].position);
      if (dSq < bestDSq) {
        bestDSq = dSq;
        nearest = ties[i];
      }
    }
    _localTarget.copy(nearest.position);
    falcon.worldToLocal(_localTarget);
    falcon.userData.dorsalTurret.rotation.y = Math.atan2(_localTarget.x, _localTarget.z);
  }
}

/** Pone a un Caza TIE en barrena/espiral humeante hacia el desierto. */
export function triggerTieCrash(tie) {
  if (!tie || tie.userData.state !== 'flying') return;
  tie.userData.state = 'crashing';
  tie.userData.hp = 0;
  tie.userData.crashSmokeTimer = 0;
  tie.userData.crashVel.set(
    (Math.random() - 0.5) * 18,
    -6.0,
    (Math.random() - 0.5) * 18
  );
}

/** Derriba el primer Caza TIE que siga volando (usado por botón de la GUI). */
export function crashAnyFlyingTie(ties) {
  for (let i = 0; i < ties.length; i++) {
    if (ties[i].userData.state === 'flying') {
      triggerTieCrash(ties[i]);
      return true;
    }
  }
  return false;
}

/** Actualiza los 3 Cazas TIE: persecución en órbita, caída en espiral y reaparición. */
export function updateTies(ties, elapsed, dt = 0.016, destruction = null, smokeColumns = null) {
  const baseTheta = ORBIT_INITIAL_PHASE + elapsed * ORBIT_ANGULAR_SPEED;

  for (let i = 0; i < ties.length; i++) {
    const tie = ties[i];
    const st = tie.userData.state;

    if (st === 'crashing') {
      tie.userData.crashVel.y -= 18.0 * dt;
      tie.position.addScaledVector(tie.userData.crashVel, dt);
      tie.rotation.z += 5.5 * dt;
      tie.rotation.x += 2.2 * dt;

      if (smokeColumns) {
        tie.userData.crashSmokeTimer -= dt;
        if (tie.userData.crashSmokeTimer <= 0) {
          tie.userData.crashSmokeTimer = 0.04;
          smokeColumns.spawnFrom(tie.position, 'fire');
        }
      }

      const gy = getHeight(tie.position.x, tie.position.z);
      if (tie.position.y <= gy + 1.0) {
        tie.position.y = gy + 1.0;
        if (destruction) {
          destruction.triggerExplosion(tie.position, {
            big: true,
            colorHex: '#3c424a',
            debrisCount: 45,
            maxRing: 24,
            maxFire: 9.5,
          });
        }
        tie.visible = false;
        tie.userData.state = 'respawning';
        tie.userData.respawnTimer = 4.0;
      }
      continue;
    }

    if (st === 'respawning') {
      tie.userData.respawnTimer -= dt;
      if (tie.userData.respawnTimer <= 0) {
        tie.userData.state = 'flying';
        tie.userData.hp = 3;
        tie.visible = true;
      }
      continue;
    }

    const lag = 0.42 + i * 0.14;
    const radialOffset =
      (i === 1 ? 8.5 : i === 2 ? -8.0 : 0.0) +
      Math.sin(elapsed * 1.2 + i * 2.1) * 3.4;
    const r = ORBIT_RADIUS + radialOffset;
    const theta = baseTheta - lag + Math.sin(elapsed * 0.9 + i * 1.5) * 0.025;
    const nextTheta = theta + 0.06;

    const yWave = Math.sin(elapsed * 1.6 + i * 1.9) * 4.2 + (i - 1) * 2.6;
    const yNext = Math.sin((elapsed + 0.2) * 1.6 + i * 1.9) * 4.2 + (i - 1) * 2.6;

    _pos.set(
      ORBIT_CENTER.x + r * Math.cos(theta),
      ORBIT_BASE_HEIGHT + 2.0 + yWave,
      ORBIT_CENTER.z + r * Math.sin(theta)
    );
    _next.set(
      ORBIT_CENTER.x + r * Math.cos(nextTheta),
      ORBIT_BASE_HEIGHT + 2.0 + yNext,
      ORBIT_CENTER.z + r * Math.sin(nextTheta)
    );

    tie.position.copy(_pos);
    tie.lookAt(_next);
    tie.rotateZ(0.38 + Math.sin(elapsed * 2.3 + i * 1.7) * 0.3);
  }
}

/**
 * Actualiza el AT-AT con marcha biomecánica e IK analítica de 2 eslabones,
 * balanceo lateral de peso, hundimiento vertical al pisar, articulación de dedos,
 * retroceso axial de cañones y micro-temblor de cámara en pisadas cercanas.
 */
export function updateATAT(atat, dt, elapsed, storm = null, autoReset = true, cameraManager = null) {
  _toCity.set(CITY_CENTER.x - atat.position.x, 0, CITY_CENTER.z - atat.position.z);
  const dist = _toCity.length();

  if (dist > ATAT_STOP_DIST) {
    _toCity.divideScalar(dist);
    const step = Math.min(ATAT_SPEED * dt, dist - ATAT_STOP_DIST);
    atat.position.x += _toCity.x * step;
    atat.position.z += _toCity.z * step;
    atat.userData.walkPhase = (atat.userData.walkPhase + (ATAT_DUTY * ATAT_SPEED / ATAT_STRIDE) * dt) % 1;
    atat.userData.stopped = false;
    atat.userData.stopElapsed = 0;
    atat.userData.gaitBlend = THREE.MathUtils.lerp(atat.userData.gaitBlend, 1.0, Math.min(1, dt * 3));
  } else {
    atat.userData.stopped = true;
    atat.userData.stopElapsed += dt;
    atat.userData.gaitBlend = THREE.MathUtils.lerp(atat.userData.gaitBlend, 0.0, Math.min(1, dt * 3));
    if (autoReset && atat.userData.stopElapsed >= 30) {
      resetATAT(atat);
      return;
    }
  }

  atat.lookAt(CITY_CENTER.x, atat.position.y, CITY_CENTER.z);

  const legs = atat.userData.legs;
  const gFootHeights = [0, 0, 0, 0];
  let gSum = 0;
  for (let i = 0; i < legs.length; i++) {
    _footWorld.set(legs[i].x, 0, legs[i].z);
    atat.localToWorld(_footWorld);
    const gy = getHeight(_footWorld.x, _footWorld.z);
    gFootHeights[i] = gy;
    gSum += gy;
  }
  const gBody = gSum / legs.length;
  atat.position.y = gBody;
  atat.lookAt(CITY_CENTER.x, gBody, CITY_CENTER.z);

  const walkPhase = atat.userData.walkPhase;
  const blend = atat.userData.gaitBlend;
  const maxReach = ATAT_L1 + ATAT_L2 - 0.01;

  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const s = (walkPhase + leg.phase) % 1;
    const isSwing = s >= ATAT_DUTY;

    let zf;
    let lift;
    if (!isSwing) {
      zf = ATAT_STRIDE * 0.5 - ATAT_STRIDE * (s / ATAT_DUTY);
      lift = 0;
    } else {
      const u = (s - ATAT_DUTY) / (1 - ATAT_DUTY);
      zf = -ATAT_STRIDE * 0.5 + ATAT_STRIDE * (u * u * (3 - 2 * u));
      lift = ATAT_LIFT * Math.sin(Math.PI * u);
    }

    // Al apoyar un pie: nube de polvo, hundimiento de masa y micro-temblor si la cámara está cerca.
    if (leg.wasSwing && !isSwing && blend > 0.3) {
      atat.userData.heaveVel -= 1.45;
      _dustPos.set(leg.x, 0, leg.z + zf * blend);
      atat.localToWorld(_dustPos);
      _dustPos.y = gFootHeights[i] + 0.6;

      if (storm && typeof storm.emitDust === 'function') {
        storm.emitDust(_dustPos);
        storm.emitDust(_dustPos);
      }
      if (cameraManager && typeof cameraManager.addShake === 'function') {
        const camDist = cameraManager.camera.position.distanceTo(_dustPos);
        if (camDist < 65) {
          cameraManager.addShake((1.0 - camDist / 65) * 0.36);
        }
      }
    }
    leg.wasSwing = isSwing;

    const zt = zf * blend;
    const yt = -(ATAT_HIP_Y - ATAT_FOOT_H) + lift * blend + (gFootHeights[i] - gBody);

    // IK analítica de 2 eslabones en YZ de la cadera.
    const d = Math.max(0.5, Math.min(Math.hypot(zt, yt), maxReach));
    const thetaT = Math.atan2(zt, -yt);
    const cosBeta = THREE.MathUtils.clamp(
      (ATAT_L1 * ATAT_L1 + d * d - ATAT_L2 * ATAT_L2) / (2 * ATAT_L1 * d),
      -1,
      1
    );
    const cosGamma = THREE.MathUtils.clamp(
      (ATAT_L1 * ATAT_L1 + ATAT_L2 * ATAT_L2 - d * d) / (2 * ATAT_L1 * ATAT_L2),
      -1,
      1
    );
    const beta = Math.acos(cosBeta);
    const gamma = Math.acos(cosGamma);

    leg.hip.rotation.x = -(thetaT + beta);
    leg.knee.rotation.x = Math.PI - gamma;
    leg.ankle.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x);

    // Articulación pesada de los 4 dedos: caen levemente al levantar la pata y se aplanan al pisar.
    const toeAngle = isSwing ? 0.16 * (lift / ATAT_LIFT) * blend : 0.0;
    for (let t = 0; t < leg.toes.length; t++) {
      leg.toes[t].rotation.x = toeAngle;
    }
  }

  // Amortiguación resorte-masa para el hundimiento vertical (heave) en cada pisada.
  const springK = 22.0;
  const damping = 7.0;
  const acc = -springK * atat.userData.heaveOffset - damping * atat.userData.heaveVel;
  atat.userData.heaveVel += acc * dt;
  atat.userData.heaveOffset += atat.userData.heaveVel * dt;

  // Balanceo lateral de peso (±0.032 rad) y cabeceo suave.
  const bodyGroup = atat.userData.bodyGroup;
  bodyGroup.position.y = Math.sin(walkPhase * Math.PI * 4) * 0.16 * blend + atat.userData.heaveOffset;
  bodyGroup.rotation.z = Math.sin(walkPhase * Math.PI * 2) * 0.032 * blend;
  bodyGroup.rotation.x = Math.cos(walkPhase * Math.PI * 4) * 0.015 * blend;

  // Seguimiento suave de la cabeza hacia el objetivo/arco de tiro.
  const head = atat.userData.headGroup;
  const desiredYaw = Math.sin(elapsed * 0.45) * 0.16 + atat.userData.headTargetYaw * 0.3;
  head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, desiredYaw, Math.min(1, dt * 2.5));
  head.rotation.x = Math.sin(elapsed * 0.7) * 0.025;

  // Retroceso axial elástico de los 2 cañones pesados de barbilla.
  const baseZ = atat.userData.cannonBaseZ;
  for (let c = 0; c < 2; c++) {
    atat.userData.cannonRecoil[c] = THREE.MathUtils.lerp(
      atat.userData.cannonRecoil[c],
      0,
      Math.min(1, dt * 11.0)
    );
    atat.userData.chinCannons[c].position.z = baseZ - atat.userData.cannonRecoil[c];
  }
}

/** Actualiza los colliders dinámicos de los vehículos (sin asignaciones por frame). */
export function updateVehicleColliders(falcon, ties, atat, colliders) {
  let idx = 0;

  colliders[idx++].center.copy(falcon.position);

  for (let i = 0; i < ties.length; i++) {
    colliders[idx++].center.copy(ties[i].position);
  }

  const p = atat.position;
  colliders[idx++].center.set(p.x, p.y + 16.0, p.z);
  colliders[idx++].center.set(p.x, p.y + 7.0, p.z);
  atat.userData.headGroup.getWorldPosition(colliders[idx++].center);
}
