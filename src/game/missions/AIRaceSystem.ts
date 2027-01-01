import * as THREE from 'three';
import { buildRaptorR } from '../vehicles/EgyptVehicleBuilder';
import { VehicleRig } from '../vehicles/VehicleModelBuilder';
import { ROAD_SEGMENTS, RoadSegmentSpec } from '../../engine/world/RoadNetwork';

export interface AIRaceState {
  active: boolean;
  finished: boolean;
  elapsedSeconds: number;
  position: number;
  totalRacers: number;
  distanceRemainingMeters: number;
  winnerText: string | null;
}

interface AIRacer {
  name: string;
  rig: VehicleRig;
  s: number;
  speed: number;
  laneOffset: number;
}

/**
 * Cairo → Alexandria Desert Road AI Race Mode:
 * Spawns 3 rival F-150 Raptor R racers along `highway_cairo_alex_desert`
 * and tracks live player standing, timer, and finish status.
 */
export class AIRaceSystem {
  public readonly group = new THREE.Group();
  private seg: RoadSegmentSpec | undefined;
  private racers: AIRacer[] = [];
  private active = false;
  private finished = false;
  private elapsedSeconds = 0;
  private winnerText: string | null = null;
  private finishS = 0;

  constructor(contactShadowTex: THREE.CanvasTexture) {
    this.group.name = 'DesertAIRace';
    this.seg = ROAD_SEGMENTS.find((s) => s.id === 'highway_cairo_alex_desert');
    this.finishS = (this.seg?.totalLength ?? 4200) - 85;

    const rivals = [
      { name: 'صقر الصحراء', color: '#dc2626', lane: -4.2, speed: 35.5 },
      { name: 'نسر النيل', color: '#2563eb', lane: 4.2, speed: 33.0 },
      { name: 'فهد الإسكندرية', color: '#16a34a', lane: 8.0, speed: 31.2 },
    ];
    for (const r of rivals) {
      const rig = buildRaptorR(r.color, contactShadowTex, true);
      rig.root.visible = false;
      this.group.add(rig.root);
      this.racers.push({ name: r.name, rig, s: 45, speed: r.speed, laneOffset: r.lane });
    }
  }

  startRace(): { spawnX: number; spawnY: number; spawnZ: number; yaw: number } | null {
    if (!this.seg) return null;
    this.active = true;
    this.finished = false;
    this.elapsedSeconds = 0;
    this.winnerText = null;
    this.racers.forEach((r, idx) => {
      r.s = 48 + idx * 4;
      r.rig.root.visible = true;
      this.placeRacer(r);
    });
    const startPt = this.seg.points[Math.min(2, this.seg.points.length - 1)];
    return {
      spawnX: startPt.x + startPt.nx * 3.8,
      spawnY: startPt.y + 0.9,
      spawnZ: startPt.z + startPt.nz * 3.8,
      yaw: startPt.yaw,
    };
  }

  stopRace(): void {
    this.active = false;
    this.finished = false;
    this.racers.forEach((r) => (r.rig.root.visible = false));
  }

  private sampleAtS(s: number) {
    const pts = this.seg!.points;
    const clamped = Math.max(0, Math.min(this.seg!.totalLength, s));
    let lo = 0;
    let hi = pts.length - 2;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid + 1].s < clamped) lo = mid + 1;
      else hi = mid;
    }
    const a = pts[lo];
    const b = pts[lo + 1];
    const t = Math.max(0, Math.min(1, (clamped - a.s) / Math.max(1e-4, b.s - a.s)));
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      nx: a.nx + (b.nx - a.nx) * t,
      nz: a.nz + (b.nz - a.nz) * t,
      yaw: Math.atan2(b.x - a.x, b.z - a.z),
    };
  }

  private placeRacer(r: AIRacer): void {
    if (!this.seg) return;
    const pt = this.sampleAtS(r.s);
    r.rig.root.position.set(pt.x + pt.nx * r.laneOffset, pt.y + 0.05, pt.z + pt.nz * r.laneOffset);
    r.rig.root.rotation.set(0, pt.yaw, 0);
  }

  private estimatePlayerS(px: number, pz: number): number {
    if (!this.seg) return 0;
    let bestD = Infinity;
    let bestS = 0;
    for (const p of this.seg.points) {
      const d = Math.hypot(px - p.x, pz - p.z);
      if (d < bestD) {
        bestD = d;
        bestS = p.s;
      }
    }
    return bestS;
  }

  update(dt: number, playerX: number, playerZ: number): AIRaceState {
    if (!this.active || !this.seg) {
      return {
        active: false,
        finished: false,
        elapsedSeconds: 0,
        position: 1,
        totalRacers: 4,
        distanceRemainingMeters: 0,
        winnerText: null,
      };
    }

    if (!this.finished) {
      this.elapsedSeconds += dt;
    }

    const playerS = this.estimatePlayerS(playerX, playerZ);
    let ahead = 0;
    for (const r of this.racers) {
      if (!this.finished && r.s < this.finishS) {
        // Gentle rubber-banding keeps race exciting on the Desert Road
        const gap = playerS - r.s;
        const speedMod = Math.max(0.84, Math.min(1.18, 1 + gap * 0.0022));
        r.s = Math.min(this.finishS, r.s + r.speed * speedMod * dt);
      }
      this.placeRacer(r);
      if (r.s > playerS) ahead++;
    }

    const distLeft = Math.max(0, this.finishS - playerS);
    if (!this.finished && distLeft < 25) {
      this.finished = true;
      const pos = ahead + 1;
      this.winnerText =
        pos === 1
          ? `فوز! المركز الأول في ${this.elapsedSeconds.toFixed(1)} ث`
          : `انتهى السباق — المركز ${pos} من 4`;
    }

    return {
      active: this.active,
      finished: this.finished,
      elapsedSeconds: this.elapsedSeconds,
      position: ahead + 1,
      totalRacers: this.racers.length + 1,
      distanceRemainingMeters: Math.round(distLeft),
      winnerText: this.winnerText,
    };
  }

  dispose(): void {
    this.racers.forEach((r) => r.rig.dispose());
    this.racers = [];
  }
}
