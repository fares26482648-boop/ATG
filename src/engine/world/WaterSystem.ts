import * as THREE from 'three';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { MaterialLibrary } from '../rendering/MaterialLibrary';

/** Continuous coastal ocean plane tracking the player smoothly for infinite horizon water */
export class WaterSystem {
  public readonly mesh: THREE.Mesh;
  private materials: MaterialLibrary;

  constructor(materials: MaterialLibrary) {
    this.materials = materials;
    const geo = new THREE.PlaneGeometry(6400, 6400, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, materials.water);
    this.mesh.position.y = WORLD_CONFIG.waterLevel;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'CoastalOcean';
  }

  update(dt: number, focusX: number, focusZ: number): void {
    this.materials.updateWaterAnimation(dt);
    // Snap ocean plane center subtly to player so it extends seamlessly to the horizon
    this.mesh.position.x = Math.round(focusX / 64) * 64;
    this.mesh.position.z = Math.round(focusZ / 64) * 64;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
  }
}
