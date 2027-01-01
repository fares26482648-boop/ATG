import * as THREE from 'three';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { getCoastlineX } from './WorldMath';
import {
  BridgeSample,
  COASTAL_BRIDGES,
  CurvedBridgeSpec,
  getBoulevardCenterX,
  getBoulevardFrame,
  getBoulevardSurfaceY,
  isNearAnyBridge,
} from './CurvedRoadMath';

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Builds 3D curved ribbon highways, banked turns, sidewalks, guardrails,
 * highway tunnel, the upgraded twin-pylon cable-stayed bridge, and two
 * real curved bay flyover/arch bridges forming a complete coastal loop.
 */
export class RoadSystem {
  private materials: MaterialLibrary;
  private physics: PhysicsWorld;

  constructor(materials: MaterialLibrary, physics: PhysicsWorld) {
    this.materials = materials;
    this.physics = physics;
  }

  buildChunk(cx: number, cz: number, chunkKey: string): THREE.Group {
    const group = new THREE.Group();
    group.name = `roads_${chunkKey}`;
    const size = WORLD_CONFIG.chunkSize;
    const half = size * 0.5;
    const originX = cx * size;
    const originZ = cz * size;
    const roadY = 1.85 + WORLD_CONFIG.roadHeightOffset;

    // 1. Primary Sweeping 6-Lane Curved Coastal Boulevard (following getBoulevardCenterX(z))
    const sampleCenterX = getBoulevardCenterX(originZ);
    const minBX = Math.min(
      getBoulevardCenterX(originZ - half),
      sampleCenterX,
      getBoulevardCenterX(originZ + half),
    );
    const maxBX = Math.max(
      getBoulevardCenterX(originZ - half),
      sampleCenterX,
      getBoulevardCenterX(originZ + half),
    );
    if (Math.abs(originZ) < 5400 && originX + half >= minBX - 28 && originX - half <= maxBX + 28) {
      // Only build the boulevard once inside the chunk owning its midpoint X
      const ownerCx = Math.round(sampleCenterX / size);
      if (cx === ownerCx) {
        this.addCurvedBoulevard(group, chunkKey, originZ, half, roadY);
      }
    }

    // 2. Secondary Inland Commercial Avenue (x = -120, z = -4800..4800)
    if (Math.abs(originX + 120) < half + 12 && Math.abs(originZ) < 4800) {
      const roadGeo = new THREE.PlaneGeometry(WORLD_CONFIG.roadWidthSecondary, size, 1, 1);
      roadGeo.rotateX(-Math.PI / 2);
      const uv = roadGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 5);
      const road = new THREE.Mesh(roadGeo, this.materials.roadMain);
      road.position.set(-120, roadY + 0.01, originZ);
      road.receiveShadow = true;
      group.add(road);
      this.physics.addChunkBox(
        chunkKey,
        -120,
        roadY - 0.17,
        originZ,
        WORLD_CONFIG.roadWidthSecondary * 0.5,
        0.15,
        half,
        0,
        0.92,
        0.02,
      );
    }

    // 3. East-West Cross Streets (dense every 160m in metro & North Town, every 320m in rural corridor)
    const crossZ = Math.round(originZ / 160) * 160;
    const denseCross =
      Math.abs(crossZ) < 880 ||
      (crossZ >= WORLD_CONFIG.northTownMinZ - 80 && crossZ <= WORLD_CONFIG.northTownMaxZ + 80);
    const allowThisCross =
      denseCross || Math.abs((((crossZ + 160) % 320) + 320) % 320 - 160) <= 10;
    if (allowThisCross && Math.abs(crossZ - originZ) <= half && originX >= -240 && originX <= 120 && Math.abs(crossZ) < 4800) {
      const startX = Math.max(-210, originX - half);
      const endX = Math.min(Math.max(getCoastlineX(crossZ) - 24, getBoulevardCenterX(crossZ) + 18), originX + half);
      const lengthX = endX - startX;
      if (lengthX > 8) {
        const roadGeo = new THREE.PlaneGeometry(lengthX, WORLD_CONFIG.roadWidthSecondary, 1, 1);
        roadGeo.rotateX(-Math.PI / 2);
        const road = new THREE.Mesh(roadGeo, this.materials.roadPlain);
        road.position.set((startX + endX) * 0.5, roadY + 0.012, crossZ);
        road.receiveShadow = true;
        group.add(road);
        this.physics.addChunkBox(
          chunkKey,
          (startX + endX) * 0.5,
          roadY - 0.17,
          crossZ,
          lengthX * 0.5,
          0.15,
          WORLD_CONFIG.roadWidthSecondary * 0.5,
          0,
          0.92,
          0.02,
        );
      }
    }

