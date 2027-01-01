import * as THREE from 'three';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { getNileDistance } from './EgyptGeo';
import {
  ROAD_SEGMENTS,
  RoadSegmentSpec,
} from './RoadNetwork';
import { RoadIntersectionBuilder } from './RoadIntersectionBuilder';

/**
 * Egypt Phase 1 RoadSystem:
 * Builds smooth Catmull-Rom ribbon meshes & oriented Rapier colliders per chunk for:
 * - highway: 3 lanes/dir asphalt, center median, dashed lane lines, guardrails, streetlamps
 * - boulevard: 2 lanes/dir asphalt with sidewalks (Pyramids Ave & Alex Corniche)
 * - desert: 1 lane/dir cracked dusty desert asphalt with sand shoulders
 * - offroad: sandy compacted desert track with rock/sand berms
 * Plus Nile bridge concrete decks/piers and connected roundabouts.
 */
export class RoadSystem {
  private materials: MaterialLibrary;
  private physics: PhysicsWorld;
  private intersections: RoadIntersectionBuilder;

  constructor(materials: MaterialLibrary, physics: PhysicsWorld) {
    this.materials = materials;
    this.physics = physics;
    this.intersections = new RoadIntersectionBuilder(materials, physics);
  }

  buildChunk(cx: number, cz: number, chunkKey: string): THREE.Group {
    const group = new THREE.Group();
    group.name = `roads_${chunkKey}`;
    const size = WORLD_CONFIG.chunkSize;
    const half = size * 0.5;
    const originX = cx * size;
    const originZ = cz * size;

    // 1. Continuous Catmull-Rom ribbons & Rapier colliders for every Egypt road segment
    for (const seg of ROAD_SEGMENTS) {
      if (
        originX + half < seg.minX - 4 ||
        originX - half > seg.maxX + 4 ||
        originZ + half < seg.minZ - 4 ||
        originZ - half > seg.maxZ + 4
      ) {
        continue;
      }
      this.addRibbonSegmentForChunk(group, chunkKey, seg, cx, cz, size);
    }

    // 2. Roundabouts connecting hubs & termini
    this.intersections.buildRoundaboutsForChunk(group, chunkKey, cx, cz, size);

    return group;
  }

