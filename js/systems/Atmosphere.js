/**
 * Atmósfera dinámica de Tatooine: domo de cielo con degradado GLSL,
 * interpolación entre paleta despejada y tormenta de arena,
 * posicionamiento infinito de los soles gemelos y generación de mapa de entorno
 * PBR mediante PMREMGenerator (regenerado con debounce, nunca cada frame).
 */
import * as THREE from 'three';
import { SphereGeometry } from '../geometries/SphereGeometry.js';
import { DayCycle } from '../math/DayCycle.js';
import { setNightGlow } from '../materials/NightLights.js';
import { Mesh } from '../objects/Mesh.js';
import { DEFAULT_STORM_INTENSITY } from './Particles.js';

const SKY_RADIUS = 920;
const SUN_DIST = 780;

// Paletas del cielo según la altura del sol y la tormenta.
const palette = (horizon, top, bottom) => ({
  horizon: new THREE.Color(horizon),
  top: new THREE.Color(top),
  bottom: new THREE.Color(bottom),
});
const SKY_CLEAR = palette('#ecd2ab', '#a9bcd0', '#dfc29a');
const SKY_NOON = palette('#d9d8cc', '#3f86cf', '#d9c3a0');
const SKY_TWILIGHT = palette('#ee9a5e', '#5f6896', '#a8683f');
const SKY_NIGHT = palette('#1c2540', '#050815', '#11131f');
const SKY_STORM = palette('#b98a5a', '#a07a55', '#b28353');

const SUN_CLEAR = new THREE.Color('#fff1d6');
const SUN_LOW = new THREE.Color('#ff9a52');
const SUN_STORM = new THREE.Color('#ffb878');
const MOON_LIGHT = new THREE.Color('#9fb9ff');

const HEMI_DAY = { sky: new THREE.Color('#ffdfba'), ground: new THREE.Color('#b57c4a') };
const HEMI_NIGHT = { sky: new THREE.Color('#6f8bd0'), ground: new THREE.Color('#2c2638') };

// Tinte de los materiales sin iluminación (arena en el aire, polvo y humo).
const TINT_DAY = new THREE.Color(1, 1, 1);
const TINT_TWILIGHT = new THREE.Color(0.85, 0.6, 0.48);
const TINT_NIGHT = new THREE.Color(0.07, 0.09, 0.16);

// Con el ciclo automático el mapa PBR se regenera cada pocos segundos, no en cada cuadro.
const ENV_DELAY_MANUAL = 400;
const ENV_DELAY_CYCLE = 3000;

const _nightStorm = new THREE.Color();

/**
 * Crea el domo de cielo procedural con un ShaderMaterial de degradado esférico.
 * Sigue la posición de la cámara para simular un cielo en el infinito.
 */
