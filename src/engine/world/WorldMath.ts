import { DistrictType, WORLD_CONFIG } from '../../config/WorldConfig';
import { fbm2D } from '../../utils/Noise';
import { clamp, lerp, smoothstep } from '../../utils/MathUtils';
import {
  getBoulevardCenterX,
  getBoulevardLateralOffset,
  getBoulevardSurfaceY,
  queryBridgeAt,
} from './CurvedRoadMath';

/**
 * Deterministic terrain & city geography math shared identically between
 * TerrainEngine, RoadSystem, CityDistrictBuilder, FoliageSystem, WorldMap,
 * PhysicsWorld, and Web Worker across the full 8km x 8km coastal peninsula.
 * Guarantees ZERO cracks or seams between adjacent chunks.
 */

export function getCoastlineX(z: number): number {
  const wave = Math.sin(z * 0.0065) * 18 + Math.cos(z * 0.017) * 6;
  // Slight peninsula curve tapering near the far southern industrial port
  const southTaper = smoothstep(520, 1200, z) * -32;
  return WORLD_CONFIG.beachCoastX + wave + southTaper;
}

/** Check whether (x, z) falls inside the International Airport airfield plateau */
export function isInsideAirport(x: number, z: number, pad = 0): boolean {
  const ap = WORLD_CONFIG.airport;
  return (
    x >= ap.apronMinX - pad &&
    x <= ap.apronMaxX + pad &&
    z >= ap.apronMinZ - pad &&
    z <= ap.apronMaxZ + pad
  );
}

/** Check whether (x, z) falls on the paved 350m international airport runway */
export function isOnAirportRunway(x: number, z: number): boolean {
  const ap = WORLD_CONFIG.airport;
  return (
    Math.abs(x - ap.centerX) <= ap.runwayHalfWidth &&
    Math.abs(z - ap.centerZ) <= ap.runwayHalfLength
  );
}

/** Check whether (x, z) falls inside the winding tropical wetlands / glades region */
export function isInWetlands(x: number, z: number): boolean {
  if (x > -270) return false;
  if (isInsideAirport(x, z, 35)) return false;
  return z > 580 || z < -340 || x < -560;
}

/** Check whether (x, z) lies on ANY of the elevated coastal bridges */
export function isOnBridgeDeck(x: number, z: number): boolean {
  return queryBridgeAt(x, z, 0.8) !== null;
}

export function getBridgeDeckHeight(z: number): number {
  const start = WORLD_CONFIG.bridgeStartZ;
  const end = WORLD_CONFIG.bridgeEndZ;
  if (z < start || z > end) return 0;
  const mid = (start + end) * 0.5;
  const half = (end - start) * 0.5;
  const t = clamp(1 - Math.abs(z - mid) / half, 0, 1);
  const arch = smoothstep(0, 0.38, t);
  const hump = Math.sin(t * Math.PI) * 1.8;
  return WORLD_CONFIG.bridgeDeckHeight * arch + hump;
}

/** Curved boulevard, inland avenues, airport & Keys highway flattening */
export function getRoadFlatteningFactor(x: number, z: number): number {
  const dBoulevard = Math.abs(getBoulevardLateralOffset(x, z));
  const dInland = Math.abs(x + 120);
  const dCauseway = Math.abs(x - WORLD_CONFIG.bridgeCenterX);
  const modZ = Math.abs((((z + 80) % 160) + 160) % 160 - 80);
  const allowCross = x > -230 && x < getCoastlineX(z) + 16 ? 1 : 0;

  let factor = 0;
  factor = Math.max(factor, 1 - smoothstep(20, 36, dBoulevard));
  if (Math.abs(z) < 1200) {
    factor = Math.max(factor, 1 - smoothstep(11, 22, dInland));
  }
  if (z < -110 || z > 110) {
    if (Math.abs(z) < WORLD_CONFIG.keysEndZ + 40) {
      factor = Math.max(factor, 1 - smoothstep(12, 26, dCauseway));
    }
  }
  if (allowCross > 0) {
    factor = Math.max(factor, 1 - smoothstep(11, 22, modZ));
  }
  // Flatten central plaza around the real GLB Coastal Pavilion (x=34, z=-40)
  const dPavilion = Math.hypot(x - 34, z + 40);
  factor = Math.max(factor, 1 - smoothstep(14, 24, dPavilion));

  // Airport access connector road at z = 420 connecting boulevard (-120..airport)
  if (Math.abs(z - WORLD_CONFIG.airport.centerZ) < 26 && x > -340 && x < -100) {
    factor = Math.max(factor, 1 - smoothstep(11, 24, Math.abs(z - WORLD_CONFIG.airport.centerZ)));
  }

  // Entire International Airport plateau flat at 1.85m
  if (isInsideAirport(x, z, 36)) {
    const ap = WORLD_CONFIG.airport;
    const dx = Math.max(0, ap.apronMinX - x, x - ap.apronMaxX);
    const dz = Math.max(0, ap.apronMinZ - z, z - ap.apronMaxZ);
    const dist = Math.hypot(dx, dz);
    factor = Math.max(factor, 1 - smoothstep(0, 36, dist));
  }

  return factor;
}

