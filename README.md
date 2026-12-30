# Asedio en Tatooine — Three.js (r188)

Escena 3D interactiva en tiempo real desarrollada para el curso **Computación Gráfica 2026-II | Unidad II**.
Construida íntegramente mediante el ensamblaje jerárquico de primitivas nativas de **Three.js** y texturas procedurales con HTML5 Canvas (sin modelos externos `.glb`, `.gltf` ni `.obj`), refactorizada bajo la **arquitectura modular del Mini Motor Gráfico (Paso 16)**.

## Integrantes
- Flores Inquilla José (236028)
- Ccallo Caxi Edgar Charles (236286)
- Chile Bernedo Erik Jhanfranco (236074)

## Requisitos y ejecución

```bash
npm install
npm run dev
```

Luego abre la URL local que muestre Vite (normalmente `http://localhost:5173`).

Para compilar la versión de producción:

```bash
npm run build
npm run preview
```

## Controles
- **Mouse izquierdo / derecho / rueda:** Orbitar, desplazar y hacer zoom (modos 1 y 5).
- **Teclas `1`–`8`:**
  1. General (órbita libre)
  2. Persecución del Halcón Milenario (estribor, motor segmentado)
  3. Cabina del Caza TIE (marco octogonal, acoplada al primer caza en vuelo)
  4. Vista lateral del AT-AT (marcha IK)
  5. Gran Mos Eisley (4 distritos y edificios destruibles)
  6. Cinemática (`CatmullRomCurve3` de ~75 s por todo Tatooine)
  7. Palacio de Jabba el Hutt
  8. Gran Arena de Mos Espa (con 2 Podracers en carrera)
- **Clic en cualquier nave, edificio, monumento, Reptador Jawa o esqueleto Krayt:** Enfoque suave mediante `Raycaster`.
- **`F`:** Pilotar el Halcón Milenario / soltar los mandos. `W`/`S` o `↑`/`↓` suben y bajan, `A`/`D` o `←`/`→` giran, `Mayús` turbo, `Q` freno y `Espacio` dispara.
- **`N`:** Activar / detener el ciclo automático de día y noche (la hora también se ajusta en el panel).
- **`P`:** Pausar / reanudar la simulación.
- **`W`:** (fuera del modo piloto) Activar / desactivar el modo *wireframe* (excluye partículas, estelas y cielo).
- **Panel derecho (`lil-gui`):** Tormenta, simulación (pausa, escala de tiempo, reinicio AT-AT, **`Reparar ciudad`**, **`Derribar Caza TIE`**), visual (calidad **`Ultra / Alta / Media / Baja`**, wireframe, bloom, exposición, entorno PBR, niebla, helper de sombras) y cámara.

## Arquitectura modular (Paso 16 sobre Three.js r188)

El proyecto organiza sus responsabilidades siguiendo la separación por capas del Mini Motor Gráfico del **Paso 16**:

