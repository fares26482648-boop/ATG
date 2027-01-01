import * as THREE from 'three';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { EGYPT_CITY_MAP, lonLatToWorld } from './EgyptGeo';

interface Felucca {
  group: THREE.Group;
  phase: number;
  baseZ: number;
  speed: number;
  span: number;
}

/**
 * Adds authentic Nile River felucca sailboats near Cairo Tower & coastal boats off Alexandria.
 */
export class HarborLifeSystem {
  public readonly group = new THREE.Group();
  private vessels: Felucca[] = [];
  private time = 0;

  constructor(materials: MaterialLibrary) {
    this.group.name = 'EgyptWaterLife';

    const spots: Array<[number, number, number, number]> = [
      [...lonLatToWorld(31.230, 30.036), 1.8, 35], // Nile south of Cairo Tower
      [...lonLatToWorld(31.230, 30.056), -1.6, 38], // Nile north of Cairo Tower
      [EGYPT_CITY_MAP.qaitbay.x + 68, EGYPT_CITY_MAP.qaitbay.z - 55, 2.2, 55], // Mediterranean off Qaitbay
    ];

    spots.forEach(([x, z, speed, span], i) => {
      const boat = this.buildFelucca(materials);
      boat.position.set(x, WORLD_CONFIG.waterLevel + 0.08, z);
      this.group.add(boat);
      this.vessels.push({ group: boat, phase: i * 1.4, baseZ: z, speed, span });
    });
  }

  private buildFelucca(materials: MaterialLibrary): THREE.Group {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 7.6), materials.woodBoardwalk);
    hull.position.y = 0.2;
    g.add(hull);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 8.2, 6), materials.palmTrunk);
    mast.position.set(0, 4.1, 0.4);
    g.add(mast);

    const sailShape = new THREE.Shape();
    sailShape.moveTo(0, 0);
    sailShape.lineTo(0, 6.2);
    sailShape.lineTo(4.6, 0.6);
    sailShape.closePath();
    const sailGeo = new THREE.ShapeGeometry(sailShape);
    const sailMat = new THREE.MeshStandardMaterial({
      color: 0xf8f4e8,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const sail = new THREE.Mesh(sailGeo, sailMat);
    sail.position.set(0, 1.4, 0.4);
    sail.rotation.y = Math.PI * 0.5;
    g.add(sail);
    return g;
  }

  update(dt: number): void {
    this.time += dt;
    for (const v of this.vessels) {
      v.group.position.z = v.baseZ + Math.sin(this.time * 0.08 * v.speed + v.phase) * v.span;
      v.group.position.y = WORLD_CONFIG.waterLevel + 0.08 + Math.sin(this.time * 1.6 + v.phase) * 0.12;
      v.group.rotation.z = Math.sin(this.time * 1.2 + v.phase) * 0.045;
    }
  }

  dispose(): void {
    this.vessels = [];
  }
}
