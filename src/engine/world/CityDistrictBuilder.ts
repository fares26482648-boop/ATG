import * as THREE from 'three';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { mulberry32 } from '../../utils/MathUtils';
import {
  classifyDistrict,
  getCoastlineX,
  getTerrainHeight,
  isInWetlands,
  isInsideAirport,
  isOnRoad,
} from './WorldMath';
import {
  getBoulevardCenterX,
  getBoulevardFrame,
  getBoulevardLateralOffset,
  getBoulevardSurfaceY,
  isNearAnyBridge,
} from './CurvedRoadMath';

/**
 * Generates composite multi-part coastal city architecture per chunk:
 * - Art-Deco resort hotels & apartments (stepped roofs, recessed podiums, fins)
 * - Reflective glass commercial towers with mechanical crowns
 * - Industrial harbor warehouses & instanced shipping containers
 * - Streetlamps lining the main coastal boulevard
 * - Beach umbrellas along the sunlit shore
 * All buildings register exact Rapier collision boxes for real impact physics.
 */
export class CityDistrictBuilder {
  private materials: MaterialLibrary;
  private physics: PhysicsWorld;
  private lampPoleGeo: THREE.BufferGeometry;
  private lampArmGeo: THREE.BufferGeometry;
  private lampBulbGeo: THREE.BufferGeometry;
  private containerGeo: THREE.BufferGeometry;

  constructor(materials: MaterialLibrary, physics: PhysicsWorld) {
    this.materials = materials;
    this.physics = physics;

    this.lampPoleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.2, 8);
    this.lampPoleGeo.translate(0, 3.6, 0);
    this.lampArmGeo = new THREE.BoxGeometry(2.1, 0.14, 0.16);
    this.lampBulbGeo = new THREE.BoxGeometry(0.85, 0.12, 0.34);
    this.containerGeo = new THREE.BoxGeometry(2.5, 2.6, 6.2);