  private addRibbonSegmentForChunk(
    group: THREE.Group,
    chunkKey: string,
    seg: RoadSegmentSpec,
    cx: number,
    cz: number,
    size: number,
  ): void {
    const pts = seg.points;
    const halfW = seg.width * 0.5;
    const layerY =
      seg.kind === 'highway' ? 0 : seg.kind === 'boulevard' ? 0.008 : seg.kind === 'desert' ? 0.012 : 0.016;

    const roadPositions: number[] = [];
    const roadUvs: number[] = [];
    const roadIndices: number[] = [];

    const markingPositions: number[] = [];
    const markingIndices: number[] = [];
    const yellowPositions: number[] = [];
    const yellowIndices: number[] = [];

    const medianPositions: number[] = [];
    const medianIndices: number[] = [];

    const sidewalkPositions: number[] = [];
    const sidewalkUvs: number[] = [];
    const sidewalkIndices: number[] = [];

    const shoulderPositions: number[] = [];
    const shoulderIndices: number[] = [];

    let vBase = 0;
    let mBase = 0;
    let yBase = 0;
    let medBase = 0;
    let swBase = 0;
    let shBase = 0;
    let hasSlice = false;

    const lampMatrices: THREE.Matrix4[] = [];
    const lampBulbMatrices: THREE.Matrix4[] = [];
    const railMatrices: THREE.Matrix4[] = [];
    const pierMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const isHighway = seg.kind === 'highway';
    const isDesert = seg.kind === 'desert';
    const isOffroad = seg.kind === 'offroad';

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;

      // Single owning chunk per slice avoids duplicate overlapping ribbons
      if (Math.round(midX / size) !== cx || Math.round(midZ / size) !== cz) continue;
      hasSlice = true;

      const ay = a.y + layerY;
      const by = b.y + layerY;
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const uScale = Math.max(0.15, segLen / 12);

      // Slight overlap at ends eliminates hairline seams between chunks
      const ext = 0.25;
      const ax0 = a.x - a.tx * ext;
      const az0 = a.z - a.tz * ext;
      const bx1 = b.x + b.tx * ext;
      const bz1 = b.z + b.tz * ext;

      // Road quad
      roadPositions.push(
        ax0 - a.nx * halfW, ay, az0 - a.nz * halfW,
        ax0 + a.nx * halfW, ay, az0 + a.nz * halfW,
        bx1 - b.nx * halfW, by, bz1 - b.nz * halfW,
        bx1 + b.nx * halfW, by, bz1 + b.nz * halfW,
      );
      const v0 = a.s / 14;
      const v1 = (b.s + ext) / 14;
      roadUvs.push(0, v0, 1, v0, 0, v1, 1, v1);
      roadIndices.push(vBase, vBase + 1, vBase + 2, vBase + 1, vBase + 3, vBase + 2);
      vBase += 4;

      // Oriented Rapier collider deck with true pitch + yaw quaternion so car never snags or falls through
      const deckY = (ay + by) * 0.5 - 0.16;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const pitch = -Math.atan2(by - ay, Math.max(0.01, segLen));
      const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');
      const quat = new THREE.Quaternion().setFromEuler(euler);
      this.physics.addChunkOrientedBox(
        chunkKey,
        midX,
        deckY,
        midZ,
        halfW + 0.35,
        0.18,
        segLen * 0.5 + 0.32,
        quat.x,
        quat.y,
        quat.z,
        quat.w,
        isOffroad ? 0.58 : isDesert ? 0.78 : 0.96,
        0.02,
      );

      // Concrete Nile bridge piers & parapets when crossing Nile/Rosetta branches
      if (getNileDistance(midX, midZ) < 40) {
        for (const side of [-1, 1]) {
          const px = midX + a.nx * (halfW + 0.35) * side;
          const pz = midZ + a.nz * (halfW + 0.35) * side;
          dummy.position.set(px, (ay + by) * 0.5 + 0.45, pz);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(0.55, 0.95, segLen + 0.4);
          dummy.updateMatrix();
          railMatrices.push(dummy.matrix.clone());
        }
        if (i % 2 === 0) {
          for (const side of [-0.65, 0.65]) {
            dummy.position.set(midX + a.nx * halfW * side, -1.6, midZ + a.nz * halfW * side);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(1.4, (ay + by) * 0.5 + 3.4, 1.4);
            dummy.updateMatrix();
            pierMatrices.push(dummy.matrix.clone());
          }
        }
      }

      // Sand shoulder aprons for desert & offroad routes
      if (isDesert || isOffroad) {
        const shW = isOffroad ? 1.8 : 2.2;
        for (const side of [-1, 1]) {
          const inOff = halfW * side;
          const outOff = (halfW + shW) * side;
          shoulderPositions.push(
            ax0 + a.nx * inOff, ay - 0.02, az0 + a.nz * inOff,
            ax0 + a.nx * outOff, ay - 0.14, az0 + a.nz * outOff,
            bx1 + b.nx * inOff, by - 0.02, bz1 + b.nz * inOff,
            bx1 + b.nx * outOff, by - 0.14, bz1 + b.nz * outOff,
          );
          if (side > 0) {
            shoulderIndices.push(shBase, shBase + 1, shBase + 2, shBase + 1, shBase + 3, shBase + 2);
          } else {
            shoulderIndices.push(shBase, shBase + 2, shBase + 1, shBase + 1, shBase + 2, shBase + 3);
          }
          shBase += 4;
        }
      }

      // Raised sidewalks on boulevards & agricultural road
      if (seg.hasSidewalks && seg.sidewalkWidth > 0) {
        const swW = seg.sidewalkWidth;
        for (const side of [-1, 1]) {
          const iOff = halfW * side;
          const oOff = (halfW + swW) * side;
          sidewalkPositions.push(
            ax0 + a.nx * iOff, ay + 0.09, az0 + a.nz * iOff,
            ax0 + a.nx * oOff, ay + 0.09, az0 + a.nz * oOff,
            bx1 + b.nx * iOff, by + 0.09, bz1 + b.nz * iOff,
            bx1 + b.nx * oOff, by + 0.09, bz1 + b.nz * oOff,
          );
          sidewalkUvs.push(0, 0, 1, 0, 0, uScale, 1, uScale);
          if (side > 0) {
            sidewalkIndices.push(swBase, swBase + 1, swBase + 2, swBase + 1, swBase + 3, swBase + 2);
          } else {
            sidewalkIndices.push(swBase, swBase + 2, swBase + 1, swBase + 1, swBase + 2, swBase + 3);
          }
          swBase += 4;
        }
      }

      // Raised concrete center median on highways & boulevards
      if (seg.hasMedian && seg.medianWidth > 0.2) {
        const mh = seg.medianWidth * 0.5;
        medianPositions.push(
          ax0 - a.nx * mh, ay + 0.14, az0 - a.nz * mh,
          ax0 + a.nx * mh, ay + 0.14, az0 + a.nz * mh,
          bx1 - b.nx * mh, by + 0.14, bz1 - b.nz * mh,
          bx1 + b.nx * mh, by + 0.14, bz1 + b.nz * mh,
        );
        medianIndices.push(medBase, medBase + 1, medBase + 2, medBase + 1, medBase + 3, medBase + 2);
        medBase += 4;

        // Yellow inner edge lines next to median
        const yOff = mh + 0.22;
        for (const side of [-1, 1]) {
          const lOff = (yOff - 0.1) * side;
          const rOff = (yOff + 0.1) * side;
          yellowPositions.push(
            ax0 + a.nx * lOff, ay + 0.02, az0 + a.nz * lOff,
            ax0 + a.nx * rOff, ay + 0.02, az0 + a.nz * rOff,
            bx1 + b.nx * lOff, by + 0.02, bz1 + b.nz * lOff,
            bx1 + b.nx * rOff, by + 0.02, bz1 + b.nz * rOff,
          );
          if (side > 0) {
            yellowIndices.push(yBase, yBase + 1, yBase + 2, yBase + 1, yBase + 3, yBase + 2);
          } else {
            yellowIndices.push(yBase, yBase + 2, yBase + 1, yBase + 1, yBase + 2, yBase + 3);
          }
          yBase += 4;
        }
      }

      // Dashed white lane lines (skipped on offroad sand tracks)
      if (!isOffroad && i % 2 === 0) {
        const lineOffsets: number[] = [];
        if (isDesert) {
          lineOffsets.push(0); // single center dashed line
        } else {
          const halfMed = seg.hasMedian ? seg.medianWidth * 0.5 : 0;
          const laneCount = seg.lanesPerDir;
          const laneW = (halfW - halfMed) / laneCount;
          for (let l = 1; l < laneCount; l++) {
            lineOffsets.push(-(halfMed + l * laneW));
            lineOffsets.push(halfMed + l * laneW);
          }
        }
        const lw = 0.09;
        for (const off of lineOffsets) {
          markingPositions.push(
            a.x + a.nx * (off - lw), ay + 0.022, a.z + a.nz * (off - lw),
            a.x + a.nx * (off + lw), ay + 0.022, a.z + a.nz * (off + lw),
            b.x + b.nx * (off - lw), by + 0.022, b.z + b.nz * (off - lw),
            b.x + b.nx * (off + lw), by + 0.022, b.z + b.nz * (off + lw),
          );
          markingIndices.push(mBase, mBase + 1, mBase + 2, mBase + 1, mBase + 3, mBase + 2);
          mBase += 4;
        }
      }

      // Highway guardrails along outer shoulders (every slice)
      if (isHighway) {
        for (const side of [-1, 1]) {
          dummy.position.set(
            midX + a.nx * (halfW + 0.25) * side,
            (ay + by) * 0.5 + 0.42,
            midZ + a.nz * (halfW + 0.25) * side,
          );
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(0.22, 0.42, segLen + 0.3);
          dummy.updateMatrix();
          railMatrices.push(dummy.matrix.clone());
        }
      }

      // Median streetlamps every ~48m on highways & boulevards
      if ((isHighway || seg.kind === 'boulevard') && i % 3 === 0) {
        dummy.position.set(midX, (ay + by) * 0.5 + 3.8, midZ);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(0.22, 7.6, 0.22);
        dummy.updateMatrix();
        lampMatrices.push(dummy.matrix.clone());

        dummy.position.set(midX, (ay + by) * 0.5 + 7.55, midZ);
        dummy.scale.set(1.8, 0.22, 0.45);
        dummy.updateMatrix();
        lampBulbMatrices.push(dummy.matrix.clone());
      }
    }

