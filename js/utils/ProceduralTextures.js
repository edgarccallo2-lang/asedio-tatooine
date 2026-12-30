/**
 * Generación de texturas procedurales mediante HTML5 Canvas.
 * Evita depender de archivos externos de imagen y garantiza resultados
 * reproducibles usando un generador pseudoaleatorio con semilla.
 */
import * as THREE from 'three';

/** Generador pseudoaleatorio determinista (Mulberry32). */
function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Configura espacio de color, repetición y filtrado anisotrópico. */
function configureTexture(
  canvas,
  { repeatX = 1, repeatY = 1, wrap = true, anisotropy = 8, isColor = true } = {}
) {
  const texture = new THREE.CanvasTexture(canvas);
  // En Three.js r152+ toda textura de color debe declararse en SRGBColorSpace;
  // los mapas de datos (bumpMap, roughnessMap) permanecen en NoColorSpace.
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = anisotropy;
  if (wrap) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
  }
  texture.needsUpdate = true;
  return texture;
}

/**
 * Textura de arena desértica (512×512): base ocre/dorada con ruido granular
 * por píxel, manchas cálidas y suaves ondulaciones eólicas.
 */
export function createSandTexture(repeat = 40) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(1977);

  // Degradado base entre tonos ocre y arena dorada.
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#d9a066');
  grad.addColorStop(0.5, '#cf975e');
  grad.addColorStop(1, '#c8925a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Manchas suaves para romper la uniformidad al repetirse.
  for (let i = 0; i < 42; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 28 + rng() * 68;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const bright = rng() > 0.5;
    g.addColorStop(0, bright ? 'rgba(232, 186, 128, 0.14)' : 'rgba(155, 98, 52, 0.12)');
    g.addColorStop(1, 'rgba(200, 146, 90, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ruido granular por píxel + ligeras crestas orgánicas (ripples suaves).
  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x / size) * Math.PI * 2;
      const ripple = Math.sin(ny * 6 + Math.sin(nx * 2) * 1.1) * 3.5;
      const fine = Math.sin(ny * 12 + nx * 2) * 1.5;
      const grain = (rng() - 0.5) * 22 + ripple + fine;
      data[idx] = Math.min(255, Math.max(0, data[idx] + grain));
      data[idx + 1] = Math.min(255, Math.max(0, data[idx + 1] + grain * 0.88));
      data[idx + 2] = Math.min(255, Math.max(0, data[idx + 2] + grain * 0.72));
    }
  }
  ctx.putImageData(img, 0, 0);

  return configureTexture(canvas, { repeatX: repeat, repeatY: repeat });
}

/**
 * Textura de estuco/adobe desgastado (256×256) para las edificaciones de Tatooine.
 */
export function createAdobeTexture(repeat = 2) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(327);

  ctx.fillStyle = '#d4b48c';
  ctx.fillRect(0, 0, size, size);

  // Manchas de humedad seca y polvo terracota.
  for (let i = 0; i < 65; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 34;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    const tone = rng();
    if (tone < 0.45) {
      g.addColorStop(0, 'rgba(176, 126, 86, 0.22)');
    } else if (tone < 0.8) {
      g.addColorStop(0, 'rgba(232, 208, 174, 0.20)');
    } else {
      g.addColorStop(0, 'rgba(130, 92, 62, 0.16)');
    }
    g.addColorStop(1, 'rgba(212, 180, 140, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bandas sutiles horizontales propias del revoque artesanal.
  for (let y = 0; y < size; y += 8) {
    ctx.fillStyle = `rgba(120, 86, 56, ${0.03 + rng() * 0.04})`;
    ctx.fillRect(0, y, size, 2 + rng() * 2);
  }

  // Grietas finas.
  ctx.strokeStyle = 'rgba(98, 70, 48, 0.28)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    let x = rng() * size;
    let y = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 3 + Math.floor(rng() * 5);
    for (let s = 0; s < segs; s++) {
      x += (rng() - 0.5) * 28;
      y += (rng() - 0.5) * 28;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Grano fino mineral.
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 18;
    d[i] = Math.min(255, Math.max(0, d[i] + n));
    d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n * 0.92));
    d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n * 0.85));
  }
  ctx.putImageData(img, 0, 0);

  return configureTexture(canvas, { repeatX: repeat, repeatY: repeat });
}