function createSkyDome(cycle) {
  const geo = new SphereGeometry(SKY_RADIUS, 32, 16);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      topColor: { value: SKY_CLEAR.top.clone() },
      horizonColor: { value: SKY_CLEAR.horizon.clone() },
      bottomColor: { value: SKY_CLEAR.bottom.clone() },
      exponent: { value: 0.6 },
      sun1Dir: { value: cycle.sun1Dir },
      sun2Dir: { value: cycle.sun2Dir },
      sunGlow: { value: new THREE.Vector2(1, 1) },
      moonDirs: { value: cycle.moonDirs },
      uNight: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform float exponent;
      uniform vec3 sun1Dir;
      uniform vec3 sun2Dir;
      uniform vec2 sunGlow;
      uniform vec3 moonDirs[3];
      uniform float uNight;
      uniform float uTime;
      varying vec3 vDir;

      float hash(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
              mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
              mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
          f.z);
      }

      // Campo de estrellas: una por celda de una rejilla 3D, con brillo, color y parpadeo propios.
      vec3 stars(vec3 d, float scale, float density) {
        vec3 cell = floor(d * scale);
        float h = hash(cell);
        if (h > density) return vec3(0.0);
        vec3 offset = 0.3 + 0.4 * vec3(hash(cell + 7.0), hash(cell + 13.0), hash(cell + 29.0));
        float dist = distance(d, normalize(cell + offset)) * scale;
        float size = mix(0.12, 0.26, hash(cell + 41.0));
        float twinkle = 0.75 + 0.25 * sin(uTime * (1.5 + 3.0 * h / density) + h * 900.0);
        vec3 tint = mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.68), hash(cell + 53.0));
        return tint * smoothstep(size, 0.0, dist) * twinkle;
      }

      // Luna: disco sombreado como una esfera, con mares de ruido. a = cobertura del disco.
      vec4 moon(vec3 d, vec3 dir, float radius, vec3 tint) {
        float c = dot(d, dir);
        if (c < cos(radius * 1.05)) return vec4(0.0);
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.001), dir));
        vec3 up = cross(dir, right);
        vec2 p = vec2(dot(d, right), dot(d, up)) / sin(radius);
        float r2 = dot(p, p);
        vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r2)));
        float lit = smoothstep(-0.05, 0.7, dot(n, normalize(vec3(0.55, 0.35, 0.75))));
        float maria = 0.62 + 0.38 * smoothstep(0.3, 0.65, noise(n * 2.6 + radius * 90.0));
        maria *= 0.85 + 0.3 * noise(n * 9.0);
        return vec4(tint * (0.02 + lit * maria), 1.0 - smoothstep(0.94, 1.0, sqrt(r2)));
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col;
        if (h >= 0.0) {
          float t = pow(max(h, 0.0), exponent);
          col = mix(horizonColor, topColor, t);
        } else {
          float t = pow(max(-h, 0.0), 0.55);
          col = mix(horizonColor, bottomColor, t);
        }

        // Dispersión atmosférica radial de los soles gemelos (Tatoo I y Tatoo II).
        float g1 = pow(max(dot(d, sun1Dir), 0.0), 18.0);
        float g2 = pow(max(dot(d, sun2Dir), 0.0), 22.0);
        float horizonBand = pow(1.0 - clamp(abs(h), 0.0, 1.0), 2.5);
        col += vec3(1.0, 0.94, 0.78) * (g1 * 0.48 + g1 * horizonBand * 0.16) * sunGlow.x;
        col += vec3(1.0, 0.51, 0.21) * (g2 * 0.36 + g2 * horizonBand * 0.14) * sunGlow.y;

        // Cielo nocturno: estrellas en dos escalas, banda galáctica y las tres lunas.
        if (uNight > 0.001) {
          float fade = uNight * smoothstep(0.0, 0.22, h);
          float band = exp(-pow(dot(d, normalize(vec3(0.62, 0.38, -0.68))) * 4.2, 2.0));
          vec3 night = stars(d, 90.0, 0.035) * 1.5 + stars(d, 170.0, 0.03 + 0.09 * band) * 0.8;
          night += vec3(0.10, 0.11, 0.17) * band * noise(d * 7.0) * noise(d * 19.0 + 4.0);
          col += night * fade;
          vec4 m1 = moon(d, moonDirs[0], 0.055, vec3(1.0, 0.95, 0.84));
          vec4 m2 = moon(d, moonDirs[1], 0.030, vec3(0.88, 0.68, 0.55));
          vec4 m3 = moon(d, moonDirs[2], 0.020, vec3(0.70, 0.80, 0.98));
          float mf = uNight * smoothstep(-0.02, 0.06, h);
          col = mix(col, m1.rgb * 1.5, m1.a * mf);
          col = mix(col, m2.rgb * 1.3, m2.a * mf);
          col = mix(col, m3.rgb * 1.3, m3.a * mf);
          col += vec3(0.16, 0.19, 0.28) * pow(max(dot(d, moonDirs[0]), 0.0), 60.0) * mf;
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'skyDome';
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  mesh.userData.isSkyDome = true;
  return mesh;
}

/**
 * Controla el cielo, la niebla, las luces solares y el mapa de entorno PBR
 * en función de la intensidad maestra de la tormenta (0..1).
 */
