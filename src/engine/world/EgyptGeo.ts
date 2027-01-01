/**
 * Pure TypeScript geographic projection & coastline/Nile math for Egypt at 1:50 scale.
 * Zero Three.js, Rapier, or DOM dependencies — runs identically on:
 * - Main thread (WorldMath, RoadNetwork, Landmarks, WorldMap, Traffic, AI Race)
 * - Terrain Web Worker (terrainWorker.ts)
 * - Node.js verification scripts (scripts/verify-road-network.ts)
 */

export const REF_LON = 31.2357; // Cairo origin X = 0
export const REF_LAT = 30.0444; // Cairo origin Z = 0
export const MAP_SCALE = 50; // 1:50 world scale

export const METERS_PER_DEG_LAT = 111320;
export const METERS_PER_DEG_LON = 111320 * Math.cos((REF_LAT * Math.PI) / 180);

export const EGYPT_WORLD_HALF_EXTENT = 18500;

/** Equirectangular bounds calibrated to /public/assets/aistudio/egypt_roads_map_b4d03ff3.png */
export const MAP_MIN_LON = 24.28;
export const MAP_MAX_LON = 37.30;
export const MAP_MIN_LAT = 21.62;
export const MAP_MAX_LAT = 32.52;

export type EgyptCityPhase = 1 | 2;

export interface EgyptCity {
  id: string;
  nameAr: string;
  nameEn: string;
  lon: number;
  lat: number;
  x: number;
  z: number;
  phase: EgyptCityPhase;
  color: string;
  kind: 'capital' | 'port' | 'delta' | 'oasis' | 'upper' | 'redsea' | 'sinai' | 'desert_stop' | 'landmark';
}

/** Convert WGS84 [lon, lat] to local world meters (East = +X, North = -Z) at 1:50 scale */
export function lonLatToWorld(lon: number, lat: number): [number, number] {
  const x = ((lon - REF_LON) * METERS_PER_DEG_LON) / MAP_SCALE;
  const z = (-(lat - REF_LAT) * METERS_PER_DEG_LAT) / MAP_SCALE;
  return [x, z];
}

/** Convert world meters back to WGS84 [lon, lat] */
export function worldToLonLat(x: number, z: number): [number, number] {
  const lon = (x * MAP_SCALE) / METERS_PER_DEG_LON + REF_LON;
  const lat = -(z * MAP_SCALE) / METERS_PER_DEG_LAT + REF_LAT;
  return [lon, lat];
}

/** Project world (x, z) onto [0..1, 0..1] UV coordinates matching egypt_roads_map_b4d03ff3.png */
export function worldToMapUV(x: number, z: number): [number, number] {
  const [lon, lat] = worldToLonLat(x, z);
  const u = (lon - MAP_MIN_LON) / (MAP_MAX_LON - MAP_MIN_LON);
  const v = (MAP_MAX_LAT - lat) / (MAP_MAX_LAT - MAP_MIN_LAT);
  return [u, v];
}

function makeCity(
  id: string,
  nameAr: string,
  nameEn: string,
  lon: number,
  lat: number,
  phase: EgyptCityPhase,
  color: string,
  kind: EgyptCity['kind'],
): EgyptCity {
  const [x, z] = lonLatToWorld(lon, lat);
  return { id, nameAr, nameEn, lon, lat, x, z, phase, color, kind };
}

