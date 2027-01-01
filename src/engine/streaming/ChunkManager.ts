import * as THREE from 'three';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { WorldChunk } from './ChunkTypes';
import { TerrainEngine } from '../world/TerrainEngine';
import { RoadSystem } from '../world/RoadSystem';
import { CityDistrictBuilder } from '../world/CityDistrictBuilder';
import { FoliageSystem } from '../world/FoliageSystem';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { disposeObject3D } from '../../utils/DisposalUtils';

/** Builds, stores, and cleanly disposes individual open-world chunks and their colliders */
export class ChunkManager {
  public readonly chunks = new Map<string, WorldChunk>();
  private scene: THREE.Scene;
  private terrainEngine: TerrainEngine;
  private roadSystem: RoadSystem;
  private cityBuilder: CityDistrictBuilder;
  private foliageSystem: FoliageSystem;
  private physics: PhysicsWorld;
  private loadingKeys = new Set<string>();

  constructor(
    scene: THREE.Scene,
    terrainEngine: TerrainEngine,
    roadSystem: RoadSystem,
    cityBuilder: CityDistrictBuilder,
    foliageSystem: FoliageSystem,
    physics: PhysicsWorld,
  ) {
    this.scene = scene;
    this.terrainEngine = terrainEngine;
    this.roadSystem = roadSystem;
    this.cityBuilder = cityBuilder;
    this.foliageSystem = foliageSystem;
    this.physics = physics;
  }

  async loadChunk(cx: number, cz: number, key: string): Promise<void> {
    if (this.chunks.has(key) || this.loadingKeys.has(key)) return;
    this.loadingKeys.add(key);

    try {
      const terrain = await this.terrainEngine.buildChunk(cx, cz, key);
      // If unloaded/cancelled during async worker wait, discard safely
      if (!this.loadingKeys.has(key)) {
        terrain.mesh.geometry.dispose();
        this.physics.removeChunkColliders(key);
        return;
      }

      const group = new THREE.Group();
      group.name = `chunk_${key}`;
      group.add(terrain.mesh);

      const roads = this.roadSystem.buildChunk(cx, cz, key);
      group.add(roads);

      const city = this.cityBuilder.buildChunk(cx, cz, key);
      group.add(city);

      const foliage = this.foliageSystem.populateChunk(cx, cz);
      group.add(foliage);

      const size = WORLD_CONFIG.chunkSize;
      const ox = cx * size;
      const oz = cz * size;
      const bounds = new THREE.Box3(
        new THREE.Vector3(ox - size * 0.5, -15, oz - size * 0.5),
        new THREE.Vector3(ox + size * 0.5, 110, oz + size * 0.5),
      );

      this.scene.add(group);
      this.chunks.set(key, {
        key,
        cx,
        cz,
        group,
        bounds,
        state: 'active',
        lastVisitedAt: performance.now(),
      });
    } finally {
      this.loadingKeys.delete(key);
    }
  }

  unloadChunk(key: string): void {
    this.loadingKeys.delete(key);
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    this.scene.remove(chunk.group);
    disposeObject3D(chunk.group, true);
    this.physics.removeChunkColliders(key);
    chunk.state = 'disposed';
    this.chunks.delete(key);
  }

  getActiveCount(): number {
    return this.chunks.size;
  }

  disposeAll(): void {
    for (const key of Array.from(this.chunks.keys())) {
      this.unloadChunk(key);
    }
    this.loadingKeys.clear();
  }
}
