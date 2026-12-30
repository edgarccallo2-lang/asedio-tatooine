/**
 * Punto de entrada de "Asedio en Tatooine" (Three.js r188).
 * Organizado siguiendo la arquitectura modular del Mini Motor Gráfico (Paso 16):
 * main.js ya no manipula WebGLRenderer, EffectComposer ni detección de GPU;
 * describe la escena, jerarquías, cámaras, simulación y bucle de renderizado.
 */
import * as THREE from 'three';

import { Renderer, QUALITY } from './core/Renderer.js';
import { Scene } from './core/Scene.js';
import { Group } from './core/Object3D.js';

import { PerspectiveCamera } from './cameras/PerspectiveCamera.js';
import { CameraManager } from './cameras/CameraManager.js';

import { createCity, createSuns, createTerrain } from './objects/Environment.js';
import { createSettlements } from './objects/Settlements.js';
import { createLandmarks } from './objects/Landmarks.js';
import {
  crashAnyFlyingTie,
  createATAT,
  createFalcon,
  createTieSquadron,
  resetATAT,
  triggerTieCrash,
  updateATAT,
  updateFalcon,
  updateTies,
  updateVehicleColliders,
} from './objects/Vehicles.js';

import { Atmosphere } from './systems/Atmosphere.js';
import { CombatDirector, ImpactPool, LaserPool } from './systems/Weapons.js';
import { SmokeColumns } from './systems/Effects.js';
import { DestructionManager } from './systems/Destruction.js';
import { DEFAULT_STORM_INTENSITY, SandStorm } from './systems/Particles.js';
import { followSunShadow } from './systems/SunShadow.js';
import { FalconPilot } from './systems/Pilot.js';

import { REFERENCE_HOUR } from './math/DayCycle.js';
import { createUI } from './utils/UI.js';

// ------------------------------------------------------------------
// 1. RENDERER
// ------------------------------------------------------------------
const container = document.getElementById('app');
const renderer = new Renderer(container, { exposure: 0.9 });

// ------------------------------------------------------------------
// 2. ESCENA Y CÁMARA
// ------------------------------------------------------------------
const scene = new Scene({
  fogColor: '#ecd2ab',
  fogDensity: 0.0022,
  environmentIntensity: 0.8,
});

const camera = new PerspectiveCamera(
  55,
  window.innerWidth / window.innerHeight,
  0.5,
  1150
);
scene.add(camera); // necesario para dibujar el marco de cabina (hijo de la cámara)

renderer.initPostProcessing(scene, camera);

// ------------------------------------------------------------------
// 3. ILUMINACIÓN (SOLES GEMELOS)
// ------------------------------------------------------------------
const lucesGroup = new Group();
lucesGroup.name = 'lucesGroup';

const hemiLight = new THREE.HemisphereLight('#ffdfba', '#b57c4a', 0.7);
lucesGroup.add(hemiLight);

// Sol principal (Tatoo I): su volumen de sombra sigue a la cámara (ver SunShadow.js).
const sun1Light = new THREE.DirectionalLight('#fff1d6', 3.2);
sun1Light.castShadow = true;
sun1Light.shadow.mapSize.set(2048, 2048);
sun1Light.shadow.camera.left = -220;
sun1Light.shadow.camera.right = 220;
sun1Light.shadow.camera.top = 220;
sun1Light.shadow.camera.bottom = -220;
sun1Light.shadow.camera.near = 1;
sun1Light.shadow.camera.far = 700;
sun1Light.shadow.bias = -0.0005;
sun1Light.shadow.normalBias = 0.04;
lucesGroup.add(sun1Light);
lucesGroup.add(sun1Light.target);

const shadowHelper = new THREE.CameraHelper(sun1Light.shadow.camera);
shadowHelper.visible = false;
scene.add(shadowHelper);

const sun2Light = new THREE.DirectionalLight('#ff8a4a', 0.8);
lucesGroup.add(sun2Light);

scene.add(lucesGroup);

// ------------------------------------------------------------------
// 4. ESCENARIO Y OBJETOS (TATOOINE 1200×1200)
// ------------------------------------------------------------------
const { terrenoGroup, extraPickables: terrainPickables } = createTerrain();
scene.add(terrenoGroup);

const {
  ciudadGroup,
  colliders: cityColliders,
  pickables: cityPickables,
  targets: cityTargets,
  buildingTops,
  destructibles,
} = createCity();
scene.add(ciudadGroup);

