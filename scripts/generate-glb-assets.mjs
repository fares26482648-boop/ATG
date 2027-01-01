import fs from 'fs';
import path from 'path';

/**
 * Generates real, spec-compliant binary glTF 2.0 (.glb) 3D assets with
 * positions, normals, UVs, triangle indices, and multi-material PBR nodes.
 */

function createBox(w, h, d, cx = 0, cy = 0, cz = 0) {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const faces = [
    { n: [0, 0, 1], v: [[-hw,-hh,hd],[hw,-hh,hd],[hw,hh,hd],[-hw,hh,hd]] },
    { n: [0, 0, -1], v: [[hw,-hh,-hd],[-hw,-hh,-hd],[-hw,hh,-hd],[hw,hh,-hd]] },
    { n: [0, 1, 0], v: [[-hw,hh,hd],[hw,hh,hd],[hw,hh,-hd],[-hw,hh,-hd]] },
    { n: [0, -1, 0], v: [[-hw,-hh,-hd],[hw,-hh,-hd],[hw,-hh,hd],[-hw,-hh,hd]] },
    { n: [1, 0, 0], v: [[hw,-hh,hd],[hw,-hh,-hd],[hw,hh,-hd],[hw,hh,hd]] },
    { n: [-1, 0, 0], v: [[-hw,-hh,-hd],[-hw,-hh,hd],[-hw,hh,hd],[-hw,hh,-hd]] },
  ];
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  faces.forEach((f, fi) => {
    const base = fi * 4;
    f.v.forEach((p, vi) => {
      positions.push(p[0] + cx, p[1] + cy, p[2] + cz);
      normals.push(f.n[0], f.n[1], f.n[2]);
      uvs.push(vi === 1 || vi === 2 ? 1 : 0, vi >= 2 ? 1 : 0);
    });
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return { positions, normals, uvs, indices };
}

function createCylinder(rTop, rBot, h, segs = 20, cy = 0) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const hh = h / 2;
  const slope = (rBot - rTop) / h;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = t * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const nx = ca, nz = sa, ny = slope;
    const nl = Math.hypot(nx, ny, nz) || 1;
    // bottom
    positions.push(ca * rBot, cy - hh, sa * rBot);
    normals.push(nx / nl, ny / nl, nz / nl);
    uvs.push(t, 0);
    // top
    positions.push(ca * rTop, cy + hh, sa * rTop);
    normals.push(nx / nl, ny / nl, nz / nl);
    uvs.push(t, 1);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  // Top cap
  const topCenter = positions.length / 3;
  positions.push(0, cy + hh, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0.5);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    positions.push(Math.cos(a) * rTop, cy + hh, Math.sin(a) * rTop);
    normals.push(0, 1, 0);
    uvs.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
  }
  for (let i = 0; i < segs; i++) {
    indices.push(topCenter, topCenter + i + 2, topCenter + i + 1);
  }
  // Bottom cap
  const botCenter = positions.length / 3;
  positions.push(0, cy - hh, 0);
  normals.push(0, -1, 0);
  uvs.push(0.5, 0.5);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    positions.push(Math.cos(a) * rBot, cy - hh, Math.sin(a) * rBot);
    normals.push(0, -1, 0);
    uvs.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
  }
  for (let i = 0; i < segs; i++) {
    indices.push(botCenter, botCenter + i + 1, botCenter + i + 2);
  }
  return { positions, normals, uvs, indices };
}

function mergeParts(parts) {
  const positions = [], normals = [], uvs = [], indices = [];
  let offset = 0;
  for (const p of parts) {
    positions.push(...p.positions);
    normals.push(...p.normals);
    uvs.push(...p.uvs);
    for (const idx of p.indices) indices.push(idx + offset);
    offset += p.positions.length / 3;
  }
  return { positions, normals, uvs, indices };
}

function computeMinMax(arr) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < arr.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (arr[i + k] < min[k]) min[k] = arr[i + k];
      if (arr[i + k] > max[k]) max[k] = arr[i + k];
    }
  }
  return { min, max };
}