    // 3b. Cross-State Grand Highways: West Highlands Highway (z = -1600) & South Wetlands Parkway (z = 1600)
    for (const hwyZ of [WORLD_CONFIG.northHighwayZ, WORLD_CONFIG.southHighwayZ]) {
      if (Math.abs(hwyZ - originZ) <= half) {
        const hx0 = Math.max(WORLD_CONFIG.westHighwayEndX, originX - half);
        const hx1 = Math.min(WORLD_CONFIG.bridgeCenterX + 10, originX + half);
        if (hx1 > hx0 + 2) {
          const len = hx1 - hx0;
          const hGeo = new THREE.PlaneGeometry(len, WORLD_CONFIG.roadWidthSecondary, 1, 1);
          hGeo.rotateX(-Math.PI / 2);
          const hUv = hGeo.attributes.uv;
          for (let i = 0; i < hUv.count; i++) hUv.setX(i, hUv.getX(i) * (len / 32));
          const hMesh = new THREE.Mesh(hGeo, this.materials.roadPlain);
          hMesh.position.set((hx0 + hx1) * 0.5, roadY + 0.018, hwyZ);
          hMesh.receiveShadow = true;
          group.add(hMesh);
          this.physics.addChunkBox(
            chunkKey,
            (hx0 + hx1) * 0.5,
            roadY - 0.17,
            hwyZ,
            len * 0.5,
            0.15,
            WORLD_CONFIG.roadWidthSecondary * 0.5,
            0,
            0.94,
            0.02,
          );
        }
      }
    }

    // 4. All 3 Coastal Bridges (Cable-Stayed Main + North Bay Curved + South Bay Curved Arch)
    for (const bridge of COASTAL_BRIDGES) {
      this.addBridgeSegmentsForChunk(group, chunkKey, bridge, cx, cz, size);
    }

    // 5. Extended North Barrier Bay & Southern 7-Island Keys Highway (x = 160, z = -2400..4800)
    const bx = WORLD_CONFIG.bridgeCenterX;
    if (Math.round(bx / size) === cx) {
      for (const [aMin, aMax] of [
        [WORLD_CONFIG.northCausewayEndZ, WORLD_CONFIG.bridgeStartZ],
        [WORLD_CONFIG.bridgeEndZ, WORLD_CONFIG.keysEndZ],
      ]) {
        const s0 = Math.max(originZ - half, aMin);
        const s1 = Math.min(originZ + half, aMax);
        if (s1 > s0 + 2) {
          const len = s1 - s0;
          const rGeo = new THREE.PlaneGeometry(WORLD_CONFIG.roadWidthSecondary, len);
          rGeo.rotateX(-Math.PI / 2);
          const mesh = new THREE.Mesh(rGeo, this.materials.roadMain);
          mesh.position.set(bx, roadY + 0.02, (s0 + s1) * 0.5);
          mesh.receiveShadow = true;
          group.add(mesh);
          this.physics.addChunkBox(
            chunkKey,
            bx,
            roadY - 0.17,
            (s0 + s1) * 0.5,
            WORLD_CONFIG.roadWidthSecondary * 0.5,
            0.15,
            len * 0.5,
            0,
            0.94,
            0.02,
          );
        }
      }
    }

    // 6. International Airport Runway (350m x 34m), concrete apron & access road
    this.addAirportRunwayForChunk(group, chunkKey, originX, originZ, half, roadY);

    // 7. Central Pavilion Paved Plaza (x = 34, z = -40)
    if (Math.hypot(originX - 34, originZ + 40) < size * 0.85) {
      const plazaGeo = new THREE.CylinderGeometry(13.5, 14.2, 0.36, 32);
      const plaza = new THREE.Mesh(plazaGeo, this.materials.plazaStone);
      plaza.position.set(34, 1.85 + 0.08, -40);
      plaza.receiveShadow = true;
      group.add(plaza);
      this.physics.addChunkBox(chunkKey, 34, 1.88, -40, 11.5, 0.16, 11.5, 0, 0.88, 0.02);
    }

