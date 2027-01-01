import * as THREE from 'three';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { getTerrainHeight } from './WorldMath';

interface FloatingVessel {
  group: THREE.Group;
  baseY: number;
  phase: number;
  bobAmp: number;
  rollAmp: number;
  cruisingSpeed: number;
  originZ: number;
  patrolSpan: number;
}

/**
 * Adds living Vice City waterfront life to the turquoise coastal lagoon & Keys reefs:
 * - Multi-part white luxury yachts & cabin cruisers
 * - Sleek cruising speedboats gliding north/south through the bridge channel
 * - Glowing red/cyan marine channel buoys marking safe passage under the bridges
 */
export class HarborLifeSystem {
  public readonly group = new THREE.Group();
  private vessels: FloatingVessel[] = [];
  private time = 0;

  constructor(materials: MaterialLibrary) {
    this.group.name = 'HarborLife';

    // Anchored luxury yachts & cruising speedboats along the bay channel
    const yachtSpots: Array<{ x: number; z: number; yaw: number; scale: number; speed?: number; span?: number }> = [
      { x: 118, z: -20, yaw: 0.15, scale: 1.05, speed: 3.4, span: 160 },
      { x: 122, z: 185, yaw: -0.25, scale: 0.92 },
      { x: 126, z: -360, yaw: 0.4, scale: 1.1 },
      { x: 235, z: -120, yaw: 0.1, scale: 1.2 },
      { x: 245, z: 320, yaw: 2.9, scale: 1.05 },
      { x: 114, z: 760, yaw: 0.0, scale: 0.95, speed: 4.5, span: 220 },
      { x: 112, z: 1320, yaw: 3.1, scale: 1.0 },
      { x: 255, z: 2050, yaw: 2.8, scale: 1.15 },
      { x: 116, z: -1150, yaw: 0.2, scale: 1.0 },
      { x: -1280, z: -2150, yaw: 1.1, scale: 0.85, speed: 2.6, span: 120 }, // Highland Lake boat!
    ];

    yachtSpots.forEach((spot, i) => {
      if (getTerrainHeight(spot.x, spot.z) > -0.35) return; // Only float in open water
      const boat = this.buildLuxuryYacht(materials, spot.scale, i % 2 === 0);
      boat.position.set(spot.x, WORLD_CONFIG.waterLevel + 0.05, spot.z);
      boat.rotation.y = spot.yaw;
      this.group.add(boat);
      this.vessels.push({
        group: boat,
        baseY: WORLD_CONFIG.waterLevel + 0.05,
        phase: i * 1.37,
        bobAmp: 0.16,
        rollAmp: 0.045,
        cruisingSpeed: spot.speed ?? 0,
        originZ: spot.z,
        patrolSpan: spot.span ?? 0,
      });
    });

    // Marine channel buoys guiding boats near the 3 coastal bridges
    const buoySpots: Array<[number, number, boolean]> = [
      [130, -80, true],
      [130, 80, false],
      [190, -80, false],
      [190, 80, true],
      [104, -200, true],
      [104, 260, false],
    ];
    buoySpots.forEach(([bx, bz, isPink], i) => {
      if (getTerrainHeight(bx, bz) > -0.3) return;
      const buoy = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.72, 0.65, 8),
        isPink ? materials.neonPink : materials.neonCyan,
      );
      base.position.y = 0.2;
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.12, 1.5, 6),
        materials.guardrailMetal,
      );
      mast.position.y = 1.1;
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        isPink ? materials.neonPink : materials.neonCyan,
      );
      beacon.position.y = 1.95;
      buoy.add(base, mast, beacon);
      buoy.position.set(bx, WORLD_CONFIG.waterLevel, bz);
      this.group.add(buoy);
      this.vessels.push({
        group: buoy,
        baseY: WORLD_CONFIG.waterLevel,
        phase: i * 0.9,
        bobAmp: 0.22,
        rollAmp: 0.09,
        cruisingSpeed: 0,
        originZ: bz,
        patrolSpan: 0,
      });
    });
  }

  private buildLuxuryYacht(
    materials: MaterialLibrary,
    scale: number,
    pinkAccent: boolean,
  ): THREE.Group {
    const yacht = new THREE.Group();

    // Lower hull
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 1.35, 13.5),
      materials.yachtWhite,
    );
    hull.position.set(0, 0.55, 0);
    hull.castShadow = true;
    yacht.add(hull);

    // Tapered bow cone
    const bow = new THREE.Mesh(
      new THREE.ConeGeometry(2.9, 4.4, 4),
      materials.yachtWhite,
    );
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.scale.set(1.06, 1.0, 0.48);
    bow.position.set(0, 0.65, 8.95);
    yacht.add(bow);

    // Teak rear deck plank accent
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.14, 11.2),
      materials.woodBoardwalk,
    );
    deck.position.set(0, 1.26, -0.4);
    yacht.add(deck);

    // Lower salon cabin
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.35, 6.8),
      materials.yachtWhite,
    );
    cabin.position.set(0, 1.98, 0.2);
    cabin.castShadow = true;
    yacht.add(cabin);

    // Wrap-around dark tinted bridge glass
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(3.52, 0.62, 4.8),
      materials.glassTowers[0],
    );
    glass.position.set(0, 2.22, 0.7);
    yacht.add(glass);

    // Upper flybridge roof + Vice City glowing hull accent stripe
    const fly = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.28, 4.4),
      materials.yachtWhite,
    );
    fly.position.set(0, 2.8, -0.2);
    yacht.add(fly);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(4.52, 0.22, 13.6),
      pinkAccent ? materials.neonPink : materials.neonCyan,
    );
    stripe.position.set(0, 1.05, 0);
    yacht.add(stripe);

    // Radar mast
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.14, 1.8, 6),
      materials.guardrailMetal,
    );
    mast.position.set(0, 3.6, -0.3);
    yacht.add(mast);

    yacht.scale.setScalar(scale);
    return yacht;
  }

  update(dt: number): void {
    this.time += dt;
    for (const v of this.vessels) {
      v.group.position.y = v.baseY + Math.sin(this.time * 1.65 + v.phase) * v.bobAmp;
      v.group.rotation.z = Math.sin(this.time * 1.1 + v.phase) * v.rollAmp;
      v.group.rotation.x = Math.cos(this.time * 0.9 + v.phase * 1.3) * v.rollAmp * 0.5;
      if (v.cruisingSpeed > 0 && v.patrolSpan > 0) {
        const offset = Math.sin(this.time * (v.cruisingSpeed / v.patrolSpan)) * v.patrolSpan;
        const dir = Math.cos(this.time * (v.cruisingSpeed / v.patrolSpan));
        v.group.position.z = v.originZ + offset;
        v.group.rotation.y = dir >= 0 ? 0 : Math.PI;
      }
    }
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
      }
    });
  }
}
