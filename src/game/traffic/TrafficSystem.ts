import * as THREE from 'three';
import { buildCoastalGTCoupe, VehicleRig } from '../vehicles/VehicleModelBuilder';
import { getBoulevardFrame, getBoulevardSurfaceY } from '../../engine/world/CurvedRoadMath';
import { WORLD_CONFIG } from '../../config/WorldConfig';

type TrafficRoad = 'boulevard' | 'causeway' | 'inland';

interface TrafficAgent {
  rig: VehicleRig;
  road: TrafficRoad;
  laneOffset: number;
  dir: number; // -1 = north (-Z), +1 = south (+Z)
  z: number;
  speed: number;
}

/**
 * Autonomous Vice City multi-corridor traffic running smoothly across:
 * 1. Curved 6-lane Coastal Boulevard (10 cars)
 * 2. Northern Barrier Bay & 7-Island Keys Highway at x = 160 (4 cars)
 * 3. Inland Commercial Avenue at x = -120 (4 cars)
 * Seamless recycling keeps every highway alive anywhere in the 12x12 km state.
 */
export class TrafficSystem {
  public readonly group = new THREE.Group();
  private agents: TrafficAgent[] = [];
  private enabled = true;

  constructor(contactShadowTex: THREE.CanvasTexture) {
    this.group.name = 'AmbientTraffic';
    // Vibrant Vice City inspired metallic palette
    const colors = [
      '#e7e4dc', // pearl white
      '#ec4899', // vice pink
      '#06b6d4', // electric cyan
      '#f97316', // sunset coral
      '#eab308', // sunlit gold
      '#1e293b', // obsidian slate
      '#2dd4bf', // seafoam mint
      '#c84f3b', // classic red-orange
    ];

    const northboundLanes = [4.0, 9.0, 13.6];
    const southboundLanes = [-4.0, -9.0, -13.6];

    // 1. Coastal Boulevard (10 cars)
    for (let i = 0; i < 10; i++) {
      const dir = i % 2 === 0 ? -1 : 1;
      const pool = dir === -1 ? northboundLanes : southboundLanes;
      const laneOffset = pool[Math.floor(i / 2) % pool.length];
      const z = (i - 4.5) * 56;
      const rig = buildCoastalGTCoupe(colors[i % colors.length], contactShadowTex, true);
      rig.root.scale.setScalar(0.96);
      this.placeAgent(rig, 'boulevard', laneOffset, dir, z);
      this.group.add(rig.root);

      this.agents.push({
        rig,
        road: 'boulevard',
        laneOffset,
        dir,
        z,
        speed: 12.5 + (i % 4) * 3.2,
      });
    }

    // 2. Keys & Northern Barrier Highway at x = 160 (4 cars, outside main bridge center span)
    for (let i = 0; i < 4; i++) {
      const dir = i % 2 === 0 ? -1 : 1;
      const laneOffset = dir === -1 ? 4.2 : -4.2;
      const z = i < 2 ? 260 + i * 160 : -260 - (i - 2) * 160;
      const rig = buildCoastalGTCoupe(colors[(i + 2) % colors.length], contactShadowTex, true);
      rig.root.scale.setScalar(0.96);
      this.placeAgent(rig, 'causeway', laneOffset, dir, z);
      this.group.add(rig.root);

      this.agents.push({
        rig,
        road: 'causeway',
        laneOffset,
        dir,
        z,
        speed: 15.5 + (i % 3) * 2.8,
      });
    }

    // 3. Inland Commercial Avenue at x = -120 (4 cars)
    for (let i = 0; i < 4; i++) {
      const dir = i % 2 === 0 ? -1 : 1;
      const laneOffset = dir === -1 ? 4.2 : -4.2;
      const z = (i - 1.5) * 120;
      const rig = buildCoastalGTCoupe(colors[(i + 5) % colors.length], contactShadowTex, true);
      rig.root.scale.setScalar(0.96);
      this.placeAgent(rig, 'inland', laneOffset, dir, z);
      this.group.add(rig.root);

      this.agents.push({
        rig,
        road: 'inland',
        laneOffset,
        dir,
        z,
        speed: 13.0 + (i % 3) * 2.6,
      });
    }
  }

