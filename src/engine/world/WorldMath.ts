import { DistrictType, WORLD_CONFIG } from '../../config/WorldConfig';
import { fbm2D } from '../../utils/Noise';
import { clamp, lerp, smoothstep } from '../../utils/MathUtils';
import {
  EGYPT_CITY_MAP,
  getDeltaFarmlandFactor,
  getMedCoastZAtX,
  getNileDistance,
  getNileValleyGreenFactor,
  getRedSeaWestXAtZ,
  isInAgriculturalZone,
  isInMediterranean,
  isInRedSea,
} from './EgyptGeo';
import {
  ROAD_BASE_Y,
  getRoadFlatteningFromNetwork,
  getRoadSurfaceInfo,
  isOnRoadNetwork,
  queryNearestRoad,
} from './RoadNetwork';

/**
 * Deterministic Egypt 1:50 terrain, Nile, Delta, Desert & Coast math shared identically across:
 * - TerrainEngine (main thread fallback)
 * - Terrain Web Worker (terrainWorker.ts)
 * - RoadSystem, EgyptLandmarksBuilder, CityDistrictBuilder, FoliageSystem
 * - PhysicsWorld, VehiclePhysics, WorldMap
 */

/** Back-compat coastline query (returns East Red Sea X at a given Z, or far east in Delta) */
export function getCoastlineX(z: number): number {
  const redX = getRedSeaWestXAtZ(z);
  return redX < 1e8 ? redX : 99999;
}

export function isInsideAirport(_x: number, _z: number, _pad = 0): boolean {
  return false;
}

export function isOnAirportRunway(_x: number, _z: number): boolean {
  return false;
}

export function isInWetlands(x: number, z: number): boolean {
  return isInAgriculturalZone(x, z);
}

export function isInHighlandsLake(_x: number, _z: number): boolean {
  return false;
}

export function isInNorthTown(x: number, z: number): boolean {
  const alex = EGYPT_CITY_MAP.alexandria;
  return Math.hypot(x - alex.x, z - alex.z) < 280;
}

export function isOnBridgeDeck(x: number, z: number): boolean {
  const hit = queryNearestRoad(x, z, 0.5);
  if (!hit) return false;
  return getNileDistance(x, z) < 42;
}

export function getBridgeDeckHeight(_z: number): number {
  return ROAD_BASE_Y + WORLD_CONFIG.roadHeightOffset;
}

export function getRoadFlatteningFactor(x: number, z: number): number {
  let factor = getRoadFlatteningFromNetwork(x, z);

  // Flatten Giza Pyramids plateau & Cairo Hub gently so monuments rest solidly
  const giza = EGYPT_CITY_MAP.giza_pyramids;
  const dGiza = Math.hypot(x - (giza.x - 45), z - (giza.z + 35));
  if (dGiza < 210) {
    factor = Math.max(factor, 1 - smoothstep(130, 210, dGiza));
  }

  // Flatten Qaitbay Citadel promontory pier
  const qait = EGYPT_CITY_MAP.qaitbay;
  const dQait = Math.hypot(x - qait.x, z - qait.z);
  if (dQait < 72) {
    factor = Math.max(factor, 1 - smoothstep(38, 72, dQait));
  }

  return factor;
}