```text
asedio-tatooine/
├── index.html
├── package.json
├── vercel.json
├── css/
│   └── styles.css
└── js/
    ├── main.js                       # Orquestador declarativo de la escena
    ├── math/
    │   ├── Matrix4.js                # Subclase de THREE.Matrix4 + métodos estáticos del Paso 16
    │   └── DayCycle.js               # Mecánica celeste (cuaternión eje-ángulo, 15°/h)
    ├── core/
    │   ├── Object3D.js               # Subclases Object3D y Group (jerarquía parent/children)
    │   ├── Scene.js                  # Raíz del grafo de escena (niebla, entorno PBR, wireframe)
    │   ├── Geometry.js               # Clase base Geometry (BufferGeometry)
    │   └── Renderer.js               # WebGL2/Three.js, EffectComposer, Bloom, GPU y perfiles QUALITY
    ├── geometries/
    │   ├── SphereGeometry.js         # Geometría esférica del motor
    │   └── ProceduralGeometries.js   # MeshBatcher, mergeStaticMeshes, trapecios, arcos y graderíos
    ├── materials/
    │   ├── BasicMaterial.js          # Material básico ({ texture, emissive }) compatible con Three.js
    │   ├── FireMaterial.js           # Shader GLSL de fuego procedural (fBm)
    │   ├── LaserMaterial.js          # Shader GLSL de láseres HDR
    │   └── NightLights.js            # Puertas y ventanas emisivas nocturnas
    ├── objects/
    │   ├── Mesh.js                   # Mesh = Geometry + Material + Object3D
    │   ├── Environment.js            # Terreno 1200×1200, Mos Eisley (4 distritos) y soles gemelos
    │   ├── Settlements.js            # Anchorhead, Granja Lars, Krayt y Reptador Jawa
    │   ├── Landmarks.js              # Palacio de Jabba, Arena de Mos Espa, Tusken, Cápsula e Imperiales
    │   └── Vehicles.js               # Halcón Milenario, escuadrón TIE/ln y AT-AT (IK)
    ├── cameras/
    │   ├── Camera.js                 # Cámara base (target, updateViewMatrix)
    │   ├── PerspectiveCamera.js      # Cámara de perspectiva (setAspect, updateViewMatrix)
    │   └── CameraManager.js          # 8 vistas, cabina TIE, OrbitControls y Raycaster
    ├── systems/
    │   ├── Atmosphere.js             # Domo de cielo GLSL, estrellas, lunas y PMREMGenerator
    │   ├── SunShadow.js              # Volumen de sombra solar acoplado a la cámara
    │   ├── Weapons.js                # LaserPool, ImpactPool y CombatDirector
    │   ├── Destruction.js            # Escombros físicos, ondas expansivas, cráteres y reparación
    │   ├── Pilot.js                  # Modo piloto del Halcón Milenario
    │   ├── SandGPU.js                # Simulación GPGPU de hasta 25 600 granos
    │   ├── Particles.js              # Tormenta de arena multicapa
    │   └── Effects.js                # Columnas de humo y fuego persistentes
    └── utils/
        ├── TextureLoader.js          # load(url) y createColor(r,g,b,a) + re-export procedural
        ├── ProceduralTextures.js     # Texturas Canvas y bumpMaps procedurales
        └── UI.js                     # HUD, Stats, lil-gui y atajos de teclado
```

### Equivalencia conceptual Mini Motor (Paso 16) → Three.js r188

| Capa Paso 16 | Clase en este proyecto | Base Three.js | Responsabilidad |
| --- | --- | --- | --- |
| `math/Matrix4.js` | `Matrix4` | `THREE.Matrix4` | Transformaciones y operaciones matriciales |
| `core/Object3D.js` | `Object3D`, `Group` | `THREE.Object3D`, `THREE.Group` | Jerarquía espacial `parent / children` |
| `core/Scene.js` | `Scene` | `THREE.Scene` | Raíz de la escena, niebla y wireframe |
| `core/Geometry.js` | `Geometry` | `THREE.BufferGeometry` | Base de datos geométricos |
| `geometries/SphereGeometry.js` | `SphereGeometry` | `THREE.SphereGeometry` | Primitiva esférica reutilizable |
| `materials/BasicMaterial.js` | `BasicMaterial` | `THREE.MeshBasicMaterial` | Apariencia y propiedad emisiva |
| `objects/Mesh.js` | `Mesh` | `THREE.Mesh` | Objeto visible (`Geometry + Material + Object3D`) |
| `cameras/Camera.js` / `PerspectiveCamera.js` | `Camera`, `PerspectiveCamera` | `THREE.Camera`, `THREE.PerspectiveCamera` | Matrices de vista y proyección |
| `core/Renderer.js` | `Renderer` | `THREE.WebGLRenderer` + `EffectComposer` | Pipeline WebGL2, sombras, Bloom HDR y calidad |
| `utils/TextureLoader.js` | `TextureLoader` | `THREE.TextureLoader` / `THREE.DataTexture` | Carga de texturas y colores planos |

## Actualizaciones respecto a la propuesta original (Three.js r188)
- `PCFSoftShadowMap` → `THREE.PCFShadowMap` (`PCFSoftShadowMap` fue deprecado en r182; `PCFShadowMap` ya ofrece filtrado suave).
- `THREE.Clock` → `THREE.Timer` (`Clock` fue deprecado en r183; se usa `timer.connect(document)` y `timer.update(ts)`).
- `requestAnimationFrame` manual → `renderer.setAnimationLoop`.
- Luces calibradas a unidades físicas (`decay = 2`), pool fijo de `PointLight` para impactos y `HemisphereLight` moderada (desde r188 también aporta especular en PBR).
- Encapsulamiento completo del pipeline WebGL y post-procesado dentro de `js/core/Renderer.js`, manteniendo `js/main.js` declarativo y legible.
