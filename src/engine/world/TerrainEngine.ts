import * as THREE from 'three';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { WebWorkerManager } from '../core/WebWorkerManager';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';

export interface TerrainChunkResult {
  mesh: THREE.Mesh;
  heightGrid: Float32Array;
}

/**
 * Generates seamless terrain chunk meshes (using the terrain Web Worker)
 * with exact matching Rapier trimesh colliders so tires never jitter or clip.
 */
export class TerrainEngine {
  private workerManager: WebWorkerManager;
  private materials: MaterialLibrary;
  private physics: PhysicsWorld;

  constructor(
    workerManager: WebWorkerManager,
    materials: MaterialLibrary,
    physics: PhysicsWorld,
  ) {
    this.workerManager = workerManager;
    this.materials = materials;
    this.physics = physics;
  }

  async buildChunk(cx: number, cz: number, chunkKey: string): Promise<TerrainChunkResult> {
    const chunkSize = WORLD_CONFIG.chunkSize;
    const segments = WORLD_CONFIG.terrainSegments;

    const data = await this.workerManager.generateTerrainChunk(cx, cz, chunkSize, segments);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, this.materials.terrain);
    mesh.name = `terrain_${chunkKey}`;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.position.set(cx * chunkSize, 0, cz * chunkSize);

    // Exact trimesh physics collider aligned with rendered vertices
    this.physics.addChunkTrimesh(
      chunkKey,
      data.positions,
      data.indices,
      cx * chunkSize,
      0,
      cz * chunkSize,
      0.88,
    );

    return { mesh, heightGrid: data.heightGrid };
  }
}
