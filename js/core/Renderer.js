/**
 * Encapsula el pipeline WebGL2 / Three.js r188 y el post-procesado HDR (Bloom + OutputPass).
 * main.js ya no manipula directamente WebGLRenderer, EffectComposer ni detección de GPU.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Niveles de calidad. `scale` multiplica la resolución nativa (con tope `maxPR`), así
 * cada nivel renderiza menos píxeles en cualquier pantalla.
 */
export const QUALITY = {
  Ultra: { maxPR: 2.0, scale: 1.0, msaa: 4, shadow: 4096, shadowEvery: 1, lights: 4, bloom: true, bloomScale: 1.0, particles: 1.0 },
  Alta: { maxPR: 1.5, scale: 0.9, msaa: 4, shadow: 2048, shadowEvery: 1, lights: 4, bloom: true, bloomScale: 1.0, particles: 0.8 },
  Media: { maxPR: 1.25, scale: 0.75, msaa: 2, shadow: 2048, shadowEvery: 2, lights: 1, bloom: true, bloomScale: 0.5, particles: 0.55 },
  Baja: { maxPR: 1.0, scale: 0.65, msaa: 0, shadow: 1024, shadowEvery: 3, lights: 0, bloom: false, bloomScale: 0.5, particles: 0.3 },
};

/** Lee el nombre de la GPU activa desde WebGL (con fallback seguro). */
function detectGpuName(webglRenderer) {
  try {
    const gl = webglRenderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    if (!raw) return 'WebGL estándar';
    // Quitar envoltorio "ANGLE (Vendor, Model, ...)" conservando "(TM)"/"(R)".
    const inner = raw
      .replace(/^ANGLE\s*\([^,]+,\s*/i, '')
      .replace(/\s*\([^)]*Direct3D[^)]*\).*$/i, '')
      .replace(/,\s*OpenGL.*$/i, '')
      .replace(/\)\s*$/, '');
    return inner.trim().slice(0, 44);
  } catch {
    return 'WebGL estándar';
  }
}

export class Renderer {
  constructor(container, { exposure = 0.9 } = {}) {
    this.webgl = new THREE.WebGLRenderer({
      antialias: false, // el suavizado lo hace el MSAA del EffectComposer
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.webgl.setSize(window.innerWidth, window.innerHeight);
    this.webgl.shadowMap.enabled = true;
    // PCFSoftShadowMap fue deprecado en r182; PCFShadowMap ofrece filtrado suave en r188.
    this.webgl.shadowMap.type = THREE.PCFShadowMap;
    this.webgl.shadowMap.autoUpdate = false; // se actualiza cada N cuadros según la calidad
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = exposure;
    // Con EffectComposer hay que reiniciar los contadores manualmente una vez por frame.
    this.webgl.info.autoReset = false;

    container.appendChild(this.webgl.domElement);

    this.gl = this.webgl.getContext();
    this.gpuName = detectGpuName(this.webgl);
    // Las GPU integradas arrancan en calidad Media para mantener la fluidez.
    this.isIntegratedGpu = /intel(?!.*arc)|radeon\(tm\) graphics|swiftshader|llvmpipe/i.test(this.gpuName);

    this.composer = null;
    this.bloomPass = null;
    this.frameCount = 0;
  }

  get domElement() {
    return this.webgl.domElement;
  }

  get info() {
    return this.webgl.info;
  }

  get toneMappingExposure() {
    return this.webgl.toneMappingExposure;
  }

  set toneMappingExposure(val) {
    this.webgl.toneMappingExposure = val;
  }

  initPostProcessing(scene, camera) {
    const composerRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.webgl, composerRT);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.52,
      0.4,
      2.0
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    return this.composer;
  }

  resize(camera, qualityLevel = 'Alta') {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const q = QUALITY[qualityLevel] ?? QUALITY.Alta;
    const pr = Math.min(window.devicePixelRatio, q.maxPR) * q.scale;

    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    this.webgl.setPixelRatio(pr);
    this.webgl.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w * pr * q.bloomScale, h * pr * q.bloomScale);
    }
  }

  applyQuality(level, { camera, sunLight, impactPool, sandStorm }) {
    const q = QUALITY[level] ?? QUALITY.Alta;

    if (this.composer) {
      // Cambiar el MSAA obliga a recrear los render targets del composer.
      for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
        if (rt.samples !== q.msaa) {
          rt.samples = q.msaa;
          rt.dispose();
        }
      }
    }
    if (sunLight.shadow.mapSize.x !== q.shadow) {
      sunLight.shadow.mapSize.set(q.shadow, q.shadow);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    impactPool.setLightCount(q.lights);
    sandStorm.setQualityFactor(q.particles);
    this.resize(camera, level);
    return q;
  }

  render(scene, camera, { bloomEnabled = true, qualityLevel = 'Alta' } = {}) {
    if (!this.composer) {
      this.initPostProcessing(scene, camera);
    }
    const q = QUALITY[qualityLevel] ?? QUALITY.Alta;
    this.webgl.info.reset();
    this.frameCount++;
    if (this.frameCount % q.shadowEvery === 0) {
      this.webgl.shadowMap.needsUpdate = true;
    }
    this.bloomPass.enabled = bloomEnabled;
    this.composer.render();
  }

  setAnimationLoop(callback) {
    this.webgl.setAnimationLoop(callback);
  }
}
