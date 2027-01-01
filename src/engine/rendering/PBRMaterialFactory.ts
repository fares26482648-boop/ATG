import * as THREE from 'three';

export interface PBRMaterialParams {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture;
  normalMap?: THREE.Texture;
  normalScale?: number;
  roughnessMap?: THREE.Texture;
  emissiveMap?: THREE.Texture;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  transparent?: boolean;
  opacity?: number;
  envMapIntensity?: number;
  vertexColors?: boolean;
  side?: THREE.Side;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
  shared?: boolean;
}

export class PBRMaterialFactory {
  static createStandard(params: PBRMaterialParams): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: params.color ?? 0xffffff,
      map: params.map,
      normalMap: params.normalMap,
      normalScale: params.normalMap
        ? new THREE.Vector2(params.normalScale ?? 1, params.normalScale ?? 1)
        : undefined,
      roughnessMap: params.roughnessMap,
      emissiveMap: params.emissiveMap,
      emissive: params.emissive ?? 0x000000,
      emissiveIntensity: params.emissiveIntensity ?? 0,
      roughness: params.roughness ?? 0.7,
      metalness: params.metalness ?? 0.05,
      transparent: params.transparent ?? false,
      opacity: params.opacity ?? 1,
      envMapIntensity: params.envMapIntensity ?? 1.0,
      vertexColors: params.vertexColors ?? false,
      side: params.side ?? THREE.FrontSide,
      polygonOffset: params.polygonOffset ?? false,
      polygonOffsetFactor: params.polygonOffset ? (params.polygonOffsetFactor ?? -1) : 0,
      polygonOffsetUnits: params.polygonOffset ? (params.polygonOffsetUnits ?? -1) : 0,
    });
    mat.userData.shared = params.shared ?? true;
    return mat;
  }

  static createPhysical(params: PBRMaterialParams): THREE.MeshPhysicalMaterial {
    const mat = new THREE.MeshPhysicalMaterial({
      color: params.color ?? 0xffffff,
      map: params.map,
      normalMap: params.normalMap,
      roughnessMap: params.roughnessMap,
      emissiveMap: params.emissiveMap,
      emissive: params.emissive ?? 0x000000,
      emissiveIntensity: params.emissiveIntensity ?? 0,
      roughness: params.roughness ?? 0.25,
      metalness: params.metalness ?? 0.2,
      clearcoat: params.clearcoat ?? 0,
      clearcoatRoughness: params.clearcoatRoughness ?? 0.1,
      transparent: params.transparent ?? false,
      opacity: params.opacity ?? 1,
      envMapIntensity: params.envMapIntensity ?? 1.2,
      side: params.side ?? THREE.FrontSide,
    });
    mat.userData.shared = params.shared ?? true;
    return mat;
  }
}
