/**
 * Interfaz de usuario ligera: panel lil-gui, monitor de rendimiento Stats,
 * actualización del HUD y atajos de teclado (1–8, F, N, P, W).
 */
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import { CAMERA_PRESETS } from '../cameras/CameraManager.js';
import { formatHour } from '../math/DayCycle.js';

export function createUI({
  state,
  storm,
  atmosphere,
  scene,
  renderer,
  bloomPass,
  shadowHelper,
  cameraManager,
  onResetATAT,
  onRepairCity,
  onCrashTie,
  onQualityChange,
  onTimeChange,
  onTogglePilot,
}) {
  // Monitor FPS (esquina superior izquierda).
  const stats = new Stats();
  stats.showPanel(0);
  stats.dom.style.left = '12px';
  stats.dom.style.top = '12px';
  document.body.appendChild(stats.dom);

  // Referencias al HUD minimalista.
  const hudCamera = document.getElementById('hud-camera');
  const hudFocus = document.getElementById('hud-focus');
  const hudPerf = document.getElementById('hud-perf');
  const hudGpu = document.getElementById('hud-gpu');
  const hudTime = document.getElementById('hud-time');
  const hudDamage = document.getElementById('hud-damage');

  const updateHUD = ({ presetLabel, focusLabel }) => {
    if (hudCamera && presetLabel) hudCamera.textContent = presetLabel;
    if (hudFocus && focusLabel) hudFocus.textContent = focusLabel;
  };

  const updatePerf = (calls, triangles) => {
    if (!hudPerf) return;
    const triText = triangles >= 1000 ? `${(triangles / 1000).toFixed(1)}k` : `${triangles}`;
    hudPerf.textContent = `Draw calls: ${calls} · Triángulos: ${triText}`;
  };

  const updateGpu = (name) => {
    if (hudGpu) hudGpu.textContent = `GPU: ${name}`;
  };

  const updateDamage = (destroyed, total) => {
    if (hudDamage) hudDamage.textContent = `Mos Eisley: ${destroyed}/${total} destruidos`;
  };

  // Solo se toca el DOM cuando cambia el texto (el ciclo llama a esto en cada cuadro).
  let timeText = '';
  const updateTime = (hour, label) => {
    const text = `${formatHour(hour)} — ${label}`;
    if (text === timeText) return;
    timeText = text;
    hudTime.textContent = text;
    timeCtrl.updateDisplay();
  };

  const syncPilot = (active) => {
    pilotCtrl.name(active ? 'Soltar mandos (F)' : 'Pilotar Halcón (F)');
  };

  /** Aplica o desactiva el modo wireframe excluyendo partículas, líneas y el domo del cielo. */
  const applyWireframe = (enabled) => {
    if (typeof scene.setWireframe === 'function') {
      scene.setWireframe(enabled);
      return;
    }
    scene.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      if (obj.userData.isSkyDome || obj.userData.isSun) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat.isMeshStandardMaterial || mat.isMeshBasicMaterial) {
          mat.wireframe = enabled;
        }
      }
    });
  };

  // Panel lil-gui (esquina superior derecha).
  const gui = new GUI({ title: 'Controles de Simulación' });

  // Carpeta: Tormenta de arena.
  const stormFolder = gui.addFolder('Tormenta de arena');
  stormFolder
    .add(state, 'stormIntensity', 0, 1, 0.02)
    .name('Intensidad maestra')
    .onChange((val) => {
      storm.params.intensity = val;
      storm.applyIntensity();
      if (atmosphere) atmosphere.setStorm(val);
    });
  stormFolder.add(storm.params, 'baseSpeed', 0, 50, 0.5).name('Velocidad base');
  stormFolder.add(storm.params, 'windDir', 0, 360, 1).name('Dirección (°)');
  stormFolder.add(storm.params, 'gusts').name('Ráfagas');
  stormFolder.add(storm.params, 'turbulence', 0, 12, 0.2).name('Turbulencia');
  stormFolder.add(storm.params, 'gravity', 0, 25, 0.2).name('Gravedad');
  stormFolder
    .add(storm.params, 'showClouds')
    .name('Nubes de polvo')
    .onChange(() => storm.applyIntensity());
  stormFolder
    .add(storm.params, 'showStreaks')
    .name('Estelas viento')
    .onChange(() => storm.applyIntensity());

  // Carpeta: Día y noche.
  const dayFolder = gui.addFolder('Día y noche');
  const timeCtrl = dayFolder.add(state, 'timeOfDay', 0, 24, 0.05).name('Hora').onChange(onTimeChange);
  const cycleCtrl = dayFolder.add(state, 'dayCycle').name('Ciclo automático (N)');
  dayFolder.add(state, 'dayLength', 30, 600, 10).name('Duración día (s)');
  const moments = { Amanecer: 6.3, Mediodía: 12, Atardecer: 17.7, Noche: 23 };
  dayFolder
    .add({ moment: 17.7 }, 'moment', moments)
    .name('Ir a')
    .onChange(onTimeChange);

  // Carpeta: Simulación.
  const simFolder = gui.addFolder('Simulación');
  const pilotCtrl = simFolder.add({ pilot: onTogglePilot }, 'pilot').name('Pilotar Halcón (F)');
  const pauseCtrl = simFolder.add(state, 'paused').name('Pausar (P)');
  simFolder.add(state, 'timeScale', 0, 2, 0.05).name('Escala de tiempo');
  simFolder.add(state, 'autoResetATAT').name('Reinicio auto AT-AT');
  simFolder.add({ reset: onResetATAT }, 'reset').name('Reiniciar AT-AT');
  if (onRepairCity) simFolder.add({ repair: onRepairCity }, 'repair').name('Reparar ciudad');
  if (onCrashTie) simFolder.add({ crash: onCrashTie }, 'crash').name('Derribar Caza TIE');

  // Carpeta: Visual y renderizado.
  const visualFolder = gui.addFolder('Visual');
  if (onQualityChange) {
    visualFolder
      .add(state, 'quality', ['Ultra', 'Alta', 'Media', 'Baja'])
      .name('Calidad')
      .onChange((lvl) => {
        onQualityChange(lvl);
        bloomCtrl.updateDisplay();
      });
  }
  const wireCtrl = visualFolder
    .add(state, 'wireframe')
    .name('Wireframe (W)')
    .onChange((val) => applyWireframe(val));
  const bloomCtrl = visualFolder.add(state, 'bloomEnabled').name('Bloom HDR');
  visualFolder.add(bloomPass, 'strength', 0, 2, 0.05).name('Fuerza Bloom');
  visualFolder.add(renderer, 'toneMappingExposure', 0.2, 2.0, 0.05).name('Exposición');
  visualFolder.add(scene, 'environmentIntensity', 0, 2.0, 0.05).name('Entorno PBR');
  visualFolder.add(scene.fog, 'density', 0, 0.02, 0.0002).name('Densidad niebla');
  visualFolder.add(shadowHelper, 'visible').name('Helper sombras');

  // Carpeta: Cámaras.
  const camFolder = gui.addFolder('Cámara');
  const presetOptions = {
    [CAMERA_PRESETS[1]]: 1,
    [CAMERA_PRESETS[2]]: 2,
    [CAMERA_PRESETS[3]]: 3,
    [CAMERA_PRESETS[4]]: 4,
    [CAMERA_PRESETS[5]]: 5,
    [CAMERA_PRESETS[6]]: 6,
    [CAMERA_PRESETS[7]]: 7,
    [CAMERA_PRESETS[8]]: 8,
  };
  const camCtrl = camFolder
    .add(state, 'cameraPreset', presetOptions)
    .name('Vista (1–8)')
    .onChange((val) => cameraManager.setPreset(val));

  visualFolder.close();
  camFolder.close();

  // Atajos de teclado.
  const onKeyDown = (e) => {
    // Solo se ignoran los campos donde se escribe; casillas y botones no bloquean los atajos.
    const el = e.target;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (el && (el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type !== 'checkbox'))) return;
    if (e.key >= '1' && e.key <= '8') {
      const id = Number(e.key);
      state.cameraPreset = id;
      camCtrl.updateDisplay();
      cameraManager.setPreset(id);
    } else if (e.repeat) {
      return;
    } else if (e.key === 'f' || e.key === 'F') {
      onTogglePilot();
    } else if (e.key === 'n' || e.key === 'N') {
      state.dayCycle = !state.dayCycle;
      cycleCtrl.updateDisplay();
    } else if (e.key === 'p' || e.key === 'P') {
      state.paused = !state.paused;
      pauseCtrl.updateDisplay();
    } else if (e.key === 'w' || e.key === 'W') {
      state.wireframe = !state.wireframe;
      wireCtrl.updateDisplay();
      applyWireframe(state.wireframe);
    }
  };
  // Fase de captura: lil-gui detiene la propagación de las teclas pulsadas dentro del panel.
  window.addEventListener('keydown', onKeyDown, true);

  return {
    stats,
    gui,
    updateHUD,
    updatePerf,
    updateGpu,
    updateDamage,
    updateTime,
    syncPilot,
    syncCameraPreset(preset) {
      state.cameraPreset = preset;
      camCtrl.updateDisplay();
    },
  };
}
