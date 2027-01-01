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
 * PhysicsWorld, and Web Worker across the full GTA 6 / Leonida-scale
 * 12km x 12km (144 km²) coastal state.
 * Guarantees ZERO cracks or seams between adjacent chunks.
 */

export function getCoastlineX(z: number): number {
  const wave = Math.sin(z * 0.0042) * 24 + Math.cos(z * 0.011) * 9 + Math.sin(z * 0.0014) * 34;
  // Slight peninsula curve tapering gently toward the far southern port & keys
  const southTaper = smoothstep(520, 2600, z) * -38;
  // Slight coastal bulge framing North Satellite City (Port Gellhorn)
  const northBulge = (1 - smoothstep(0, 620, Math.abs(z + 2250))) * 22;
  return WORLD_CONFIG.beachCoastX + wave + southTaper + northBulge;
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

/** Check whether (x, z) lies inside the sprawling western/southern wetlands / glades region */
export function isInWetlands(x: number, z: number): boolean {
  if (x > -270) return false;
  if (isInsideAirport(x, z, 35)) return false;
  return z > 580 || (z < -420 && x < -1150 && z > -1350) || x < -3200;
}

/** Check whether (x, z) lies in the scenic northern highland lake basin */
export function isInHighlandsLake(x: number, z: number): boolean {
  const d = Math.hypot((x + 1280) * 0.85, (z + 2150) * 1.15);
  return d < 460;
}

/** Check whether (x, z) lies in the North Satellite City (Port Gellhorn) */
export function isInNorthTown(x: number, z: number): boolean {
  return z >= WORLD_CONFIG.northTownMinZ && z <= WORLD_CONFIG.northTownMaxZ && x >= -240 && x <= getCoastlineX(z) - 18;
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
  const arch = smoothstep(0, 0.55, t);
  return WORLD_CONFIG.bridgeDeckHeight * arch;
}

/** Cross-state highway, curved boulevard, inland avenue, airport & Keys flattening */
export function getRoadFlatteningFactor(x: number, z: number): number {
  const dBoulevard = Math.abs(getBoulevardLateralOffset(x, z));
  const dInland = Math.abs(x + 120);
  const dCauseway = Math.abs(x - WORLD_CONFIG.bridgeCenterX);
  const modZ = Math.abs((((z + 80) % 160) + 160) % 160 - 80);
  const allowCross = x > -230 && x < getCoastlineX(z) + 12 && Math.abs(z) < 4800 ? 1 : 0;

  let factor = 0;
  if (Math.abs(z) < 5400) {
    factor = Math.max(factor, 1 - smoothstep(22, 38, dBoulevard));
  }
  if (Math.abs(z) < 4900) {
    factor = Math.max(factor, 1 - smoothstep(13, 25, dInland));
  }
  if (z < -110 || z > 110) {
    if (z >= WORLD_CONFIG.northCausewayEndZ - 60 && z <= WORLD_CONFIG.keysEndZ + 60) {
      factor = Math.max(factor, 1 - smoothstep(15, 30, dCauseway));
    }
  }
  if (allowCross > 0) {
    const denseMetro = Math.abs(z) < 880 || (z >= WORLD_CONFIG.northTownMinZ - 80 && z <= WORLD_CONFIG.northTownMaxZ + 80);
    if (denseMetro || Math.abs((((z + 160) % 320) + 320) % 320 - 160) < 30) {
      factor = Math.max(factor, 1 - smoothstep(13, 26, modZ));
    }
  }

  // Grand West Highlands Highway (z = -1600, x = -2400..160)
  if (x >= WORLD_CONFIG.westHighwayEndX - 40 && x <= WORLD_CONFIG.bridgeCenterX + 24) {
    factor = Math.max(factor, 1 - smoothstep(14, 28, Math.abs(z - WORLD_CONFIG.northHighwayZ)));
    // Grand South Wetlands Parkway (z = 1600, x = -2400..160)
    factor = Math.max(factor, 1 - smoothstep(14, 28, Math.abs(z - WORLD_CONFIG.southHighwayZ)));
  }

  // Flatten central plaza around the real GLB Coastal Pavilion (x=34, z=-40)
  const dPavilion = Math.hypot(x - 34, z + 40);
  factor = Math.max(factor, 1 - smoothstep(15, 26, dPavilion));

  // Airport access connector road at z = 420 connecting inland avenue (-120) to airport (-220)
  if (Math.abs(z - WORLD_CONFIG.airport.centerZ) < 28 && x > -340 && x < -100) {
    factor = Math.max(factor, 1 - smoothstep(13, 26, Math.abs(z - WORLD_CONFIG.airport.centerZ)));
  }

  // Entire International Airport plateau flat below apron & runway
  if (isInsideAirport(x, z, 40)) {
    const ap = WORLD_CONFIG.airport;
    const dx = Math.max(0, ap.apronMinX - x, x - ap.apronMaxX);
    const dz = Math.max(0, ap.apronMinZ - z, z - ap.apronMaxZ);
    const dist = Math.hypot(dx, dz);
    factor = Math.max(factor, 1 - smoothstep(0, 40, dist));
  }

  return factor;
}

/** Smooth organic elevation in meters (Y-up) across the 12km x 12km (144 km²) Leonida-scale state */
export function getTerrainHeight(x: number, z: number): number {
  const coastX = getCoastlineX(z);

  // Eastern marina barrier islands + 7-island tropical Keys archipelago + northern bay islands
  const islandMask = (() => {
    const distFromCenter = Math.abs(x - 178);
    const radialX = 1 - smoothstep(28, 72, distFromCenter);
    const northZ = (1 - smoothstep(-130, -100, z)) * smoothstep(-620, -480, z);
    const southZ = smoothstep(100, 130, z) * (1 - smoothstep(500, 620, z));

    // Northern Barrier Bay Islands flanking the extended north causeway
    const nKey1 = 1 - smoothstep(48, 108, Math.hypot(x - 168, z + 920));
    const nKey2 = 1 - smoothstep(58, 128, Math.hypot(x - 158, z + 1480));
    const nKey3 = 1 - smoothstep(64, 138, Math.hypot(x - 170, z + 2100));

    // 7 Scenic Tropical Southern Keys islands marching south across 4.8 km of turquoise reef!
    const key1 = 1 - smoothstep(48, 102, Math.hypot(x - 165, z - 670));
    const key2 = 1 - smoothstep(56, 118, Math.hypot(x - 176, z - 980));
    const key3 = 1 - smoothstep(68, 145, Math.hypot(x - 162, z - 1480));
    const key4 = 1 - smoothstep(78, 165, Math.hypot(x - 174, z - 2150));
    const key5 = 1 - smoothstep(72, 158, Math.hypot(x - 158, z - 2850));
    const key6 = 1 - smoothstep(82, 175, Math.hypot(x - 172, z - 3620));
    const key7 = 1 - smoothstep(95, 195, Math.hypot(x - 160, z - 4420));

    return Math.max(northZ * radialX, southZ * radialX, nKey1, nKey2, nKey3, key1, key2, key3, key4, key5, key6, key7);
  })();

  // Coastal slope down to turquoise ocean on the east
  const landFactor = 1 - smoothstep(coastX - 18, coastX + 28, x);
  const seabed = -6.8 + fbm2D(x * 0.0085, z * 0.0085, 2) * 1.6;

  // Base city & peninsula plateau gently at 1.85m above sea level
  let h = 1.85;

  // Soaring Western Highland Ridge & Mount Kalaga Peaks (up to ~132m elevation!)
  const airportClear = isInsideAirport(x, z, 65) ? 0 : 1;
  const ridgeZone = smoothstep(-225, -520, x) * (1 - smoothstep(380, 920, z));
  if (ridgeZone > 0.001 && airportClear > 0) {
    const macroHills = fbm2D(x * 0.0018 + 12.3, z * 0.0018 - 7.1, 4);
    const detailHills = fbm2D(x * 0.0085, z * 0.0085, 2) * 0.22;
    const peakBoost = smoothstep(-1050, -2400, x) * smoothstep(-300, -2200, z) * 48;
    const ridgeHeight = (macroHills * 0.5 + 0.58 + detailHills) * 82 + 8 + peakBoost;
    h += ridgeZone * ridgeHeight;
  }

  // Far outer hills north & west framing the 12km horizon naturally
  const farNorthHills = smoothstep(-1800, -3400, z) * smoothstep(-140, -680, x);
  if (farNorthHills > 0.001) {
    h += farNorthHills * (fbm2D(x * 0.0024, z * 0.0024, 3) * 46 + 18);
  }

  // Carve the scenic Highland Lake basin north of the West Highlands Highway
  const lakeDist = Math.hypot((x + 1280) * 0.85, (z + 2150) * 1.15);
  if (lakeDist < 680) {
    const lakeMask = 1 - smoothstep(300, 680, lakeDist);
    h = lerp(h, -3.2, lakeMask);
  }

  // Expansive Western/Southern Grassrivers Wetlands: marshland hammock islands + shallow turquoise bayous
  if (isInWetlands(x, z)) {
    const wetBlend = smoothstep(-250, -400, x);
    const marshNoise = fbm2D(x * 0.0048 + 4.1, z * 0.0048 - 2.3, 3);
    const marshHeight = marshNoise > -0.10 ? 0.65 + marshNoise * 2.5 : -1.25 + marshNoise * 1.15;
    h = lerp(h, marshHeight, wetBlend * 0.92);
  }

  // Gentle fade-out outer deep ocean beyond the far southern/northern/eastern borders
  const outerRim = Math.max(smoothstep(4950, 5600, Math.abs(z)), smoothstep(4600, 5400, -x));
  let finalH = lerp(seabed, h, landFactor * (1 - outerRim));

  // Raise eastern marina islands, northern bay islands & 7-island Keys archipelago
  if (islandMask > 0.001) {
    finalH = Math.max(finalH, lerp(seabed, 2.05, islandMask));
  }

  // Harbor breakwater pier platform for the Lighthouse GLB at (112, -150)
  const dLighthouse = Math.hypot(x - 112, z + 150);
  if (dLighthouse < 26) {
    const pierMask = 1 - smoothstep(10, 25, dLighthouse);
    finalH = Math.max(finalH, lerp(seabed, 2.2, pierMask));
  }

  // Depress terrain cleanly BELOW every road bed so ZERO sand/grass ever pokes through asphalt!
  const roadFlat = getRoadFlatteningFactor(x, z);
  const dBoulevard = Math.abs(getBoulevardLateralOffset(x, z));
  if (roadFlat > 0 && (x < coastX + 20 || isInsideAirport(x, z, 40) || Math.abs(z - WORLD_CONFIG.northHighwayZ) < 32 || Math.abs(z - WORLD_CONFIG.southHighwayZ) < 32)) {
    let targetRoadBed = 1.66;
    if (dBoulevard <= WORLD_CONFIG.roadWidthMain * 0.5 + WORLD_CONFIG.sidewalkWidth + 8) {
      targetRoadBed = Math.min(1.66, getBoulevardSurfaceY(x, z) - 0.34);
    }
    finalH = lerp(finalH, targetRoadBed, roadFlat);
  }

  // Keep Keys & North Barrier Island causeway flat & cleanly below asphalt all the way to z = -2400..4800
  if ((z < -115 || z > 115) && z >= WORLD_CONFIG.northCausewayEndZ - 35 && z <= WORLD_CONFIG.keysEndZ + 35 && Math.abs(x - WORLD_CONFIG.bridgeCenterX) < 32) {
    const causewayMask = 1 - smoothstep(14, 28, Math.abs(x - WORLD_CONFIG.bridgeCenterX));
    finalH = lerp(finalH, 1.64, causewayMask);
  }

  return finalH;
}

/** Surface height including all elevated bridges, banked curved boulevard, cross-state highways & flat roads */
export function getDriveSurfaceHeight(x: number, z: number): { height: number; isBridge: boolean } {
  const bridgeHit = queryBridgeAt(x, z, 0.8);
  const roadBaseY = 1.85 + WORLD_CONFIG.roadHeightOffset;
  const dBoulevard = Math.abs(getBoulevardLateralOffset(x, z));

  const onBoulevard = dBoulevard <= WORLD_CONFIG.roadWidthMain * 0.5 + WORLD_CONFIG.sidewalkWidth && Math.abs(z) < 5400;
  const onInland = Math.abs(x + 120) <= WORLD_CONFIG.roadWidthSecondary * 0.5 + 0.5 && Math.abs(z) < 4800;
  const onCauseway =
    Math.abs(x - WORLD_CONFIG.bridgeCenterX) <= WORLD_CONFIG.roadWidthSecondary * 0.5 + 0.5 &&
    z >= WORLD_CONFIG.northCausewayEndZ &&
    z <= WORLD_CONFIG.keysEndZ;
  const modZ = Math.abs((((z + 80) % 160) + 160) % 160 - 80);
  const denseCross = Math.abs(z) < 880 || (z >= WORLD_CONFIG.northTownMinZ - 80 && z <= WORLD_CONFIG.northTownMaxZ + 80);
  const onCrossStreet =
    modZ <= WORLD_CONFIG.roadWidthSecondary * 0.5 + 0.5 &&
    (denseCross || Math.abs((((z + 160) % 320) + 320) % 320 - 160) <= 10) &&
    x >= -210 &&
    x <= Math.max(getCoastlineX(z) - 22, getBoulevardCenterX(z) + 18) &&
    Math.abs(z) < 4800;
  const onNorthHighlandHwy =
    Math.abs(z - WORLD_CONFIG.northHighwayZ) <= WORLD_CONFIG.roadWidthSecondary * 0.5 + 0.5 &&
    x >= WORLD_CONFIG.westHighwayEndX &&
    x <= WORLD_CONFIG.bridgeCenterX + 10;
  const onSouthWetlandHwy =
    Math.abs(z - WORLD_CONFIG.southHighwayZ) <= WORLD_CONFIG.roadWidthSecondary * 0.5 + 0.5 &&
    x >= WORLD_CONFIG.westHighwayEndX &&
    x <= WORLD_CONFIG.bridgeCenterX + 10;
  const onAirport = isInsideAirport(x, z, 0);
  const onAirportAccess =
    Math.abs(z - WORLD_CONFIG.airport.centerZ) <= 9.2 && x >= -240 && x <= -110;

  let roadSurfaceH: number;
  if (dBoulevard <= WORLD_CONFIG.roadWidthMain * 0.5 && Math.abs(z) < 5400) {
    roadSurfaceH = getBoulevardSurfaceY(x, z);
  } else if (
    onInland ||
    onCauseway ||
    onCrossStreet ||
    onNorthHighlandHwy ||
    onSouthWetlandHwy ||
    onAirport ||
    onAirportAccess
  ) {
    roadSurfaceH = roadBaseY;
  } else if (onBoulevard) {
    const inBridgeMouth = Math.abs(z + 200) < 24 || Math.abs(z - 270) < 24;
    if (inBridgeMouth) {
      roadSurfaceH = getBoulevardSurfaceY(x, z);
    } else {
      const curbRamp = smoothstep(
        WORLD_CONFIG.roadWidthMain * 0.5,
        WORLD_CONFIG.roadWidthMain * 0.5 + 0.7,
        dBoulevard,
      );
      roadSurfaceH = getBoulevardSurfaceY(x, z) + curbRamp * 0.06;
    }
  } else {
    roadSurfaceH = getTerrainHeight(x, z);
  }

  if (bridgeHit && bridgeHit.height >= roadSurfaceH - 0.25) {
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
  if (isInHighlandsLake(x, z)) return 'highlands_lake';
  if (isInNorthTown(x, z)) return 'north_town';
  if (z > WORLD_CONFIG.keysStartZ && Math.abs(x - 170) < 220) return 'keys';
  const coastX = getCoastlineX(z);
  const h = getTerrainHeight(x, z);
  if (h < WORLD_CONFIG.waterLevel + 0.15) return 'ocean';
  if (x < -215 && z < 400 && h > 10) return 'hills';
  if (isInWetlands(x, z)) return 'wetlands';
  if (x > coastX - 38 && x <= coastX + 24) return 'coastal';
  if (x < -215 && z < 400) return 'hills';
  if (z > 240 && x > -190) return 'industrial';
  if (x < -95 && z <= 220 && z > -1400) return 'residential';
  return 'commercial';
}

export function isOnRoad(x: number, z: number): boolean {
  const dBoulevard = Math.abs(getBoulevardLateralOffset(x, z));
  if (dBoulevard <= WORLD_CONFIG.roadWidthMain * 0.5 && Math.abs(z) < 5400) return true;
  if (Math.abs(x + 120) <= WORLD_CONFIG.roadWidthSecondary * 0.5 && Math.abs(z) < 4800) return true;
  if (isOnBridgeDeck(x, z)) return true;
  if (isOnAirportRunway(x, z)) return true;
  if (Math.abs(z - WORLD_CONFIG.airport.centerZ) <= 10 && x >= -310 && x <= -110) return true;
  if (
    Math.abs(x - WORLD_CONFIG.bridgeCenterX) <= WORLD_CONFIG.roadWidthSecondary * 0.5 &&
    z >= WORLD_CONFIG.northCausewayEndZ &&
    z <= WORLD_CONFIG.keysEndZ
  ) {
    return true;
  }
  if (
    (Math.abs(z - WORLD_CONFIG.northHighwayZ) <= WORLD_CONFIG.roadWidthSecondary * 0.5 ||
      Math.abs(z - WORLD_CONFIG.southHighwayZ) <= WORLD_CONFIG.roadWidthSecondary * 0.5) &&
    x >= WORLD_CONFIG.westHighwayEndX &&
    x <= WORLD_CONFIG.bridgeCenterX + 10
  ) {
    return true;
  }
  const modZ = Math.abs((((z + 80) % 160) + 160) % 160 - 80);
  const denseCross = Math.abs(z) < 880 || (z >= WORLD_CONFIG.northTownMinZ - 80 && z <= WORLD_CONFIG.northTownMaxZ + 80);
  if (
    modZ <= WORLD_CONFIG.roadWidthSecondary * 0.5 &&
    (denseCross || Math.abs((((z + 160) % 320) + 320) % 320 - 160) <= 10) &&
    x > -220 &&
    x < Math.max(getCoastlineX(z) + 12, getBoulevardCenterX(z) + 20) &&
    Math.abs(z) < 4800
  ) {
    return true;
  }
  return false;
}

/** Determine terrain biome vertex color (RGB in 0..1) */
export function getBiomeColor(x: number, z: number, h: number, ny: number): [number, number, number] {
  const coastX = getCoastlineX(z);
  const dRoad = getRoadFlatteningFactor(x, z);
  // Keep road sub-base & shoulders neutral asphalt/concrete gray — never paint golden sand under road beds
  if (dRoad > 0.25 && h > 0.35) return [0.50, 0.52, 0.51];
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
  // Steep rocky slopes / high Mount Kalaga peaks
  if (ny < 0.83 || h > 42) return [0.46, 0.45, 0.41];
  // Lush olive/emerald coastal wetlands / glades
  if (isInWetlands(x, z)) {
    const shade = clamp(0.84 + fbm2D(x * 0.025, z * 0.025, 2) * 0.25, 0.68, 1.08);
    return [0.24 * shade, 0.37 * shade, 0.20 * shade];
  }
  // Coastal hillside green grass
  if (x < -195 || h > 4.5) {
    const shade = clamp(0.85 + fbm2D(x * 0.03, z * 0.03, 2) * 0.25, 0.72, 1.08);
    return [0.27 * shade, 0.42 * shade, 0.22 * shade];
  }
  // Urban ground / manicured coastal park turf
  return [0.32, 0.46, 0.27];
}