const {
  group: asentamientosGroup,
  colliders: settlementColliders,
  pickables: settlementPickables,
  updateCrawler,
  crawlerCollider,
} = createSettlements();
scene.add(asentamientosGroup);

const landmarks = createLandmarks();
scene.add(landmarks.group);

const { sun1: sun1Mesh, sun2: sun2Mesh, sun1BaseColor, sun2BaseColor } = createSuns(scene);

const atmosphere = new Atmosphere({
  renderer,
  scene,
  sun1Light,
  sun2Light,
  hemiLight,
  sun1Mesh,
  sun2Mesh,
  sun1BaseColor,
  sun2BaseColor,
});

// ------------------------------------------------------------------
// 5. VEHÍCULOS Y COLISIONADORES
// ------------------------------------------------------------------
const falcon = createFalcon();
scene.add(falcon);

const { escuadronTieGroup, ties } = createTieSquadron();
scene.add(escuadronTieGroup);

const atat = createATAT();
scene.add(atat);

updateFalcon(falcon, 0, ties);
updateTies(ties, 0, 0);

const vehicleColliders = [
  { center: new THREE.Vector3(), radius: falcon.userData.colliderRadius, kind: 'falcon' },
  { center: new THREE.Vector3(), radius: ties[0].userData.colliderRadius, kind: 'tie' },
  { center: new THREE.Vector3(), radius: ties[1].userData.colliderRadius, kind: 'tie' },
  { center: new THREE.Vector3(), radius: ties[2].userData.colliderRadius, kind: 'tie' },
  { center: new THREE.Vector3(), radius: 9.0, kind: 'atat' },
  { center: new THREE.Vector3(), radius: 6.0, kind: 'atat' },
  { center: new THREE.Vector3(), radius: 4.0, kind: 'atat' },
];
const dynamicColliders = [...vehicleColliders, crawlerCollider];
const staticColliders = [...cityColliders, ...settlementColliders, ...landmarks.colliders];
const pickables = [
  falcon,
  ...ties,
  atat,
  ...cityPickables,
  ...settlementPickables,
  ...landmarks.pickables,
  ...terrainPickables,
];

// ------------------------------------------------------------------
// 6. SISTEMAS (ARMAS, HUMO, TORMENTA)
// ------------------------------------------------------------------
const impactPool = new ImpactPool(scene);
const laserPool = new LaserPool(scene, impactPool);
const smokeColumns = new SmokeColumns(scene, buildingTops);
smokeColumns.addPermanentEmitter(landmarks.escapePodSmokePos, 'smoke');

const combatDirector = new CombatDirector(laserPool, cityTargets);

const sandStorm = new SandStorm(renderer, staticColliders, dynamicColliders);
scene.add(sandStorm.group);

// ------------------------------------------------------------------
// 7. ESTADO GLOBAL, CALIDAD, CÁMARAS, DESTRUCCIÓN, PILOTO E INTERFAZ
// ------------------------------------------------------------------
const state = {
  paused: false,
  timeScale: 1.0,
  wireframe: false,
  bloomEnabled: true,
  cameraPreset: 1,
  quality: renderer.isIntegratedGpu ? 'Media' : 'Alta',
  stormIntensity: DEFAULT_STORM_INTENSITY,
  autoResetATAT: true,
  timeOfDay: REFERENCE_HOUR,
  dayCycle: false,
  dayLength: 240, // segundos reales por día completo
};

function applyQuality(level) {
  state.quality = level;
  const q = QUALITY[level] ?? QUALITY.Alta;
  state.bloomEnabled = q.bloom;
  renderer.applyQuality(level, { camera, sunLight: sun1Light, impactPool, sandStorm });
}

applyQuality(state.quality);

let ui = null;
const cameraManager = new CameraManager(camera, renderer.domElement, {
  falcon,
  ties,
  atat,
  pickables,
  onChange(info) {
    if (ui) {
      ui.updateHUD(info);
      ui.syncCameraPreset(info.preset);
    }
  },
});

const destruction = new DestructionManager(
  scene,
  destructibles,
  smokeColumns,
  sandStorm,
  cameraManager,
  (destroyed, total) => {
    if (ui) ui.updateDamage(destroyed, total);
  }
);

