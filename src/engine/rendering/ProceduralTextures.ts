import * as THREE from 'three';
import { mulberry32 } from '../../utils/MathUtils';

export interface ProceduralTextureSet {
  map: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  return tex;
}

/** Generate subtle normal map from height array */
function heightToNormalCanvas(heights: Float32Array, size: number, strength = 2.0): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = heights[y * size + ((x - 1 + size) % size)];
      const r = heights[y * size + ((x + 1) % size)];
      const u = heights[((y - 1 + size) % size) * size + x];
      const d = heights[((y + 1) % size) * size + x];
      const dx = (l - r) * strength;
      const dy = (u - d) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export class ProceduralTextures {
  static createAsphaltRoad(anisotropy: number, withMarkings = true): ProceduralTextureSet {
    const size = 512;
    const rng = mulberry32(101);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    ctx.fillStyle = '#33363b';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, 0, size, size);

    const heights = new Float32Array(size * size);
    // Subtle asphalt aggregate grain with 6-lane tire wear tracks
    const img = ctx.getImageData(0, 0, size, size);
    const rImg = rCtx.getImageData(0, 0, size, size);
    for (let i = 0; i < size * size; i++) {
      const g = (rng() - 0.5) * 20;
      const p = i * 4;
      const x = i % size;
      // Realistic subtle wear tracks along the 6 lanes
      const track = Math.sin((x / size) * Math.PI * 12) * 3.8;
      const base = 49 + g + track;
      img.data[p] = Math.max(20, Math.min(92, base));
      img.data[p + 1] = Math.max(22, Math.min(96, base + 2));
      img.data[p + 2] = Math.max(26, Math.min(102, base + 5));
      img.data[p + 3] = 255;

      const rv = Math.max(115, Math.min(242, 198 + g * 1.4 - track * 4));
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;

      heights[i] = (g / 20) * 0.5 + 0.5;
    }
    ctx.putImageData(img, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    if (withMarkings) {
      // Wide outer shoulder edge solid white lines
      ctx.fillStyle = 'rgba(235, 234, 228, 0.88)';
      ctx.fillRect(14, 0, 7, size);
      ctx.fillRect(size - 21, 0, 7, size);

      // Subtle darker median strip between opposing carriageways
      ctx.fillStyle = 'rgba(30, 33, 38, 0.45)';
      ctx.fillRect(size / 2 - 14, 0, 28, size);

      // Center double amber solid lines (divided boulevard median)
      ctx.fillStyle = 'rgba(229, 178, 72, 0.94)';
      ctx.fillRect(size / 2 - 10, 0, 5, size);
      ctx.fillRect(size / 2 + 5, 0, 5, size);

      // 6-lane dashed white lane dividers (2 dashed lines per side = 3 wide lanes each way)
      ctx.fillStyle = 'rgba(228, 228, 222, 0.80)';
      const lanes = [size * 0.175, size * 0.33, size * 0.67, size * 0.825];
      for (const lx of lanes) {
        for (let y = 18; y < size; y += 96) {
          ctx.fillRect(lx - 2.5, y, 5, 48);
        }
      }
    }

    const normalCanvas = heightToNormalCanvas(heights, size, 1.25);
    return {
      map: finalizeTexture(canvas, true, anisotropy, 1, 1),
      normalMap: finalizeTexture(normalCanvas, false, anisotropy, 1, 1),
      roughnessMap: finalizeTexture(roughCanvas, false, anisotropy, 1, 1),
    };
  }

  static createConcreteSidewalk(anisotropy: number): ProceduralTextureSet {
    const size = 256;
    const rng = mulberry32(202);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#c9c4ba';
    ctx.fillRect(0, 0, size, size);

    const heights = new Float32Array(size * size);
    const img = ctx.getImageData(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const seam = x % 64 < 2 || y % 64 < 2;
        const noise = (rng() - 0.5) * 14;
        const base = seam ? 152 : 204 + noise;
        const p = i * 4;
        img.data[p] = Math.max(0, Math.min(255, base));
        img.data[p + 1] = Math.max(0, Math.min(255, base - 4));
        img.data[p + 2] = Math.max(0, Math.min(255, base - 10));
        img.data[p + 3] = 255;
        heights[i] = seam ? 0.15 : 0.75 + noise * 0.01;
      }
    }
    ctx.putImageData(img, 0, 0);
    return {
      map: finalizeTexture(canvas, true, anisotropy, 1, 1),
      normalMap: finalizeTexture(heightToNormalCanvas(heights, size, 1.8), false, anisotropy, 1, 1),
    };
  }

  static createTerrainDetail(anisotropy: number): ProceduralTextureSet {
    const size = 256;
    const rng = mulberry32(303);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const heights = new Float32Array(size * size);
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const ripple = Math.sin(x * 0.14 + Math.sin(y * 0.08) * 1.5) * 6;
        const grain = (rng() - 0.5) * 18;
        const v = Math.max(210, Math.min(255, 236 + ripple + grain * 0.5));
        const p = i * 4;
        img.data[p] = v;
        img.data[p + 1] = v;
        img.data[p + 2] = v;
        img.data[p + 3] = 255;
        heights[i] = 0.5 + (ripple + grain) / 48;
      }
    }
    ctx.putImageData(img, 0, 0);
    return {
      map: finalizeTexture(canvas, true, anisotropy, 1, 1),
      normalMap: finalizeTexture(heightToNormalCanvas(heights, size, 1.4), false, anisotropy, 1, 1),
    };
  }

  /** Art-Deco coastal building facade with crisp stucco, balconies, reflective windows & night lights */
  static createArtDecoFacade(
    anisotropy: number,
    seed: number,
    wallHex: string,
    accentHex: string,
  ): ProceduralTextureSet {
    const size = 512;
    const rng = mulberry32(seed);
    const colorC = document.createElement('canvas');
    colorC.width = size;
    colorC.height = size;
    const ctx = colorC.getContext('2d')!;

    const roughC = document.createElement('canvas');
    roughC.width = size;
    roughC.height = size;
    const rCtx = roughC.getContext('2d')!;

    const emisC = document.createElement('canvas');
    emisC.width = size;
    emisC.height = size;
    const eCtx = emisC.getContext('2d')!;

    // Stucco base (matte)
    ctx.fillStyle = wallHex;
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, size, size);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    // Subtle horizontal Art-Deco plaster bands
    const rows = 8;
    const cols = 4;
    const rowH = size / rows;
    const colW = size / cols;

    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      // Floor ledge band
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, y + rowH - 8, size, 8);
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, y + rowH - 12, size, 4);

      for (let c = 0; c < cols; c++) {
        const x = c * colW;
        const winX = x + colW * 0.16;
        const winY = y + rowH * 0.18;
        const winW = colW * 0.68;
        const winH = rowH * 0.56;

        // Window frame shadow
        ctx.fillStyle = 'rgba(20, 26, 36, 0.25)';
        ctx.fillRect(winX - 3, winY - 3, winW + 6, winH + 6);

        // Reflective tinted coastal glass
        const glassGrad = ctx.createLinearGradient(winX, winY, winX + winW, winY + winH);
        glassGrad.addColorStop(0, '#2a4a5e');
        glassGrad.addColorStop(0.5, '#193142');
        glassGrad.addColorStop(1, '#10202b');
        ctx.fillStyle = glassGrad;
        ctx.fillRect(winX, winY, winW, winH);

        // Mullions
        ctx.fillStyle = '#e5e2dc';
        ctx.fillRect(winX + winW * 0.5 - 2, winY, 4, winH);

        // Glossy roughness on glass panes
        rCtx.fillStyle = '#1f1f1f';
        rCtx.fillRect(winX, winY, winW, winH);

        // Warm lit apartments for night emissive map
        if (rng() > 0.36) {
          const warm = rng() > 0.35 ? '#ffd08a' : '#bfe3f7';
          eCtx.fillStyle = warm;
          eCtx.fillRect(winX + 2, winY + 2, winW - 4, winH - 4);
        }
      }
    }

    return {
      map: finalizeTexture(colorC, true, anisotropy, 1, 1),
      roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 1),
      emissiveMap: finalizeTexture(emisC, true, anisotropy, 1, 1),
    };
  }

  /** High-rise glass curtain wall tower facade */
  static createGlassTowerFacade(anisotropy: number, seed: number): ProceduralTextureSet {
    const size = 512;
    const rng = mulberry32(seed);
    const colorC = document.createElement('canvas');
    colorC.width = size;
    colorC.height = size;
    const ctx = colorC.getContext('2d')!;

    const roughC = document.createElement('canvas');
    roughC.width = size;
    roughC.height = size;
    const rCtx = roughC.getContext('2d')!;

    const emisC = document.createElement('canvas');
    emisC.width = size;
    emisC.height = size;
    const eCtx = emisC.getContext('2d')!;

    ctx.fillStyle = '#1b2c38';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#202020';
    rCtx.fillRect(0, 0, size, size);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    const rows = 12;
    const cols = 6;
    const rh = size / rows;
    const cw = size / cols;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const y = r * rh;
        const shade = Math.floor(28 + rng() * 34);
        ctx.fillStyle = `rgb(${shade}, ${shade + 28}, ${shade + 48})`;
        ctx.fillRect(x + 3, y + 3, cw - 6, rh - 6);
        if (rng() > 0.45) {
          eCtx.fillStyle = rng() > 0.25 ? '#b8d7eb' : '#ffe0ad';
          eCtx.fillRect(x + 5, y + 6, cw - 10, rh - 12);
        }
      }
      // Spandrel metal beam
      ctx.fillStyle = '#33414e';
      ctx.fillRect(0, r * rh, size, 6);
      rCtx.fillStyle = '#808080';
      rCtx.fillRect(0, r * rh, size, 6);
    }

    return {
      map: finalizeTexture(colorC, true, anisotropy, 1, 1),
      roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 1),
      emissiveMap: finalizeTexture(emisC, true, anisotropy, 1, 1),
    };
  }

  /** Soft radial contact shadow texture for grounded vehicle & props */
  static createContactShadow(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
    grad.addColorStop(0, 'rgba(0,0,0,0.65)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.shared = true;
    return tex;
  }

  /** Ocean water normal map for animated turquoise waves */
  static createWaterNormal(anisotropy: number): THREE.CanvasTexture {
    const size = 256;
    const heights = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        heights[y * size + x] =
          0.5 +
          Math.sin(u * 3 + v * 2) * 0.14 +
          Math.cos(u * 5 - v * 4) * 0.09 +
          Math.sin(v * 7 + u) * 0.06;
      }
    }
    return finalizeTexture(heightToNormalCanvas(heights, size, 2.6), false, anisotropy, 16, 16);
  }
}
