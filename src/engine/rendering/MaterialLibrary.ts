import * as THREE from 'three';
import { ProceduralTextures } from './ProceduralTextures';
import { PBRMaterialFactory } from './PBRMaterialFactory';
import { disposeMaterial } from '../../utils/DisposalUtils';

/** Centralized library of shared PBR materials for roads, terrain, buildings, props, and water */
export class MaterialLibrary {
  public readonly terrain: THREE.MeshStandardMaterial;
  public readonly roadMain: THREE.MeshStandardMaterial;
  public readonly roadPlain: THREE.MeshStandardMaterial;
  public readonly roadDesert: THREE.MeshStandardMaterial;
  public readonly roadOffroad: THREE.MeshStandardMaterial;
  public readonly roadMarking: THREE.MeshStandardMaterial;
  public readonly roadMarkingYellow: THREE.MeshStandardMaterial;
  public readonly pyramidStone: THREE.MeshStandardMaterial;
  public readonly limestone: THREE.MeshStandardMaterial;
  public readonly sidewalk: THREE.MeshStandardMaterial;
  public readonly concrete: THREE.MeshStandardMaterial;
  public readonly bridgeDeck: THREE.MeshStandardMaterial;
  public readonly guardrailMetal: THREE.MeshStandardMaterial;
  public readonly brushedBronze: THREE.MeshStandardMaterial;
  public readonly woodBoardwalk: THREE.MeshStandardMaterial;
  public readonly palmTrunk: THREE.MeshStandardMaterial;
  public readonly palmFrond: THREE.MeshStandardMaterial;
  public readonly rock: THREE.MeshStandardMaterial;
  public readonly lampPole: THREE.MeshStandardMaterial;
  public readonly lampBulb: THREE.MeshStandardMaterial;
  public readonly water: THREE.MeshPhysicalMaterial;
  public readonly plazaStone: THREE.MeshStandardMaterial;
  public readonly artDecoFacades: THREE.MeshStandardMaterial[];
  public readonly glassTowers: THREE.MeshStandardMaterial[];
  public readonly industrialWall: THREE.MeshStandardMaterial;
  public readonly containerPaint: THREE.MeshStandardMaterial;
  public readonly roofDark: THREE.MeshStandardMaterial;
  public readonly neonPink: THREE.MeshStandardMaterial;
  public readonly neonCyan: THREE.MeshStandardMaterial;
  public readonly neonSunset: THREE.MeshStandardMaterial;
  public readonly neonGold: THREE.MeshStandardMaterial;
  public readonly yachtWhite: THREE.MeshStandardMaterial;
  public readonly contactShadowTexture: THREE.CanvasTexture;
  public readonly waterNormal: THREE.CanvasTexture;

  private allMaterials: THREE.Material[] = [];
  private emissiveBuildingMaterials: THREE.MeshStandardMaterial[] = [];
  private neonMaterials: THREE.MeshStandardMaterial[] = [];
  private allTextures: THREE.Texture[] = [];

