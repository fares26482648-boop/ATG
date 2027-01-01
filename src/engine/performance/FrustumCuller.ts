import * as THREE from 'three';

const _projScreenMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();

/** Reusable zero-allocation frustum culler for chunk bounding boxes and dynamic groups */
export class FrustumCuller {
  update(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);
  }

  intersectsBox(box: THREE.Box3): boolean {
    return _frustum.intersectsBox(box);
  }

  intersectsSphere(sphere: THREE.Sphere): boolean {
    return _frustum.intersectsSphere(sphere);
  }
}
