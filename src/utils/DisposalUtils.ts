import * as THREE from 'three';

/**
 * Safely disposes Three.js geometries and non-shared materials/textures
 * attached to an Object3D subtree to prevent GPU memory leaks on chunk unload.
 */
export function disposeObject3D(root: THREE.Object3D, skipSharedMaterials = true): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData?.shared) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (skipSharedMaterials && mat.userData?.shared) continue;
        disposeMaterial(mat);
      }
    }
  });
}

export function disposeMaterial(material: THREE.Material): void {
  const mat = material as THREE.MeshStandardMaterial & Record<string, unknown>;
  const textureKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
    'bumpMap',
    'displacementMap',
    'alphaMap',
    'envMap',
  ];
  for (const key of textureKeys) {
    const tex = mat[key];
    if (tex instanceof THREE.Texture && !tex.userData?.shared) {
      tex.dispose();
    }
  }
  material.dispose();
}
