import * as THREE from 'three';
import { buildCoastalGTCoupe, VehicleRig } from '../vehicles/VehicleModelBuilder';
import { getBoulevardFrame, getBoulevardSurfaceY } from '../../engine/world/CurvedRoadMath';

interface TrafficAgent {
  rig: VehicleRig;
  laneOffset: number;
  dir: number; // -1 = north (-Z), +1 = south (+Z)
  z: number;
  speed: number;
}

/**
 * Autonomous coastal boulevard traffic smoothly tracking the curved 6-lane highway
 * centerline, matching tangent headings, banking, and visible wheel steering in curves.
 */
export class TrafficSystem {
  public readonly group = new THREE.Group();
  private agents: TrafficAgent[] = [];
  private enabled = true;

  constructor(contactShadowTex: THREE.CanvasTexture) {
    this.group.name = 'AmbientTraffic';
    const colors = ['#d9d5cc', '#2c4c63', '#8c3b32', '#4c6654', '#c9a66b', '#3a3f47'];

    const northboundLanes = [4.0, 9.0, 13.6];
    const southboundLanes = [-4.0, -9.0, -13.6];
    for (let i = 0; i < 10; i++) {
      const dir = i % 2 === 0 ? -1 : 1;
      const pool = dir === -1 ? northboundLanes : southboundLanes;
      const laneOffset = pool[Math.floor(i / 2) % pool.length];
      const z = (i - 4.5) * 52;
      const rig = buildCoastalGTCoupe(colors[i % colors.length], contactShadowTex, true);
      rig.root.scale.setScalar(0.96);
      this.placeAgentOnCurve(rig, laneOffset, dir, z);
      this.group.add(rig.root);

      this.agents.push({
        rig,
        laneOffset,
        dir,
        z,
        speed: 12.0 + (i % 4) * 3.1,
      });
    }
  }

  private placeAgentOnCurve(rig: VehicleRig, laneOffset: number, dir: number, z: number): void {
    const f = getBoulevardFrame(z);
    const wx = f.x + f.nx * laneOffset;
    const wz = f.z + f.nz * laneOffset;
    const wy = getBoulevardSurfaceY(wx, wz) + 0.002;
    rig.root.position.set(wx, wy, wz);
    rig.root.rotation.set(0, f.yaw + (dir === -1 ? 0 : Math.PI), dir === -1 ? f.bankAngle : -f.bankAngle, 'YXZ');

    // Subtle visible front wheel steer angle following highway curvature
    const wheelSteer = Math.max(-0.22, Math.min(0.22, -f.curvature * 14 * (dir === -1 ? 1 : -1)));
    rig.wheelPivots[0].rotation.y = wheelSteer;
    rig.wheelPivots[1].rotation.y = wheelSteer;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  update(dt: number, playerZ: number, nightFactor: number): void {
    if (!this.enabled) return;
    const lightsOn = nightFactor > 0.45;
    for (const a of this.agents) {
      const f = getBoulevardFrame(a.z);
      // Naturally ease speed slightly in sharper curves
      const curveSlow = Math.max(0.72, 1 - Math.abs(f.curvature) * 18);
      a.z += a.dir * a.speed * curveSlow * dt;
      // Recycle seamlessly ahead/behind the player along the boulevard
      if (a.z - playerZ > 260) a.z = playerZ - 240;
      if (playerZ - a.z > 260) a.z = playerZ + 240;

      this.placeAgentOnCurve(a.rig, a.laneOffset, a.dir, a.z);
      a.rig.headlightMat.emissiveIntensity = lightsOn ? 2.4 : 0.2;
      a.rig.taillightMat.emissiveIntensity = lightsOn ? 1.4 : 0.3;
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