/** All cities shown on egypt_roads_map_b4d03ff3.png (Phase 1 active hubs + future expansion pins) */
export const EGYPT_CITIES: EgyptCity[] = [
  // Phase 1 Active Cities & Stops
  makeCity('cairo', 'القاهرة', 'Cairo', 31.2357, 30.0444, 1, '#f59e0b', 'capital'),
  makeCity('giza_pyramids', 'أهرامات الجيزة', 'Giza Pyramids', 31.1342, 29.9792, 1, '#fbbf24', 'landmark'),
  makeCity('cairo_tower', 'برج القاهرة', 'Cairo Tower', 31.2243, 30.0459, 1, '#38bdf8', 'landmark'),
  makeCity('benha', 'بنها', 'Benha', 31.1840, 30.4650, 1, '#4ade80', 'delta'),
  makeCity('tanta', 'طنطا', 'Tanta', 31.0004, 30.7865, 1, '#22c55e', 'delta'),
  makeCity('kafr_el_zayat', 'كفر الزيات', 'Kafr El-Zayat', 30.8160, 30.8240, 1, '#4ade80', 'delta'),
  makeCity('damanhur', 'دمنهور', 'Damanhur', 30.4694, 31.0364, 1, '#22c55e', 'delta'),
  makeCity('kafr_el_dawar', 'كفر الدوار', 'Kafr El-Dawar', 30.1286, 31.1339, 1, '#4ade80', 'delta'),
  makeCity('wadi_natrun', 'وادي النطرون', 'Wadi El Natrun', 30.3550, 30.4050, 1, '#fb923c', 'desert_stop'),
  makeCity('amreya', 'العامرية', 'Amreya Gate', 29.8830, 31.0090, 1, '#f97316', 'desert_stop'),
  makeCity('alexandria', 'الإسكندرية', 'Alexandria', 29.9187, 31.2001, 1, '#06b6d4', 'port'),
  makeCity('qaitbay', 'قلعة قايتباي', 'Qaitbay Citadel', 29.8856, 31.2140, 1, '#2dd4bf', 'landmark'),

  // Full Egypt Map Pins (Phase 2+)
  makeCity('alamein', 'العلمين', 'El Alamein', 28.9550, 30.8300, 2, '#94a3b8', 'port'),
  makeCity('matrouh', 'مرسى مطروح', 'Marsa Matrouh', 27.2373, 31.3543, 2, '#94a3b8', 'port'),
  makeCity('sallum', 'السلوم', 'Sallum', 25.1580, 31.5520, 2, '#94a3b8', 'port'),
  makeCity('siwa', 'سيوة', 'Siwa', 25.5195, 29.2032, 2, '#94a3b8', 'oasis'),
  makeCity('damietta', 'دمياط', 'Damietta', 31.8144, 31.4175, 2, '#94a3b8', 'port'),
  makeCity('portsaid', 'بورسعيد', 'Port Said', 32.3019, 31.2653, 2, '#94a3b8', 'port'),
  makeCity('ismailia', 'الإسماعيلية', 'Ismailia', 32.2723, 30.5965, 2, '#94a3b8', 'delta'),
  makeCity('suez', 'السويس', 'Suez', 32.5498, 29.9668, 2, '#94a3b8', 'port'),
  makeCity('sokhna', 'العين السخنة', 'Ain Sokhna', 32.3400, 29.6000, 2, '#94a3b8', 'redsea'),
  makeCity('fayoum', 'الفيوم', 'Fayoum', 30.8428, 29.3084, 2, '#94a3b8', 'oasis'),
  makeCity('beni_suef', 'بني سويف', 'Beni Suef', 31.0994, 29.0661, 2, '#94a3b8', 'upper'),
  makeCity('minya', 'المنيا', 'Minya', 30.7618, 28.1099, 2, '#94a3b8', 'upper'),
  makeCity('assiut', 'أسيوط', 'Assiut', 31.1837, 27.1809, 2, '#94a3b8', 'upper'),
  makeCity('sohag', 'سوهاج', 'Sohag', 31.6948, 26.5570, 2, '#94a3b8', 'upper'),
  makeCity('qena', 'قنا', 'Qena', 32.7160, 26.1551, 2, '#94a3b8', 'upper'),
  makeCity('luxor', 'الأقصر', 'Luxor', 32.6396, 25.6872, 2, '#94a3b8', 'upper'),
  makeCity('aswan', 'أسوان', 'Aswan', 32.8998, 24.0889, 2, '#94a3b8', 'upper'),
  makeCity('abu_simbel', 'أبو سمبل', 'Abu Simbel', 31.6258, 22.3372, 2, '#94a3b8', 'landmark'),
  makeCity('bahariya', 'الواحات البحرية', 'Bahariya', 28.8620, 28.3530, 2, '#94a3b8', 'oasis'),
  makeCity('farafra', 'الفرافرة', 'Farafra', 27.9700, 27.0570, 2, '#94a3b8', 'oasis'),
  makeCity('dakhla', 'الداخلة', 'Dakhla', 29.0000, 25.4900, 2, '#94a3b8', 'oasis'),
  makeCity('kharga', 'الخارجة', 'Kharga', 30.5460, 25.4400, 2, '#94a3b8', 'oasis'),
  makeCity('hurghada', 'الغردقة', 'Hurghada', 33.8116, 27.2579, 2, '#94a3b8', 'redsea'),
  makeCity('safaga', 'سفاجا', 'Safaga', 33.9389, 26.7333, 2, '#94a3b8', 'redsea'),
  makeCity('quseir', 'القصير', 'El Quseir', 34.2775, 26.1045, 2, '#94a3b8', 'redsea'),
  makeCity('marsa_alam', 'مرسى علم', 'Marsa Alam', 34.8950, 25.0676, 2, '#94a3b8', 'redsea'),
  makeCity('shalateen', 'شلاتين', 'Shalateen', 35.5819, 23.1280, 2, '#94a3b8', 'redsea'),
  makeCity('el_tor', 'الطور', 'El Tor', 33.6176, 28.2417, 2, '#94a3b8', 'sinai'),
  makeCity('sharm', 'شرم الشيخ', 'Sharm El Sheikh', 34.3300, 27.9158, 2, '#94a3b8', 'sinai'),
  makeCity('dahab', 'دهب', 'Dahab', 34.5136, 28.5091, 2, '#94a3b8', 'sinai'),
  makeCity('nuweiba', 'نويبع', 'Nuweiba', 34.6634, 29.0468, 2, '#94a3b8', 'sinai'),
  makeCity('taba', 'طابا', 'Taba', 34.8950, 29.4925, 2, '#94a3b8', 'sinai'),
  makeCity('nakhl', 'نخل', 'Nakhl', 33.7450, 29.9080, 2, '#94a3b8', 'sinai'),
  makeCity('arish', 'العريش', 'El Arish', 33.7995, 31.1321, 2, '#94a3b8', 'sinai'),
  makeCity('rafah', 'رفح', 'Rafah', 34.2416, 31.2925, 2, '#94a3b8', 'sinai'),
];

