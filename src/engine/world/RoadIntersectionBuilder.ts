import * as THREE from 'three';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import {
  ROAD_INTERSECTIONS,
  ROAD_ROUNDABOUTS,
  RoadIntersection,
  RoadSegmentSpec,
  RoundaboutSpec,
} from './RoadNetwork';

/**
 * Modular builder for real-world road junctions, roundabouts, rounded curb corners,
 * crosswalks, stop lines, and procedural lane markings.
 * Kept separate from RoadSystem.ts so both modules stay concise and maintainable.
 */
export class RoadIntersectionBuilder {
  private materials: MaterialLibrary;
  private physics: PhysicsWorld;
  private stopLineGeo = new THREE.PlaneGeometry(1, 0.55);
  private zebraBarGeo = new THREE.PlaneGeometry(0.46, 2.6);

  constructor(materials: MaterialLibrary, physics: PhysicsWorld) {
    this.materials = materials;
    this.physics = physics;
    this.stopLineGeo.rotateX(-Math.PI / 2);
    this.zebraBarGeo.rotateX(-Math.PI / 2);
    this.stopLineGeo.userData.shared = true;
    this.zebraBarGeo.userData.shared = true;
  }

  /** Build all roundabouts whose centers belong to chunk (cx, cz) */
  buildRoundaboutsForChunk(
    group: THREE.Group,
    chunkKey: string,
    cx: number,
    cz: number,
    size: number,
  ): void {
    for (const rb of ROAD_ROUNDABOUTS) {
      if (Math.round(rb.x / size) !== cx || Math.round(rb.z / size) !== cz) continue;
      this.addRoundabout(group, chunkKey, rb);
    }
  }

