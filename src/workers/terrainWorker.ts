import { getBiomeColor, getTerrainHeight, getTerrainNormal } from '../engine/world/WorldMath';

export interface TerrainWorkerRequest {
  id: number;
  cx: number;
  cz: number;
  chunkSize: number;
  segments: number;
}

export interface TerrainWorkerResponse {
  id: number;
  cx: number;
  cz: number;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  heightGrid: Float32Array;
}

export function buildTerrainChunkBuffers(req: TerrainWorkerRequest): TerrainWorkerResponse {
  const { id, cx, cz, chunkSize, segments } = req;
  const cols = segments + 1;
  const vertCount = cols * cols;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const heightGrid = new Float32Array(vertCount);
  const indices = new Uint32Array(segments * segments * 6);

  const originX = cx * chunkSize;
  const originZ = cz * chunkSize;
  const half = chunkSize * 0.5;
  const step = chunkSize / segments;

  for (let iz = 0; iz < cols; iz++) {
    const lz = -half + iz * step;
    const wz = originZ + lz;
    for (let ix = 0; ix < cols; ix++) {
      const lx = -half + ix * step;
      const wx = originX + lx;
      const h = getTerrainHeight(wx, wz);
      const [nx, ny, nz] = getTerrainNormal(wx, wz);
      const [r, g, b] = getBiomeColor(wx, wz, h, ny);

      const vi = iz * cols + ix;
      positions[vi * 3] = lx;
      positions[vi * 3 + 1] = h;
      positions[vi * 3 + 2] = lz;

      normals[vi * 3] = nx;
      normals[vi * 3 + 1] = ny;
      normals[vi * 3 + 2] = nz;

      uvs[vi * 2] = wx / 24;
      uvs[vi * 2 + 1] = wz / 24;

      colors[vi * 3] = r;
      colors[vi * 3 + 1] = g;
      colors[vi * 3 + 2] = b;

      heightGrid[vi] = h;
    }
  }

  let ptr = 0;
  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  return { id, cx, cz, positions, normals, uvs, colors, indices, heightGrid };
}

if (typeof self !== 'undefined' && typeof (self as unknown as Worker).postMessage === 'function') {
  self.onmessage = (e: MessageEvent<TerrainWorkerRequest>) => {
    const result = buildTerrainChunkBuffers(e.data);
    (self as unknown as Worker).postMessage(result, [
      result.positions.buffer,
      result.normals.buffer,
      result.uvs.buffer,
      result.colors.buffer,
      result.indices.buffer,
      result.heightGrid.buffer,
    ]);
  };
}