export class Atmosphere {
  constructor({ renderer, scene, sun1Light, sun2Light, hemiLight, sun1Mesh, sun2Mesh, sun1BaseColor, sun2BaseColor }) {
    const glRenderer = renderer.webgl ?? renderer;
    this.renderer = glRenderer;
    this.scene = scene;
    this.sun1Light = sun1Light;
    this.sun2Light = sun2Light;
    this.hemiLight = hemiLight;
    this.sun1Mesh = sun1Mesh;
    this.sun2Mesh = sun2Mesh;
    this.cycle = new DayCycle();
    /** Multiplicador para materiales sin iluminación; lo consumen la arena y el humo. */
    this.tint = new THREE.Color(1, 1, 1);
    this.sun1BaseColor = sun1BaseColor.clone();
    this.sun2BaseColor = sun2BaseColor.clone();

    // Domo de cielo principal añadido a la escena.
    scene.background = null;
    this.sky = createSkyDome(this.cycle);
    scene.add(this.sky);

    // Escena auxiliar para generar reflexiones PBR (PMREM) coherentes con el cielo.
    this.pmrem = new THREE.PMREMGenerator(glRenderer);
    this.pmrem.compileEquirectangularShader?.();
    this.envScene = new THREE.Scene();

    const envSky = new Mesh(this.sky.geometry, this.sky.material);
    this.envScene.add(envSky);

    this.envSun1 = new Mesh(sun1Mesh.geometry, sun1Mesh.material);
    this.envScene.add(this.envSun1);

    this.envSun2 = new Mesh(sun2Mesh.geometry, sun2Mesh.material);
    this.envScene.add(this.envSun2);

    this.envRT = null;
    this._envDebounce = null;
    this.intensity = DEFAULT_STORM_INTENSITY;

    // Aplicación inicial inmediata + primer PMREM.
    this.setStorm(this.intensity, false);
    this.rebuildEnvironment();
  }

  /** Intensidad de tormenta (0..1): fija la densidad de niebla y recalcula la iluminación. */
  setStorm(intensity, scheduleEnv = true) {
    this.intensity = THREE.MathUtils.clamp(intensity, 0, 1);
    this.scene.fog.density = THREE.MathUtils.lerp(0.0018, 0.008, this.intensity);
    this.refresh();
    if (scheduleEnv) this.scheduleEnvironmentRebuild(ENV_DELAY_MANUAL);
  }

  /** Hora del día (0..24). `continuous` indica avance automático, con PMREM más espaciado. */
  setHour(hour, continuous = false) {
    this.cycle.setHour(hour);
    this.refresh();
    this.scheduleEnvironmentRebuild(continuous ? ENV_DELAY_CYCLE : ENV_DELAY_MANUAL);
  }

  /** Mezcla la paleta: día -> mediodía -> crepúsculo -> noche, y encima la tormenta. */
  blendSky(target, key) {
    const { noon, twilight, night } = this.cycle;
    target
      .lerpColors(SKY_CLEAR[key], SKY_NOON[key], noon)
      .lerp(SKY_TWILIGHT[key], twilight * 0.85)
      .lerp(SKY_NIGHT[key], night);
    _nightStorm.copy(SKY_STORM[key]).multiplyScalar(THREE.MathUtils.lerp(1, 0.06, night));
    target.lerp(_nightStorm, this.intensity);
  }