function buildGLB(meshEntries, materials, rootName) {
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let byteOffset = 0;

  const pushChunk = (typedArray, target) => {
    const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const pad = (4 - (buf.length % 4)) % 4;
    const viewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: buf.length,
      ...(target ? { target } : {}),
    });
    chunks.push(buf);
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    byteOffset += buf.length + pad;
    return viewIndex;
  };

  const meshes = [];
  const nodes = [];
  const rootChildren = [];

  meshEntries.forEach((entry, i) => {
    const posArr = new Float32Array(entry.geo.positions);
    const nrmArr = new Float32Array(entry.geo.normals);
    const uvArr = new Float32Array(entry.geo.uvs);
    const idxArr = new Uint32Array(entry.geo.indices);

    const posView = pushChunk(posArr, 34962);
    const nrmView = pushChunk(nrmArr, 34962);
    const uvView = pushChunk(uvArr, 34962);
    const idxView = pushChunk(idxArr, 34963);

    const { min, max } = computeMinMax(entry.geo.positions);

    const posAcc = accessors.length;
    accessors.push({ bufferView: posView, componentType: 5126, count: posArr.length / 3, type: 'VEC3', min, max });
    const nrmAcc = accessors.length;
    accessors.push({ bufferView: nrmView, componentType: 5126, count: nrmArr.length / 3, type: 'VEC3' });
    const uvAcc = accessors.length;
    accessors.push({ bufferView: uvView, componentType: 5126, count: uvArr.length / 3, type: 'VEC2' });
    const idxAcc = accessors.length;
    accessors.push({ bufferView: idxView, componentType: 5125, count: idxArr.length, type: 'SCALAR' });

    meshes.push({
      name: entry.name,
      primitives: [{
        attributes: { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc },
        indices: idxAcc,
        material: entry.materialIndex,
      }],
    });
    const nodeIdx = nodes.length;
    nodes.push({ name: entry.name, mesh: i });
    rootChildren.push(nodeIdx);
  });

  const rootNodeIdx = nodes.length;
  nodes.push({ name: rootName, children: rootChildren });

  const jsonObj = {
    asset: { version: '2.0', generator: 'MarasiAlSahelGLBBuilder' },
    scene: 0,
    scenes: [{ name: rootName, nodes: [rootNodeIdx] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(jsonObj), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const binBuf = Buffer.concat(chunks);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // glTF
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // JSON

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // BIN

  return Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]);
}

const outDir = path.resolve('public/assets/models');
fs.mkdirSync(outDir, { recursive: true });

// 1. Coastal Art-Deco Pavilion (landmark plaza centerpiece)
const pavilionMaterials = [
  { name: 'CreamTravertine', pbrMetallicRoughness: { baseColorFactor: [0.92, 0.88, 0.82, 1], metallicFactor: 0.05, roughnessFactor: 0.72 } },
  { name: 'WarmCoralAccent', pbrMetallicRoughness: { baseColorFactor: [0.85, 0.45, 0.34, 1], metallicFactor: 0.08, roughnessFactor: 0.58 } },
  { name: 'BrushedBronze', pbrMetallicRoughness: { baseColorFactor: [0.76, 0.60, 0.34, 1], metallicFactor: 0.90, roughnessFactor: 0.24 } },
  { name: 'CoastalTealGlass', pbrMetallicRoughness: { baseColorFactor: [0.16, 0.64, 0.66, 0.85], metallicFactor: 0.12, roughnessFactor: 0.10 }, alphaMode: 'BLEND' },
  { name: 'WarmBeaconGlow', pbrMetallicRoughness: { baseColorFactor: [1.0, 0.92, 0.76, 1], metallicFactor: 0.0, roughnessFactor: 0.2 }, emissiveFactor: [1.0, 0.78, 0.45] },
];