/** Smooth organic elevation in meters (Y-up) across the 8km x 8km peninsula */
export function getTerrainHeight(x: number, z: number): number {
  const coastX = getCoastlineX(z);

  // Eastern marina barrier islands + extended Southern Tropical Keys archipelago!
  const islandMask = (() => {
    const distFromCenter = Math.abs(x - 178);
    const radialX = 1 - smoothstep(28, 70, distFromCenter);
    const northZ = (1 - smoothstep(-130, -100, z)) * smoothstep(-620, -480, z);
    const southZ = smoothstep(100, 130, z) * (1 - smoothstep(500, 620, z));

    // Three scenic tropical Keys islands marching south along the Keys Highway
    const key1 = (1 - smoothstep(42, 86, Math.hypot(x - 165, z - 670)));
    const key2 = (1 - smoothstep(48, 96, Math.hypot(x - 176, z - 890)));
    const key3 = (1 - smoothstep(56, 118, Math.hypot(x - 162, z - 1120)));

    return Math.max(northZ * radialX, southZ * radialX, key1, key2, key3);
  })();

  // Coastal slope down to turquoise ocean on the east
  const landFactor = 1 - smoothstep(coastX - 18, coastX + 28, x);
  const seabed = -6.8 + fbm2D(x * 0.013, z * 0.013, 2) * 1.5;

  // Base city plateau gently at 1.85m above sea level
  let h = 1.85;

  // Dramatic western Highland Ridge (clear of airport & wetlands)
  const airportClear = isInsideAirport(x, z, 65) ? 0 : 1;
  const ridgeZone = smoothstep(-225, -420, x) * (1 - smoothstep(280, 420, Math.abs(z + 180)));
  if (ridgeZone > 0.001 && airportClear > 0) {
    const macroHills = fbm2D(x * 0.0038 + 12.3, z * 0.0038 - 7.1, 4);
    const detailHills = fbm2D(x * 0.015, z * 0.015, 2) * 0.2;
    const ridgeHeight = (macroHills * 0.5 + 0.58 + detailHills) * 74 + 8;
    h += ridgeZone * ridgeHeight;
  }

  // Far outer hills north & west framing the horizon naturally
  const farNorthHills = smoothstep(-600, -1050, z) * smoothstep(-100, -320, x);
  if (farNorthHills > 0.001) {
    h += farNorthHills * (fbm2D(x * 0.004, z * 0.004, 3) * 32 + 14);
  }

  // Western/Southern Wetlands / Glades: low marshland islands + shallow turquoise channels
  if (isInWetlands(x, z)) {
    const wetBlend = smoothstep(-250, -360, x);
    const marshNoise = fbm2D(x * 0.0085 + 4.1, z * 0.0085 - 2.3, 3);
    const marshHeight = marshNoise > -0.08 ? 0.55 + marshNoise * 2.4 : -1.1 + marshNoise * 1.1;
    h = lerp(h, marshHeight, wetBlend * 0.92);
  }

  // Blend mainland to ocean seabed
  let finalH = lerp(seabed, h, landFactor);

  // Raise eastern marina islands & Southern Keys archipelago
  if (islandMask > 0.001) {
    finalH = Math.max(finalH, lerp(seabed, 2.05, islandMask));
  }

  // Harbor breakwater pier platform for the Lighthouse GLB at (112, -150)
  const dLighthouse = Math.hypot(x - 112, z + 150);
  if (dLighthouse < 26) {
    const pierMask = 1 - smoothstep(10, 25, dLighthouse);
    finalH = Math.max(finalH, lerp(seabed, 2.2, pierMask));
  }

  // Flatten terrain smoothly along curved roads, plaza, airport, and Keys causeway
  const roadFlat = getRoadFlatteningFactor(x, z);
  if (roadFlat > 0 && (x < coastX + 20 || isInsideAirport(x, z, 36))) {
    finalH = lerp(finalH, 1.85, roadFlat);
  }
  // Keep Keys Highway causeway flat above ocean level all the way to z = 1180
  if (Math.abs(z) > 120 && z < WORLD_CONFIG.keysEndZ + 20 && z > -580 && Math.abs(x - WORLD_CONFIG.bridgeCenterX) < 18) {
    const causewayMask = 1 - smoothstep(9, 18, Math.abs(x - WORLD_CONFIG.bridgeCenterX));
    finalH = Math.max(finalH, lerp(seabed, 1.85, causewayMask));
    finalH = lerp(finalH, 1.85, causewayMask);
  }

  return finalH;
}