  constructor(anisotropy: number) {
    const roadTex = ProceduralTextures.createAsphaltRoad(anisotropy, true);
    const roadPlainTex = ProceduralTextures.createAsphaltRoad(anisotropy, false);
    const sidewalkTex = ProceduralTextures.createConcreteSidewalk(anisotropy);
    const terrainTex = ProceduralTextures.createTerrainDetail(anisotropy);
    this.waterNormal = ProceduralTextures.createWaterNormal(anisotropy);
    this.contactShadowTexture = ProceduralTextures.createContactShadow();

    this.allTextures.push(
      roadTex.map,
      roadTex.normalMap!,
      roadTex.roughnessMap!,
      roadPlainTex.map,
      sidewalkTex.map,
      sidewalkTex.normalMap!,
      terrainTex.map,
      terrainTex.normalMap!,
      this.waterNormal,
      this.contactShadowTexture,
    );

    this.terrain = PBRMaterialFactory.createStandard({
      color: 0xffffff,
      map: terrainTex.map,
      normalMap: terrainTex.normalMap,
      normalScale: 0.45,
      roughness: 0.92,
      metalness: 0.02,
      vertexColors: true,
    });

    this.roadMain = PBRMaterialFactory.createStandard({
      map: roadTex.map,
      normalMap: roadTex.normalMap,
      normalScale: 0.55,
      roughnessMap: roadTex.roughnessMap,
      roughness: 0.94,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });

    this.roadPlain = PBRMaterialFactory.createStandard({
      map: roadPlainTex.map,
      normalMap: roadPlainTex.normalMap,
      normalScale: 0.5,
      roughnessMap: roadPlainTex.roughnessMap,
      roughness: 0.94,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });

    // Cracked dusty desert asphalt for 'desert' roads
    this.roadDesert = PBRMaterialFactory.createStandard({
      color: 0xa0917e,
      map: roadPlainTex.map,
      normalMap: roadPlainTex.normalMap,
      normalScale: 0.72,
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });

    // Sandy compacted offroad track for 'offroad' trails
    this.roadOffroad = PBRMaterialFactory.createStandard({
      color: 0xc9a873,
      map: terrainTex.map,
      normalMap: terrainTex.normalMap,
      normalScale: 0.78,
      roughness: 0.98,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });

    // Egyptian monumental limestone & Giza pyramid blocks
    this.pyramidStone = PBRMaterialFactory.createStandard({
      color: 0xd9be8c,
      map: terrainTex.map,
      normalMap: terrainTex.normalMap,
      normalScale: 0.65,
      roughness: 0.92,
      metalness: 0.02,
    });

    this.limestone = PBRMaterialFactory.createStandard({
      color: 0xe3d6bc,
      map: sidewalkTex.map,
      normalMap: sidewalkTex.normalMap,
      normalScale: 0.4,
      roughness: 0.86,
      metalness: 0.02,
    });

    this.roadMarking = PBRMaterialFactory.createStandard({
      color: 0xf1f5f9,
      roughness: 0.72,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
    });
    this.roadMarking.depthWrite = false;

    this.roadMarkingYellow = PBRMaterialFactory.createStandard({
      color: 0xeab308,
      roughness: 0.7,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
    });
    this.roadMarkingYellow.depthWrite = false;

    this.sidewalk = PBRMaterialFactory.createStandard({
      map: sidewalkTex.map,
      normalMap: sidewalkTex.normalMap,
      normalScale: 0.5,
      roughness: 0.85,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });

    this.plazaStone = PBRMaterialFactory.createStandard({
      color: 0xd9d1c5,
      map: sidewalkTex.map,
      normalMap: sidewalkTex.normalMap,
      normalScale: 0.35,
      roughness: 0.72,
      metalness: 0.04,
    });

    this.concrete = PBRMaterialFactory.createStandard({
      color: 0xb7b8b3,
      roughness: 0.88,
      metalness: 0.04,
    });

    this.bridgeDeck = PBRMaterialFactory.createStandard({
      color: 0xc2beb6,
      roughness: 0.82,
      metalness: 0.05,
    });

    this.guardrailMetal = PBRMaterialFactory.createStandard({
      color: 0xa6b0b8,
      roughness: 0.32,
      metalness: 0.86,
      envMapIntensity: 1.2,
    });

    this.brushedBronze = PBRMaterialFactory.createStandard({
      color: 0xc49a52,
      roughness: 0.28,
      metalness: 0.9,
      envMapIntensity: 1.3,
    });

    this.woodBoardwalk = PBRMaterialFactory.createStandard({
      color: 0x9b795a,
      roughness: 0.82,
      metalness: 0.02,
    });

    this.palmTrunk = PBRMaterialFactory.createStandard({
      color: 0x7a6148,
      roughness: 0.92,
      metalness: 0.02,
    });

    this.palmFrond = PBRMaterialFactory.createStandard({
      color: 0x3b7a3d,
      roughness: 0.72,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });

    this.rock = PBRMaterialFactory.createStandard({
      color: 0x7a7770,
      roughness: 0.94,
      metalness: 0.03,
    });

    this.lampPole = PBRMaterialFactory.createStandard({
      color: 0x2a313a,
      roughness: 0.42,
      metalness: 0.8,
    });

    this.lampBulb = PBRMaterialFactory.createStandard({
      color: 0xfff0d1,
      emissive: 0xffc873,
      emissiveIntensity: 0.15,
      roughness: 0.2,
      metalness: 0.0,
    });

    this.water = PBRMaterialFactory.createPhysical({
      color: 0x168a98,
      normalMap: this.waterNormal,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 1.35,
    });

    // Warm sunlit coastal Art-Deco palette (original, refined — cream, coral, seafoam, sand)
    const facadePalette = [
      { wall: '#e8e0d2', accent: '#c97b63' },
      { wall: '#e5d5c5', accent: '#2e8b89' },
      { wall: '#dce4df', accent: '#d49a6a' },
      { wall: '#ead9cf', accent: '#4d6f80' },
    ];
    this.artDecoFacades = facadePalette.map((p, idx) => {
      const tex = ProceduralTextures.createArtDecoFacade(anisotropy, 500 + idx * 17, p.wall, p.accent);
      this.allTextures.push(tex.map, tex.roughnessMap!, tex.emissiveMap!);
      const mat = PBRMaterialFactory.createStandard({
        map: tex.map,
        roughnessMap: tex.roughnessMap,
        emissiveMap: tex.emissiveMap,
        emissive: 0xffffff,
        emissiveIntensity: 0.0,
        roughness: 0.85,
        metalness: 0.25,
      });
      this.emissiveBuildingMaterials.push(mat);
      return mat;
    });

    this.glassTowers = [0, 1].map((idx) => {
      const tex = ProceduralTextures.createGlassTowerFacade(anisotropy, 700 + idx * 31);
      this.allTextures.push(tex.map, tex.roughnessMap!, tex.emissiveMap!);
      const mat = PBRMaterialFactory.createStandard({
        map: tex.map,
        roughnessMap: tex.roughnessMap,
        emissiveMap: tex.emissiveMap,
        emissive: 0xffffff,
        emissiveIntensity: 0.0,
        roughness: 0.22,
        metalness: 0.72,
        envMapIntensity: 1.45,
      });
      this.emissiveBuildingMaterials.push(mat);
      return mat;
    });

    this.industrialWall = PBRMaterialFactory.createStandard({
      color: 0x8b9094,
      roughness: 0.65,
      metalness: 0.42,
    });

    this.containerPaint = PBRMaterialFactory.createStandard({
      color: 0xffffff, // Tinted per-instance via InstancedMesh.setColorAt
      roughness: 0.58,
      metalness: 0.35,
    });

    this.roofDark = PBRMaterialFactory.createStandard({
      color: 0x454a50,
      roughness: 0.88,
      metalness: 0.1,
    });

    // Iconic Vice City Art-Deco neon trim materials (pastel sheen by day, blazing neon at dusk/night)
    this.neonPink = PBRMaterialFactory.createStandard({
      color: 0xff85c0,
      emissive: 0xff2e93,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.1,
    });
    this.neonCyan = PBRMaterialFactory.createStandard({
      color: 0x67e8f9,
      emissive: 0x06d6d0,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.1,
    });
    this.neonSunset = PBRMaterialFactory.createStandard({
      color: 0xfdba74,
      emissive: 0xff6b35,
      emissiveIntensity: 0.42,
      roughness: 0.22,
      metalness: 0.1,
    });
    this.neonGold = PBRMaterialFactory.createStandard({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.38,
      roughness: 0.22,
      metalness: 0.1,
    });
    this.neonMaterials = [this.neonPink, this.neonCyan, this.neonSunset, this.neonGold];

    this.yachtWhite = PBRMaterialFactory.createStandard({
      color: 0xf4f4f0,
      roughness: 0.24,
      metalness: 0.14,
      envMapIntensity: 1.25,
    });

    this.allMaterials = [
      this.terrain,
      this.roadMain,
      this.roadPlain,
      this.roadDesert,
      this.roadOffroad,
      this.roadMarking,
      this.roadMarkingYellow,
      this.pyramidStone,
      this.limestone,
      this.sidewalk,
      this.plazaStone,
      this.concrete,
      this.bridgeDeck,
      this.guardrailMetal,
      this.brushedBronze,
      this.woodBoardwalk,
      this.palmTrunk,
      this.palmFrond,
      this.rock,
      this.lampPole,
      this.lampBulb,
      this.water,
      this.industrialWall,
      this.containerPaint,
      this.roofDark,
      this.neonPink,
      this.neonCyan,
      this.neonSunset,
      this.neonGold,
      this.yachtWhite,
      ...this.artDecoFacades,
      ...this.glassTowers,
    ];
  }

  /** Smoothly adjusts city windows, Vice City neon strips & streetlamps glow intensity based on night factor [0..1] */
  updateNightFactor(nightFactor: number): void {
    const windowGlow = Math.max(0, nightFactor) * 1.15;
    for (const mat of this.emissiveBuildingMaterials) {
      mat.emissiveIntensity = windowGlow;
    }
    const neonGlow = 0.42 + Math.max(0, nightFactor) * 2.5;
    for (const mat of this.neonMaterials) {
      mat.emissiveIntensity = neonGlow;
    }
    this.lampBulb.emissiveIntensity = 0.15 + nightFactor * 2.2;
  }

  updateWaterAnimation(dt: number): void {
    this.waterNormal.offset.x = (this.waterNormal.offset.x + dt * 0.032) % 1;
    this.waterNormal.offset.y = (this.waterNormal.offset.y + dt * 0.019) % 1;
  }

  dispose(): void {
    for (const tex of this.allTextures) {
      tex.userData.shared = false;
      tex.dispose();
    }
    for (const mat of this.allMaterials) {
      mat.userData.shared = false;
      disposeMaterial(mat);
    }
  }
}
