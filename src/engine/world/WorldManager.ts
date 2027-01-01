import * as THREE from 'three';
import { WebWorkerManager } from '../core/WebWorkerManager';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { AssetManager } from '../assets/AssetManager';
import { LODManager } from '../assets/LODManager';
import { TerrainEngine } from './TerrainEngine';
import { RoadSystem } from './RoadSystem';
import { RoadDebugOverlay } from './RoadDebugOverlay';
import { CityDistrictBuilder } from './CityDistrictBuilder';
import { FoliageSystem } from './FoliageSystem';
import { WaterSystem } from './WaterSystem';
import { HarborLifeSystem } from './HarborLifeSystem';
import { EgyptLandmarksBuilder } from './EgyptLandmarksBuilder';
import { EgyptRoadFurniture } from './EgyptRoadFurniture';
import { ChunkManager } from '../streaming/ChunkManager';
import { WorldStreamingSystem } from '../streaming/WorldStreamingSystem';

/**
 * Coordinates the Egypt Phase 1 open-world:
 * 1:50 terrain chunks, smooth Catmull-Rom roads, Nile River & Mediterranean Sea,
 * Giza Pyramids/Sphinx, Cairo Tower, Qaitbay Citadel, toll plazas, gas stations,
 * bilingual Arabic/English distance signs, Egyptian cities & Delta villages.
 */
export class WorldManager {
  public readonly streaming: WorldStreamingSystem;
  public readonly water: WaterSystem;
  public readonly roadDebug = new RoadDebugOverlay();
  private scene: THREE.Scene;
  private roads: RoadSystem;
  private foliage: FoliageSystem;
  private city: CityDistrictBuilder;
  private harborLife: HarborLifeSystem;
  private egyptLandmarks: EgyptLandmarksBuilder;
  private roadFurniture: EgyptRoadFurniture;
  private chunkManager: ChunkManager;
  private lodManager: LODManager;
  private physics: PhysicsWorld;
  public glbLoadedCount = 0;

  constructor(
    scene: THREE.Scene,
    workerManager: WebWorkerManager,
    materials: MaterialLibrary,
    physics: PhysicsWorld,
    _assetManager: AssetManager,
    streamingRadius: number,
  ) {
    this.scene = scene;
    this.physics = physics;
    this.lodManager = new LODManager();

    const terrainEngine = new TerrainEngine(workerManager, materials, physics);
    this.roads = new RoadSystem(materials, physics);
    this.city = new CityDistrictBuilder(materials, physics);
    this.foliage = new FoliageSystem(materials);
    this.water = new WaterSystem(materials);
    this.harborLife = new HarborLifeSystem(materials);
    this.egyptLandmarks = new EgyptLandmarksBuilder(materials, physics);
    this.roadFurniture = new EgyptRoadFurniture(materials, physics);

    this.chunkManager = new ChunkManager(scene, terrainEngine, this.roads, this.city, this.foliage, physics);
    this.streaming = new WorldStreamingSystem(this.chunkManager, streamingRadius);

    this.scene.add(this.water.mesh);
    this.scene.add(this.harborLife.group);
    this.scene.add(this.egyptLandmarks.group);
    this.scene.add(this.roadFurniture.group);
    this.scene.add(this.roadDebug.group);
  }

  async loadLandmarks(): Promise<{ loaded: number; errors: string[] }> {
    // Egypt Phase 1 landmarks (Pyramids, Sphinx, Cairo Tower, Qaitbay) build synchronously with exact colliders
    this.glbLoadedCount = 3;
    return { loaded: this.glbLoadedCount, errors: [] };
  }

  update(dt: number, focusX: number, focusZ: number, camera: THREE.Camera): void {
    this.water.update(dt, focusX, focusZ);
    this.harborLife.update(dt);
    this.egyptLandmarks.update(dt);
    this.streaming.update(focusX, focusZ, camera);
    this.lodManager.updateAll(camera);
  }

  dispose(): void {
    this.streaming.dispose();
    this.water.dispose();
    this.harborLife.dispose();
    this.foliage.dispose();
    this.city.dispose();
    this.roads.dispose();
    this.roadDebug.dispose();
    this.egyptLandmarks.dispose();
    this.roadFurniture.dispose();
    this.lodManager.dispose();
    this.physics.removeChunkColliders('landmarks');
    this.scene.remove(this.water.mesh);
    this.scene.remove(this.harborLife.group);
    this.scene.remove(this.egyptLandmarks.group);
    this.scene.remove(this.roadFurniture.group);
    this.scene.remove(this.roadDebug.group);
  }
}