const pavilionParts = [
  {
    name: 'PlinthSteps',
    materialIndex: 0,
    geo: mergeParts([
      createCylinder(8.2, 8.6, 0.45, 24, 0.225),
      createCylinder(7.2, 7.5, 0.45, 24, 0.675),
      createCylinder(6.2, 6.4, 0.35, 24, 1.075),
    ]),
  },
  {
    name: 'ColumnsAndCanopy',
    materialIndex: 0,
    geo: mergeParts([
      ...Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return { ...createCylinder(0.32, 0.38, 5.4, 14, 3.95), positions: [] };
      }).map((_, i) => {
        const a = (i / 8) * Math.PI * 2;
        const c = createCylinder(0.32, 0.38, 5.4, 14, 3.95);
        for (let k = 0; k < c.positions.length; k += 3) {
          c.positions[k] += Math.cos(a) * 5.2;
          c.positions[k + 2] += Math.sin(a) * 5.2;
        }
        return c;
      }),
      createCylinder(6.6, 6.2, 0.75, 24, 7.0),
      createCylinder(5.2, 5.8, 0.55, 24, 7.65),
    ]),
  },
  {
    name: 'ArtDecoFins',
    materialIndex: 1,
    geo: mergeParts([
      createBox(0.5, 9.5, 1.8, 0, 5.8, 5.8),
      createBox(0.5, 9.5, 1.8, 0, 5.8, -5.8),
      createBox(1.8, 9.5, 0.5, 5.8, 5.8, 0),
      createBox(1.8, 9.5, 0.5, -5.8, 5.8, 0),
      createCylinder(3.9, 4.4, 0.85, 24, 8.35),
    ]),
  },
  {
    name: 'BronzeRingsAndSpire',
    materialIndex: 2,
    geo: mergeParts([
      createCylinder(6.72, 6.72, 0.14, 24, 7.0),
      createCylinder(5.32, 5.32, 0.14, 24, 7.65),
      createCylinder(0.18, 0.42, 4.2, 16, 11.4),
      createCylinder(0.45, 0.45, 0.25, 16, 10.6),
    ]),
  },
  {
    name: 'GlassRotunda',
    materialIndex: 3,
    geo: createCylinder(2.6, 2.6, 5.0, 24, 3.75),
  },
  {
    name: 'BeaconLantern',
    materialIndex: 4,
    geo: mergeParts([
      createCylinder(2.8, 2.8, 0.5, 24, 8.95),
      createCylinder(0.28, 0.28, 0.7, 16, 13.7),
    ]),
  },
];

fs.writeFileSync(
  path.join(outDir, 'coastal_pavilion.glb'),
  buildGLB(pavilionParts, pavilionMaterials, 'CoastalPavilion'),
);

// 2. Harbor Lighthouse (coastal breakwater landmark)
const lighthouseMaterials = [
  { name: 'LighthouseWhite', pbrMetallicRoughness: { baseColorFactor: [0.94, 0.94, 0.91, 1], metallicFactor: 0.02, roughnessFactor: 0.76 } },
  { name: 'LighthouseCrimson', pbrMetallicRoughness: { baseColorFactor: [0.76, 0.22, 0.18, 1], metallicFactor: 0.04, roughnessFactor: 0.62 } },
  { name: 'DarkIron', pbrMetallicRoughness: { baseColorFactor: [0.16, 0.19, 0.23, 1], metallicFactor: 0.85, roughnessFactor: 0.32 } },
  { name: 'LanternGlass', pbrMetallicRoughness: { baseColorFactor: [0.96, 0.94, 0.82, 0.78], metallicFactor: 0.1, roughnessFactor: 0.08 }, emissiveFactor: [1.0, 0.88, 0.55], alphaMode: 'BLEND' },
  { name: 'ConcreteBase', pbrMetallicRoughness: { baseColorFactor: [0.62, 0.63, 0.60, 1], metallicFactor: 0.02, roughnessFactor: 0.90 } },
];

const lighthouseParts = [
  { name: 'PierFoundation', materialIndex: 4, geo: createCylinder(5.2, 6.2, 2.8, 16, 1.4) },
  { name: 'TowerLowerWhite', materialIndex: 0, geo: createCylinder(3.1, 3.8, 5.5, 24, 5.55) },
  { name: 'TowerStripeRed1', materialIndex: 1, geo: createCylinder(2.65, 3.1, 4.2, 24, 10.4) },
  { name: 'TowerMidWhite', materialIndex: 0, geo: createCylinder(2.2, 2.65, 5.0, 24, 15.0) },
  { name: 'TowerStripeRed2', materialIndex: 1, geo: createCylinder(1.9, 2.2, 3.6, 24, 19.3) },
  { name: 'GalleryDeck', materialIndex: 2, geo: mergeParts([
    createCylinder(2.9, 2.5, 0.45, 24, 21.3),
    createCylinder(2.85, 2.85, 0.9, 24, 21.9),
    createCylinder(0.12, 2.2, 1.8, 24, 25.9),
  ]) },
  { name: 'BeaconChamber', materialIndex: 3, geo: createCylinder(1.55, 1.55, 2.8, 24, 23.6) },
];

fs.writeFileSync(
  path.join(outDir, 'harbor_lighthouse.glb'),
  buildGLB(lighthouseParts, lighthouseMaterials, 'HarborLighthouse'),
);

console.log('Generated real binary GLB assets:', fs.readdirSync(outDir));
