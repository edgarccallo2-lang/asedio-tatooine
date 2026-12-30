/**
 * Material GLSL de los láseres, con el aspecto de las películas: centro claro teñido y
 * envoltura de color puro. El degradado depende del ángulo entre la normal y la vista.
 * Usa mezcla normal (no aditiva) para que el color no se lave sobre la arena iluminada.
 */
import * as THREE from 'three';

const VERTEX = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  void main() {
    vColor = instanceColor;
    mat4 m = modelViewMatrix * instanceMatrix;
    vec4 mvPosition = m * vec4(position, 1.0);
    vNormalV = mat3(m) * normal;
    vViewDir = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

// Haz: del borde (color saturado) al eje (claro y teñido, HDR).
const BEAM_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  void main() {
    float facing = max(dot(normalize(vNormalV), normalize(vViewDir)), 0.0);
    float axis = smoothstep(0.8, 1.0, facing);
    vec3 col = mix(vColor * 1.5, vColor * 2.6 + 0.4, axis);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Resplandor: envoltura translúcida que se desvanece hacia el contorno.
const GLOW_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  void main() {
    float facing = max(dot(normalize(vNormalV), normalize(vViewDir)), 0.0);
    gl_FragColor = vec4(vColor * 1.3, pow(facing, 2.2) * 0.7);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createLaserBeamMaterial() {
  return new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: BEAM_FRAGMENT });
}

export function createLaserGlowMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: GLOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
}