/**
 * Textura de paneles metálicos industriales (512×512) con paneles grandes,
 * bajo contraste y desgaste sutil (evita el aspecto de ladrillo en close-ups).
 */
export function createMetalPanelTexture(baseHex = '#9aa0a6', seed = 1138, { cells = 4, contrast = 0.5, repeat = 1 } = {}) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const step = size / cells;

  // Placas grandes con sutiles variaciones de tono.
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const shade = rng() - 0.5;
      const alpha = (0.03 + rng() * 0.08) * contrast;
      ctx.fillStyle = shade > 0 ? `rgba(255,250,240,${alpha})` : `rgba(36,40,46,${alpha})`;
      ctx.fillRect(col * step + 2, row * step + 2, step - 4, step - 4);

      // Sub-tapas de mantenimiento ocasionales.
      if (rng() > 0.45) {
        const px = col * step + 12 + rng() * (step * 0.35);
        const py = row * step + 12 + rng() * (step * 0.35);
        const pw = 18 + rng() * (step * 0.38);
        const ph = 14 + rng() * (step * 0.32);
        ctx.strokeStyle = `rgba(30, 34, 38, ${0.28 * contrast})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px, py, pw, ph);
      }
    }
  }

  // Líneas de junta limpias.
  ctx.strokeStyle = `rgba(28, 30, 34, ${0.42 * contrast})`;
  ctx.lineWidth = 2;
  for (let i = 0; i <= cells; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Vetas suaves de polvo desértico y grasa.
  for (let i = 0; i < 36; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 4 + rng() * 18;
    const h = 28 + rng() * 96;
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, 'rgba(130, 96, 62, 0)');
    g.addColorStop(0.5, rng() > 0.45 ? `rgba(110, 82, 54, ${0.12 * contrast})` : `rgba(48, 46, 44, ${0.12 * contrast})`);
    g.addColorStop(1, 'rgba(130, 96, 62, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  // Micro-ruido metálico suave.
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 9 * contrast;
    d[i] = Math.min(255, Math.max(0, d[i] + n));
    d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
    d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  return configureTexture(canvas, { repeatX: repeat, repeatY: repeat });
}

/**
 * Textura radial del casco del Halcón Milenario (1024×1024) para las tapas
 * de CylinderGeometry: base hueso, surcos concéntricos, radios cada 10°,
 * placas de sector, greebles oscuros y franjas rojo-óxido características.
 */
export function createFalconHullTexture() {
  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.49;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(7701);

  ctx.fillStyle = '#cfcabd';
  ctx.fillRect(0, 0, size, size);

  // Sectores radiales cada 10° con placas de tonos variados.
  const rings = [0.22, 0.4, 0.58, 0.76, 0.9, 1.0];
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const r0 = rings[ri] * maxR;
    const r1 = rings[ri + 1] * maxR;
    for (let deg = 0; deg < 360; deg += 10) {
      const a0 = (deg * Math.PI) / 180;
      const a1 = ((deg + 10) * Math.PI) / 180;
      const tone = rng();
      if (tone > 0.72) {
        ctx.fillStyle = 'rgba(244, 240, 230, 0.25)';
      } else if (tone < 0.25) {
        ctx.fillStyle = 'rgba(110, 106, 98, 0.22)';
      } else {
        continue;
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r1, a0, a1);
      ctx.arc(cx, cy, r0, a1, a0, true);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Marcas rojo-óxido características y paneles gris pizarra de mantenimiento.
  ctx.fillStyle = 'rgba(104, 106, 110, 0.72)';
  const slateSectors = [
    [0.24, 0.56, 70, 92],
    [0.42, 0.74, 232, 250],
    [0.24, 0.4, 315, 340],
  ];
  for (const [r0f, r1f, d0, d1] of slateSectors) {
    ctx.beginPath();
    ctx.arc(cx, cy, r1f * maxR, (d0 * Math.PI) / 180, (d1 * Math.PI) / 180);
    ctx.arc(cx, cy, r0f * maxR, (d1 * Math.PI) / 180, (d0 * Math.PI) / 180, true);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(143, 71, 57, 0.82)';
  const redSectors = [
    [0.58, 0.88, 25, 42],
    [0.42, 0.72, 185, 200],
    [0.74, 0.96, 150, 175],
    [0.62, 0.82, 300, 315],
  ];
  for (const [r0f, r1f, d0, d1] of redSectors) {
    ctx.beginPath();
    ctx.arc(cx, cy, r1f * maxR, (d0 * Math.PI) / 180, (d1 * Math.PI) / 180);
    ctx.arc(cx, cy, r0f * maxR, (d1 * Math.PI) / 180, (d0 * Math.PI) / 180, true);
    ctx.closePath();
    ctx.fill();
  }

  // Surcos concéntricos más marcados para realzar bajo luz rasante.
  ctx.strokeStyle = 'rgba(42, 40, 36, 0.58)';
  ctx.lineWidth = 4;
  for (const rf of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, rf * maxR, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Líneas radiales cada 10°.
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(48, 44, 40, 0.48)';
  for (let deg = 0; deg < 360; deg += 10) {
    const a = (deg * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 0.16 * maxR, cy + Math.sin(a) * 0.16 * maxR);
    ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
    ctx.stroke();
  }

  // Hollín marcado alrededor de los 6 respiraderos traseros del motor.
  for (let i = 0; i < 6; i++) {
    const a = ((150 + i * 12) * Math.PI) / 180;
    const vx = cx + Math.cos(a) * maxR * 0.72;
    const vy = cy + Math.sin(a) * maxR * 0.72;
    const sg = ctx.createRadialGradient(vx, vy, 8, vx, vy, 54);
    sg.addColorStop(0, 'rgba(32, 28, 24, 0.65)');
    sg.addColorStop(1, 'rgba(32, 28, 24, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(vx, vy, 54, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#312f2c';
    ctx.beginPath();
    ctx.arc(vx, vy, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6f6b64';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // Vetas radiales de suciedad / hollín de combate.
  for (let i = 0; i < 55; i++) {
    const a = rng() * Math.PI * 2;
    const r0 = (0.2 + rng() * 0.5) * maxR;
    const r1 = r0 + (0.08 + rng() * 0.25) * maxR;
    const x0 = cx + Math.cos(a) * r0;
    const y0 = cy + Math.sin(a) * r0;
    const x1 = cx + Math.cos(a) * r1;
    const y1 = cy + Math.sin(a) * r1;
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(62, 52, 42, 0)');
    g.addColorStop(0.45, 'rgba(62, 52, 42, 0.18)');
    g.addColorStop(1, 'rgba(62, 52, 42, 0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 8 + rng() * 18;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  return configureTexture(canvas, { repeatX: 1, repeatY: 1, wrap: false });
}

/**
 * Textura de orugas metálicas con eslabones repetidos para el Reptador Jawa.
 */
export function createTrackTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#26211e';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 24) {
    ctx.fillStyle = '#3b332d';
    ctx.fillRect(6, y + 3, size - 12, 16);
    ctx.fillStyle = '#181412';
    ctx.fillRect(0, y, size, 4);
  }
  ctx.fillStyle = '#4c4239';
  ctx.fillRect(size * 0.45, 0, size * 0.1, size);

  return configureTexture(canvas, { repeatX: 1, repeatY: 3 });
}

/**
 * Textura de nube volumétrica suave (128×128) compuesta por varias manchas
 * radiales superpuestas para la capa de polvo de la tormenta y columnas de humo.
 */
export function createDustCloudTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(9941);

  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;

  for (let i = 0; i < 11; i++) {
    const ox = cx + (rng() - 0.5) * 38;
    const oy = cy + (rng() - 0.5) * 38;
    const r = 24 + rng() * 32;
    const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, r);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.32)');
    g.addColorStop(0.55, 'rgba(255, 246, 232, 0.14)');
    g.addColorStop(1.0, 'rgba(255, 240, 220, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(canvas, { wrap: false });
}

/**
 * Textura de paneles solares hexagonales para los Cazas TIE (256×256):
 * fondo negro azulado con nervaduras radiales y rejilla fotovoltaica.
 */
export function createTiePanelTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#161a20';
  ctx.fillRect(0, 0, size, size);

  // Micro-rejilla fotovoltaica plateada sutil.
  ctx.strokeStyle = 'rgba(130, 146, 168, 0.28)';
  ctx.lineWidth = 1;
  const step = 12;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Bandas horizontales características de los colectores solares TIE.
  ctx.strokeStyle = 'rgba(92, 106, 124, 0.42)';
  ctx.lineWidth = 2;
  for (const y of [size * 0.34, size * 0.66]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Nervaduras radiales características del panel TIE.
  const cx = size / 2;
  const cy = size / 2;
  ctx.strokeStyle = '#5f6873';
  ctx.lineWidth = 5;
  for (let k = 0; k < 6; k++) {
    const angle = (k * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * size * 0.65, cy + Math.sin(angle) * size * 0.65);
    ctx.stroke();
  }

  // Anillo estructural central.
  ctx.fillStyle = '#4e5660';
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2b3038';
  ctx.lineWidth = 3;
  ctx.stroke();

  return configureTexture(canvas, { repeatX: 1, repeatY: 1, wrap: false });
}

/**
 * Mapa de relieve (bumpMap) para la arena de Tatooine (512×512).
 * Usa NoColorSpace para representar alturas relativas bajo luz rasante.
 */
export function createSandBumpTexture(repeat = 38) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(1978);

  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x / size) * Math.PI * 2;
      const wave =
        Math.sin(ny * 8 + Math.sin(nx * 2) * 1.4) * 46 +
        Math.sin(ny * 16 + nx * 3) * 22;
      const grain = (rng() - 0.5) * 40;
      const v = Math.min(255, Math.max(0, 128 + wave + grain));
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return configureTexture(canvas, { repeatX: repeat, repeatY: repeat, isColor: false });
}

/**
 * Mapa de relieve (bumpMap) de estuco/plastoid poroso para edificaciones (256×256).
 */
export function createAdobeBumpTexture(repeat = 2) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(328);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 80; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 8 + rng() * 28;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    const bright = rng() > 0.5;
    g.addColorStop(0, bright ? 'rgba(210,210,210,0.35)' : 'rgba(50,50,50,0.35)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(25,25,25,0.55)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 12; i++) {
    let x = rng() * size;
    let y = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      x += (rng() - 0.5) * 26;
      y += (rng() - 0.5) * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 34;
    const v = Math.min(255, Math.max(0, d[i] + n));
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);

  return configureTexture(canvas, { repeatX: repeat, repeatY: repeat, isColor: false });
}

/**
 * Textura de blindaje del AT-AT (512×512) fiel a la imagen de referencia:
 * gris imperial claro desgastado (#c3c6c4), juntas finas oscuras, remaches,
 * escotillas biseladas, rejillas de ventilación y suaves chorreones de óxido/hollín.
 */
export function createATATPanelTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(1980);

  ctx.fillStyle = '#c3c6c4';
  ctx.fillRect(0, 0, size, size);

  const cols = 4;
  const rows = 4;
  const stepX = size / cols;
  const stepY = size / rows;

  // Variación sutil por plancha de duracero.
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = rng() - 0.5;
      ctx.fillStyle = shade > 0 ? 'rgba(245,246,244,0.16)' : 'rgba(90,95,98,0.14)';
      ctx.fillRect(c * stepX + 2, r * stepY + 2, stepX - 4, stepY - 4);

      // Escotillas o paneles de inspección biselados.
      if (rng() > 0.4) {
        const px = c * stepX + 14 + rng() * 24;
        const py = r * stepY + 14 + rng() * 24;
        const pw = 28 + rng() * 44;
        const ph = 22 + rng() * 40;
        ctx.strokeStyle = 'rgba(54, 58, 62, 0.52)';
        ctx.lineWidth = 2;
        ctx.strokeRect(px, py, pw, ph);
        ctx.strokeStyle = 'rgba(240, 242, 240, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
      }

      // Remaches sutiles en esquinas de cada placa.
      ctx.fillStyle = 'rgba(72, 76, 80, 0.45)';
      for (const [rx, ry] of [[8, 8], [stepX - 8, 8], [8, stepY - 8], [stepX - 8, stepY - 8]]) {
        ctx.beginPath();
        ctx.arc(c * stepX + rx, r * stepY + ry, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Juntas finas principales.
  ctx.strokeStyle = 'rgba(48, 52, 56, 0.62)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i <= cols; i++) {
    ctx.beginPath();
    ctx.moveTo(i * stepX, 0);
    ctx.lineTo(i * stepX, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i * stepY);
    ctx.lineTo(size, i * stepY);
    ctx.stroke();
  }

  // Rejillas de ventilación inferiores.
  ctx.fillStyle = 'rgba(62, 66, 70, 0.55)';
  for (let vx = 32; vx < size - 32; vx += 96) {
    for (let s = 0; s < 4; s++) {
      ctx.fillRect(vx, size - 48 + s * 8, 42, 4);
    }
  }

  // Chorreones verticales de desgaste, óxido suave y hollín.
  for (let i = 0; i < 48; i++) {
    const x = rng() * size;
    const y = rng() * (size * 0.75);
    const w = 3 + rng() * 11;
    const h = 36 + rng() * 110;
    const g = ctx.createLinearGradient(x, y, x, y + h);
    const isRust = rng() > 0.55;
    g.addColorStop(0, isRust ? 'rgba(118, 92, 68, 0.24)' : 'rgba(62, 66, 70, 0.22)');
    g.addColorStop(1, 'rgba(120, 110, 98, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  // Manchas de desgaste y polvo arenoso en la parte baja.
  const dust = ctx.createLinearGradient(0, size * 0.72, 0, size);
  dust.addColorStop(0, 'rgba(154, 134, 108, 0)');
  dust.addColorStop(1, 'rgba(154, 134, 108, 0.22)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);

  return configureTexture(canvas, { repeatX: 1, repeatY: 1 });
}

/**
 * Mapa de relieve (bumpMap) del blindaje del AT-AT (512×512).
 */
export function createATATBumpTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(1981);

  ctx.fillStyle = '#909090';
  ctx.fillRect(0, 0, size, size);

  const step = size / 4;
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }

  // Escotillas en relieve y remaches hundidos.
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (rng() > 0.4) {
        const px = c * step + 18;
        const py = r * step + 18;
        ctx.fillStyle = '#b4b4b4';
        ctx.fillRect(px, py, 48, 36);
        ctx.strokeStyle = '#303030';
        ctx.lineWidth = 2;
        ctx.strokeRect(px, py, 48, 36);
      }
      ctx.fillStyle = '#404040';
      for (const [rx, ry] of [[8, 8], [step - 8, 8], [8, step - 8], [step - 8, step - 8]]) {
        ctx.beginPath();
        ctx.arc(c * step + rx, r * step + ry, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Rejillas inferiores hundidas.
  ctx.fillStyle = '#1c1c1c';
  for (let vx = 32; vx < size - 32; vx += 96) {
    for (let s = 0; s < 4; s++) {
      ctx.fillRect(vx, size - 48 + s * 8, 42, 4);
    }
  }

  return configureTexture(canvas, { repeatX: 1, repeatY: 1, isColor: false });
}

/**
 * Mapa de relieve (bumpMap) radial para las tapas del Halcón Milenario (1024×1024).
 */
export function createFalconBumpTexture() {
  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.49;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(7702);

  ctx.fillStyle = '#8e8e8e';
  ctx.fillRect(0, 0, size, size);

  const rings = [0.22, 0.4, 0.58, 0.76, 0.9, 1.0];
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const r0 = rings[ri] * maxR;
    const r1 = rings[ri + 1] * maxR;
    for (let deg = 0; deg < 360; deg += 10) {
      const a0 = (deg * Math.PI) / 180;
      const a1 = ((deg + 10) * Math.PI) / 180;
      const shade = Math.floor(116 + rng() * 54);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r1, a0, a1);
      ctx.arc(cx, cy, r0, a1, a0, true);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#1e1e1e';
  ctx.lineWidth = 5;
  for (const rf of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, rf * maxR, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  for (let deg = 0; deg < 360; deg += 10) {
    const a = (deg * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 0.16 * maxR, cy + Math.sin(a) * 0.16 * maxR);
    ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
    ctx.stroke();
  }

  return configureTexture(canvas, { repeatX: 1, repeatY: 1, wrap: false, isColor: false });
}

/**
 * Textura de blindaje oxidado para el Reptador de las arenas Jawa (512×512):
 * marrón óxido profundo (#633f2d), costillas verticales, vetas naranja (#965936)
 * y polvo arenoso acumulado en la parte inferior.
 */
export function createRustHullTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(4411);

  ctx.fillStyle = '#633f2d';
  ctx.fillRect(0, 0, size, size);

  // Costillas verticales y planchas remachadas.
  for (let x = 0; x < size; x += 42) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(42,24,16,0.28)' : 'rgba(130,78,48,0.18)';
    ctx.fillRect(x + 2, 0, 38, size);
    ctx.fillStyle = 'rgba(28, 16, 10, 0.55)';
    ctx.fillRect(x, 0, 3, size);
  }

  // Bandas horizontales de junta.
  ctx.fillStyle = 'rgba(28, 16, 10, 0.45)';
  for (let y = 0; y < size; y += 96) {
    ctx.fillRect(0, y, size, 4);
  }

  // Vetas de óxido naranja y escurrimientos oscuros.
  for (let i = 0; i < 65; i++) {
    const x = rng() * size;
    const y = rng() * size * 0.7;
    const w = 6 + rng() * 20;
    const h = 40 + rng() * 140;
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, rng() > 0.35 ? 'rgba(150, 89, 54, 0.38)' : 'rgba(48, 28, 18, 0.36)');
    g.addColorStop(1, 'rgba(99, 63, 45, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  // Polvo del desierto acumulado en la franja inferior.
  const dust = ctx.createLinearGradient(0, size * 0.65, 0, size);
  dust.addColorStop(0, 'rgba(182, 142, 98, 0)');
  dust.addColorStop(1, 'rgba(182, 142, 98, 0.55)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, size * 0.65, size, size * 0.35);

  return configureTexture(canvas, { repeatX: 1, repeatY: 1 });
}

/**
 * Mapa de relieve (bumpMap) para el casco oxidado del Reptador Jawa (512×512).
 */
export function createRustBumpTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(4412);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 42) {
    ctx.fillStyle = '#b8b8b8';
    ctx.fillRect(x + 3, 0, 5, size);
    ctx.fillStyle = '#252525';
    ctx.fillRect(x, 0, 3, size);
  }
  for (let y = 0; y < size; y += 96) {
    ctx.fillStyle = '#222222';
    ctx.fillRect(0, y, size, 4);
  }

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 32;
    const v = Math.min(255, Math.max(0, d[i] + n));
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);

  return configureTexture(canvas, { repeatX: 1, repeatY: 1, isColor: false });
}

/**
 * Textura radial suave (64×64) con degradado alfa para partículas de arena, chispas y humo.
 */
export function createSoftDotTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size / 2;
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.35, 'rgba(255, 245, 225, 0.72)');
  g.addColorStop(0.7, 'rgba(255, 232, 200, 0.22)');
  g.addColorStop(1.0, 'rgba(255, 225, 190, 0.0)');

  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  return configureTexture(canvas, { wrap: false });
}

/**
 * Textura de piedra desgastada para el Palacio de Jabba y la Arena de Mos Espa (512×512):
 * tonos gris-topo / arenisca pálida (#8b7b6b / #726356) con hiladas y erosión eólica.
 */
export function createPalaceStoneTexture(repeat = 2) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(6101);

  ctx.fillStyle = '#8b7b6b';
  ctx.fillRect(0, 0, size, size);

  // Hiladas horizontales de sillares grandes.
  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 4 + (r % 2);
    const colW = size / cols;
    for (let c = 0; c < cols; c++) {
      const shade = (rng() - 0.5) * 0.22;
      ctx.fillStyle = shade > 0 ? `rgba(218, 202, 182, ${shade})` : `rgba(52, 42, 34, ${-shade})`;
      ctx.fillRect(c * colW + 2, y + 2, colW - 4, rowH - 4);
    }
    ctx.fillStyle = 'rgba(46, 36, 28, 0.35)';
    ctx.fillRect(0, y, size, 3);
  }

  // Vetas verticales de erosión y hollín.
  for (let i = 0; i < 60; i++) {
    const x = rng() * size;
    const y = rng() * (size * 0.8);
    const w = 6 + rng() * 18;
    const h = 40 + rng() * 140;
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, 'rgba(62, 50, 40, 0.26)');
    g.addColorStop(1, 'rgba(139, 123, 107, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  // Polvo arenoso acumulado hacia la base.
  const dust = ctx.createLinearGradient(0, size * 0.7, 0, size);
  dust.addColorStop(0, 'rgba(196, 166, 126, 0)');
  dust.addColorStop(1, 'rgba(196, 166, 126, 0.38)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, size * 0.7, size, size * 0.3);

  return configureTexture(canvas, { repeatX: repeat, repeatY: repeat });
}

/**
 * Mapa de relieve (bumpMap) para sillares y muros del Palacio y la Arena (512×512).
 */
export function createPalaceBumpTexture(repeat = 2) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(6102);

  ctx.fillStyle = '#8a8a8a';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    ctx.fillStyle = '#2c2c2c';
    ctx.fillRect(0, y, size, 4);
    const cols = 4 + (r % 2);
    const colW = size / cols;
    for (let c = 0; c < cols; c++) {
      const shade = Math.floor(110 + rng() * 52);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(c * colW + 4, y + 5, colW - 8, rowH - 8);
    }
  }

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 30;
    const v = Math.min(255, Math.max(0, d[i] + n));
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);

  return configureTexture(canvas, { repeatX: repeat, repeatY: repeat, isColor: false });
}

/**
 * Textura de piel de bantha / tela burda oscura para tiendas urtya Tusken (256×256).
 */
export function createHideTentTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(7211);

  ctx.fillStyle = '#3a2e26';
  ctx.fillRect(0, 0, size, size);

  // Parches cosidos en tonos pardo oscuro y carbón.
  for (let i = 0; i < 24; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 32 + rng() * 58;
    const h = 28 + rng() * 52;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(79, 64, 52, 0.45)' : 'rgba(34, 26, 22, 0.45)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(116, 94, 74, 0.42)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
  }
  ctx.setLineDash([]);

  // Polvo arenoso en el borde inferior de la tienda.
  const dust = ctx.createLinearGradient(0, size * 0.65, 0, size);
  dust.addColorStop(0, 'rgba(176, 138, 96, 0)');
  dust.addColorStop(1, 'rgba(176, 138, 96, 0.52)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, size * 0.65, size, size * 0.35);

  return configureTexture(canvas, { repeatX: 1, repeatY: 1 });
}

/**
 * Marca radial de chamuscado / cráter con alfa suave para impactos y explosiones (128×128).
 */
export function createScorchTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;

  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(cx, cx, 4, cx, cx, cx * 0.95);
  g.addColorStop(0.0, 'rgba(16, 12, 10, 0.94)');
  g.addColorStop(0.32, 'rgba(32, 24, 18, 0.78)');
  g.addColorStop(0.68, 'rgba(66, 48, 34, 0.38)');
  g.addColorStop(1.0, 'rgba(84, 62, 42, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  return configureTexture(canvas, { wrap: false });
}