  /** Aplica hora y tormenta a cielo, niebla, luces, discos solares y ventanas. */
  refresh() {
    const lerp = THREE.MathUtils.lerp;
    const t = this.intensity;
    const c = this.cycle;
    const u = this.sky.material.uniforms;

    this.blendSky(u.horizonColor.value, 'horizon');
    this.blendSky(u.topColor.value, 'top');
    this.blendSky(u.bottomColor.value, 'bottom');
    u.uNight.value = c.night * (1 - t * 0.95);

    // La niebla siempre comparte el color del horizonte para eliminar costuras.
    this.scene.fog.color.copy(u.horizonColor.value);

    // Luz principal: Tatoo I de día y la luna mayor de noche, sin encender una tercera luz.
    if (c.moonUp > 0) {
      this.sun1Light.color.copy(MOON_LIGHT);
      this.sun1Light.intensity = lerp(1.7, 0.45, t) * c.moonUp;
    } else {
      this.sun1Light.color.lerpColors(SUN_LOW, SUN_CLEAR, c.sun1Up).lerp(SUN_STORM, t);
      this.sun1Light.intensity = lerp(3.2, 1.1, t) * c.sun1Up;
    }
    this.sun2Light.intensity = lerp(0.8, 0.25, t) * c.sun2Up;
    this.sun2Light.position.copy(c.sun2Dir).multiplyScalar(SUN_DIST);
    this.hemiLight.intensity = lerp(lerp(0.7, 0.5, t), 1.0, c.night);
    this.hemiLight.color.lerpColors(HEMI_DAY.sky, HEMI_NIGHT.sky, c.night);
    this.hemiLight.groundColor.lerpColors(HEMI_DAY.ground, HEMI_NIGHT.ground, c.night);

    // Discos HDR: se funden con el horizonte al ponerse.
    const sunScale = lerp(1.0, 0.25, t);
    this.sun1Mesh.visible = c.sun1Disc > 0;
    this.sun2Mesh.visible = c.sun2Disc > 0;
    this.sun1Mesh.material.color.copy(this.sun1BaseColor).multiplyScalar(sunScale).lerp(u.horizonColor.value, 1 - c.sun1Disc);
    this.sun2Mesh.material.color.copy(this.sun2BaseColor).multiplyScalar(sunScale).lerp(u.horizonColor.value, 1 - c.sun2Disc);
    const glow = Math.max(0.15, 1.0 - t * 0.75);
    u.sunGlow.value.set(glow * c.sun1Disc, glow * c.sun2Disc);

    this.tint.copy(TINT_DAY).lerp(TINT_TWILIGHT, c.twilight).lerp(TINT_NIGHT, c.night);
    setNightGlow(c.night);
  }

  /** Programa la regeneración del PMREM; si ya hay una pendiente, no la retrasa. */
  scheduleEnvironmentRebuild(delay) {
    if (this._envDebounce) {
      if (delay >= this._envDelay) return;
      clearTimeout(this._envDebounce);
    }
    this._envDelay = delay;
    this._envDebounce = setTimeout(() => {
      this._envDebounce = null;
      this.rebuildEnvironment();
    }, delay);
  }

  /** Genera un nuevo mapa PMREM y libera el anterior para evitar fugas de memoria GPU. */
  rebuildEnvironment() {
    this.envSun1.position.copy(this.cycle.sun1Dir).multiplyScalar(SUN_DIST);
    this.envSun2.position.copy(this.cycle.sun2Dir).multiplyScalar(SUN_DIST);
    this.envSun1.visible = this.sun1Mesh.visible;
    this.envSun2.visible = this.sun2Mesh.visible;
    const nextRT = this.pmrem.fromScene(this.envScene, 0.04, 0.1, 1000);
    this.scene.environment = nextRT.texture;
    if (this.envRT) {
      this.envRT.dispose();
    }
    this.envRT = nextRT;
  }

  /** Mantiene el domo de cielo y los soles en el infinito respecto a la cámara. */
  followCamera(camera, elapsed) {
    this.sky.material.uniforms.uTime.value = elapsed;
    this.sky.position.copy(camera.position);
    this.sun1Mesh.position.copy(camera.position).addScaledVector(this.cycle.sun1Dir, SUN_DIST);
    this.sun2Mesh.position.copy(camera.position).addScaledVector(this.cycle.sun2Dir, SUN_DIST);
  }

  /** Libera recursos GPU al desmontar. */
  dispose() {
    if (this._envDebounce) clearTimeout(this._envDebounce);
    if (this.envRT) this.envRT.dispose();
    this.pmrem.dispose();
  }
}
