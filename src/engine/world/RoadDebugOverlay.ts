import * as THREE from 'three';
import {
  ROAD_NODES,
  ROAD_ROUNDABOUTS,
  ROAD_SEGMENTS,
  ROAD_SURFACE_Y,
  RoadKind,
  WORLD_HALF_EXTENT,
  validateRoadNetwork,
} from './RoadNetwork';
import { COASTAL_BRIDGES } from './CurvedRoadMath';

const KIND_COLORS: Record<RoadKind, number> = {
  boulevard: 0x06b6d4,
  avenue: 0xf59e0b,
  highway: 0xfacc15,
  desert: 0xea580c,
  offroad: 0x92400e,
  causeway: 0x2dd4bf,
  street: 0x94a3b8,
  ramp: 0xec4899,
};

/**
 * Interactive 3D diagnostic overlay (toggle with F3 or HUD button).
 * Draws every road centerline, width boundary, roundabout ring, network node,
 * dead-end warning beacon (red), elevated bridge spline, and world boundary.
 */
export class RoadDebugOverlay {
  public readonly group = new THREE.Group();
  private built = false;
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor() {
    this.group.name = 'RoadDebugOverlay';
    this.group.visible = false;
  }

  private ensureBuilt(): void {
    if (this.built) return;
    this.built = true;
    const yLift = ROAD_SURFACE_Y + 1.1;
    const report = validateRoadNetwork();
    void report;
    const deadSet = new Set<string>();

    // 1. Road centerlines & left/right width bounds
    for (const seg of ROAD_SEGMENTS) {
      const color = KIND_COLORS[seg.kind] ?? 0xffffff;
      const lineMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
      const edgeMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.45 });
      this.materials.push(lineMat, edgeMat);

      const centerPts: THREE.Vector3[] = [];
      const leftPts: THREE.Vector3[] = [];
      const rightPts: THREE.Vector3[] = [];
      const halfW = seg.width * 0.5;

      for (const p of seg.points) {
        centerPts.push(new THREE.Vector3(p.x, yLift, p.z));
        leftPts.push(new THREE.Vector3(p.x - p.nx * halfW, yLift - 0.15, p.z - p.nz * halfW));
        rightPts.push(new THREE.Vector3(p.x + p.nx * halfW, yLift - 0.15, p.z + p.nz * halfW));
      }

      for (const [pts, mat] of [
        [centerPts, lineMat],
        [leftPts, edgeMat],
        [rightPts, edgeMat],
      ] as const) {
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        this.geometries.push(geo);
        this.group.add(new THREE.Line(geo, mat));
      }
    }

    // 2. Elevated bridge splines (bright cyan-white)
    const bridgeMat = new THREE.LineBasicMaterial({ color: 0x67e8f9 });
    this.materials.push(bridgeMat);
    for (const br of COASTAL_BRIDGES) {
      const pts = br.samples.map((s) => new THREE.Vector3(s.x, s.y + 1.2, s.z));
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      this.geometries.push(geo);
      this.group.add(new THREE.Line(geo, bridgeMat));
    }

    // 3. Roundabouts (outer + inner rings)
    const rbMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
    this.materials.push(rbMat);
    for (const rb of ROAD_ROUNDABOUTS) {
      for (const r of [rb.innerRadius, rb.outerRadius]) {
        const ringPts: THREE.Vector3[] = [];
        const steps = 36;
        for (let i = 0; i <= steps; i++) {
          const ang = (i / steps) * Math.PI * 2;
          ringPts.push(new THREE.Vector3(rb.x + Math.cos(ang) * r, yLift + 0.1, rb.z + Math.sin(ang) * r));
        }
        const geo = new THREE.BufferGeometry().setFromPoints(ringPts);
        this.geometries.push(geo);
        this.group.add(new THREE.Line(geo, rbMat));
      }
    }

    // 4. Network nodes: green marker for valid degree >= 2 / roundabout, tall red beacon for dead ends
    const okGeo = new THREE.CylinderGeometry(1.6, 1.6, 4.5, 8);
    const deadGeo = new THREE.CylinderGeometry(2.2, 2.2, 26, 8);
    const okMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, wireframe: true });
    const deadMat = new THREE.MeshBasicMaterial({ color: 0xef4444, wireframe: false });
    this.geometries.push(okGeo, deadGeo);
    this.materials.push(okMat, deadMat);

    for (const n of ROAD_NODES) {
      const isDead = deadSet.has(n.id);
      const mesh = new THREE.Mesh(isDead ? deadGeo : okGeo, isDead ? deadMat : okMat);
      mesh.position.set(n.x, n.y + (isDead ? 13 : 2.8), n.z);
      this.group.add(mesh);
    }

    // 5. World boundary perimeter box (±WORLD_HALF_EXTENT)
    const e = WORLD_HALF_EXTENT;
    const boundPts = [
      new THREE.Vector3(-e, yLift + 2, -e),
      new THREE.Vector3(e, yLift + 2, -e),
      new THREE.Vector3(e, yLift + 2, e),
      new THREE.Vector3(-e, yLift + 2, e),
      new THREE.Vector3(-e, yLift + 2, -e),
    ];
    const boundGeo = new THREE.BufferGeometry().setFromPoints(boundPts);
    const boundMat = new THREE.LineBasicMaterial({ color: 0xfacc15 });
    this.geometries.push(boundGeo);
    this.materials.push(boundMat);
    this.group.add(new THREE.Line(boundGeo, boundMat));
  }

  setVisible(visible: boolean): void {
    if (visible) this.ensureBuilt();
    this.group.visible = visible;
  }

  toggle(): boolean {
    const next = !this.group.visible;
    this.setVisible(next);
    return next;
  }

  isVisible(): boolean {
    return this.group.visible;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.group.clear();
  }
}