const pilot = new FalconPilot({
  falcon,
  ties,
  laserPool,
  colliders: staticColliders,
  cameraManager,
  destruction,
  storm: sandStorm,
  onExit: () => ui.syncPilot(false),
});

/** Cambia la hora y reparte la luz ambiente a los sistemas de partículas. */
function setTimeOfDay(hour, continuous = false) {
  atmosphere.setHour(hour, continuous);
  state.timeOfDay = Math.round(atmosphere.cycle.hour * 100) / 100; // redondeada para el panel
  sandStorm.setTint(atmosphere.tint);
  smokeColumns.setTint(atmosphere.tint);
  ui.updateTime(atmosphere.cycle.hour, atmosphere.cycle.label);
}

ui = createUI({
  state,
  storm: sandStorm,
  atmosphere,
  scene,
  renderer,
  bloomPass: renderer.bloomPass,
  shadowHelper,
  cameraManager,
  onResetATAT: () => resetATAT(atat),
  onRepairCity: () => destruction.repairAll(),
  onCrashTie: () => crashAnyFlyingTie(ties),
  onQualityChange: applyQuality,
  onTimeChange: (hour) => setTimeOfDay(hour),
  onTogglePilot: () => {
    if (pilot.active) pilot.exit();
    else pilot.enter();
    ui.syncPilot(pilot.active);
  },
});
ui.updateGpu(renderer.gpuName);
ui.updateDamage(0, destructibles.length);
setTimeOfDay(state.timeOfDay);

// Redimensionado responsivo
window.addEventListener('resize', () => renderer.resize(camera, state.quality));

// ------------------------------------------------------------------
// 8. BUCLE DE ANIMACIÓN (THREE.Timer)
// ------------------------------------------------------------------
const timer = new THREE.Timer();
timer.connect(document);
let simElapsed = 0;
let perfTimer = 0;

renderer.setAnimationLoop((timestamp) => {
  timer.update(timestamp);
  const rawDt = Math.min(timer.getDelta(), 0.05);
  const simDt = state.paused ? 0 : rawDt * state.timeScale;
  simElapsed += simDt;

  if (simDt > 0) {
    if (state.dayCycle) {
      setTimeOfDay(atmosphere.cycle.hour + (simDt * 24) / state.dayLength, true);
    }

    updateFalcon(falcon, simElapsed, ties, pilot, simDt);
    updateTies(ties, simElapsed, simDt, destruction, smokeColumns);
    updateATAT(atat, simDt, simElapsed, sandStorm, state.autoResetATAT, cameraManager);

    combatDirector.update(simDt, ties, falcon, atat);
    laserPool.update(simDt, {
      cityColliders,
      falcon,
      ties,
      onCityHit: (bIdx, hitPos) => destruction.handleCityHit(bIdx, hitPos),
      onTieHit: (tie, hitPos) => {
        tie.userData.hp--;
        destruction.spawnDebris(hitPos, 10, '#6e7680', 14);
        if (tie.userData.hp <= 0) {
          triggerTieCrash(tie);
          pilot.registerKill();
        }
      },
      onFalconHit: () => {
        if (!pilot.active) return;
        cameraManager.addShake(0.15);
        pilot.damage(2.5);
      },
      onGroundHit: (hitPos) => destruction.handleGroundHit(hitPos),
    });
    impactPool.update(simDt);
    destruction.update(simDt);

    updateVehicleColliders(falcon, ties, atat, vehicleColliders);
    updateCrawler(simDt, simElapsed, sandStorm);
    landmarks.update(simDt, simElapsed, sandStorm);
    sandStorm.update(simDt, simElapsed, camera.position);
    smokeColumns.update(simDt, sandStorm.wind);
  } else {
    updateVehicleColliders(falcon, ties, atat, vehicleColliders);
  }

  cameraManager.update(rawDt);
  camera.updateMatrixWorld();
  pilot.updateHUD(camera);
  atmosphere.followCamera(camera, simElapsed);
  followSunShadow(sun1Light, atmosphere.cycle.keyDir, camera.position, cameraManager.currentLookAt);
  if (shadowHelper.visible) shadowHelper.update();

  renderer.render(scene, camera, {
    bloomEnabled: state.bloomEnabled,
    qualityLevel: state.quality,
  });

  perfTimer += rawDt;
  if (perfTimer >= 0.5) {
    perfTimer = 0;
    ui.updatePerf(renderer.info.render.calls, renderer.info.render.triangles);
  }

  ui.stats.update();
});