export const EGYPT_CITY_MAP: Record<string, EgyptCity> = Object.fromEntries(
  EGYPT_CITIES.map((c) => [c.id, c]),
);

// =============================================================================
// Coastline, Nile River, Rosetta/Damietta Branches & Delta Helpers (in world m)
// =============================================================================

function toWorldPoly(coords: [number, number][]): [number, number][] {
  return coords.map(([lon, lat]) => lonLatToWorld(lon, lat));
}

/** Mediterranean coast polyline [lon, lat] from Sallum to Rafah */
export const MED_COAST_WORLD: [number, number][] = toWorldPoly([
  [24.50, 31.70],
  [25.16, 31.56],
  [26.20, 31.48],
  [27.24, 31.37],
  [28.15, 31.15],
  [28.96, 30.86],
  [29.60, 31.04],
  [29.88, 31.216], // Qaitbay tip
  [29.96, 31.225],
  [30.08, 31.31],
  [30.36, 31.46], // Rosetta mouth
  [30.95, 31.58],
  [31.82, 31.52], // Damietta mouth
  [32.30, 31.29], // Port Said
  [33.10, 31.08],
  [33.80, 31.15], // El Arish
  [34.24, 31.31], // Rafah
  [34.80, 31.40],
]);

/** Red Sea western shore (mainland) [lon, lat] */
export const RED_SEA_WEST_WORLD: [number, number][] = toWorldPoly([
  [32.55, 29.97], // Suez
  [32.42, 29.62], // Ain Sokhna
  [32.68, 29.02],
  [33.12, 28.45],
  [33.55, 27.80],
  [33.83, 27.26], // Hurghada
  [33.96, 26.73], // Safaga
  [34.29, 26.10], // Quseir
  [34.91, 25.07], // Marsa Alam
  [35.59, 23.13], // Shalateen
  [36.30, 22.00],
]);

/** Main Nile River trunk [lon, lat] from Lake Nasser / Aswan north to Delta split (Qanater) */
export const NILE_MAIN_WORLD: [number, number][] = toWorldPoly([
  [31.63, 22.25], // Abu Simbel / Lake Nasser
  [32.25, 22.90],
  [32.78, 23.60],
  [32.89, 24.09], // Aswan
  [32.92, 24.85],
  [32.63, 25.69], // Luxor
  [32.73, 26.15], // Qena
  [31.70, 26.56], // Sohag
  [31.19, 27.18], // Assiut
  [30.77, 28.11], // Minya
  [31.12, 29.07], // Beni Suef
  [31.26, 29.75],
  [31.23, 29.96], // Maadi
  [31.230, 30.045], // Central Cairo (just east of Cairo Tower island Gezira!)
  [31.21, 30.18], // Delta apex (El-Qanater)
]);

/** Rosetta (western) Nile branch from Delta apex to Mediterranean */
export const NILE_ROSETTA_WORLD: [number, number][] = toWorldPoly([
  [31.21, 30.18],
  [31.02, 30.36],
  [30.82, 30.58],
  [30.79, 30.82], // Kafr El-Zayat crossing (just east of town!)
  [30.72, 31.02],
  [30.56, 31.24],
  [30.38, 31.46],
]);

/** Damietta (eastern) Nile branch from Delta apex to Mediterranean */
export const NILE_DAMIETTA_WORLD: [number, number][] = toWorldPoly([
  [31.21, 30.18],
  [31.19, 30.46], // Benha
  [31.25, 30.73],
  [31.38, 31.05], // Mansoura
  [31.65, 31.25],
  [31.82, 31.52],
]);

/** Shortest distance from (x, z) to a polyline */
export function distanceToPolyline(x: number, z: number, poly: [number, number][]): number {
  let bestSq = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const ax = poly[i][0];
    const az = poly[i][1];
    const bx = poly[i + 1][0];
    const bz = poly[i + 1][1];
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / lenSq));
    const px = ax + abx * t;
    const pz = az + abz * t;
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