    return group;
  }

  /** Builds the marked 350m International Airport runway, concrete apron, edge lights & access road */
  private addAirportRunwayForChunk(
    group: THREE.Group,
    chunkKey: string,
    originX: number,
    originZ: number,
    half: number,
    roadY: number,
  ): void {
    const ap = WORLD_CONFIG.airport;
    const x0 = Math.max(originX - half, ap.apronMinX);
    const x1 = Math.min(originX + half, ap.apronMaxX);
    const z0 = Math.max(originZ - half, ap.apronMinZ);
    const z1 = Math.min(originZ + half, ap.apronMaxZ);

    if (x1 > x0 + 2 && z1 > z0 + 2) {
      const w = x1 - x0;
      const d = z1 - z0;
      const cxA = (x0 + x1) * 0.5;
      const czA = (z0 + z1) * 0.5;
      const apron = new THREE.Mesh(new THREE.PlaneGeometry(w, d), this.materials.concrete);
      apron.rotation.x = -Math.PI / 2;
      apron.position.set(cxA, roadY - 0.005, czA);
      apron.receiveShadow = true;
      group.add(apron);
      this.physics.addChunkBox(chunkKey, cxA, roadY - 0.17, czA, w * 0.5, 0.15, d * 0.5, 0, 0.94, 0.02);
    }

    // Marked runway strip
    const rz0 = Math.max(originZ - half, ap.centerZ - ap.runwayHalfLength);
    const rz1 = Math.min(originZ + half, ap.centerZ + ap.runwayHalfLength);
    if (rz1 > rz0 + 2 && Math.abs(ap.centerX - originX) <= half + ap.runwayHalfWidth) {
      const len = rz1 - rz0;
      const midZ = (rz0 + rz1) * 0.5;
      const rMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(ap.runwayHalfWidth * 2, len),
        this.materials.roadPlain,
      );
      rMesh.rotation.x = -Math.PI / 2;
      rMesh.position.set(ap.centerX, roadY + 0.016, midZ);
      rMesh.receiveShadow = true;
      group.add(rMesh);

      // Dashed white runway centerline & glowing edge beacon lights
      const dashMat = this.materials.plazaStone;
      for (let z = rz0 + 6; z < rz1 - 4; z += 18) {
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 9), dashMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(ap.centerX, roadY + 0.026, z);
        group.add(dash);
      }
      for (let z = rz0 + 8; z < rz1 - 4; z += 28) {
        for (const side of [-1, 1]) {
          const light = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.55), this.materials.lampBulb);
          light.position.set(ap.centerX + side * (ap.runwayHalfWidth + 0.9), roadY + 0.18, z);
          group.add(light);
        }
      }
      // Threshold stripes near both runway ends
      for (const endZ of [ap.centerZ - ap.runwayHalfLength + 8, ap.centerZ + ap.runwayHalfLength - 8]) {
        if (endZ >= rz0 && endZ <= rz1) {
          for (let sx = -12; sx <= 12; sx += 4) {
            const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 12), dashMat);
            stripe.rotation.x = -Math.PI / 2;
            stripe.position.set(ap.centerX + sx, roadY + 0.028, endZ);
            group.add(stripe);
          }
        }
      }
    }

    // Access road linking inland avenue (-120) directly to airport apron (-220) at z = 420
    if (Math.abs(ap.centerZ - originZ) <= half) {
      const ax0 = Math.max(originX - half, -240);
      const ax1 = Math.min(originX + half, -110);
      if (ax1 > ax0 + 2) {
        const len = ax1 - ax0;
        const access = new THREE.Mesh(new THREE.PlaneGeometry(len, 18), this.materials.roadPlain);
        access.rotation.x = -Math.PI / 2;
        access.position.set((ax0 + ax1) * 0.5, roadY + 0.02, ap.centerZ);
        access.receiveShadow = true;
        group.add(access);
        this.physics.addChunkBox(chunkKey, (ax0 + ax1) * 0.5, roadY - 0.17, ap.centerZ, len * 0.5, 0.15, 9, 0, 0.93, 0.02);
      }
    }
  }

  /**
   * Builds the sweeping curved 32m 6-lane boulevard with tangent-aligned UVs,
   * superelevation banking, curved sidewalks, center median, and oriented Rapier colliders.
   */
  private addCurvedBoulevard(
    group: THREE.Group,
    chunkKey: string,
    originZ: number,
    half: number,
    roadY: number,
  ): void {
    const segs = 16;
    const zStart = originZ - half;
    const dz = (half * 2) / segs;
    const halfRoad = WORLD_CONFIG.roadWidthMain * 0.5;
    const swW = WORLD_CONFIG.sidewalkWidth;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const swPositions: number[] = [];
    const swUvs: number[] = [];
    const swIndices: number[] = [];

    const frames = [];
    for (let i = 0; i <= segs; i++) {
      frames.push(getBoulevardFrame(zStart + i * dz));
    }

    let arcLen = 0;
    for (let i = 0; i <= segs; i++) {
      const f = frames[i];
      if (i > 0) {
        const pf = frames[i - 1];
        arcLen += Math.hypot(f.x - pf.x, f.z - pf.z);
      }

      const bankSin = Math.sin(f.bankAngle);
      const lx = f.x - f.nx * halfRoad;
      const lz = f.z - f.nz * halfRoad;
      const rx = f.x + f.nx * halfRoad;
      const rz = f.z + f.nz * halfRoad;
      const ly = roadY - halfRoad * bankSin;
      const ry = roadY + halfRoad * bankSin;

      positions.push(lx, ly, lz, rx, ry, rz);
      const vCoord = arcLen / 32;
      uvs.push(0, vCoord, 1, vCoord);

      if (i < segs) {
        const base = i * 2;
        // Upward (+Y) winding: (L0, L1, R0), (R0, L1, R1)
        indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }

      // Left & right low flush concrete sidewalk strips (cleanly cut at every intersection, highway & bridge mouth!)
      for (const side of [-1, 1]) {
        const innerOff = side * halfRoad;
        const outerOff = side * (halfRoad + swW);
        const ix = f.x + f.nx * innerOff;
        const iz = f.z + f.nz * innerOff;
        const ox = f.x + f.nx * outerOff;
        const oz = f.z + f.nz * outerOff;
        const syInner = roadY + innerOff * bankSin + 0.015; // flush beveled curb edge
        const syOuter = roadY + outerOff * bankSin + 0.06;

        if (side === -1) {
          swPositions.push(ox, syOuter, oz, ix, syInner, iz);
        } else {
          swPositions.push(ix, syInner, iz, ox, syOuter, oz);
        }
        swUvs.push(0, arcLen / 8, 1, arcLen / 8);
      }
      if (i < segs) {
        const fNext = frames[i + 1];
        const segMidZ = (f.z + fNext.z) * 0.5;
        const crossMod = Math.abs((((segMidZ + 80) % 160) + 160) % 160 - 80);
        const denseCross =
          Math.abs(segMidZ) < 880 ||
          (segMidZ >= WORLD_CONFIG.northTownMinZ - 80 && segMidZ <= WORLD_CONFIG.northTownMaxZ + 80);
        const hitsCross =
          crossMod < 15 &&
          (denseCross || Math.abs((((segMidZ + 160) % 320) + 320) % 320 - 160) < 20) &&
          Math.abs(segMidZ) < 4800;
        const hitsGrandHwy =
          Math.abs(segMidZ - WORLD_CONFIG.northHighwayZ) < 16 ||
          Math.abs(segMidZ - WORLD_CONFIG.southHighwayZ) < 16;

        for (let sIdx = 0; sIdx < 2; sIdx++) {
          const side = sIdx === 0 ? -1 : 1;
          const midX = (f.x + fNext.x) * 0.5 + ((f.nx + fNext.nx) * 0.5) * side * (halfRoad + swW * 0.5);
          const hitsBridge =
            side === 1 &&
            (isNearAnyBridge(midX, segMidZ, 12) ||
              Math.abs(segMidZ + 200) < 24 ||
              Math.abs(segMidZ - 270) < 24);
          if (hitsCross || hitsGrandHwy || hitsBridge) continue;

          const b0 = i * 4 + sIdx * 2;
          const b1 = (i + 1) * 4 + sIdx * 2;
          swIndices.push(b0, b1, b0 + 1, b0 + 1, b1, b1 + 1);
        }
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();
    const roadMesh = new THREE.Mesh(roadGeo, this.materials.roadMain);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);

    if (swIndices.length > 0) {
      const swGeo = new THREE.BufferGeometry();
      swGeo.setAttribute('position', new THREE.Float32BufferAttribute(swPositions, 3));
      swGeo.setAttribute('uv', new THREE.Float32BufferAttribute(swUvs, 2));
      swGeo.setIndex(swIndices);
      swGeo.computeVertexNormals();
      const swMesh = new THREE.Mesh(swGeo, this.materials.sidewalk);
      swMesh.receiveShadow = true;
      group.add(swMesh);
    }

    // Center raised median curb segments + oriented Rapier colliders along the curve
    for (let i = 0; i < segs; i++) {
      const f0 = frames[i];
      const f1 = frames[i + 1];
      const mx = (f0.x + f1.x) * 0.5;
      const mz = (f0.z + f1.z) * 0.5;
      const segLen = Math.hypot(f1.x - f0.x, f1.z - f0.z);
      const segYaw = Math.atan2(f1.x - f0.x, f1.z - f0.z);
      const avgBank = (f0.bankAngle + f1.bankAngle) * 0.5;

      // Cross-street, Grand Highway & bridge turn-in gaps (zero medians blocking intersections!)
      const crossMod = Math.abs((((mz + 80) % 160) + 160) % 160 - 80);
      const inGrandHwy =
        Math.abs(mz - WORLD_CONFIG.northHighwayZ) < 18 ||
        Math.abs(mz - WORLD_CONFIG.southHighwayZ) < 18;
      const inBridgeTurn = Math.abs(mz + 200) < 24 || Math.abs(mz - 270) < 24;
      if (crossMod > 16 && !inGrandHwy && !inBridgeTurn) {
        const medianGeo = new THREE.BoxGeometry(0.6, 0.08, segLen + 0.12);
        const median = new THREE.Mesh(medianGeo, this.materials.concrete);
        median.position.set(mx, getBoulevardSurfaceY(mx, mz) + 0.02, mz);
        median.rotation.y = segYaw;
        median.receiveShadow = true;
        group.add(median);
      }

      // Oriented Rapier collider matching curve yaw + superelevation banking
      _euler.set(0, segYaw, avgBank, 'YXZ');
      _quat.setFromEuler(_euler);
      this.physics.addChunkOrientedBox(
        chunkKey,
        mx,
        getBoulevardSurfaceY(mx, mz) - 0.17,
        mz,
        halfRoad + swW,
        0.15,
        segLen * 0.5 + 0.12,
        _quat.x,
        _quat.y,
        _quat.z,
        _quat.w,
        0.95,
        0.02,
      );
    }

    // Highway Tunnel / Overpass Arch segment around z = 180
    if (originZ >= 120 && originZ <= 240 && Math.abs(180 - originZ) <= half + 10) {
      this.addHighwayTunnel(group, chunkKey, getBoulevardCenterX(180), roadY, 180);
    }

    // Coastal boardwalk deck split into clean segments (NEVER crosses cross streets, highways, or bridges!)
    const bwSegLen = 16;
    const bwGeo = new THREE.BoxGeometry(5.2, 0.16, bwSegLen);
    for (let lz = -half + bwSegLen * 0.5; lz < half; lz += bwSegLen) {
      const wz = originZ + lz;
      const coastX = getCoastlineX(wz);
      const centerBX = getBoulevardCenterX(wz);
      const bwX = coastX - 24;
      if (coastX <= 48 || coastX >= 120 || bwX <= centerBX + halfRoad + swW + 4) continue;

      const crossMod = Math.abs((((wz + 80) % 160) + 160) % 160 - 80);
      if (crossMod < 16) continue;
      if (
        Math.abs(wz - WORLD_CONFIG.northHighwayZ) < 18 ||
        Math.abs(wz - WORLD_CONFIG.southHighwayZ) < 18
      ) {
        continue;
      }
      if (isNearAnyBridge(bwX, wz, 14)) continue;

      const bw = new THREE.Mesh(bwGeo, this.materials.woodBoardwalk);
      bw.position.set(bwX, roadY + 0.04, wz);
      bw.receiveShadow = true;
      group.add(bw);
    }
  }

  /**
   * Builds curved/cable-stayed bridge deck segments, concrete piers, guardrails,
   * steel arches, and A-frame pylons with diagonal cables owned strictly by one chunk.
   */
  private addBridgeSegmentsForChunk(
    group: THREE.Group,
    chunkKey: string,
    bridge: CurvedBridgeSpec,
    cx: number,
    cz: number,
    size: number,
  ): void {
    const half = size * 0.5;
    if (
      cx * size + half < bridge.minX ||
      cx * size - half > bridge.maxX ||
      cz * size + half < bridge.minZ ||
      cz * size - half > bridge.maxZ
    ) {
      return;
    }
    const samples = bridge.samples;
    const deckW = bridge.width;
    const railH = 1.25;

    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const mz = (a.z + b.z) * 0.5;

      // Exact single-chunk ownership guarantees zero overlap & zero missing segments
      if (Math.round(mx / size) !== cx || Math.round(mz / size) !== cz) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const horizLen = Math.hypot(dx, dz) || 1;
      const slopeLen = Math.hypot(dx, dy, dz);
      const yaw = Math.atan2(dx, dz);
      const pitch = -Math.atan2(dy, horizLen);
      const bank = (a.bankAngle + b.bankAngle) * 0.5;

      _euler.set(pitch, yaw, bank, 'YXZ');
      _quat.setFromEuler(_euler);

      // Structural concrete/steel girder deck
      const deckGeo = new THREE.BoxGeometry(deckW, 0.85, slopeLen + 0.45);
      const deck = new THREE.Mesh(deckGeo, this.materials.bridgeDeck);
      deck.position.set(mx, my - 0.42, mz);
      deck.quaternion.copy(_quat);
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      // Crisp asphalt road surface on bridge deck
      const surfGeo = new THREE.PlaneGeometry(deckW - 2.0, slopeLen + 0.45);
      surfGeo.rotateX(-Math.PI / 2);
      const surf = new THREE.Mesh(
        surfGeo,
        bridge.style === 'cable_stayed' ? this.materials.roadMain : this.materials.roadPlain,
      );
      surf.position.set(mx, my + 0.012, mz);
      surf.quaternion.copy(_quat);
      surf.receiveShadow = true;
      group.add(surf);

      // Metallic guardrails + glowing edge markers
      const railGeo = new THREE.BoxGeometry(0.32, railH, slopeLen + 0.35);
      for (const side of [-1, 1]) {
        const offX = ((a.nx + b.nx) * 0.5) * side * (deckW * 0.5 - 0.25);
        const offZ = ((a.nz + b.nz) * 0.5) * side * (deckW * 0.5 - 0.25);
        const rail = new THREE.Mesh(railGeo, this.materials.guardrailMetal);
        rail.position.set(mx + offX, my + railH * 0.5, mz + offZ);
        rail.quaternion.copy(_quat);
        rail.castShadow = true;
        group.add(rail);

        // Elevated bridge lamp post every 4th segment
        if (i % 4 === 0 && my > 3.6) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 6), this.materials.lampPole);
          post.position.set(mx + offX, my + 2.1, mz + offZ);
          group.add(post);
          const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.25), this.materials.lampBulb);
          bulb.position.set(mx + offX * 0.92, my + 4.15, mz + offZ * 0.92);
          group.add(bulb);
        }
      }

      // Twin concrete support piers extending down into the lagoon seabed
      if (i > 1 && i < samples.length - 2 && i % 4 === 0 && my > 3.5) {
        const pierH = my + 9.5;
        const pierGeo = new THREE.CylinderGeometry(1.1, 1.45, pierH, 10);
        const spread = deckW * 0.32;
        for (const side of [-1, 1]) {
          const px = mx + ((a.nx + b.nx) * 0.5) * side * spread;
          const pz = mz + ((a.nz + b.nz) * 0.5) * side * spread;
          const pier = new THREE.Mesh(pierGeo, this.materials.concrete);
          pier.position.set(px, my - pierH * 0.5 - 0.4, pz);
          pier.castShadow = true;
          pier.receiveShadow = true;
          group.add(pier);
        }
      }

      // Signature overhead steel arch ribs for South Bay Curved Arch Bridge
      if (bridge.style === 'curved_arch' && i >= 6 && i <= samples.length - 7) {
        const archT = (i - 6) / Math.max(1, samples.length - 13);
        const archRise = Math.sin(archT * Math.PI) * 10.5;
        if (archRise > 1.2) {
          for (const side of [-1, 1]) {
            const offX = ((a.nx + b.nx) * 0.5) * side * (deckW * 0.46);
            const offZ = ((a.nz + b.nz) * 0.5) * side * (deckW * 0.46);
            const rib = new THREE.Mesh(
              new THREE.BoxGeometry(0.65, 0.85, slopeLen + 0.5),
              this.materials.guardrailMetal,
            );
            rib.position.set(mx + offX, my + archRise, mz + offZ);
            rib.quaternion.copy(_quat);
            rib.castShadow = true;
            group.add(rib);

            // Vertical steel suspender rod connecting arch to deck
            if (i % 2 === 0) {
              const rod = new THREE.Mesh(
                new THREE.CylinderGeometry(0.08, 0.08, archRise, 6),
                this.materials.brushedBronze,
              );
              rod.position.set(mx + offX, my + archRise * 0.5, mz + offZ);
              group.add(rod);
            }
          }
          // Overhead cross-brace connecting left & right arch ribs
          if (i % 4 === 0 && archRise > 5.0) {
            const brace = new THREE.Mesh(
              new THREE.BoxGeometry(deckW * 0.92, 0.45, 0.55),
              this.materials.guardrailMetal,
            );
            brace.position.set(mx, my + archRise, mz);
            brace.rotation.y = yaw;
            group.add(brace);
          }
        }
      }

      // Full 3D quaternion-oriented Rapier deck collider recessed 0.02m below analytical tire surface
      this.physics.addChunkOrientedBox(
        chunkKey,
        mx,
        my - 0.44,
        mz,
        deckW * 0.5,
        0.42,
        slopeLen * 0.5 + 0.12,
        _quat.x,
        _quat.y,
        _quat.z,
        _quat.w,
        0.95,
        0.02,
      );

      // Physical guardrail side walls ONLY on genuinely elevated bridge spans (my >= 3.6m)
      // Eliminates every low/invisible barrier where bridge ramps meet flat roads & intersections!
      if (i >= 4 && i < samples.length - 5 && my >= 3.6) {
        for (const side of [-1, 1]) {
          const offX = ((a.nx + b.nx) * 0.5) * side * (deckW * 0.5 + 0.28);
          const offZ = ((a.nz + b.nz) * 0.5) * side * (deckW * 0.5 + 0.28);
          const rx = mx + offX;
          const rz = mz + offZ;
          if (my < 6.5) {
            const onBoul = Math.abs(rx - getBoulevardCenterX(rz)) <= WORLD_CONFIG.roadWidthMain * 0.5 + 2.0;
            const onCause = Math.abs(rx - WORLD_CONFIG.bridgeCenterX) <= WORLD_CONFIG.roadWidthSecondary * 0.5 + 2.5 &&
              rz >= WORLD_CONFIG.northCausewayEndZ && rz <= WORLD_CONFIG.keysEndZ;
            const modZ = Math.abs((((rz + 80) % 160) + 160) % 160 - 80);
            const onCross = modZ <= WORLD_CONFIG.roadWidthSecondary * 0.5 + 2.0 && rx >= -210 && rx <= 95;
            if (onBoul || onCause || onCross) continue;
          }
          this.physics.addChunkOrientedBox(
            chunkKey,
            rx,
            my + railH * 0.55,
            rz,
            0.22,
            railH * 0.55,
            slopeLen * 0.5 + 0.12,
            _quat.x,
            _quat.y,
            _quat.z,
            _quat.w,
            0.4,
            0.18,
          );
        }
      }
    }

    // Twin sculpted A-frame pylons + tensioned steel stay cables for the main Cable-Stayed Bridge
    if (bridge.style === 'cable_stayed') {
      this.addCableStayedPylons(group, chunkKey, bridge, cx, cz, size);
    }
  }

  private addCableStayedPylons(
    group: THREE.Group,
    chunkKey: string,
    bridge: CurvedBridgeSpec,
    cx: number,
    cz: number,
    size: number,
  ): void {
    const pylonIndices = [13, 27];
    const deckW = bridge.width;
    const halfW = deckW * 0.5 + 2.2;

    for (const pIdx of pylonIndices) {
      const p: BridgeSample | undefined = bridge.samples[pIdx];
      if (!p) continue;
      if (Math.round(p.x / size) !== cx || Math.round(p.z / size) !== cz) continue;

      const towerH = 38;
      const baseY = -8;
      const topY = p.y + towerH;
      const colH = topY - baseY;

      // Twin tapered concrete pylon legs flanking the 24m deck
      const legGeo = new THREE.BoxGeometry(2.2, colH, 3.0);
      for (const side of [-1, 1]) {
        const lx = p.x + side * halfW;
        const leg = new THREE.Mesh(legGeo, this.materials.concrete);
        leg.position.set(lx, baseY + colH * 0.5, p.z);
        leg.castShadow = true;
        leg.receiveShadow = true;
        group.add(leg);

        // Collision pillar outside the guardrail so road stays wide open
        this.physics.addChunkBox(chunkKey, lx, p.y + 8, p.z, 1.1, 8, 1.5);
      }

      // Upper portal cross-beams creating an unmistakable modern coastal silhouette
      const beamUpper = new THREE.Mesh(
        new THREE.BoxGeometry(halfW * 2 + 2.4, 2.2, 2.6),
        this.materials.concrete,
      );
      beamUpper.position.set(p.x, topY - 4.5, p.z);
      beamUpper.castShadow = true;
      group.add(beamUpper);

      const beamMid = new THREE.Mesh(
        new THREE.BoxGeometry(halfW * 2 + 1.4, 1.6, 2.2),
        this.materials.brushedBronze,
      );
      beamMid.position.set(p.x, p.y + 14.5, p.z);
      group.add(beamMid);

      // Warm aviation/architectural beacon lights atop both pylon crowns
      for (const side of [-1, 1]) {
        const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 0.9), this.materials.lampBulb);
        beacon.position.set(p.x + side * halfW, topY + 0.25, p.z);
        group.add(beacon);
      }

      // Fanning diagonal steel stay cables anchoring deck segments to pylon crown
      for (const offset of [-9, -7, -5, -3, 3, 5, 7, 9]) {
        const sIdx = pIdx + offset;
        const target = bridge.samples[sIdx];
        if (!target) continue;
        const anchorHeight = topY - 3.0 - Math.abs(offset) * 1.4;

        for (const side of [-1, 1]) {
          _vA.set(p.x + side * halfW, anchorHeight, p.z);
          _vB.set(target.x + side * (deckW * 0.49), target.y + 0.7, target.z);
          _vDir.subVectors(_vB, _vA);
          const cableLen = _vDir.length();
          if (cableLen < 1) continue;
          const cableGeo = new THREE.CylinderGeometry(0.09, 0.09, cableLen, 5);
          const cable = new THREE.Mesh(cableGeo, this.materials.guardrailMetal);
          cable.position.addVectors(_vA, _vB).multiplyScalar(0.5);
          cable.quaternion.setFromUnitVectors(_vUp, _vDir.normalize());
          group.add(cable);
        }
      }
    }
  }

  /** Highway concrete tunnel/overpass arch spanning the wide 32m boulevard with ceiling lights */
  private addHighwayTunnel(
    group: THREE.Group,
    chunkKey: string,
    cx: number,
    roadY: number,
    cz: number,
  ): void {
    const span = WORLD_CONFIG.roadWidthMain + 12;
    const len = 38;
    const height = 8.4;

    const wallGeo = new THREE.BoxGeometry(2.2, height, len);
    const roofGeo = new THREE.BoxGeometry(span + 2.4, 1.5, len);
    const lightStripGeo = new THREE.BoxGeometry(0.45, 0.14, len - 4);

    for (const side of [-1, 1]) {
      const wx = cx + side * (span * 0.5);
      const wall = new THREE.Mesh(wallGeo, this.materials.concrete);
      wall.position.set(wx, roadY + height * 0.5, cz);
      wall.castShadow = true;
      wall.receiveShadow = true;
      group.add(wall);
      this.physics.addChunkBox(chunkKey, wx, roadY + height * 0.5, cz, 1.1, height * 0.5, len * 0.5);

      const strip = new THREE.Mesh(lightStripGeo, this.materials.lampBulb);
      strip.position.set(cx + side * (span * 0.35), roadY + height - 0.12, cz);
      group.add(strip);
    }

    const roof = new THREE.Mesh(roofGeo, this.materials.concrete);
    roof.position.set(cx, roadY + height + 0.75, cz);
    roof.castShadow = true;
    roof.receiveShadow = true;
    group.add(roof);

    const parapetGeo = new THREE.BoxGeometry(span + 2.4, 0.9, 0.4);
    for (const end of [-1, 1]) {
      const p = new THREE.Mesh(parapetGeo, this.materials.guardrailMetal);
      p.position.set(cx, roadY + height + 1.9, cz + end * (len * 0.5 - 0.2));
      group.add(p);
    }
  }
}
