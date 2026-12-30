/**
 * Material GLSL de fuego procedural para explosiones y destellos de impacto.
 * - Vertex shader: deforma la esfera con ruido fBm para romper su silueta.
 * - Fragment shader: mezcla núcleo caliente -> llama -> humo según la "temperatura",
 *   suaviza el borde (efecto Fresnel inverso) y disuelve la forma con el mismo ruido.
 */
import * as THREE from 'three';
import { SphereGeometry } from '../geometries/SphereGeometry.js';

const NOISE_GLSL = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  // Ruido de valor 3D con interpolación suave entre las 8 esquinas de la celda.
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
  // Suma fractal de 3 octavas (fBm), resultado aproximado en 0..1.
  float fbm(vec3 p) {
    return (noise(p) * 0.5 + noise(p * 2.03) * 0.3 + noise(p * 4.1) * 0.2);
  }
`;

const VERTEX = /* glsl */ `
  uniform float uProgress;
  uniform float uSeed;
  varying vec3 vPos;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  #include <fog_pars_vertex>
  ${NOISE_GLSL}
  void main() {
    vPos = position;
    float n = fbm(position * 1.7 + uSeed - vec3(0.0, uProgress * 1.4, 0.0));
    vec3 displaced = position * (1.0 + (n - 0.5) * 0.9);
    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform float uSeed;
  uniform vec3 uHot;
  uniform vec3 uMid;
  uniform vec3 uSmoke;
  varying vec3 vPos;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  #include <fog_pars_fragment>
  ${NOISE_GLSL}
  void main() {
    float n = fbm(vPos * 2.6 + uSeed - vec3(0.0, uProgress * 2.2, 0.0));
    float facing = max(dot(normalize(vNormalV), normalize(vViewDir)), 0.0);

    // Temperatura: baja con el tiempo y es mayor en el centro de la esfera.
    float heat = 0.95 - uProgress * 1.15 + (n - 0.5) * 1.7 + (facing - 0.6) * 0.4;
    vec3 col = mix(uSmoke, uMid, smoothstep(0.05, 0.45, heat));
    col = mix(col, uHot, smoothstep(0.55, 1.0, heat));

    // Borde suave e irregular + disolución progresiva por ruido.
    float edge = smoothstep(0.12, 0.75, facing + (n - 0.5) * 0.7);
    float cut = mix(-0.2, 0.85, uProgress * uProgress);
    float alpha = edge * smoothstep(cut, cut + 0.22, n);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/** Geometría recomendada: con vértices suficientes para que la deformación sea suave. */
export function createFireGeometry() {
  return new SphereGeometry(1, 32, 20);
}

/** Crea un material de fuego independiente (cada explosión anima su propio `uProgress`). */
export function createFireMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uProgress: { value: 0 },
        uSeed: { value: 0 },
        uHot: { value: new THREE.Color(3.8, 1.7, 0.35) },
        uMid: { value: new THREE.Color(1.5, 0.24, 0.02) },
        uSmoke: { value: new THREE.Color(0.1, 0.075, 0.06) },
      },
    ]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
}