/** Linearly interpolate Z of a polyline sorted by X (used for Mediterranean coast) */
export function getMedCoastZAtX(x: number): number {
  if (x <= MED_COAST_WORLD[0][0]) return MED_COAST_WORLD[0][1];
  for (let i = 0; i < MED_COAST_WORLD.length - 1; i++) {
    const a = MED_COAST_WORLD[i];
    const b = MED_COAST_WORLD[i + 1];
    if (x >= a[0] && x <= b[0]) {
      const t = (x - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return MED_COAST_WORLD[MED_COAST_WORLD.length - 1][1];
}

/** Linearly interpolate X of a polyline sorted descending by Z (south to north Red Sea shore) */
export function getRedSeaWestXAtZ(z: number): number {
  // RED_SEA_WEST_WORLD goes north (small Z) to south (large Z)
  const first = RED_SEA_WEST_WORLD[0];
  const last = RED_SEA_WEST_WORLD[RED_SEA_WEST_WORLD.length - 1];
  if (z <= first[1]) return 1e9; // North of Suez: not Red Sea
  if (z >= last[1]) return last[0];
  for (let i = 0; i < RED_SEA_WEST_WORLD.length - 1; i++) {
    const a = RED_SEA_WEST_WORLD[i];
    const b = RED_SEA_WEST_WORLD[i + 1];
    if (z >= a[1] && z <= b[1]) {
      const t = (z - a[1]) / Math.max(1e-6, b[1] - a[1]);
      return a[0] + (b[0] - a[0]) * t;
    }
  }
  return 1e9;
}

/** Returns true if point (x, z) is north of the Mediterranean coastline (in the sea) */
export function isInMediterranean(x: number, z: number): boolean {
  return z < getMedCoastZAtX(x);
}

/** Signed distance into the Mediterranean (negative = land, positive = sea) */
export function getMediterraneanDepthFactor(x: number, z: number): number {
  return getMedCoastZAtX(x) - z;
}

/** Returns true if point (x, z) is east of the mainland Red Sea shore (rough check) */
export function isInRedSea(x: number, z: number): boolean {
  return x > getRedSeaWestXAtZ(z);
}

/** Distance from any active Nile river trunk or Delta branch */
export function getNileDistance(x: number, z: number): number {
  const dMain = distanceToPolyline(x, z, NILE_MAIN_WORLD);
  const dRosetta = distanceToPolyline(x, z, NILE_ROSETTA_WORLD);
  const dDamietta = distanceToPolyline(x, z, NILE_DAMIETTA_WORLD);
  return Math.min(dMain, dRosetta, dDamietta);
}

/** Returns [0..1] Nile Delta emerald farmland mask (triangle between Cairo, Rosetta/Alex, Damietta) */
export function getDeltaFarmlandFactor(x: number, z: number): number {
  // Outside north-south bounds of Delta?
  if (z > 40 || z < getMedCoastZAtX(x) - 10) return 0;
  // Triangle width widens as we travel north from Cairo (z=0) to sea (z≈-2600)
  const northT = Math.max(0, Math.min(1, -z / 2600));
  const centerX = -260 + northT * 40;
  const halfW = 340 + northT * 1720;
  // Softly pull in around Alexandria Desert Rd west edge
  const dx = Math.abs(x - centerX);
  if (dx > halfW + 240) return 0;
  const edge = 1 - Math.max(0, Math.min(1, (dx - halfW + 180) / 420));
  const southFade = Math.max(0, Math.min(1, (40 - z) / 260));
  // Agricultural corridor around Tanta–Damanhur–Kafr El-Dawar stays lush green
  const agriWest = -120 - northT * 2120;
  const agriEast = 120 + northT * 1450;
  const inTriangle = x >= agriWest && x <= agriEast ? 1 : 0;
  return Math.max(edge * southFade * 0.92, inTriangle * southFade * 0.72);
}

/** True when (x, z) is near the Nile Valley south of Cairo */
export function getNileValleyGreenFactor(x: number, z: number): number {
  if (z < -40) return 0;
  const d = distanceToPolyline(x, z, NILE_MAIN_WORLD);
  if (d > 480) return 0;
  return 1 - Math.max(0, Math.min(1, (d - 160) / 320));
}

/** True if point sits inside the fertile Delta / agricultural zone (used for morning fog & villages) */
export function isInAgriculturalZone(x: number, z: number): boolean {
  return getDeltaFarmlandFactor(x, z) > 0.35;
}

/** True if point is in Western Desert Great Sand Sea or western dunes region */
export function isInWesternDesert(x: number, z: number): boolean {
  return x < -950 && !isInMediterranean(x, z) && !isInAgriculturalZone(x, z);
}

/** True if point is in the far Eastern Desert / Sinai mountains */
export function isInEasternMountains(x: number, z: number): boolean {
  return x > 1400 || (x > 950 && z > 200);
}