/** Surface height including all elevated bridges and banked curved boulevard */
export function getDriveSurfaceHeight(x: number, z: number): { height: number; isBridge: boolean } {
  const bridgeHit = queryBridgeAt(x, z, 0.8);
  const terrainH = getTerrainHeight(x, z);

  const dBoulevard = Math.abs(getBoulevardLateralOffset(x, z));
  const roadSurfaceH = dBoulevard <= WORLD_CONFIG.roadWidthMain * 0.5
    ? getBoulevardSurfaceY(x, z)
    : terrainH;

  if (bridgeHit && bridgeHit.height >= roadSurfaceH - 0.3) {
    return { height: Math.max(1.85, bridgeHit.height), isBridge: true };
  }
  return { height: roadSurfaceH, isBridge: false };
}

/** Estimate terrain surface normal using central finite differences */
export function getTerrainNormal(x: number, z: number): [number, number, number] {
  const eps = 1.0;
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
  if (isOnBridgeDeck(x, z)) return 'bridge';
  if (Math.hypot(x - 34, z + 40) < 34) return 'plaza';
  if (isInsideAirport(x, z, 12)) return 'airport';
  if (z > WORLD_CONFIG.keysStartZ && Math.abs(x - 170) < 115) return 'keys';
  const coastX = getCoastlineX(z);
  const h = getTerrainHeight(x, z);
  if (h < WORLD_CONFIG.waterLevel + 0.15) return 'ocean';
  if (isInWetlands(x, z)) return 'wetlands';
  if (x > coastX - 38 && x <= coastX + 24) return 'coastal';
  if (x < -215 && Math.abs(z + 180) < 380) return 'hills';
  if (z > 240 && x > -190) return 'industrial';
  if (x < -95 && z <= 220) return 'residential';
  return 'commercial';
}

export function isOnRoad(x: number, z: number): boolean {
  const dBoulevard = Math.abs(getBoulevardLateralOffset(x, z));
  if (dBoulevard <= WORLD_CONFIG.roadWidthMain * 0.5) return true;
  if (Math.abs(x + 120) <= WORLD_CONFIG.roadWidthSecondary * 0.5 && Math.abs(z) < 1150) return true;
  if (isOnBridgeDeck(x, z)) return true;
  if (isOnAirportRunway(x, z)) return true;
  if (Math.abs(z - WORLD_CONFIG.airport.centerZ) <= 10 && x >= -310 && x <= -110) return true;
  if (Math.abs(x - WORLD_CONFIG.bridgeCenterX) <= WORLD_CONFIG.roadWidthSecondary * 0.5 && z >= -520 && z <= WORLD_CONFIG.keysEndZ) {
    return true;
  }
  const modZ = Math.abs((((z + 80) % 160) + 160) % 160 - 80);
  if (modZ <= WORLD_CONFIG.roadWidthSecondary * 0.5 && x > -220 && x < Math.max(getCoastlineX(z) + 12, getBoulevardCenterX(z) + 20)) return true;
  return false;
}

/** Determine terrain biome vertex color (RGB in 0..1) */
export function getBiomeColor(x: number, z: number, h: number, ny: number): [number, number, number] {
  const coastX = getCoastlineX(z);
  // Airport manicured airfield apron turf
  if (isInsideAirport(x, z, 18)) return [0.36, 0.44, 0.30];
  // Underwater seabed sand
  if (h < -0.5) return [0.34, 0.44, 0.47];
  // Wet shoreline sand
  if (h < 0.75) return [0.76, 0.69, 0.52];
  // Southern Keys bright tropical sand
  if (z > WORLD_CONFIG.keysStartZ && x > 95 && h < 4.2) return [0.91, 0.83, 0.66];
  // Dry golden beach sand
  if (x > coastX - 28 && h < 4.5) return [0.89, 0.80, 0.62];
  // Steep rocky slopes / highland cliffs
  if (ny < 0.83 || h > 30) return [0.46, 0.45, 0.41];
  // Lush olive/emerald coastal wetlands / glades
  if (isInWetlands(x, z)) {
    const shade = clamp(0.84 + fbm2D(x * 0.035, z * 0.035, 2) * 0.25, 0.68, 1.08);
    return [0.24 * shade, 0.37 * shade, 0.20 * shade];
  }
  // Coastal hillside green grass
  if (x < -195 || h > 4.5) {
    const shade = clamp(0.85 + fbm2D(x * 0.04, z * 0.04, 2) * 0.25, 0.72, 1.08);
    return [0.27 * shade, 0.42 * shade, 0.22 * shade];
  }
  // Urban ground / manicured coastal park turf & concrete undertone
  const dRoad = getRoadFlatteningFactor(x, z);
  if (dRoad > 0.3) return [0.58, 0.59, 0.57];
  return [0.32, 0.46, 0.27];
}
