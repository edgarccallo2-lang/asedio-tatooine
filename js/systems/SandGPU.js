/**
 * Simulación de los granos de arena en la GPU (GPGPU con GPUComputationRenderer).
 *
 * Cada grano es un téxel de dos texturas flotantes que se actualizan por cuadro:
 *   - texturePosition: xyz = posición mundial, w = masa
 *   - textureVelocity: xyz = velocidad
 * Los fragment shaders integran viento, arrastre, gravedad y turbulencia, y resuelven
 * colisiones contra el terreno y contra esferas (edificios y vehículos). El vertex shader
 * de los puntos lee la posición directamente de la textura: la CPU no toca los granos.
 */
import * as THREE from 'three';
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';
import { TERRAIN_HEIGHT_GLSL, getHeight } from '../objects/Environment.js';

const TEX_SIZE = 160;
export const MAX_GRAINS = TEX_SIZE * TEX_SIZE;
const GRAIN_HALF = 110;
const GRAIN_MAX_ALT = 45;

/** Código común a ambos shaders: terreno y colisión con esferas. */
const COMMON_GLSL = (colliderCount) => /* glsl */ `
  uniform float uDt;
  uniform sampler2D uColliders; // xyz = centro, w = radio
  ${TERRAIN_HEIGHT_GLSL}

  // Si p está dentro de una esfera lo expulsa a la superficie y devuelve la normal.
  bool resolveSpheres(inout vec3 p, out vec3 n) {
    bool hit = false;
    n = vec3(0.0);
    for (int i = 0; i < ${colliderCount}; i++) {
      vec4 c = texelFetch(uColliders, ivec2(i, 0), 0);
      vec3 d = p - c.xyz;
      float dSq = dot(d, d);
      if (dSq < c.w * c.w && dSq > 1e-6) {
        n = d / sqrt(dSq);
        p = c.xyz + n * (c.w + 0.08);
        hit = true;
      }
    }
    return hit;
  }
`;

const POSITION_GLSL = /* glsl */ `
  uniform vec3 uCamera;
  uniform float uTime;
  const float HALF = ${GRAIN_HALF.toFixed(1)};
  const float MAX_ALT = ${GRAIN_MAX_ALT.toFixed(1)};

  float rand(vec2 co) {
    return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 data = texture2D(texturePosition, uv);
    vec3 p = data.xyz + texture2D(textureVelocity, uv).xyz * uDt;

    // Dominio periódico centrado en la cámara.
    vec2 off = p.xz - uCamera.xz;
    vec2 wrappedOff = mod(off + HALF, 2.0 * HALF) - HALF;
    bool wrapped = any(greaterThan(abs(wrappedOff - off), vec2(1.0)));
    p.xz = uCamera.xz + wrappedOff;

    float ground = terrainHeight(p.xz);
    vec3 n;
    if (wrapped || p.y > ground + MAX_ALT + 10.0) {
      p.y = ground + 0.3 + pow(rand(uv + fract(uTime)), 1.8) * MAX_ALT;
    } else if (p.y < ground + 0.05) {
      p.y = ground + 0.05;
    } else {
      resolveSpheres(p, n);
    }
    gl_FragColor = vec4(p, data.w);
  }
`;

const VELOCITY_GLSL = /* glsl */ `
  uniform float uTime;
  uniform vec2 uWind;
  uniform float uTurbulence;
  uniform float uGravity;
  uniform float uDrag;
  uniform float uRestitution;

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 data = texture2D(texturePosition, uv);
    vec3 v = texture2D(textureVelocity, uv).xyz;
    // Mismo paso que hará el shader de posición, para detectar el mismo contacto.
    vec3 p = data.xyz + v * uDt;

    // Arrastre hacia la velocidad del viento + turbulencia; los granos pesados reaccionan menos.
    float id = gl_FragCoord.x + gl_FragCoord.y * resolution.x;
    float k = min(1.0, uDrag / data.w * uDt);
    float ph = (p.x + p.z) * 0.06 + uTime * 1.3 + id * 0.01;
    float s = sin(ph);
    float c = cos(ph * 0.8);
    v.x += (uWind.x + uTurbulence * s - v.x) * k;
    v.y += (uTurbulence * 0.3 * c - v.y) * k * 0.45;
    v.z += (uWind.y + uTurbulence * c - v.z) * k;
    v.y -= uGravity * uDt;

    vec3 n;
    if (p.y < terrainHeight(p.xz) + 0.05) {
      v.y = abs(v.y) * uRestitution + 0.3 + length(uWind) * 0.03;
    } else if (resolveSpheres(p, n)) {
      float vn = dot(v, n);
      if (vn < 0.0) v -= 1.3 * vn * n;
    }
    gl_FragColor = vec4(v, 1.0);
  }
`;

