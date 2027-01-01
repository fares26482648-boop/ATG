import * as THREE from 'three';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { mulberry32 } from '../../utils/MathUtils';
import { getCoastlineX, getTerrainHeight, isInWetlands, isInsideAirport, isOnRoad } from './WorldMath';
import {
  getBoulevardFrame,
  getBoulevardLateralOffset,
  getBoulevardSurfaceY,
  isNearAnyBridge,
} from './CurvedRoadMath';
import { WORLD_CONFIG } from '../../config/WorldConfig';

/**
 * Generates instanced multi-part coastal palm trees and rocks per chunk
 * to minimize draw calls while keeping rich organic silhouettes.
 */
export class FoliageSystem {
  private materials: MaterialLibrary;
  private trunkGeo: THREE.BufferGeometry;
  private frondGeo: THREE.BufferGeometry;
  private rockGeo: THREE.BufferGeometry;

  constructor(materials: MaterialLibrary) {
    this.materials = materials;

    // Curved tapered palm trunk
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.35, 3.2, 0.15),
      new THREE.Vector3(0.75, 6.8, 0.05),
      new THREE.Vector3(0.95, 9.6, -0.1),
    ]);
    this.trunkGeo = new THREE.TubeGeometry(curve, 7, 0.24, 6, false);
    this.trunkGeo.userData.shared = true;

    // Sculpted palm frond arch geometry
    const frondShape = new THREE.Shape();
    frondShape.moveTo(0, 0);
    frondShape.quadraticCurveTo(1.2, 0.45, 2.8, 0.12);
    frondShape.lineTo(3.4, -0.35);
    frondShape.quadraticCurveTo(1.5, -0.32, 0, 0);
    this.frondGeo = new THREE.ExtrudeGeometry(frondShape, { depth: 0.03, bevelEnabled: false });
    this.frondGeo.rotateX(Math.PI / 2);
    this.frondGeo.rotateZ(-0.32);
    this.frondGeo.userData.shared = true;

    // Faceted coastal rock outcrop
    this.rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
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

    const palmTransforms: { x: number; y: number; z: number; scale: number; rotY: number }[] = [];
    const rockTransforms: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number }[] = [];

    // Palm boulevard avenue lining the sweeping curved 32m coastal highway outside sidewalks
    const palmRowOffset = WORLD_CONFIG.roadWidthMain * 0.5 + WORLD_CONFIG.sidewalkWidth + 1.2;
    for (let lz = -half + 10; lz <= half - 10; lz += 24) {
      const wz = originZ + lz;
      const crossMod = Math.abs((((wz + 80) % 160) + 160) % 160 - 80);
      if (crossMod < 20) continue;
      if (
        Math.abs(wz - WORLD_CONFIG.northHighwayZ) < 22 ||
        Math.abs(wz - WORLD_CONFIG.southHighwayZ) < 22 ||
        Math.abs(wz + 200) < 26 ||
        Math.abs(wz - 270) < 26
      ) {
        continue;
      }
      const f = getBoulevardFrame(wz);
      for (const side of [-1, 1]) {
        const wx = f.x + f.nx * side * palmRowOffset;
        const wzFinal = f.z + f.nz * side * palmRowOffset;
        if (Math.abs(wx - originX) <= half && !isNearAnyBridge(wx, wzFinal, 10)) {
          const hy = getBoulevardSurfaceY(wx, wzFinal) + 0.06;
          palmTransforms.push({
            x: wx,
            y: hy - 0.06,
            z: wzFinal,
            scale: 0.85 + rng() * 0.35,
            rotY: rng() * Math.PI * 2,
          });
        }
      }
    }

    // Scattered beach palms, park groves & hillside outcrops
    const scatterAttempts = 26;
    for (let i = 0; i < scatterAttempts; i++) {
      const wx = originX + (rng() - 0.5) * size;
      const wz = originZ + (rng() - 0.5) * size;
      if (isOnRoad(wx, wz)) continue;
      if (isNearAnyBridge(wx, wz, 8)) continue;
      if (isInsideAirport(wx, wz, 22)) continue; // Keep entire runway & apron unobstructed
      if (Math.hypot(wx - 34, wz + 40) < 26) continue; // Keep pavilion plaza open
      if (Math.abs(getBoulevardLateralOffset(wx, wz)) < palmRowOffset + 4) continue; // Clear curved boulevard corridor

      const hy = getTerrainHeight(wx, wz);
      const coastX = getCoastlineX(wz);

      if (
        (hy > 0.9 && wx > coastX - 24 && wx < coastX + 8) ||
        (hy > 0.85 && wz > WORLD_CONFIG.keysStartZ && wx > 95) ||
        (hy > 0.35 && isInWetlands(wx, wz) && rng() > 0.25)
      ) {
        palmTransforms.push({ x: wx, y: hy - 0.12, z: wz, scale: 0.78 + rng() * 0.46, rotY: rng() * Math.PI * 2 });
      } else if (hy > 12 && rng() > 0.45) {
        rockTransforms.push({
          x: wx,
          y: hy - 0.25,
          z: wz,
          sx: 1.2 + rng() * 2.6,
          sy: 0.7 + rng() * 1.4,
          sz: 1.1 + rng() * 2.2,
          rotY: rng() * Math.PI * 2,
        });
      } else if (hy > 0.4 && hy < 3.5 && Math.abs(wx - coastX) < 12 && rng() > 0.55) {
        rockTransforms.push({
          x: wx,
          y: hy - 0.2,
          z: wz,
          sx: 0.9 + rng() * 1.6,
          sy: 0.45 + rng() * 0.7,
          sz: 0.9 + rng() * 1.5,
          rotY: rng() * Math.PI * 2,
        });
      }
    }

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (palmTransforms.length > 0) {
      const trunks = new THREE.InstancedMesh(this.trunkGeo, this.materials.palmTrunk, palmTransforms.length);
      trunks.castShadow = true;
      trunks.receiveShadow = true;
      const frondsPerPalm = 6;
      const fronds = new THREE.InstancedMesh(
        this.frondGeo,
        this.materials.palmFrond,
        palmTransforms.length * frondsPerPalm,
      );
      fronds.castShadow = true;

      const crownLocal = new THREE.Vector3(0.95, 9.5, -0.1);
      palmTransforms.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(idx, dummy.matrix);

        // Place frond crown at curved trunk tip
        const cosR = Math.cos(p.rotY);
        const sinR = Math.sin(p.rotY);
        const cxCrown = p.x + (crownLocal.x * cosR + crownLocal.z * sinR) * p.scale;
        const czCrown = p.z + (-crownLocal.x * sinR + crownLocal.z * cosR) * p.scale;
        const cyCrown = p.y + crownLocal.y * p.scale;

        for (let f = 0; f < frondsPerPalm; f++) {
          const fi = idx * frondsPerPalm + f;
          dummy.position.set(cxCrown, cyCrown, czCrown);
          dummy.rotation.set(0, p.rotY + (f / frondsPerPalm) * Math.PI * 2, -0.18 + (f % 2) * 0.22);
          dummy.scale.setScalar(p.scale * (0.9 + (f % 2) * 0.14));
          dummy.updateMatrix();
          fronds.setMatrixAt(fi, dummy.matrix);
          color.setHSL(0.28 + (rng() - 0.5) * 0.04, 0.42, 0.34 + (rng() - 0.5) * 0.08);
          fronds.setColorAt(fi, color);
        }
      });
      trunks.instanceMatrix.needsUpdate = true;
      fronds.instanceMatrix.needsUpdate = true;
      if (fronds.instanceColor) fronds.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      fronds.computeBoundingSphere();
      group.add(trunks, fronds);
    }

    if (rockTransforms.length > 0) {
      const rocks = new THREE.InstancedMesh(this.rockGeo, this.materials.rock, rockTransforms.length);
      rocks.castShadow = true;
      rocks.receiveShadow = true;
      rockTransforms.forEach((r, i) => {
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(rng() * 0.4, r.rotY, rng() * 0.4);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);
        color.setScalar(0.75 + rng() * 0.35);
        rocks.setColorAt(i, color);
      });
      rocks.instanceMatrix.needsUpdate = true;
      if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
      rocks.computeBoundingSphere();
      group.add(rocks);
    }

    return group;
  }

  dispose(): void {
    this.trunkGeo.userData.shared = false;
    this.frondGeo.userData.shared = false;
    this.rockGeo.userData.shared = false;
    this.trunkGeo.dispose();
    this.frondGeo.dispose();
    this.rockGeo.dispose();
  }
}