    this.lampPoleGeo.userData.shared = true;
    this.lampArmGeo.userData.shared = true;
    this.lampBulbGeo.userData.shared = true;
    this.containerGeo.userData.shared = true;
  }

  buildChunk(cx: number, cz: number, chunkKey: string): THREE.Group {
    const group = new THREE.Group();
    group.name = `city_${chunkKey}`;
    const size = WORLD_CONFIG.chunkSize;
    const half = size * 0.5;
    const originX = cx * size;
    const originZ = cz * size;
    const rng = mulberry32((cx * 92821) ^ (cz * 68917) ^ 313);

    // Streetlamps & overhead Vice City gantry signs along main coastal boulevard
    this.addBoulevardStreetlamps(group, originX, originZ, half);
    this.addBoulevardGantrySigns(group, chunkKey, originX, originZ, half);

    // Landmark Airport Complex (Control Tower, Terminal, Hangars, Parked Jetliner)
    this.addAirportBuildingsForChunk(group, chunkKey, originX, originZ, half);

    // Tall Industrial Port Gantry Cranes in the harbor
    if (originZ > 320 && originZ < 680 && Math.abs(originX - 48) < half + 12) {
      this.addPortGantryCrane(group, chunkKey, 56, 1.85, originZ);
    }

    // Tropical Keys & Northern Barrier Island Resort Cabanas, Villas & Wooden Piers (x = 110..260)
    if (originX >= 80 && originX <= 260 && (originZ < -140 || originZ > 140)) {
      this.addIslandResortsAndPiers(group, chunkKey, originX, originZ, half, rng);
    }

    // Skip heavy urban placement in pure ocean or deep mountain/wetland areas
    if (originX > 110 || originX < -240) {
      return group;
    }

    // Coastal beachfront umbrellas & Vice City lifeguard watchtowers near the golden shoreline
    this.addBeachUmbrellas(group, originX, originZ, half, rng);
    this.addLifeguardTowers(group, chunkKey, originX, originZ, half, rng);

    // Building block slots pushed cleanly outside the widened 32m boulevard + sidewalks
    const candidateSlots: [number, number][] = [];
    for (const dx of [-66, -42, 42, 66]) {
      for (const dz of [-48, 0, 48]) {
        candidateSlots.push([originX + dx, originZ + dz]);
      }
    }

    const containerMatrices: { x: number; y: number; z: number; rotY: number; colorHex: number }[] = [];

    const isFootprintClear = (bx: number, bz: number, padX: number, padZ: number): boolean => {
      const checks: [number, number][] = [
        [bx, bz],
        [bx - padX, bz - padZ],
        [bx + padX, bz - padZ],
        [bx - padX, bz + padZ],
        [bx + padX, bz + padZ],
        [bx - padX, bz],
        [bx + padX, bz],
        [bx, bz - padZ],
        [bx, bz + padZ],
      ];
      for (const [cxp, czp] of checks) {
        if (isOnRoad(cxp, czp)) return false;
        if (isNearAnyBridge(cxp, czp, 12)) return false;
        if (isInsideAirport(cxp, czp, 14)) return false;
        if (Math.abs(getBoulevardLateralOffset(cxp, czp)) < WORLD_CONFIG.roadWidthMain * 0.5 + WORLD_CONFIG.sidewalkWidth + 5.0) {
          return false;
        }
      }
      return true;
    };

    for (const [bx, bz] of candidateSlots) {
      if (bx < -195) continue; // Keep hills natural & clear of cross-street west ends
      if (!isFootprintClear(bx, bz, 17, 17)) continue;
      if (isInWetlands(bx, bz)) continue;
      if (Math.hypot(bx - 34, bz + 40) < 30) continue; // Keep GLB pavilion plaza clear
      const coastX = getCoastlineX(bz);
      if (bx > coastX - 24) continue; // Keep open sandy beach unobstructed

      const gy = getTerrainHeight(bx, bz);
      if (gy < 1.2 || gy > 9.0) continue;

      const district = classifyDistrict(bx, bz);

      if (district === 'industrial') {
        if (rng() > 0.45) {
          this.addWarehouse(group, chunkKey, bx, gy, bz, 22 + rng() * 10, 8 + rng() * 3, 18 + rng() * 8);
        } else {
          const palette = [0xb24a3b, 0x2b6d80, 0xc88d3a, 0x456b4e, 0x5c6672];
          for (let s = 0; s < 3; s++) {
            const stackH = 1 + Math.floor(rng() * 3);
            for (let level = 0; level < stackH; level++) {
              containerMatrices.push({
                x: bx + (s - 1) * 3.4,
                y: gy + 1.3 + level * 2.65,
                z: bz + (rng() - 0.5) * 4,
                rotY: rng() > 0.5 ? 0 : Math.PI / 2,
                colorHex: palette[Math.floor(rng() * palette.length)],
              });
            }
          }
        }
      } else if (district === 'north_town') {
        const w = 16 + rng() * 10;
        const d = 16 + rng() * 10;
        const h = bx < -60 ? 22 + rng() * 28 : 12 + rng() * 18;
        this.addCompositeBuilding(group, chunkKey, bx, gy, bz, w, h, d, bx < -80 && rng() > 0.4, rng);
      } else if (district === 'commercial' && bx < -18) {
        // Upgraded downtown skyline with taller flagship glass towers up to ~88m
        const w = 18 + rng() * 11;
        const d = 18 + rng() * 11;
        const isCoreDowntown = Math.abs(bz + 40) < 220 && bx < -55;
        const h = isCoreDowntown ? 46 + rng() * 42 : bx < -60 ? 28 + rng() * 36 : 18 + rng() * 26;
        const isGlass = bx < -48 && rng() > 0.28;
        this.addCompositeBuilding(group, chunkKey, bx, gy, bz, w, h, d, isGlass, rng);
      } else if (Math.abs(bz) < 1100 || (bz >= WORLD_CONFIG.northTownMinZ && bz <= WORLD_CONFIG.northTownMaxZ)) {
        const w = 16 + rng() * 10;
        const d = 16 + rng() * 10;
        const h = 11 + rng() * 18;
        this.addCompositeBuilding(group, chunkKey, bx, gy, bz, w, h, d, false, rng);
      }
    }

    if (containerMatrices.length > 0) {
      const inst = new THREE.InstancedMesh(
        this.containerGeo,
        this.materials.containerPaint,
        containerMatrices.length,
      );
      inst.castShadow = true;
      inst.receiveShadow = true;
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      containerMatrices.forEach((c, idx) => {
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, c.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        color.setHex(c.colorHex);
        inst.setColorAt(idx, color);
        this.physics.addChunkBox(chunkKey, c.x, c.y, c.z, 1.25, 1.3, 3.1, c.rotY);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }

    return group;
  }

  /** Multi-part architectural building (podium + main shaft + setback crown + parapet) */
  private addCompositeBuilding(
    group: THREE.Group,
    chunkKey: string,
    x: number,
    groundY: number,
    z: number,
    w: number,
    h: number,
    d: number,
    isGlass: boolean,
    rng: () => number,
  ): void {
    const bGroup = new THREE.Group();
    bGroup.position.set(x, groundY, z);

    const matPool = isGlass ? this.materials.glassTowers : this.materials.artDecoFacades;
    const facadeMat = matPool[Math.floor(rng() * matPool.length)];

    // 1. Podium ground base
    const podiumH = Math.min(5.2, h * 0.25);
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(w * 1.06, podiumH, d * 1.06),
      this.materials.plazaStone,
    );
    podium.position.y = podiumH * 0.5;
    podium.castShadow = true;
    podium.receiveShadow = true;
    bGroup.add(podium);

    // 2. Primary tower body
    const bodyH = h - podiumH;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, d), facadeMat);
    body.position.y = podiumH + bodyH * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    // 3. Stepped Art-Deco crown / rooftop mechanical penthouse
    const crownH = 2.6 + rng() * 2.8;
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.72, crownH, d * 0.72),
      isGlass ? this.materials.concrete : this.materials.roofDark,
    );
    crown.position.y = h + crownH * 0.5;
    crown.castShadow = true;
    bGroup.add(crown);

    // 4. Accent bronze spire / parapet trim on tall towers
    if (h > 24) {
      const spireH = 4 + rng() * 6;
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.4, spireH, 8),
        this.materials.brushedBronze,
      );
      spire.position.y = h + crownH + spireH * 0.5;
      bGroup.add(spire);
    }

    // 5. Iconic Vice City Art-Deco glowing neon cornice bands & vertical accent fins
    const neonPool = [
      this.materials.neonPink,
      this.materials.neonCyan,
      this.materials.neonSunset,
      this.materials.neonGold,
    ];
    const primaryNeon = neonPool[Math.floor(rng() * neonPool.length)];
    const secondaryNeon = neonPool[(Math.floor(rng() * neonPool.length) + 1) % neonPool.length];

    // Horizontal podium neon trim
    const podiumTrim = new THREE.Mesh(
      new THREE.BoxGeometry(w * 1.075, 0.34, d * 1.075),
      primaryNeon,
    );
    podiumTrim.position.y = podiumH + 0.1;
    bGroup.add(podiumTrim);

    // Rooftop stepped crown glowing band on commercial & beachfront Art-Deco hotels
    if (h > 14) {
      const crownTrim = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.74, 0.36, d * 0.74),
        secondaryNeon,
      );
      crownTrim.position.y = h + crownH * 0.78;
      bGroup.add(crownTrim);
    }

    // Vertical neon accent stripe facing the ocean/boulevard on Art-Deco hotels
    if (!isGlass && h > 13 && rng() > 0.25) {
      const finH = bodyH * 0.78;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, finH, 0.85), primaryNeon);
      fin.position.set(w * 0.5 + 0.18, podiumH + bodyH * 0.5, 0);
      bGroup.add(fin);
    }

    group.add(bGroup);

    // Exact Rapier static box collider for building collisions
    this.physics.addChunkBox(
      chunkKey,
      x,
      groundY + h * 0.5,
      z,
      w * 0.52,
      h * 0.5,
      d * 0.52,
      0,
      0.5,
      0.15,
    );
  }

  private addWarehouse(
    group: THREE.Group,
    chunkKey: string,
    x: number,
    groundY: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ): void {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      this.materials.industrialWall,
    );
    body.position.set(x, groundY + h * 0.5, z);
    body.castShadow = true;
    body.receiveShadow = true;
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.8, 0.65, d + 0.8),
      this.materials.roofDark,
    );
    roof.position.set(x, groundY + h + 0.3, z);
    roof.castShadow = true;
    group.add(body, roof);
    this.physics.addChunkBox(chunkKey, x, groundY + h * 0.5, z, w * 0.5, h * 0.5, d * 0.5);
  }

  /** Multi-part International Airport Terminal, Air Traffic Control Tower & Hangars */
  private addAirportBuildingsForChunk(
    group: THREE.Group,
    chunkKey: string,
    originX: number,
    originZ: number,
    half: number,
  ): void {
    const gy = 1.85;
    // Air Traffic Control Tower at (-246, 360)
    const tx = -246;
    const tz = 360;
    if (Math.abs(tx - originX) <= half && Math.abs(tz - originZ) <= half) {
      const tower = new THREE.Group();
      tower.position.set(tx, gy, tz);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 4.6, 26, 8), this.materials.concrete);
      shaft.position.y = 13;
      shaft.castShadow = true;
      tower.add(shaft);
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 4.4, 5.2, 8), this.materials.glassTowers[0]);
      cab.position.y = 28.4;
      cab.castShadow = true;
      tower.add(cab);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.4, 1.4, 8), this.materials.roofDark);
      roof.position.y = 31.6;
      tower.add(roof);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), this.materials.lampBulb);
      beacon.position.y = 34.0;
      tower.add(beacon);
      group.add(tower);
      this.physics.addChunkBox(chunkKey, tx, gy + 15, tz, 4.8, 15, 4.8);
    }

    // Modern Passenger Terminal Building at (-246, 445)
    const mx = -246;
    const mz = 445;
    if (Math.abs(mx - originX) <= half && Math.abs(mz - originZ) <= half) {
      const term = new THREE.Mesh(new THREE.BoxGeometry(28, 11, 78), this.materials.glassTowers[1]);
      term.position.set(mx, gy + 5.5, mz);
      term.castShadow = true;
      term.receiveShadow = true;
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(36, 1.4, 84), this.materials.concrete);
      canopy.position.set(mx, gy + 11.7, mz);
      canopy.castShadow = true;
      group.add(term, canopy);
      this.physics.addChunkBox(chunkKey, mx, gy + 5.5, mz, 14, 5.5, 39);
    }

    // Aircraft Hangars at (-248, 525) & (-248, 305)
    for (const hz of [305, 525]) {
      const hx = -248;
      if (Math.abs(hx - originX) <= half && Math.abs(hz - originZ) <= half) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(26, 9, 30), this.materials.industrialWall);
        body.position.set(hx, gy + 4.5, hz);
        body.castShadow = true;
        body.receiveShadow = true;
        const arch = new THREE.Mesh(
          new THREE.CylinderGeometry(13, 13, 30, 12, 1, false, 0, Math.PI),
          this.materials.roofDark,
        );
        arch.rotation.z = Math.PI / 2;
        arch.rotation.y = Math.PI / 2;
        arch.position.set(hx, gy + 9, hz);
        arch.castShadow = true;
        group.add(body, arch);
        this.physics.addChunkBox(chunkKey, hx, gy + 4.5, hz, 13, 4.5, 15);
      }
    }

    // Parked Commercial Passenger Jetliner on the apron parallel to the terminal at (-274, 445)
    // Wing X ∈ [-287, -261] clears runway (-293) and terminal (-260) cleanly!
    const jx = -274;
    const jz = 445;
    if (Math.abs(jx - originX) <= half && Math.abs(jz - originZ) <= half) {
      const jet = new THREE.Group();
      jet.position.set(jx, gy, jz);
      jet.rotation.y = 0; // Parked parallel to the main runway

      // Fuselage
      const fuselage = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.1, 26, 14),
        this.materials.yachtWhite,
      );
      fuselage.rotation.x = Math.PI / 2;
      fuselage.position.y = 3.2;
      fuselage.castShadow = true;
      jet.add(fuselage);

      // Nose cone
      const nose = new THREE.Mesh(
        new THREE.ConeGeometry(2.1, 4.6, 14),
        this.materials.yachtWhite,
      );
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 3.2, 15.3);
      jet.add(nose);

      // Dark cockpit windshield strip
      const cockpit = new THREE.Mesh(
        new THREE.BoxGeometry(2.3, 0.7, 1.4),
        this.materials.glassTowers[0],
      );
      cockpit.position.set(0, 4.15, 13.6);
      jet.add(cockpit);

      // Swept main wings
      const wing = new THREE.Mesh(
        new THREE.BoxGeometry(26, 0.42, 4.6),
        this.materials.guardrailMetal,
      );
      wing.position.set(0, 2.6, 0.4);
      wing.castShadow = true;
      jet.add(wing);

      // Twin under-wing jet engine nacelles
      for (const side of [-1, 1]) {
        const eng = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 0.85, 3.6, 10),
          this.materials.concrete,
        );
        eng.rotation.x = Math.PI / 2;
        eng.position.set(side * 5.8, 1.75, 1.2);
        eng.castShadow = true;
        jet.add(eng);

        const nav = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 6, 6),
          side < 0 ? this.materials.neonPink : this.materials.neonCyan,
        );
        nav.position.set(side * 13.1, 2.65, 0.4);
        jet.add(nav);
      }

      // Tail horizontal stabilizer + vertical Vice City accent tailfin
      const hTail = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.28, 2.6), this.materials.guardrailMetal);
      hTail.position.set(0, 3.6, -11.4);
      jet.add(hTail);
      const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 6.2, 4.2), this.materials.neonPink);
      vTail.position.set(0, 6.4, -11.1);
      vTail.castShadow = true;
      jet.add(vTail);

      // Landing gear struts
      for (const [gx, gz] of [
        [0, 11.2],
        [-2.8, -0.5],
        [2.8, -0.5],
      ]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.8, 6), this.materials.lampPole);
        strut.position.set(gx, 0.9, gz);
        jet.add(strut);
      }

      group.add(jet);
      this.physics.addChunkBox(chunkKey, jx, gy + 2.8, jz, 3.2, 2.8, 13.5);
    }
  }

  /** Towering industrial port gantry container crane overlooking the harbor */
  private addPortGantryCrane(
    group: THREE.Group,
    chunkKey: string,
    x: number,
    groundY: number,
    z: number,
  ): void {
    const crane = new THREE.Group();
    crane.position.set(x, groundY, z);
    const frameMat = this.materials.guardrailMetal;
    const legGeo = new THREE.BoxGeometry(1.1, 26, 1.1);
    for (const lx of [-5, 5]) {
      for (const lz of [-6, 6]) {
        const leg = new THREE.Mesh(legGeo, frameMat);
        leg.position.set(lx, 13, lz);
        leg.castShadow = true;
        crane.add(leg);
      }
    }
    const boom = new THREE.Mesh(new THREE.BoxGeometry(46, 1.8, 3.2), this.materials.brushedBronze);
    boom.position.set(12, 26.5, 0);
    boom.castShadow = true;
    crane.add(boom);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3.2, 3.8), this.materials.lampBulb);
    cabin.position.set(8, 24.5, 0);
    crane.add(cabin);
    group.add(crane);
    // Individual leg colliders leave the wide drive-through bay underneath 100% open!
    for (const lx of [-5, 5]) {
      for (const lz of [-6, 6]) {
        this.physics.addChunkBox(chunkKey, x + lx, groundY + 13, z + lz, 0.7, 13, 0.7);
      }
    }
  }

  private addBoulevardStreetlamps(
    group: THREE.Group,
    originX: number,
    originZ: number,
    half: number,
  ): void {
    const midBX = getBoulevardCenterX(originZ);
    if (Math.abs(originX - midBX) > half + 40) return;
    const lampOffset = WORLD_CONFIG.roadWidthMain * 0.5 + 1.4;
    const positions: { x: number; z: number; nx: number; nz: number; yaw: number; side: number }[] = [];
    for (let lz = -half + 16; lz <= half - 16; lz += 32) {
      const wz = originZ + lz;
      const crossMod = Math.abs((((wz + 80) % 160) + 160) % 160 - 80);
      if (crossMod < 18) continue;
      if (
        Math.abs(wz - WORLD_CONFIG.northHighwayZ) < 20 ||
        Math.abs(wz - WORLD_CONFIG.southHighwayZ) < 20 ||
        Math.abs(wz + 200) < 24 ||
        Math.abs(wz - 270) < 24
      ) {
        continue;
      }
      const f = getBoulevardFrame(wz);
      const lx = f.x - f.nx * lampOffset;
      const lzW = f.z - f.nz * lampOffset;
      const rx = f.x + f.nx * lampOffset;
      const rzW = f.z + f.nz * lampOffset;
      if (Math.abs(lx - originX) <= half && !isNearAnyBridge(lx, lzW, 8)) {
        positions.push({ x: lx, z: lzW, nx: f.nx, nz: f.nz, yaw: f.yaw, side: 1 });
      }
      if (Math.abs(rx - originX) <= half && !isNearAnyBridge(rx, rzW, 8)) {
        positions.push({ x: rx, z: rzW, nx: f.nx, nz: f.nz, yaw: f.yaw, side: -1 });
      }
    }
    if (positions.length === 0) return;

    const poles = new THREE.InstancedMesh(this.lampPoleGeo, this.materials.lampPole, positions.length);
    const arms = new THREE.InstancedMesh(this.lampArmGeo, this.materials.lampPole, positions.length);
    const bulbs = new THREE.InstancedMesh(this.lampBulbGeo, this.materials.lampBulb, positions.length);
    const dummy = new THREE.Object3D();

    positions.forEach((p, idx) => {
      const gy = getBoulevardSurfaceY(p.x, p.z) + 0.06;
      dummy.position.set(p.x, gy, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + p.nx * p.side * 1.0, gy + 7.1, p.z + p.nz * p.side * 1.0);
      dummy.updateMatrix();
      arms.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + p.nx * p.side * 1.85, gy + 6.98, p.z + p.nz * p.side * 1.85);
      dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
    });
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    poles.computeBoundingSphere();
    arms.computeBoundingSphere();
    bulbs.computeBoundingSphere();
    group.add(poles, arms, bulbs);

    // Glowing highway curve warning chevron markers on sharper sweeping bends
    const chevronSpots: { x: number; y: number; z: number; yaw: number }[] = [];
    for (let lz = -half + 12; lz <= half - 12; lz += 22) {
      const wz = originZ + lz;
      const crossMod = Math.abs((((wz + 80) % 160) + 160) % 160 - 80);
      if (crossMod < 20) continue;
      if (
        Math.abs(wz - WORLD_CONFIG.northHighwayZ) < 20 ||
        Math.abs(wz - WORLD_CONFIG.southHighwayZ) < 20 ||
        Math.abs(wz + 200) < 24 ||
        Math.abs(wz - 270) < 24
      ) {
        continue;
      }
      const f = getBoulevardFrame(wz);
      if (Math.abs(f.curvature) < 0.0012) continue;
      const side = f.curvature > 0 ? -1 : 1; // Outer edge of curve
      const cxp = f.x + f.nx * side * (WORLD_CONFIG.roadWidthMain * 0.5 + 1.0);
      const czp = f.z + f.nz * side * (WORLD_CONFIG.roadWidthMain * 0.5 + 1.0);
      if (Math.abs(cxp - originX) <= half && !isNearAnyBridge(cxp, czp, 8)) {
        chevronSpots.push({ x: cxp, y: getBoulevardSurfaceY(cxp, czp) + 0.06, z: czp, yaw: f.yaw });
      }
    }
    if (chevronSpots.length > 0) {
      const signGeo = new THREE.BoxGeometry(0.16, 0.85, 0.65);
      const postGeo = new THREE.BoxGeometry(0.12, 1.35, 0.12);
      const posts = new THREE.InstancedMesh(postGeo, this.materials.lampPole, chevronSpots.length);
      const signs = new THREE.InstancedMesh(signGeo, this.materials.lampBulb, chevronSpots.length);
      chevronSpots.forEach((c, idx) => {
        dummy.position.set(c.x, c.y + 0.68, c.z);
        dummy.rotation.set(0, c.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        posts.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(c.x, c.y + 1.25, c.z);
        dummy.updateMatrix();
        signs.setMatrixAt(idx, dummy.matrix);
      });
      posts.instanceMatrix.needsUpdate = true;
      signs.instanceMatrix.needsUpdate = true;
      posts.computeBoundingSphere();
      signs.computeBoundingSphere();
      group.add(posts, signs);
    }
  }

  private addBeachUmbrellas(
    group: THREE.Group,
    originX: number,
    originZ: number,
    half: number,
    rng: () => number,
  ): void {
    const spots: { x: number; y: number; z: number; hex: number }[] = [];
    const colors = [0xd96b4d, 0x2a8d8e, 0xe8b954, 0xf2eee6];
    for (let i = 0; i < 8; i++) {
      const wz = originZ + (rng() - 0.5) * half * 1.8;
      const coastX = getCoastlineX(wz);
      const wx = coastX - 10 - rng() * 14;
      if (Math.abs(wx - originX) > half) continue;
      if (isOnRoad(wx, wz) || isNearAnyBridge(wx, wz, 8)) continue;
      const wy = getTerrainHeight(wx, wz);
      if (wy > 0.45 && wy < 2.5) {
        spots.push({ x: wx, y: wy, z: wz, hex: colors[i % colors.length] });
      }
    }
    if (spots.length === 0) return;

    const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6);
    poleGeo.translate(0, 1.15, 0);
    const canopyGeo = new THREE.ConeGeometry(1.75, 0.65, 8);
    canopyGeo.translate(0, 2.35, 0);

    const poles = new THREE.InstancedMesh(poleGeo, this.materials.lampPole, spots.length);
    const canopies = new THREE.InstancedMesh(
      canopyGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.02 }),
      spots.length,
    );
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    spots.forEach((s, idx) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, rng() * Math.PI, 0.06);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);
      canopies.setMatrixAt(idx, dummy.matrix);
      color.setHex(s.hex);
      canopies.setColorAt(idx, color);
    });
    poles.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    poles.computeBoundingSphere();
    canopies.computeBoundingSphere();
    group.add(poles, canopies);
  }

  /** High-clearance Vice City neon overhead highway gantry signs spanning the coastal boulevard */
  private addBoulevardGantrySigns(
    group: THREE.Group,
    chunkKey: string,
    originX: number,
    originZ: number,
    half: number,
  ): void {
    const gantryZ = Math.round(originZ / 320) * 320;
    if (Math.abs(gantryZ - originZ) > half - 10) return;
    if (Math.abs(gantryZ) > 4800) return;
    const crossMod = Math.abs((((gantryZ + 80) % 160) + 160) % 160 - 80);
    if (crossMod < 24) return;
    const f = getBoulevardFrame(gantryZ);
    if (Math.abs(f.x - originX) > half + 12) return;
    if (isNearAnyBridge(f.x, f.z, 12)) return;

    const legSpan = WORLD_CONFIG.roadWidthMain * 0.5 + WORLD_CONFIG.sidewalkWidth + 1.8;
    const gantry = new THREE.Group();
    const gy = getBoulevardSurfaceY(f.x, f.z);
    gantry.position.set(f.x, gy, f.z);
    gantry.rotation.y = f.yaw;

    // Outer steel support legs placed cleanly outside sidewalks
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 8.2, 0.65),
        this.materials.guardrailMetal,
      );
      leg.position.set(side * legSpan, 4.1, 0);
      leg.castShadow = true;
      gantry.add(leg);

      this.physics.addChunkBox(
        chunkKey,
        f.x + f.nx * side * legSpan,
        gy + 4.1,
        f.z + f.nz * side * legSpan,
        0.55,
        4.1,
        0.55,
      );
    }

    // Overhead truss beam high at 7.8m (zero road obstruction!)
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(legSpan * 2 + 1.0, 0.72, 0.72),
      this.materials.guardrailMetal,
    );
    beam.position.set(0, 7.9, 0);
    beam.castShadow = true;
    gantry.add(beam);

    // Wide cyan & pink illuminated Vice City boulevard directional signboards
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(11.2, 2.35, 0.36),
      this.materials.roofDark,
    );
    signBoard.position.set(0, 8.15, 0.38);
    gantry.add(signBoard);

    const topGlow = new THREE.Mesh(
      new THREE.BoxGeometry(11.35, 0.24, 0.42),
      (Math.abs(gantryZ) / 320) % 2 === 0 ? this.materials.neonCyan : this.materials.neonPink,
    );
    topGlow.position.set(0, 9.36, 0.38);
    gantry.add(topGlow);

    const bottomGlow = new THREE.Mesh(
      new THREE.BoxGeometry(11.35, 0.2, 0.42),
      this.materials.neonGold,
    );
    bottomGlow.position.set(0, 6.95, 0.38);
    gantry.add(bottomGlow);

    group.add(gantry);
  }

  /** Pastel coastal beach lifeguard watchtowers spaced along the Vice Beach shoreline */
  private addLifeguardTowers(
    group: THREE.Group,
    chunkKey: string,
    originX: number,
    originZ: number,
    half: number,
    rng: () => number,
  ): void {
    const towerZ = Math.round(originZ / 220) * 220;
    if (Math.abs(towerZ - originZ) > half - 10 || Math.abs(towerZ) > 2200) return;
    const coastX = getCoastlineX(towerZ);
    const wx = coastX - 11.5;
    if (Math.abs(wx - originX) > half) return;
    if (isOnRoad(wx, towerZ) || isNearAnyBridge(wx, towerZ, 12)) return;
    const wy = getTerrainHeight(wx, towerZ);
    if (wy < 0.65 || wy > 2.8) return;

    const pastelMats = [this.materials.neonPink, this.materials.neonCyan, this.materials.neonSunset];
    const accent = pastelMats[Math.floor(rng() * pastelMats.length)];
    const tower = new THREE.Group();
    tower.position.set(wx, wy, towerZ);

    // Timber stilts
    for (const sx of [-1.2, 1.2]) {
      for (const sz of [-1.2, 1.2]) {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 3.0, 0.24),
          this.materials.woodBoardwalk,
        );
        post.position.set(sx, 1.5, sz);
        post.castShadow = true;
        tower.add(post);
      }
    }
    // Observation deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 3.6), this.materials.woodBoardwalk);
    deck.position.y = 3.0;
    tower.add(deck);
    // Pastel cabin hut
    const hut = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 2.6), this.materials.yachtWhite);
    hut.position.y = 4.2;
    hut.castShadow = true;
    tower.add(hut);
    // Sloped neon-trimmed beach roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.15, 4), accent);
    roof.rotation.y = Math.PI * 0.25;
    roof.position.y = 5.85;
    roof.castShadow = true;
    tower.add(roof);

    group.add(tower);
    this.physics.addChunkBox(chunkKey, wx, wy + 2.4, towerZ, 1.6, 2.4, 1.6);
  }

  /** Populates the 7-island Tropical Keys & Northern Barrier Islands with villas, cabanas & wooden piers */
  private addIslandResortsAndPiers(
    group: THREE.Group,
    chunkKey: string,
    originX: number,
    originZ: number,
    half: number,
    rng: () => number,
  ): void {
    const slotOffsets: [number, number][] = [
      [124, -40],
      [124, 40],
      [196, -42],
      [196, 42],
      [212, 0],
    ];
    for (const [bx, dz] of slotOffsets) {
      const bz = originZ + dz;
      if (Math.abs(bx - originX) > half) continue;
      if (Math.abs(bx - WORLD_CONFIG.bridgeCenterX) < 24) continue; // Keep Keys highway 100% clear!
      if (isOnRoad(bx, bz) || isNearAnyBridge(bx, bz, 14)) continue;
      const gy = getTerrainHeight(bx, bz);
      if (gy < 1.1 || gy > 4.2) continue;

      const villa = new THREE.Group();
      villa.position.set(bx, gy, bz);

      const isPierSide = bx < 140;
      const neonChoice =
        rng() > 0.5 ? this.materials.neonCyan : rng() > 0.5 ? this.materials.neonPink : this.materials.neonSunset;

      // Pastel beach villa / resort cabana
      const w = 10 + rng() * 5;
      const d = 10 + rng() * 4;
      const h = 4.6 + rng() * 4.5;
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.materials.yachtWhite);
      base.position.y = h * 0.5;
      base.castShadow = true;
      base.receiveShadow = true;
      villa.add(base);

      // Neon beachfront fascia trim
      const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.32, d + 0.3), neonChoice);
      trim.position.y = h - 0.15;
      villa.add(trim);

      // Tropical sloped roof
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(w, d) * 0.72, 2.2, 4),
        this.materials.woodBoardwalk,
      );
      roof.rotation.y = Math.PI * 0.25;
      roof.position.y = h + 1.1;
      roof.castShadow = true;
      villa.add(roof);

      group.add(villa);
      this.physics.addChunkBox(chunkKey, bx, gy + h * 0.5, bz, w * 0.5, h * 0.5, d * 0.5);

      // Wooden boat dock extending toward the turquoise lagoon on west-facing island shores
      if (isPierSide && rng() > 0.45) {
        const pierLen = 14;
        const pier = new THREE.Mesh(
          new THREE.BoxGeometry(pierLen, 0.35, 3.6),
          this.materials.woodBoardwalk,
        );
        pier.position.set(bx - w * 0.5 - pierLen * 0.5, 0.85, bz);
        pier.receiveShadow = true;
        group.add(pier);
        for (const pxOff of [-4, -10]) {
          for (const pzOff of [-1.4, 1.4]) {
            const piling = new THREE.Mesh(
              new THREE.CylinderGeometry(0.18, 0.2, 3.6, 6),
              this.materials.woodBoardwalk,
            );
            piling.position.set(bx - w * 0.5 + pxOff, -0.5, bz + pzOff);
            group.add(piling);
          }
        }
      }
    }
  }

  dispose(): void {
    [this.lampPoleGeo, this.lampArmGeo, this.lampBulbGeo, this.containerGeo].forEach((g) => {
      g.userData.shared = false;
      g.dispose();
    });
  }
}
