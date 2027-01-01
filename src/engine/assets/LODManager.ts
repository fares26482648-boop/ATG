import * as THREE from 'three';

export interface LODLevelConfig {
  object: THREE.Object3D;
  distance: number;
}

/** Creates distance-based THREE.LOD containers for landmarks and distant structures */
export class LODManager {
  private lods = new Set<THREE.LOD>();

  createLOD(levels: LODLevelConfig[], name?: string): THREE.LOD {
    const lod = new THREE.LOD();
    if (name) lod.name = name;
    for (const lvl of levels) {
      lod.addLevel(lvl.object, lvl.distance);
    }
    this.lods.add(lod);
    return lod;
  }

  remove(lod: THREE.LOD): void {
    this.lods.delete(lod);
  }

  updateAll(camera: THREE.Camera): void {
    for (const lod of this.lods) {
      if (lod.parent) {
        lod.update(camera);
      }
    }
  }

  dispose(): void {
    this.lods.clear();
  }
}
