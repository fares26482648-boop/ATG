import * as THREE from 'three';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { mulberry32 } from '../../utils/MathUtils';
import { EGYPT_CITIES, getDeltaFarmlandFactor, getMedCoastZAtX, getNileDistance } from './EgyptGeo';
import { getTerrainHeight } from './WorldMath';
import { isOnSidewalkOrRoad, queryRoundaboutAt } from './RoadNetwork';

/**
 * Egypt Phase 1 CityDistrictBuilder (modular, InstancedMesh-accelerated):
 * - Cairo: Warm sandstone/ochre apartment blocks & downtown mid-rise towers
 * - Alexandria: Mediterranean Corniche cream buildings framing the sea
 * - Delta villages (Benha, Tanta, Kafr El-Zayat, Damanhur, Kafr El-Dawar): low red-brick village houses
 * Zero buildings overlap roads, roundabouts, Giza Pyramids plateau, or the Nile.
 */
export class CityDistrictBuilder {
  private materials: MaterialLibrary;
  private physics: PhysicsWorld;
  private boxGeo = new THREE.BoxGeometry(1, 1, 1);

  constructor(materials: MaterialLibrary, physics: PhysicsWorld) {
    this.materials = materials;
    this.physics = physics;
    this.boxGeo.userData.shared = true;
  }

  buildChunk(cx: number, cz: number, chunkKey: string): THREE.Group {
    const group = new THREE.Group();
    group.name = `city_${chunkKey}`;
    const size = WORLD_CONFIG.chunkSize;
    const half = size * 0.5;
    const originX = cx * size;
    const originZ = cz * size;
    const rng = mulberry32((cx * 73856093) ^ (cz * 19349663) ^ 4242);

    // Check proximity to active Egyptian cities/villages
    const activeCities = EGYPT_CITIES.filter((c) => c.phase === 1 && c.kind !== 'landmark' && c.kind !== 'desert_stop');
    let nearestCity = activeCities[0];
    let nearestDist = Infinity;
    for (const c of activeCities) {
      const d = Math.hypot(originX - c.x, originZ - c.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestCity = c;
      }
    }

    const isMajorCity =
      nearestCity && (nearestCity.id === 'cairo' || nearestCity.id === 'alexandria') && nearestDist < 420;
    const isDeltaVillage =
      nearestCity && nearestCity.kind === 'delta' && nearestDist < 240;

    if (!isMajorCity && !isDeltaVillage) {
      return group;
    }

    const buildingCount = isMajorCity ? 18 : 10;
    const sandMatrices: THREE.Matrix4[] = [];
    const limeMatrices: THREE.Matrix4[] = [];
    const roofMatrices: THREE.Matrix4[] = [];
    const glassMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const giza = EGYPT_CITIES.find((c) => c.id === 'giza_pyramids');

    for (let i = 0; i < buildingCount; i++) {
      const bx = originX + (rng() - 0.5) * (size - 16);
      const bz = originZ + (rng() - 0.5) * (size - 16);

      // Keep clear of roads, roundabouts, Nile, Mediterranean Sea, and Giza Pyramids sightline
      if (isOnSidewalkOrRoad(bx, bz)) continue;
      if (queryRoundaboutAt(bx, bz, 18)) continue;
      if (getNileDistance(bx, bz) < 58) continue;
      if (bz < getMedCoastZAtX(bx) + 18) continue;
      if (giza && Math.hypot(bx - giza.x, bz - giza.z) < 260) continue;

      const by = getTerrainHeight(bx, bz);
      if (by < WORLD_CONFIG.waterLevel + 0.8) continue;

      const w = isMajorCity ? 10 + rng() * 14 : 6.5 + rng() * 7;
      const d = isMajorCity ? 10 + rng() * 14 : 6.5 + rng() * 7;
      const isGlass = isMajorCity && rng() > 0.78;
      const h = isGlass
        ? 28 + rng() * 34
        : isMajorCity
          ? 11 + rng() * 20
          : 5.5 + rng() * 6.5;
      const yaw = rng() * Math.PI * 0.5;

      dummy.position.set(bx, by + h * 0.5 - 0.3, bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();

      if (isGlass) {
        glassMatrices.push(dummy.matrix.clone());
      } else if (rng() > 0.45) {
        sandMatrices.push(dummy.matrix.clone());
      } else {
        limeMatrices.push(dummy.matrix.clone());
      }

      // Parapet rooftop trim
      dummy.position.set(bx, by + h - 0.05, bz);
      dummy.scale.set(w + 0.5, 0.55, d + 0.5);
      dummy.updateMatrix();
      roofMatrices.push(dummy.matrix.clone());

      // Register simple Rapier collider for physical street boundaries
      this.physics.addChunkBox(chunkKey, bx, by + h * 0.5, bz, w * 0.5, h * 0.5, d * 0.5, 0, 0.7, 0.1);
    }

    // Subtle Delta agricultural irrigation farmsteads outside villages
    if (!isMajorCity && getDeltaFarmlandFactor(originX, originZ) > 0.5 && rng() > 0.45) {
      const fx = originX + (rng() - 0.5) * half;
      const fz = originZ + (rng() - 0.5) * half;
      if (!isOnSidewalkOrRoad(fx, fz) && getNileDistance(fx, fz) > 48) {
        const fy = getTerrainHeight(fx, fz);
        if (fy > 1.0) {
          dummy.position.set(fx, fy + 2.8, fz);
          dummy.rotation.set(0, rng() * Math.PI, 0);
          dummy.scale.set(7.5, 5.6, 8.5);
          dummy.updateMatrix();
          sandMatrices.push(dummy.matrix.clone());
        }
      }
    }

    const pushInst = (mats: THREE.Matrix4[], mat: THREE.Material, castShadow = true) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(this.boxGeo, mat, mats.length);
      mats.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      group.add(inst);
    };

    pushInst(sandMatrices, this.materials.pyramidStone);
    pushInst(limeMatrices, this.materials.limestone);
    pushInst(glassMatrices, this.materials.glassTowers[0]);
    pushInst(roofMatrices, this.materials.concrete, false);

    return group;
  }

  dispose(): void {
    this.boxGeo.dispose();
  }
}