  private placeAgent(rig: VehicleRig, road: TrafficRoad, laneOffset: number, dir: number, z: number): void {
    if (road === 'boulevard') {
      const f = getBoulevardFrame(z);
      const wx = f.x + f.nx * laneOffset;
      const wz = f.z + f.nz * laneOffset;
      const wy = getBoulevardSurfaceY(wx, wz) + 0.002;
      rig.root.position.set(wx, wy, wz);
      rig.root.rotation.set(0, f.yaw + (dir === -1 ? 0 : Math.PI), dir === -1 ? f.bankAngle : -f.bankAngle, 'YXZ');

      const wheelSteer = Math.max(-0.22, Math.min(0.22, -f.curvature * 14 * (dir === -1 ? 1 : -1)));
      rig.wheelPivots[0].rotation.y = wheelSteer;
      rig.wheelPivots[1].rotation.y = wheelSteer;
    } else {
      const baseX = road === 'causeway' ? WORLD_CONFIG.bridgeCenterX : -120;
      const wy = 1.85 + WORLD_CONFIG.roadHeightOffset + 0.002;
      rig.root.position.set(baseX + laneOffset, wy, z);
      rig.root.rotation.set(0, dir === -1 ? 0 : Math.PI, 0, 'YXZ');
      rig.wheelPivots[0].rotation.y = 0;
      rig.wheelPivots[1].rotation.y = 0;
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  update(dt: number, playerZ: number, nightFactor: number): void {
    if (!this.enabled) return;
    const lightsOn = nightFactor > 0.45;
    for (const a of this.agents) {
      let curveSlow = 1;
      if (a.road === 'boulevard') {
        const f = getBoulevardFrame(a.z);
        curveSlow = Math.max(0.72, 1 - Math.abs(f.curvature) * 18);
      }
      a.z += a.dir * a.speed * curveSlow * dt;

      // Recycle seamlessly around the player across the 12x12 km corridors
      const limitZ = a.road === 'boulevard' ? 5100 : a.road === 'causeway' ? WORLD_CONFIG.keysEndZ - 80 : 4650;
      const minZ = a.road === 'boulevard' ? -5100 : a.road === 'causeway' ? WORLD_CONFIG.northCausewayEndZ + 80 : -4650;
      if (a.z - playerZ > 280) a.z = playerZ - 260;
      if (playerZ - a.z > 280) a.z = playerZ + 260;
      if (a.z > limitZ) a.z = Math.max(minZ, playerZ - 200);
      if (a.z < minZ) a.z = Math.min(limitZ, playerZ + 200);

      // Keep flat causeway traffic smoothly off the raised cable-stayed bridge span
      if (a.road === 'causeway' && a.z > WORLD_CONFIG.bridgeStartZ - 12 && a.z < WORLD_CONFIG.bridgeEndZ + 12) {
        a.z = a.dir > 0 ? WORLD_CONFIG.bridgeEndZ + 16 : WORLD_CONFIG.bridgeStartZ - 16;
      }

      this.placeAgent(a.rig, a.road, a.laneOffset, a.dir, a.z);
      a.rig.headlightMat.emissiveIntensity = lightsOn ? 2.6 : 0.2;
      a.rig.taillightMat.emissiveIntensity = lightsOn ? 1.5 : 0.3;
      for (const m of a.rig.wheelMeshes) {
        m.rotation.x -= (a.speed * curveSlow / 0.36) * dt;
      }
    }
  }

  dispose(): void {
    for (const a of this.agents) {
      a.rig.dispose();
    }
    this.agents.length = 0;
  }
}