export class GrainSimulation {
  /** `dynamicColliders` son objetos `{ center, radius }` que se mueven cada cuadro. */
  constructor(renderer, staticColliders, dynamicColliders, dotTexture) {
    this.dynamicColliders = dynamicColliders;
    this.dynamicOffset = staticColliders.length;

    // Esferas de colisión empaquetadas en una textura de 1 fila.
    const all = [...staticColliders, ...dynamicColliders];
    this.colliderData = new Float32Array(all.length * 4);
    this.colliderTex = new THREE.DataTexture(
      this.colliderData, all.length, 1, THREE.RGBAFormat, THREE.FloatType
    );
    all.forEach((col, i) => this.writeCollider(i, col));
    this.colliderTex.needsUpdate = true;

    const glRenderer = renderer.webgl ?? renderer;
    this.gpu = new GPUComputationRenderer(TEX_SIZE, TEX_SIZE, glRenderer);
    const pos0 = this.gpu.createTexture();
    const vel0 = this.gpu.createTexture();
    const data = pos0.image.data;
    for (let i = 0; i < data.length; i += 4) {
      const x = (Math.random() - 0.5) * GRAIN_HALF * 2;
      const z = (Math.random() - 0.5) * GRAIN_HALF * 2;
      data[i] = x;
      data[i + 1] = getHeight(x, z) + 0.3 + Math.pow(Math.random(), 1.8) * GRAIN_MAX_ALT;
      data[i + 2] = z;
      data[i + 3] = 0.5 + Math.random();
    }

    const common = COMMON_GLSL(all.length);
    this.posVar = this.gpu.addVariable('texturePosition', common + POSITION_GLSL, pos0);
    this.velVar = this.gpu.addVariable('textureVelocity', common + VELOCITY_GLSL, vel0);
    this.gpu.setVariableDependencies(this.posVar, [this.posVar, this.velVar]);
    this.gpu.setVariableDependencies(this.velVar, [this.posVar, this.velVar]);

    // Uniforms compartidos por referencia entre ambos pases.
    this.uniforms = {
      uDt: { value: 0 },
      uTime: { value: 0 },
      uColliders: { value: this.colliderTex },
      uCamera: { value: new THREE.Vector3() },
      uWind: { value: new THREE.Vector2() },
      uTurbulence: { value: 0 },
      uGravity: { value: 0 },
      uDrag: { value: 0 },
      uRestitution: { value: 0 },
    };
    Object.assign(this.posVar.material.uniforms, this.uniforms);
    Object.assign(this.velVar.material.uniforms, this.uniforms);
    const error = this.gpu.init();
    if (error) console.error('Simulación de arena en GPU:', error);

    // Puntos: el atributo `position` solo guarda la coordenada UV de su téxel.
    const refs = new Float32Array(MAX_GRAINS * 3);
    for (let i = 0; i < MAX_GRAINS; i++) {
      refs[i * 3] = ((i % TEX_SIZE) + 0.5) / TEX_SIZE;
      refs[i * 3 + 1] = (Math.floor(i / TEX_SIZE) + 0.5) / TEX_SIZE;
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(refs, 3));

    this.positionUniform = { value: this.gpu.getCurrentRenderTarget(this.posVar).texture };
    this.material = new THREE.PointsMaterial({
      size: 0.3,
      sizeAttenuation: true,
      map: dotTexture,
      color: '#d8b07a',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: true,
    });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uGrainPositions = this.positionUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', 'uniform highp sampler2D uGrainPositions;\n#include <common>')
        .replace(
          '#include <begin_vertex>',
          'vec3 transformed = texture2D(uGrainPositions, position.xy).xyz;'
        );
    };
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  writeCollider(i, col) {
    const d = this.colliderData;
    d[i * 4] = col.center.x;
    d[i * 4 + 1] = col.center.y;
    d[i * 4 + 2] = col.center.z;
    d[i * 4 + 3] = col.radius;
  }

  setActiveCount(count) {
    this.points.visible = count > 0;
    this.geometry.setDrawRange(0, count);
  }

  update(dt, elapsed, params, windX, windZ, turbulence, cameraPos) {
    if (!this.points.visible) return;
    for (let i = 0; i < this.dynamicColliders.length; i++) {
      this.writeCollider(this.dynamicOffset + i, this.dynamicColliders[i]);
    }
    this.colliderTex.needsUpdate = true;

    const u = this.uniforms;
    u.uDt.value = dt;
    u.uTime.value = elapsed;
    u.uCamera.value.copy(cameraPos);
    u.uWind.value.set(windX, windZ);
    u.uTurbulence.value = turbulence;
    u.uGravity.value = params.gravity * 0.15;
    u.uDrag.value = params.drag;
    u.uRestitution.value = params.restitution;

    this.gpu.compute();
    this.positionUniform.value = this.gpu.getCurrentRenderTarget(this.posVar).texture;
  }
}
