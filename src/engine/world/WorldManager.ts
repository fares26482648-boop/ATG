import * as THREE from 'three';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { WebWorkerManager } from '../core/WebWorkerManager';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { AssetManager } from '../assets/AssetManager';
import { LODManager } from '../assets/LODManager';
import { TerrainEngine } from './TerrainEngine';
import { RoadSystem } from './RoadSystem';
import { CityDistrictBuilder } from './CityDistrictBuilder';
import { FoliageSystem } from './FoliageSystem';
import { WaterSystem } from './WaterSystem';
import { HarborLifeSystem } from './HarborLifeSystem';
import { ChunkManager } from '../streaming/ChunkManager';
import { WorldStreamingSystem } from '../streaming/WorldStreamingSystem';
import { getTerrainHeight } from './WorldMath';

/**
 * Coordinates the entire open-world coastal city: seamless terrain chunks,
 * roads/bridges/tunnels, districts, animated ocean, foliage, world streaming,
 * and real GLB landmark assets loaded via AssetManager.
 */
export class WorldManager {
  public readonly streaming: WorldStreamingSystem;
  public readonly water: WaterSystem;
  private scene: THREE.Scene;
  private foliage: FoliageSystem;
  private city: CityDistrictBuilder;
  private harborLife: HarborLifeSystem;
  private chunkManager: ChunkManager;
  private assetManager: AssetManager;
  private lodManager: LODManager;
  private physics: PhysicsWorld;
  private landmarkGroup = new THREE.Group();
  public glbLoadedCount = 0;

  constructor(
    scene: THREE.Scene,
    workerManager: WebWorkerManager,
    materials: MaterialLibrary,
    physics: PhysicsWorld,
    assetManager: AssetManager,
    streamingRadius: number,
  ) {
    this.scene = scene;
    this.physics = physics;
    this.assetManager = assetManager;
    this.lodManager = new LODManager();

    const terrainEngine = new TerrainEngine(workerManager, materials, physics);
    const roads = new RoadSystem(materials, physics);
    this.city = new CityDistrictBuilder(materials, physics);
    this.foliage = new FoliageSystem(materials);
    this.water = new WaterSystem(materials);
    this.harborLife = new HarborLifeSystem(materials);
    this.chunkManager = new ChunkManager(scene, terrainEngine, roads, this.city, this.foliage, physics);
    this.streaming = new WorldStreamingSystem(this.chunkManager, streamingRadius);

    this.landmarkGroup.name = 'GLBLandmarks';
    this.scene.add(this.water.mesh);
    this.scene.add(this.harborLife.group);
    this.scene.add(this.landmarkGroup);
  }

  /** Load real binary GLB landmark models and place them with collisions & LOD */
  async loadLandmarks(): Promise<{ loaded: number; errors: string[] }> {
    const errors: string[] = [];

    // 1. Coastal Art-Deco Pavilion GLB in the central plaza (x=34, z=-40)
    try {
      const pavilion = await this.assetManager.loadGLB(
        'coastal_pavilion',
        WORLD_CONFIG.assetPaths.coastalPavilion,
        { castShadow: true, receiveShadow: true },
      );
      const px = 34;
      const pz = -40;
      const py = 1.85 + 0.24;
      pavilion.position.set(px, py, pz);
      pavilion.name = 'GLB_CoastalPavilion';
      this.landmarkGroup.add(pavilion);
      this.physics.addChunkBox('landmarks', px, py + 4.5, pz, 5.2, 4.5, 5.2, 0, 0.5, 0.1);
      this.glbLoadedCount++;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }

    // 2. Harbor Lighthouse GLB on the coastal pier breakwater (x=112, z=-150)
    try {
      const lighthouse = await this.assetManager.loadGLB(
        'harbor_lighthouse',
        WORLD_CONFIG.assetPaths.harborLighthouse,
        { castShadow: true, receiveShadow: true },
      );
      const lx = 112;
      const lz = -150;
      const ly = Math.max(1.8, getTerrainHeight(lx, lz)) - 0.15;
      lighthouse.position.set(lx, ly, lz);
      lighthouse.name = 'GLB_HarborLighthouse';
      this.landmarkGroup.add(lighthouse);
      this.physics.addChunkBox('landmarks', lx, ly + 12, lz, 4.0, 12, 4.0, 0, 0.5, 0.1);
      this.glbLoadedCount++;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }

    return { loaded: this.glbLoadedCount, errors };
  }

  update(dt: number, focusX: number, focusZ: number, camera: THREE.Camera): void {
    this.water.update(dt, focusX, focusZ);
    this.harborLife.update(dt);
    this.streaming.update(focusX, focusZ, camera);
    this.lodManager.updateAll(camera);
  }

  dispose(): void {
    this.streaming.dispose();
    this.water.dispose();
    this.harborLife.dispose();
    this.foliage.dispose();
    this.city.dispose();
    this.lodManager.dispose();
    this.physics.removeChunkColliders('landmarks');
    this.scene.remove(this.water.mesh);
    this.scene.remove(this.harborLife.group);
    this.scene.remove(this.landmarkGroup);
  }
}