    if (!hasSlice) return;

    const addPoly = (
      positions: number[],
      indices: number[],
      uvs: number[] | null,
      mat: THREE.Material,
      receiveShadow = true,
    ) => {
      if (positions.length === 0) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      if (uvs && uvs.length > 0) {
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      }
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
    };

    const roadMat = isOffroad
      ? this.materials.roadOffroad
      : isDesert
        ? this.materials.roadDesert
        : isHighway
          ? this.materials.roadMain
          : this.materials.roadPlain;

    addPoly(roadPositions, roadIndices, roadUvs, roadMat, true);
    addPoly(shoulderPositions, shoulderIndices, null, this.materials.roadOffroad, true);
    addPoly(sidewalkPositions, sidewalkIndices, sidewalkUvs, this.materials.sidewalk, true);
    addPoly(medianPositions, medianIndices, null, this.materials.concrete, true);
    addPoly(markingPositions, markingIndices, null, this.materials.roadMarking, false);
    addPoly(yellowPositions, yellowIndices, null, this.materials.roadMarkingYellow, false);

    if (railMatrices.length > 0) {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const inst = new THREE.InstancedMesh(geo, this.materials.guardrailMetal, railMatrices.length);
      railMatrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      group.add(inst);
    }

    if (pierMatrices.length > 0) {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const inst = new THREE.InstancedMesh(geo, this.materials.concrete, pierMatrices.length);
      pierMatrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.receiveShadow = true;
      group.add(inst);
    }

    if (lampMatrices.length > 0) {
      const poleGeo = new THREE.CylinderGeometry(0.45, 0.55, 1, 6);
      const poles = new THREE.InstancedMesh(poleGeo, this.materials.lampPole, lampMatrices.length);
      lampMatrices.forEach((m, idx) => poles.setMatrixAt(idx, m));
      poles.instanceMatrix.needsUpdate = true;
      group.add(poles);

      const bulbGeo = new THREE.BoxGeometry(1, 1, 1);
      const bulbs = new THREE.InstancedMesh(bulbGeo, this.materials.lampBulb, lampBulbMatrices.length);
      lampBulbMatrices.forEach((m, idx) => bulbs.setMatrixAt(idx, m));
      bulbs.instanceMatrix.needsUpdate = true;
      group.add(bulbs);
    }
  }

  dispose(): void {
    // Shared materials are disposed centrally by MaterialLibrary
  }
}