/** Smooth organic Egypt elevation in meters (Y-up) at 1:50 scale */
export function getTerrainHeight(x: number, z: number): number {
  const medCoastZ = getMedCoastZAtX(x);
  const redSeaX = getRedSeaWestXAtZ(z);

  // Base fertile plain / desert elevation comfortably above sea level
  let h = ROAD_BASE_Y;

  // Gentle Mediterranean shoreline drop into blue sea to the North (z < medCoastZ)
  const medBlend = smoothstep(medCoastZ + 48, medCoastZ - 36, z);
  const medBed = -5.8 + fbm2D(x * 0.004, z * 0.004, 2) * 1.1;

  // Gentle Red Sea shoreline drop to the far East (x > redSeaX)
  const redBlend = redSeaX < 1e8 ? smoothstep(redSeaX - 45, redSeaX + 60, x) : 0;

  // Delta emerald farmland stays flat & navigable with subtle natural undulation
  const delta = getDeltaFarmlandFactor(x, z);
  const valley = getNileValleyGreenFactor(x, z);
  const green = Math.max(delta, valley);

  // Western Desert dunes (Great Sand Sea & Sahara west of Cairo–Alexandria Desert Rd)
  const westMask = smoothstep(-320, -1400, x) * (1 - green * 0.92);
  if (westMask > 0.001) {
    const duneMacro = fbm2D(x * 0.0014 + 3.2, z * 0.0014 - 1.9, 3);
    const duneRidge = Math.sin(x * 0.0065 + z * 0.0038 + duneMacro * 2.5) * 0.5 + 0.5;
    // Lower elevation in the Qattara Depression (far NW desert)
    const qattaraDist = Math.hypot((x + 6200) * 0.75, (z + 1850) * 1.15);
    const qattaraDip = (1 - smoothstep(900, 2600, qattaraDist)) * 12;
    const desertH = 2.5 + duneRidge * 14.5 + duneMacro * 18.0 - qattaraDip;
    h = lerp(h, desertH, westMask);
  }

  // Far Eastern Desert & Sinai rugged rocky mountains (framing eastern horizon)
  const eastMask = smoothstep(820, 2600, x) * (1 - redBlend);
  if (eastMask > 0.001) {
    const mtnNoise = Math.abs(fbm2D(x * 0.0011 - 4.7, z * 0.0011 + 8.3, 4));
    const ridgeH = 8 + Math.pow(mtnNoise, 1.35) * 125;
    h += ridgeH * eastMask;
  }

  // Far southern desert dunes behind Giza plateau
  const southDesert = smoothstep(220, 1200, z) * (1 - green * 0.85);
  if (southDesert > 0.001) {
    const dNoise = fbm2D(x * 0.0018 + 11.4, z * 0.0018 + 5.6, 3);
    h += Math.max(0, dNoise * 16 + 4) * southDesert;
  }

  // Carve Nile River main trunk + Rosetta & Damietta Delta branches cleanly below waterLevel (0.0)
  const nileDist = getNileDistance(x, z);
  if (nileDist < 68) {
    const nileCarve = 1 - smoothstep(24, 52, nileDist);
    h = lerp(h, -3.4, nileCarve);
  }

  // Blend into Mediterranean Sea & Red Sea
  let finalH = h;
  if (medBlend > 0.001) {
    finalH = lerp(finalH, medBed, medBlend);
  }
  if (redBlend > 0.001) {
    finalH = lerp(finalH, medBed, redBlend);
  }

  // Raise Qaitbay Citadel fortress rock promontory cleanly above sea level
  const qait = EGYPT_CITY_MAP.qaitbay;
  const dQait = Math.hypot(x - qait.x, z - qait.z);
  if (dQait < 76) {
    const pier = 1 - smoothstep(32, 74, dQait);
    finalH = Math.max(finalH, lerp(medBed, ROAD_BASE_Y + 0.15, pier));
  }

  // Raise Gezira Island (Cairo Tower) inside the Nile at Cairo
  const tower = EGYPT_CITY_MAP.cairo_tower;
  const dTower = Math.hypot(x - tower.x, z - tower.z);
  if (dTower < 58) {
    const island = 1 - smoothstep(28, 56, dTower);
    finalH = Math.max(finalH, lerp(-3.4, ROAD_BASE_Y, island));
  }

  // Raise Giza Pyramids plateau slightly for majestic sightlines
  const giza = EGYPT_CITY_MAP.giza_pyramids;
  const dGiza = Math.hypot(x - (giza.x - 45), z - (giza.z + 35));
  if (dGiza < 240) {
    const plateau = 1 - smoothstep(130, 240, dGiza);
    finalH = lerp(finalH, ROAD_BASE_Y + 0.6, plateau);
  }

  // Depress terrain cleanly BELOW every road bed so ZERO sand/grass pokes through asphalt!
  // On Nile crossings we keep the riverbed carved below waterLevel so water stays visible under the bridge deck.
  const roadFlat = getRoadFlatteningFactor(x, z);
  if (roadFlat > 0.001 && !(nileDist < 28 && z > -2450 && z < 80)) {
    const info = getRoadSurfaceInfo(x, z);
    const targetRoadBed = info.height - 0.44;
    finalH = lerp(finalH, targetRoadBed, roadFlat);
  }

  return finalH;
}

