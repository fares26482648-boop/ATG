import * as THREE from 'three';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { mulberry32 } from '../../utils/MathUtils';
import {
  EGYPT_CITY_MAP,
  getDeltaFarmlandFactor,
  getMedCoastZAtX,
  getNileDistance,
} from './EgyptGeo';
import { getTerrainHeight, isOnRoad } from './WorldMath';
import { isOnSidewalkOrRoad, queryRoundaboutAt } from './RoadNetwork';
import { WORLD_CONFIG } from '../../config/WorldConfig';

/**
 * Instanced Egyptian flora & desert geology per chunk:
 * - Date palms along the Nile, Delta farmland, Alexandria Corniche, and Wadi El Natrun oasis
 * - Desert limestone rocks scattered across Western Desert dunes & Giza offroad trails
 */
export class FoliageSystem {
  private materials: MaterialLibrary;
  private trunkGeo: THREE.BufferGeometry;
  private frondGeo: THREE.BufferGeometry;
  private rockGeo: THREE.BufferGeometry;

  constructor(materials: MaterialLibrary) {
    this.materials = materials;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.32, 3.0, 0.12),
      new THREE.Vector3(0.68, 6.4, 0.04),
      new THREE.Vector3(0.82, 9.2, -0.08),
    ]);
    this.trunkGeo = new THREE.TubeGeometry(curve, 6, 0.24, 6, false);
    this.trunkGeo.userData.shared = true;

    const frondShape = new THREE.Shape();
    frondShape.moveTo(0, 0);
    frondShape.quadraticCurveTo(1.2, 0.45, 2.8, 0.12);
    frondShape.lineTo(3.4, -0.35);
    frondShape.quadraticCurveTo(1.5, -0.32, 0, 0);
    this.frondGeo = new THREE.ExtrudeGeometry(frondShape, { depth: 0.03, bevelEnabled: false });
    this.frondGeo.rotateX(Math.PI / 2);
    this.frondGeo.rotateZ(-0.32);
    this.frondGeo.userData.shared = true;

    this.rockGeo = new THREE.DodecahedronGeometry(1.3, 0);
    this.rockGeo.userData.shared = true;
  }

  populateChunk(cx: number, cz: number): THREE.Group {
    const group = new THREE.Group();
    group.name = `foliage_${cx}_${cz}`;
    const size = WORLD_CONFIG.chunkSize;
    const half = size * 0.5;
    const originX = cx * size;
    const originZ = cz * size;
    const rng = mulberry32((cx * 73856093) ^ (cz * 19349663) ^ 991);

    const delta = getDeltaFarmlandFactor(originX, originZ);
    const nileNear = getNileDistance(originX, originZ) < 120;
    const wadi = EGYPT_CITY_MAP.wadi_natrun;
    const wadiOasis = Math.hypot(originX - wadi.x, originZ - wadi.z) < 280;
    const alex = EGYPT_CITY_MAP.alexandria;
    const alexCorniche = Math.hypot(originX - alex.x, originZ - alex.z) < 320;

    const isLush = delta > 0.35 || nileNear || wadiOasis || alexCorniche;
    const palmTarget = isLush ? 16 : 0;
    const rockTarget = isLush ? 3 : 12;

    const trunkMats: THREE.Matrix4[] = [];
    const frondMats: THREE.Matrix4[] = [];
    const rockMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < palmTarget; i++) {
      const px = originX + (rng() - 0.5) * (size - 8);
      const pz = originZ + (rng() - 0.5) * (size - 8);
      if (isOnRoad(px, pz) || isOnSidewalkOrRoad(px, pz)) continue;
      if (queryRoundaboutAt(px, pz, 8)) continue;
      if (pz < getMedCoastZAtX(px) + 6) continue;
      const py = getTerrainHeight(px, pz);
      if (py < WORLD_CONFIG.waterLevel + 0.5) continue;

      const s = 0.78 + rng() * 0.55;
      const rotY = rng() * Math.PI * 2;
      dummy.position.set(px, py - 0.2, pz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunkMats.push(dummy.matrix.clone());

      const crownX = px + Math.sin(rotY + Math.PI * 0.5) * 0.8 * s;
      const crownZ = pz + Math.cos(rotY + Math.PI * 0.5) * 0.8 * s;
      const crownY = py + 9.0 * s;
      for (let f = 0; f < 6; f++) {
        dummy.position.set(crownX, crownY, crownZ);
        dummy.rotation.set(0, (f / 6) * Math.PI * 2 + rotY, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        frondMats.push(dummy.matrix.clone());
      }
    }

    for (let i = 0; i < rockTarget; i++) {
      const rx = originX + (rng() - 0.5) * (size - 6);
      const rz = originZ + (rng() - 0.5) * (size - 6);
      if (isOnRoad(rx, rz) || isOnSidewalkOrRoad(rx, rz)) continue;
      if (queryRoundaboutAt(rx, rz, 10)) continue;
      const ry = getTerrainHeight(rx, rz);
      if (ry < WORLD_CONFIG.waterLevel + 0.4) continue;

      dummy.position.set(rx, ry + 0.1, rz);
      dummy.rotation.set(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.5);
      dummy.scale.set(0.9 + rng() * 2.4, 0.55 + rng() * 1.1, 0.9 + rng() * 2.2);
      dummy.updateMatrix();
      rockMats.push(dummy.matrix.clone());
    }

    if (trunkMats.length > 0) {
      const trunks = new THREE.InstancedMesh(this.trunkGeo, this.materials.palmTrunk, trunkMats.length);
      trunkMats.forEach((m, idx) => trunks.setMatrixAt(idx, m));
      trunks.instanceMatrix.needsUpdate = true;
      trunks.castShadow = false;
      trunks.receiveShadow = true;
      group.add(trunks);
    }

    if (frondMats.length > 0) {
      const fronds = new THREE.InstancedMesh(this.frondGeo, this.materials.palmFrond, frondMats.length);
      frondMats.forEach((m, idx) => fronds.setMatrixAt(idx, m));
      fronds.instanceMatrix.needsUpdate = true;
      group.add(fronds);
    }

    if (rockMats.length > 0) {
      const rocks = new THREE.InstancedMesh(this.rockGeo, this.materials.pyramidStone, rockMats.length);
      rockMats.forEach((m, idx) => rocks.setMatrixAt(idx, m));
      rocks.instanceMatrix.needsUpdate = true;
      rocks.receiveShadow = true;
      group.add(rocks);
    }

    void half;
    return group;
  }

  dispose(): void {
    this.trunkGeo.dispose();
    this.frondGeo.dispose();
    this.rockGeo.dispose();
  }
}
