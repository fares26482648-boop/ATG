import * as THREE from 'three';
import { Checkpoint } from './MissionSystem';
import { getDriveSurfaceHeight } from '../../engine/world/WorldMath';

/**
 * Renders sleek rotating 3D checkpoint beacons (ground halo ring + tall translucent
 * vertical light beam) at unvisited landmark destinations so players can spot
 * Vice City objectives directly on the horizon while driving.
 */
export class CheckpointBeaconSystem {
  public readonly group = new THREE.Group();
  private ringGeo: THREE.RingGeometry;
  private beamGeo: THREE.CylinderGeometry;
  private ringMat: THREE.MeshBasicMaterial;
  private beamMat: THREE.MeshBasicMaterial;
  private ringMesh: THREE.Mesh;
  private beamMesh: THREE.Mesh;
  private time = 0;

  constructor() {
    this.group.name = 'CheckpointBeacon';

    this.ringGeo = new THREE.RingGeometry(5.6, 6.8, 36);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.beamGeo = new THREE.CylinderGeometry(1.1, 4.2, 62, 24, 1, true);
    this.beamGeo.translate(0, 31, 0);

    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.ringMesh = new THREE.Mesh(this.ringGeo, this.ringMat);
    this.beamMesh = new THREE.Mesh(this.beamGeo, this.beamMat);
    this.group.add(this.ringMesh, this.beamMesh);
    this.group.visible = false;
  }

  update(dt: number, target: Checkpoint | null): void {
    if (!target) {
      this.group.visible = false;
      return;
    }
    this.time += dt;
    this.group.visible = true;
    const surf = getDriveSurfaceHeight(target.x, target.z);
    const groundY = Math.max(1.85, surf.height) + 0.18;
    this.group.position.set(target.x, groundY, target.z);

    this.ringMat.color.set(target.color);
    this.beamMat.color.set(target.color);

    const pulse = 1 + Math.sin(this.time * 2.8) * 0.08;
    this.ringMesh.scale.setScalar(pulse);
    this.ringMesh.rotation.y += dt * 0.65;
    this.beamMesh.rotation.y -= dt * 0.35;
    this.beamMat.opacity = 0.12 + Math.sin(this.time * 2.2) * 0.04;
  }

  dispose(): void {
    this.ringGeo.dispose();
    this.beamGeo.dispose();
    this.ringMat.dispose();
    this.beamMat.dispose();
  }
}