  private addRoundabout(group: THREE.Group, chunkKey: string, rb: RoundaboutSpec): void {
    const rbGroup = new THREE.Group();
    rbGroup.name = `roundabout_${rb.id}`;
    const y = rb.y + 0.025;

    // 1. Continuous annular asphalt roadway ring
    const ringGeo = new THREE.RingGeometry(rb.innerRadius, rb.outerRadius, 40, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, this.materials.roadPlain);
    ringMesh.position.set(rb.x, y, rb.z);
    ringMesh.receiveShadow = true;
    rbGroup.add(ringMesh);

    // 2. Dashed circular lane divider ring
    const midR = (rb.innerRadius + rb.outerRadius) * 0.5;
    const dashCount = Math.max(12, Math.round(midR * 1.1));
    const dashGeo = new THREE.PlaneGeometry(0.18, 1.9);
    dashGeo.rotateX(-Math.PI / 2);
    const dashes = new THREE.InstancedMesh(dashGeo, this.materials.roadMarking, dashCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dashCount; i++) {
      const ang = (i / dashCount) * Math.PI * 2;
      dummy.position.set(rb.x + Math.cos(ang) * midR, y + 0.02, rb.z + Math.sin(ang) * midR);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      dashes.setMatrixAt(i, dummy.matrix);
    }
    dashes.instanceMatrix.needsUpdate = true;
    dashes.computeBoundingSphere();
    rbGroup.add(dashes);

    // 3. Outer subtle concrete apron rim
    const outerApronGeo = new THREE.RingGeometry(rb.outerRadius, rb.outerRadius + 1.6, 40, 1);
    outerApronGeo.rotateX(-Math.PI / 2);
    const outerApron = new THREE.Mesh(outerApronGeo, this.materials.sidewalk);
    outerApron.position.set(rb.x, y - 0.005, rb.z);
    outerApron.receiveShadow = true;
    rbGroup.add(outerApron);

    // 4. Raised beveled central island curb + manicured coastal stone centerpiece
    const curbGeo = new THREE.CylinderGeometry(rb.innerRadius, rb.innerRadius + 0.45, 0.34, 32);
    const curb = new THREE.Mesh(curbGeo, this.materials.concrete);
    curb.position.set(rb.x, rb.y + 0.14, rb.z);
    curb.receiveShadow = true;
    curb.castShadow = true;
    rbGroup.add(curb);

    const plazaCapGeo = new THREE.CylinderGeometry(rb.innerRadius - 0.7, rb.innerRadius - 0.5, 0.24, 28);
    const plazaCap = new THREE.Mesh(plazaCapGeo, this.materials.plazaStone);
    plazaCap.position.set(rb.x, rb.y + 0.22, rb.z);
    plazaCap.receiveShadow = true;
    rbGroup.add(plazaCap);

    // Architectural glowing coastal obelisk marker in the center of major roundabouts
    if (rb.innerRadius >= 9) {
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.5, 3.2, 8),
        this.materials.brushedBronze,
      );
      ped.position.set(rb.x, rb.y + 1.9, rb.z);
      ped.castShadow = true;
      rbGroup.add(ped);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 10, 10),
        this.materials.neonCyan,
      );
      beacon.position.set(rb.x, rb.y + 3.9, rb.z);
      rbGroup.add(beacon);
    }

    // 5. Crisp directional chevron reflector posts around inner island perimeter
    const chevCount = 8;
    const chevPostGeo = new THREE.BoxGeometry(0.14, 0.75, 0.55);
    const chevPosts = new THREE.InstancedMesh(chevPostGeo, this.materials.lampBulb, chevCount);
    for (let i = 0; i < chevCount; i++) {
      const ang = (i / chevCount) * Math.PI * 2;
      const r = rb.innerRadius - 0.35;
      dummy.position.set(rb.x + Math.cos(ang) * r, rb.y + 0.65, rb.z + Math.sin(ang) * r);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      chevPosts.setMatrixAt(i, dummy.matrix);
    }
    chevPosts.instanceMatrix.needsUpdate = true;
    chevPosts.computeBoundingSphere();
    rbGroup.add(chevPosts);

    group.add(rbGroup);

    // Matching Rapier physics: flat drivable deck disc + solid raised central island cylinder proxy
    this.physics.addChunkBox(
      chunkKey,
      rb.x,
      rb.y - 0.17,
      rb.z,
      rb.outerRadius + 1.0,
      0.15,
      rb.outerRadius + 1.0,
      0,
      0.95,
      0.02,
    );
    const islandHalf = rb.innerRadius * 0.72;
    this.physics.addChunkBox(chunkKey, rb.x, rb.y + 0.5, rb.z, islandHalf, 0.65, islandHalf, 0, 0.5, 0.15);
  }

  /** Build rounded corner aprons, crosswalks & stop lines for intersections in chunk (cx, cz) */
  buildIntersectionsForChunk(
    group: THREE.Group,
    cx: number,
    cz: number,
    size: number,
  ): void {
    for (const ix of ROAD_INTERSECTIONS) {
      if (Math.round(ix.x / size) !== cx || Math.round(ix.z / size) !== cz) continue;
      this.addIntersectionDetails(group, ix);
    }
  }

  private addIntersectionDetails(group: THREE.Group, ix: RoadIntersection): void {
    const halfP = ix.primaryWidth * 0.5;
    const halfS = ix.secondaryWidth * 0.5;
    const markY = ix.y + 0.042;
    const apronY = ix.y + 0.028;

    // 1. Unified asphalt intersection apron with smooth rounded corner fillets
    const filletR = 3.6;
    const shape = new THREE.Shape();
    const w = halfP + filletR;
    const d = halfS + filletR;
    shape.moveTo(-w + filletR, -d);
    shape.lineTo(w - filletR, -d);
    shape.quadraticCurveTo(w, -d, w, -d + filletR);
    shape.lineTo(w, d - filletR);
    shape.quadraticCurveTo(w, d, w - filletR, d);
    shape.lineTo(-w + filletR, d);
    shape.quadraticCurveTo(-w, d, -w, d - filletR);
    shape.lineTo(-w, -d + filletR);
    shape.quadraticCurveTo(-w, -d, -w + filletR, -d);

    const apronGeo = new THREE.ShapeGeometry(shape, 5);
    apronGeo.rotateX(-Math.PI / 2);
    const apron = new THREE.Mesh(apronGeo, this.materials.roadPlain);
    apron.position.set(ix.x, apronY, ix.z);
    apron.receiveShadow = true;
    group.add(apron);

    // 2. White stop lines & zebra crosswalks on east/west approaches and north/south boulevard faces
    const isUrbanBoulevard = ix.roadIds.includes('boulevard_main') || ix.roadIds.includes('avenue_inland');
    const dummy = new THREE.Object3D();

    // Stop lines across north/south approaches
    const stopNS = new THREE.Mesh(this.stopLineGeo, this.materials.roadMarking);
    stopNS.scale.set(ix.primaryWidth * 0.44, 1, 1);
    stopNS.position.set(ix.x - halfP * 0.25, markY, ix.z - halfS - 2.9);
    group.add(stopNS);

    const stopNS2 = new THREE.Mesh(this.stopLineGeo, this.materials.roadMarking);
    stopNS2.scale.set(ix.primaryWidth * 0.44, 1, 1);
    stopNS2.position.set(ix.x + halfP * 0.25, markY, ix.z + halfS + 2.9);
    group.add(stopNS2);

    // Stop line on west cross-street approach
    const stopW = new THREE.Mesh(this.stopLineGeo, this.materials.roadMarking);
    stopW.rotation.y = Math.PI / 2;
    stopW.scale.set(ix.secondaryWidth * 0.44, 1, 1);
    stopW.position.set(ix.x - halfP - 2.9, markY, ix.z + halfS * 0.24);
    group.add(stopW);

    if (isUrbanBoulevard) {
      // Zebra crosswalk across the west cross-street mouth
      const stripes = Math.max(4, Math.floor(ix.secondaryWidth / 1.45));
      const zebraW = new THREE.InstancedMesh(this.zebraBarGeo, this.materials.roadMarking, stripes);
      for (let i = 0; i < stripes; i++) {
        const off = -halfS + 0.9 + (i / Math.max(1, stripes - 1)) * (ix.secondaryWidth - 1.8);
        dummy.position.set(ix.x - halfP - 1.15, markY, ix.z + off);
        dummy.rotation.set(0, Math.PI / 2, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        zebraW.setMatrixAt(i, dummy.matrix);
      }
      zebraW.instanceMatrix.needsUpdate = true;
      zebraW.computeBoundingSphere();
      group.add(zebraW);

      // Zebra crosswalk across the primary north edge
      const stripesNS = Math.max(6, Math.floor(ix.primaryWidth / 1.65));
      const zebraN = new THREE.InstancedMesh(this.zebraBarGeo, this.materials.roadMarking, stripesNS);
      for (let i = 0; i < stripesNS; i++) {
        const off = -halfP + 1.1 + (i / Math.max(1, stripesNS - 1)) * (ix.primaryWidth - 2.2);
        dummy.position.set(ix.x + off, markY, ix.z - halfS - 1.25);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        zebraN.setMatrixAt(i, dummy.matrix);
      }
      zebraN.instanceMatrix.needsUpdate = true;
      zebraN.computeBoundingSphere();
      group.add(zebraN);
    }
  }

  /** Add continuous lane markings (double yellow centerline + dashed white lane dividers) per segment slice */
  addRibbonMarkings(
    group: THREE.Group,
    seg: RoadSegmentSpec,
    startIdx: number,
    endIdx: number,
    yOffset = 0.036,
  ): void {
    const pts = seg.points;
    const dummy = new THREE.Object3D();

    const centerBars: { x: number; y: number; z: number; yaw: number; bank: number; len: number; lat: number }[] = [];
    const laneDashes: { x: number; y: number; z: number; yaw: number; bank: number; len: number; lat: number }[] = [];

    for (let i = startIdx; i < endIdx; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.5) continue;

      // Skip markings right inside major intersections & roundabouts
      let skip = false;
      for (const ix of ROAD_INTERSECTIONS) {
        if (Math.hypot(mx - ix.x, mz - ix.z) < ix.radius - 1.5) {
          skip = true;
          break;
        }
      }
      if (skip) continue;
      for (const rb of ROAD_ROUNDABOUTS) {
        if (Math.hypot(mx - rb.x, mz - rb.z) < rb.outerRadius - 0.5) {
          skip = true;
          break;
        }
      }
      if (skip) continue;

      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const bank = (a.bankAngle + b.bankAngle) * 0.5;
      const my = (a.y + b.y) * 0.5 + yOffset;

      // Solid double yellow centerline for multi-lane roads without raised concrete median
      if (!seg.hasMedian) {
        for (const side of [-0.22, 0.22]) {
          centerBars.push({
            x: mx + ((a.nx + b.nx) * 0.5) * side,
            y: my + Math.sin(bank) * side,
            z: mz + ((a.nz + b.nz) * 0.5) * side,
            yaw,
            bank,
            len: len + 0.08,
            lat: side,
          });
        }
      }

      // Dashed white lane dividers between same-direction lanes
      if (seg.lanesPerDir >= 2 && i % 2 === 0) {
        const laneStep = seg.width / seg.lanes;
        for (let l = 1; l < seg.lanesPerDir; l++) {
          const offset = (seg.hasMedian ? seg.medianWidth * 0.5 : 0) + l * laneStep;
          for (const side of [-offset, offset]) {
            laneDashes.push({
              x: mx + ((a.nx + b.nx) * 0.5) * side,
              y: my + Math.sin(bank) * side,
              z: mz + ((a.nz + b.nz) * 0.5) * side,
              yaw,
              bank,
              len: Math.min(len * 0.58, 5.2),
              lat: side,
            });
          }
        }
      }
    }

    if (centerBars.length > 0) {
      const barGeo = new THREE.PlaneGeometry(0.14, 1);
      barGeo.rotateX(-Math.PI / 2);
      const mesh = new THREE.InstancedMesh(barGeo, this.materials.roadMarkingYellow, centerBars.length);
      centerBars.forEach((b, idx) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.yaw, b.bank, 'YXZ');
        dummy.scale.set(1, 1, b.len);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }

    if (laneDashes.length > 0) {
      const dashGeo = new THREE.PlaneGeometry(0.16, 1);
      dashGeo.rotateX(-Math.PI / 2);
      const mesh = new THREE.InstancedMesh(dashGeo, this.materials.roadMarking, laneDashes.length);
      laneDashes.forEach((d, idx) => {
        dummy.position.set(d.x, d.y, d.z);
        dummy.rotation.set(0, d.yaw, d.bank, 'YXZ');
        dummy.scale.set(1, 1, d.len);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }

  dispose(): void {
    this.stopLineGeo.userData.shared = false;
    this.zebraBarGeo.userData.shared = false;
    this.stopLineGeo.dispose();
    this.zebraBarGeo.dispose();
  }
}
