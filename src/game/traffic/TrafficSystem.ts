import * as THREE from 'three';
import { VehicleRig } from '../vehicles/VehicleModelBuilder';
import { EgyptTrafficKind, buildEgyptianTrafficVehicle } from '../vehicles/EgyptVehicleBuilder';
import { RoadSegmentSpec, getTrafficCorridors } from '../../engine/world/RoadNetwork';

interface TrafficAgent {
  rig: VehicleRig;
  kind: EgyptTrafficKind;
  segment: RoadSegmentSpec;
  laneOffset: number;
  dir: 1 | -1;
  s: number;
  speed: number;
  minS: number;
  maxS: number;
}

/**
 * Diverse Egyptian Traffic System driven strictly by Egypt Phase 1 RoadNetwork:
 * - ملاكي (sedans: white, silver, black, taxi)
 * - ميكروباص (white/blue commuter microbuses)
 * - نقل (heavy cargo trucks on highways)
 * - توك توك (yellow/black 3-wheelers restricted STRICTLY to agricultural/village road bands!)
 */
export class TrafficSystem {
  public readonly group = new THREE.Group();
  private agents: TrafficAgent[] = [];
  private enabled = true;

  constructor(contactShadowTex: THREE.CanvasTexture) {
    this.group.name = 'EgyptianAmbientTraffic';
    const sedanColors = ['#f8fafc', '#cbd5e1', '#1e293b', '#991b1b', '#0f766e', '#eab308'];
    const corridors = getTrafficCorridors();

    let idx = 0;
    for (const seg of corridors) {
      if (seg.totalLength < 120) continue;

      const isDesertHwy = seg.id === 'highway_cairo_alex_desert';
      const isAgri = seg.id === 'highway_cairo_alex_agri';
      const count = isDesertHwy ? 18 : isAgri ? 16 : 6;
      const safeMargin = Math.min(45, seg.totalLength * 0.06);
      const usableLen = Math.max(40, seg.totalLength - safeMargin * 2);

      for (let i = 0; i < count; i++) {
        let kind: EgyptTrafficKind = 'sedan';
        let color = sedanColors[idx++ % sedanColors.length];
        let baseSpeed = isDesertHwy ? 24 : isAgri ? 15 : 13;
        let minS = safeMargin;
        let maxS = seg.totalLength - safeMargin;

        const mod = i % 5;
        if (isDesertHwy) {
          kind = mod === 0 ? 'truck' : mod === 1 ? 'microbus' : 'sedan';
          if (kind === 'microbus') {
            color = '#f1f5f9';
            baseSpeed = 20;
          } else if (kind === 'truck') {
            color = '#d97706';
            baseSpeed = 14;
          }
        } else if (isAgri) {
          kind = mod === 0 ? 'truck' : mod === 1 || mod === 2 ? 'microbus' : 'sedan';
          if (kind === 'microbus') {
            color = '#f8fafc';
            baseSpeed = 13;
          } else if (kind === 'truck') {
            color = '#475569';
            baseSpeed = 10;
          }
        }

        const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
        const laneW = (seg.width - seg.medianWidth) / Math.max(2, seg.lanes);
        const laneMag = seg.medianWidth * 0.5 + laneW * 0.5 + (kind === 'truck' ? laneW * 0.9 : 0);
        const laneOffset = Math.min(seg.width * 0.5 - 1.8, laneMag) * (dir === 1 ? 1 : -1);
        const s = safeMargin + ((i + 0.5) / count) * usableLen;

        const rig = buildEgyptianTrafficVehicle(kind, color, contactShadowTex);
        this.placeAgent(rig, seg, laneOffset, dir, s);
        this.group.add(rig.root);
        this.agents.push({
          rig,
          kind,
          segment: seg,
          laneOffset,
          dir,
          s,
          speed: baseSpeed + ((i % 3) - 1) * 2.0,
          minS,
          maxS,
        });
      }

      // Tuk-tuks (توك توك) strictly inside Delta village stretches on the Agricultural Road!
      if (isAgri) {
        const villageBands: [number, number][] = [
          [0.20, 0.25], // Benha village zone
          [0.37, 0.43], // Tanta village zone
          [0.64, 0.70], // Damanhur village zone
          [0.82, 0.87], // Kafr El-Dawar village zone
        ];
        villageBands.forEach(([fMin, fMax], vIdx) => {
          const minS = seg.totalLength * fMin;
          const maxS = seg.totalLength * fMax;
          const dir: 1 | -1 = vIdx % 2 === 0 ? 1 : -1;
          const laneOffset = (seg.width * 0.5 - 1.2) * (dir === 1 ? 1 : -1);
          const rig = buildEgyptianTrafficVehicle('tuktuk', '#facc15', contactShadowTex);
          const startS = (minS + maxS) * 0.5;
          this.placeAgent(rig, seg, laneOffset, dir, startS);
          this.group.add(rig.root);
          this.agents.push({
            rig,
            kind: 'tuktuk',
            segment: seg,
            laneOffset,
            dir,
            s: startS,
            speed: 7.5,
            minS,
            maxS,
          });
        });
      }
    }
  }

  private sampleSegmentAtS(seg: RoadSegmentSpec, s: number) {
    const pts = seg.points;
    const clampedS = Math.max(0, Math.min(seg.totalLength, s));
    let lo = 0;
    let hi = pts.length - 2;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid + 1].s < clampedS) lo = mid + 1;
      else hi = mid;
    }
    const a = pts[lo];
    const b = pts[lo + 1];
    const t = Math.max(0, Math.min(1, (clampedS - a.s) / Math.max(1e-4, b.s - a.s)));
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      nx: a.nx + (b.nx - a.nx) * t,
      nz: a.nz + (b.nz - a.nz) * t,
      yaw: Math.atan2(b.x - a.x, b.z - a.z),
    };
  }

  private placeAgent(rig: VehicleRig, seg: RoadSegmentSpec, laneOffset: number, dir: 1 | -1, s: number): void {
    const pt = this.sampleSegmentAtS(seg, s);
    rig.root.position.set(pt.x + pt.nx * laneOffset, pt.y + 0.02, pt.z + pt.nz * laneOffset);
    rig.root.rotation.set(0, dir === 1 ? pt.yaw : pt.yaw + Math.PI, 0);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  update(dt: number, nightFactor: number, playerX: number, playerZ: number): void {
    if (!this.enabled) return;
    const lightsOn = nightFactor > 0.45;
    for (const a of this.agents) {
      a.s += a.dir * a.speed * dt;
      if (a.s > a.maxS) a.s = a.minS;
      if (a.s < a.minS) a.s = a.maxS;

      this.placeAgent(a.rig, a.segment, a.laneOffset, a.dir, a.s);
      // Distance culling keeps mobile performance ultra-smooth
      const dist = Math.hypot(a.rig.root.position.x - playerX, a.rig.root.position.z - playerZ);
      a.rig.root.visible = dist < 480;
      if (a.rig.root.visible) {
        a.rig.headlightMat.emissiveIntensity = lightsOn ? 2.2 : 0.35;
        a.rig.taillightMat.emissiveIntensity = lightsOn ? 1.8 : 0.4;
      }
    }
  }

  dispose(): void {
    for (const a of this.agents) {
      a.rig.dispose();
    }
    this.agents = [];
  }
}