/** Surface height including elevated road bridges over the Nile & smooth terrain */
export function getDriveSurfaceHeight(x: number, z: number): { height: number; isBridge: boolean } {
  const netInfo = getRoadSurfaceInfo(x, z);
  if (netInfo.onRoad || netInfo.onSidewalk) {
    const isBridge = getNileDistance(x, z) < 42;
    return { height: netInfo.height, isBridge };
  }
  return { height: getTerrainHeight(x, z), isBridge: false };
}

export function getTerrainNormal(x: number, z: number): [number, number, number] {
  const eps = 1.5;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function classifyDistrict(x: number, z: number): DistrictType {
  if (isInMediterranean(x, z)) return 'med_sea';
  if (isInRedSea(x, z)) return 'red_sea';
  if (getNileDistance(x, z) < 36) {
    return isOnRoadNetwork(x, z, 0.5) ? 'bridge' : 'nile_river';
  }
  const roadInfo = getRoadSurfaceInfo(x, z);
  if (roadInfo.kind === 'offroad') return 'offroad';
  if (roadInfo.kind === 'desert') return 'desert_road';

  const giza = EGYPT_CITY_MAP.giza_pyramids;
  if (Math.hypot(x - giza.x, z - giza.z) < 280) return 'giza_pyramids';
  if (Math.hypot(x, z) < 340) return 'cairo';
  const alex = EGYPT_CITY_MAP.alexandria;
  if (Math.hypot(x - alex.x, z - alex.z) < 340) return 'alexandria';

  if (isInAgriculturalZone(x, z)) return 'delta_farmland';
  if (x > 900) return 'eastern_mountains';
  return 'western_desert';
}

export function isOnRoad(x: number, z: number): boolean {
  return isOnRoadNetwork(x, z, 0);
}

/** Realistic Egyptian biome vertex colors (emerald Delta, golden Sahara, white limestone Farafra, dark Sinai granite) */
export function getBiomeColor(x: number, z: number, h: number, ny: number): [number, number, number] {
  const nileDist = getNileDistance(x, z);
  // Seabed & riverbed
  if (h < -0.25) {
    return nileDist < 65 ? [0.22, 0.34, 0.28] : [0.34, 0.48, 0.50];
  }
  // Mediterranean & Red Sea sandy beaches
  const medCoastZ = getMedCoastZAtX(x);
  if (Math.abs(z - medCoastZ) < 65 && h < 3.6) {
    return [0.92, 0.85, 0.69];
  }
  // Gravel/shoulder transition beside paved roads
  const dRoad = getRoadFlatteningFactor(x, z);
  const delta = getDeltaFarmlandFactor(x, z);
  const valley = getNileValleyGreenFactor(x, z);
  const green = Math.max(delta, valley);
  if (dRoad > 0.35 && h > 0.5) {
    return green > 0.4 ? [0.46, 0.44, 0.38] : [0.68, 0.58, 0.44];
  }
  // White Desert limestone region near Farafra (far southwest preview)
  const farafra = EGYPT_CITY_MAP.farafra;
  if (farafra && Math.hypot(x - farafra.x, z - farafra.z) < 1600) {
    return [0.92, 0.90, 0.85];
  }
  // Rugged dark granite mountains in Eastern Desert / Sinai
  if ((x > 950 && h > 16) || ny < 0.78) {
    const shade = clamp(0.75 + fbm2D(x * 0.015, z * 0.015, 2) * 0.25, 0.55, 1.0);
    return [0.48 * shade, 0.38 * shade, 0.30 * shade];
  }
  // Lush Nile Delta & Nile Valley farmland patchwork (clover green, golden wheat, rich dark soil)
  if (green > 0.28) {
    const patch = fbm2D(x * 0.018, z * 0.018, 2);
    const shade = clamp(0.84 + patch * 0.28, 0.65, 1.12);
    const r = lerp(0.78, 0.22 * shade, green);
    const g = lerp(0.67, 0.42 * shade, green);
    const b = lerp(0.46, 0.16 * shade, green);
    return [r, g, b];
  }
  // Iconic golden Egyptian Sahara desert dunes
  const sandWave = fbm2D(x * 0.008 + 2.1, z * 0.008 - 1.4, 2);
  const tone = clamp(0.90 + sandWave * 0.18, 0.76, 1.08);
  return [0.85 * tone, 0.72 * tone, 0.50 * tone];
}
