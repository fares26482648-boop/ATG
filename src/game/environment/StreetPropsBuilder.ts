import * as THREE from 'three';

/** Reusable procedural street furniture builders (bollards, traffic cones) */
export class StreetPropsBuilder {
  static createBollardGroup(positions: [number, number, number][], mat: THREE.Material): THREE.InstancedMesh {
    const geo = new THREE.CylinderGeometry(0.11, 0.14, 0.85, 8);
    geo.translate(0, 0.425, 0);
    const mesh = new THREE.InstancedMesh(geo, mat, positions.length);
    const dummy = new THREE.Object3D();
    positions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    return mesh;
  }
}
