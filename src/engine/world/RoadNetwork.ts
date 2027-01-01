import { clamp, smoothstep } from '../../utils/MathUtils';
import { EGYPT_CITIES, EGYPT_WORLD_HALF_EXTENT, lonLatToWorld } from './EgyptGeo';

/**
 * Pure TypeScript Single Source of Truth for the Egypt Phase 1 road network (1:50 scale).
 * Zero Three.js, Rapier, or DOM dependencies so it executes identically on:
 * - Main thread (RoadSystem, CityDistrictBuilder, FoliageSystem, TrafficSystem, WorldMap, AIRace)
 * - Terrain Web Worker (terrainWorker.ts)
 * - Automated Node.js verification script (scripts/verify-road-network.ts)
 */

export type RoadKind = 'highway' | 'desert' | 'offroad' | 'boulevard' | 'avenue' | 'causeway' | 'street' | 'ramp';
export type SurfaceKind = 'asphalt' | 'desert_asphalt' | 'sand' | 'grass';
export type RoadNodeType = 'intersection' | 'roundabout' | 'gate';

export interface RoadPoint {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  yaw: number;
  curvature: number;
  bankAngle: number;
  s: number;
}

export interface RoadFrame {
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  yaw: number;
  curvature: number;
  bankAngle: number;
}

export interface RoadNode {
  id: string;
  name: string;
  type: RoadNodeType;
  x: number;
  y: number;
  z: number;
  radius: number;
  connectedRoadIds: string[];
}

export interface RoundaboutSpec {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  innerRadius: number;
  outerRadius: number;
  roadWidth: number;
  speedLimitKmh: number;
  surface: SurfaceKind;
  connectedRoadIds: string[];
}

export interface RoadSegmentSpec {
  id: string;
  name: string;
  nameEn?: string;
  kind: RoadKind;
  surface: SurfaceKind;
  width: number;
  lanes: number;
  lanesPerDir: number;
  speedLimitKmh: number;
  hasMedian: boolean;
  medianWidth: number;
  hasSidewalks: boolean;
  sidewalkWidth: number;
  startNodeId: string;
  endNodeId: string;
  points: RoadPoint[];
  totalLength: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  gapZMin?: number;
  gapZMax?: number;
}

export interface RoadIntersection {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  roadIds: string[];
  kind: 'cross' | 'tee' | 'roundabout';
  primaryWidth: number;
  secondaryWidth: number;
}

export interface RoadQueryHit {
  segment: RoadSegmentSpec;
  point: RoadPoint;
  lateralDist: number;
  signedLat: number;
  t: number;
  surfaceY: number;
}

// =============================================================================
// Authoritative Egypt World & Road Geometry Constants (1:50 Scale)
// =============================================================================
export const LANE_WIDTH = 3.5;
export const ROAD_BASE_Y = 2.6; // Comfortably above Mediterranean & Nile waterLevel (0.0)
export const ROAD_SURFACE_OFFSET = 0.16;
export const ROAD_SURFACE_Y = ROAD_BASE_Y + ROAD_SURFACE_OFFSET;

export const WORLD_HALF_EXTENT = EGYPT_WORLD_HALF_EXTENT; // 18500m

export const HIGHWAY_WIDTH = 23.0; // 3 lanes/dir (21m) + 2m center median
export const AGRI_HIGHWAY_WIDTH = 15.2; // 2 lanes/dir (14m) + 1.2m center median
export const BOULEVARD_WIDTH = 18.0; // Alexandria Corniche waterfront boulevard
export const AVENUE_WIDTH = 14.0;
export const DESERT_ROAD_WIDTH = 8.4; // 1 lane/dir + cracked shoulders
export const OFFROAD_TRACK_WIDTH = 7.2; // Sandy/rocky desert track
export const CAUSEWAY_WIDTH = 11.0;
export const LOCAL_STREET_WIDTH = 10.5;
export const SIDEWALK_WIDTH_MAIN = 3.2;
export const SIDEWALK_WIDTH_SECONDARY = 2.6;

// Legacy export constants mapped to Egypt Phase 1 anchors so old references stay valid
const [gizaX, gizaZ] = lonLatToWorld(31.1342, 29.9792);
const [alexX, alexZ] = lonLatToWorld(29.9187, 31.2001);
const [qaitbayX, qaitbayZ] = lonLatToWorld(29.8856, 31.2140);
const [wadiX, wadiZ] = lonLatToWorld(30.3550, 30.4050);

export const CAIRO_HUB_X = 0;
export const CAIRO_HUB_Z = 0;
export const ALEX_ENTRY_X = alexX;
export const ALEX_ENTRY_Z = alexZ;
export const GIZA_PYRAMIDS_X = gizaX;
export const GIZA_PYRAMIDS_Z = gizaZ;
export const QAITBAY_X = qaitbayX;
export const QAITBAY_Z = qaitbayZ;
export const WADI_NATRUN_X = wadiX;
export const WADI_NATRUN_Z = wadiZ;

export const BOULEVARD_MIN_Z = -2650;
export const BOULEVARD_MAX_Z = 200;
export const INLAND_AVENUE_X = gizaX;
export const WEST_RING_X = -2600;
export const CAUSEWAY_X = -100;
export const NORTH_HWY_Z = -2600;
export const SOUTH_HWY_Z = 200;
export const CAUSEWAY_NORTH_END_Z = -2600;
export const CAUSEWAY_SOUTH_END_Z = 200;
export const MAIN_BRIDGE_START_Z = -10;
export const MAIN_BRIDGE_END_Z = 10;
export const MAIN_BRIDGE_DECK_WIDTH = 18;
export const MAIN_BRIDGE_DECK_HEIGHT = 4.2;

// Disable old coastal airport far off-map
export const AIRPORT_CENTER_X = -99999;
export const AIRPORT_CENTER_Z = -99999;
export const AIRPORT_APRON_MIN_X = -99999;
export const AIRPORT_APRON_MAX_X = -99998;
export const AIRPORT_APRON_MIN_Z = -99999;
export const AIRPORT_APRON_MAX_Z = -99998;
export const AIRPORT_RUNWAY_HALF_WIDTH = 1;
export const AIRPORT_RUNWAY_HALF_LENGTH = 1;

// =============================================================================
// Smooth Catmull-Rom Sampling Helper
// =============================================================================

function catmullRom2(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number,
): [number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  const interp = (a: number, b: number, c: number, d: number) =>
    0.5 *
    (2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3);
  return [interp(p0[0], p1[0], p2[0], p3[0]), interp(p0[1], p1[1], p2[1], p3[1])];
}

function finalizePoints(rawPts: [number, number][], yAt?: (x: number, z: number, t: number) => number): RoadPoint[] {
  const pts: RoadPoint[] = [];
  let s = 0;
  for (let i = 0; i < rawPts.length; i++) {
    const prev = rawPts[Math.max(0, i - 1)];
    const curr = rawPts[i];
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
    if (i > 0) {
      s += Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    }
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const nx = tz;
    const nz = -tx;
    const yaw = Math.atan2(tx, tz);

    let curvature = 0;
    if (i > 0 && i < rawPts.length - 1) {
      const a0 = Math.atan2(curr[0] - prev[0], curr[1] - prev[1]);
      const a1 = Math.atan2(next[0] - curr[0], next[1] - curr[1]);
      let dAng = a1 - a0;
      if (dAng > Math.PI) dAng -= Math.PI * 2;
      if (dAng < -Math.PI) dAng += Math.PI * 2;
      const ds = Math.max(0.5, Math.hypot(curr[0] - prev[0], curr[1] - prev[1]));
      curvature = dAng / ds;
    }

    const t = i / Math.max(1, rawPts.length - 1);
    const y = yAt ? yAt(curr[0], curr[1], t) : ROAD_SURFACE_Y;
    const bankAngle = clamp(curvature * 1.4, -0.025, 0.025);

    pts.push({ x: curr[0], y, z: curr[1], tx, tz, nx, nz, yaw, curvature, bankAngle, s });
  }
  return pts;
}

function buildSplineSegment(params: {
  id: string;
  name: string;
  nameEn?: string;
  kind: RoadKind;
  surface: SurfaceKind;
  width: number;
  lanes: number;
  lanesPerDir: number;
  speedLimitKmh: number;
  hasMedian: boolean;
  medianWidth: number;
  hasSidewalks: boolean;
  sidewalkWidth: number;
  startNodeId: string;
  endNodeId: string;
  lonLatWaypoints: [number, number][];
  sampleSpacing?: number;
  yAt?: (x: number, z: number, t: number) => number;
}): RoadSegmentSpec {
  const worldWaypoints = params.lonLatWaypoints.map(([lon, lat]) => lonLatToWorld(lon, lat));
  const segCount = worldWaypoints.length - 1;
  let estLen = 0;
  for (let i = 0; i < segCount; i++) {
    estLen += Math.hypot(
      worldWaypoints[i + 1][0] - worldWaypoints[i][0],
      worldWaypoints[i + 1][1] - worldWaypoints[i][1],
    );
  }
  const spacing = params.sampleSpacing ?? 14;
  const numSamples = Math.max(16, Math.round(estLen / spacing));

  const rawPts: [number, number][] = [];
  for (let i = 0; i <= numSamples; i++) {
    const u = (i / numSamples) * segCount;
    const idx = Math.min(segCount - 1, Math.floor(u));
    const localT = u - idx;
    const p0 = worldWaypoints[Math.max(0, idx - 1)];
    const p1 = worldWaypoints[idx];
    const p2 = worldWaypoints[idx + 1];
    const p3 = worldWaypoints[Math.min(segCount, idx + 2)];
    rawPts.push(catmullRom2(p0, p1, p2, p3, localT));
  }

  const points = finalizePoints(rawPts, params.yAt);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const pad = params.width * 0.5 + (params.hasSidewalks ? params.sidewalkWidth : 2) + 4;
  for (const p of points) {
    minX = Math.min(minX, p.x - pad);
    maxX = Math.max(maxX, p.x + pad);
    minZ = Math.min(minZ, p.z - pad);
    maxZ = Math.max(maxZ, p.z + pad);
  }
  return {
    id: params.id,
    name: params.name,
    nameEn: params.nameEn,
    kind: params.kind,
    surface: params.surface,
    width: params.width,
    lanes: params.lanes,
    lanesPerDir: params.lanesPerDir,
    speedLimitKmh: params.speedLimitKmh,
    hasMedian: params.hasMedian,
    medianWidth: params.medianWidth,
    hasSidewalks: params.hasSidewalks,
    sidewalkWidth: params.sidewalkWidth,
    startNodeId: params.startNodeId,
    endNodeId: params.endNodeId,
    points,
    totalLength: points[points.length - 1]?.s ?? 0,
    minX,
    maxX,
    minZ,
    maxZ,
  };
}

// =============================================================================
// Authoritative Egypt Phase 1 Road Segments (strictly WGS84 [lon, lat])
// =============================================================================

function buildEgyptPhase1Network(): {
  segments: RoadSegmentSpec[];
  roundabouts: RoundaboutSpec[];
  nodes: RoadNode[];
  intersections: RoadIntersection[];
} {
  // Slight gentle deck arch over the Nile near Cairo Tower
  const cairoBridgeLift = (x: number, _z: number) => {
    const t = 1 - clamp(Math.abs(x + 32) / 95, 0, 1);
    return ROAD_SURFACE_Y + smoothstep(0, 0.7, t) * 1.4;
  };

  // Gentle elevation over Rosetta branch crossing near Kafr El-Zayat
  const [rosettaX, rosettaZ] = lonLatToWorld(30.79, 30.82);
  const rosettaBridgeLift = (x: number, z: number) => {
    const d = Math.hypot(x - rosettaX, z - rosettaZ);
    const t = 1 - clamp(d / 110, 0, 1);
    return ROAD_SURFACE_Y + smoothstep(0, 0.65, t) * 2.2;
  };

  // 1. Cairo → Alexandria Desert Road (طريق القاهرة – الإسكندرية الصحراوي)
  // 3 lanes per direction + 2m median = 23m highway (~4,280m at 1:50)
  const desertHighway = buildSplineSegment({
    id: 'highway_cairo_alex_desert',
    name: 'طريق القاهرة - الإسكندرية الصحراوي',
    nameEn: 'Cairo - Alexandria Desert Rd',
    kind: 'highway',
    surface: 'asphalt',
    width: HIGHWAY_WIDTH,
    lanes: 6,
    lanesPerDir: 3,
    speedLimitKmh: 120,
    hasMedian: true,
    medianWidth: 2.0,
    hasSidewalks: false,
    sidewalkWidth: 0,
    startNodeId: 'rb_cairo_hub',
    endNodeId: 'rb_alex_entry',
    sampleSpacing: 16,
    lonLatWaypoints: [
      [31.2357, 30.0444], // Cairo Hub
      [31.140, 30.068],
      [30.985, 30.100],   // Smart Village / Sheikh Zayed
      [30.810, 30.175],   // Sphinx Airport corridor
      [30.610, 30.285],
      [30.355, 30.405],   // Wadi El Natrun Rest Stop
      [30.240, 30.570],   // Sadat City / Khatatba curve
      [30.145, 30.735],
      [30.030, 30.890],
      [29.920, 31.015],   // Amreya Toll Plaza
      [29.9187, 31.2001], // Alexandria Entry
    ],
  });

  // 2. Cairo → Alexandria Agricultural Road (طريق القاهرة – الإسكندرية الزراعي)
  // 2 lanes per direction + 1.2m median via Benha, Tanta, Kafr El-Zayat, Damanhur, Kafr El-Dawar
  const agriHighway = buildSplineSegment({
    id: 'highway_cairo_alex_agri',
    name: 'طريق القاهرة - الإسكندرية الزراعي',
    nameEn: 'Cairo - Alexandria Agricultural Rd',
    kind: 'highway',
    surface: 'asphalt',
    width: AGRI_HIGHWAY_WIDTH,
    lanes: 4,
    lanesPerDir: 2,
    speedLimitKmh: 90,
    hasMedian: true,
    medianWidth: 1.2,
    hasSidewalks: true,
    sidewalkWidth: 2.0,
    startNodeId: 'rb_cairo_hub',
    endNodeId: 'rb_alex_entry',
    sampleSpacing: 16,
    yAt: (x, z) => rosettaBridgeLift(x, z),
    lonLatWaypoints: [
      [31.2357, 30.0444], // Cairo Hub
      [31.225, 30.175],   // Shubra / Qalyub
      [31.210, 30.320],   // Toukh
      [31.1840, 30.4650], // Benha
      [31.115, 30.630],   // Quesna / Birket El-Sab
      [31.0004, 30.7865], // Tanta
      [30.8160, 30.8240], // Kafr El-Zayat (Rosetta Nile bridge)
      [30.640, 30.925],   // Itay El-Baroud
      [30.4694, 31.0364], // Damanhur
      [30.295, 31.088],
      [30.1286, 31.1339], // Kafr El-Dawar
      [29.9187, 31.2001], // Alexandria Entry
    ],
  });

  // 3. Cairo → Giza Pyramids Connector (محور الأهرامات وكوبري قصر النيل)
  const gizaConnector = buildSplineSegment({
    id: 'street_cairo_giza_pyramids',
    name: 'شارع الهرم وكوبري النيل',
    nameEn: 'Pyramids Avenue & Nile Bridge',
    kind: 'boulevard',
    surface: 'asphalt',
    width: BOULEVARD_WIDTH,
    lanes: 4,
    lanesPerDir: 2,
    speedLimitKmh: 80,
    hasMedian: true,
    medianWidth: 1.4,
    hasSidewalks: true,
    sidewalkWidth: SIDEWALK_WIDTH_MAIN,
    startNodeId: 'rb_cairo_hub',
    endNodeId: 'rb_giza_pyramids',
    sampleSpacing: 10,
    yAt: (x, z) => cairoBridgeLift(x, z),
    lonLatWaypoints: [
      [31.2357, 30.0444], // Cairo Hub (Tahrir)
      [31.2243, 30.0459], // Cairo Tower (Gezira Island)
      [31.2060, 30.0360], // Dokki / Nile West Bank
      [31.1820, 30.0150], // Giza
      [31.1580, 29.9940],
      [31.1342, 29.9792], // Giza Pyramids Plateau
    ],
  });

  // 4. Alexandria Corniche to Qaitbay Citadel (كورنيش الإسكندرية - قلعة قايتباي)
  const alexCorniche = buildSplineSegment({
    id: 'boulevard_alex_corniche',
    name: 'كورنيش الإسكندرية - قلعة قايتباي',
    nameEn: 'Alexandria Corniche',
    kind: 'boulevard',
    surface: 'asphalt',
    width: BOULEVARD_WIDTH,
    lanes: 4,
    lanesPerDir: 2,
    speedLimitKmh: 70,
    hasMedian: true,
    medianWidth: 1.2,
    hasSidewalks: true,
    sidewalkWidth: SIDEWALK_WIDTH_MAIN,
    startNodeId: 'rb_alex_entry',
    endNodeId: 'rb_qaitbay',
    sampleSpacing: 8,
    lonLatWaypoints: [
      [29.9187, 31.2001], // Alexandria Entry
      [29.9080, 31.2030],
      [29.8980, 31.2090],
      [29.8910, 31.2130],
      [29.8856, 31.2140], // Qaitbay Citadel
    ],
  });

  // 5. Desert Road Preview Spur: Wadi El Natrun → West Desert Outpost (roadType = 'desert')
  const wadiDesertSpur = buildSplineSegment({
    id: 'desert_wadi_natrun_west',
    name: 'طريق وادي النطرون الصحراوي',
    nameEn: 'Wadi El Natrun Desert Spur',
    kind: 'desert',
    surface: 'desert_asphalt',
    width: DESERT_ROAD_WIDTH,
    lanes: 2,
    lanesPerDir: 1,
    speedLimitKmh: 85,
    hasMedian: false,
    medianWidth: 0,
    hasSidewalks: false,
    sidewalkWidth: 0,
    startNodeId: 'rb_wadi_natrun',
    endNodeId: 'rb_wadi_natrun_end',
    sampleSpacing: 12,
    yAt: (_x, _z, t) => ROAD_SURFACE_Y + Math.sin(t * Math.PI * 6) * 0.45 * Math.sin(t * Math.PI),
    lonLatWaypoints: [
      [30.3550, 30.4050], // Wadi El Natrun junction on Desert Rd
      [30.2600, 30.3900],
      [30.1650, 30.3400],
      [30.0800, 30.3150],
      [30.0050, 30.3350],
    ],
  });

  // 6. Offroad Dunes Track near Giza Pyramids (roadType = 'offroad')
  const pyramidsOffroad = buildSplineSegment({
    id: 'offroad_giza_dunes',
    name: 'مدق كثبان الجيزة الصحراوي',
    nameEn: 'Giza Dunes Offroad Track',
    kind: 'offroad',
    surface: 'sand',
    width: OFFROAD_TRACK_WIDTH,
    lanes: 2,
    lanesPerDir: 1,
    speedLimitKmh: 60,
    hasMedian: false,
    medianWidth: 0,
    hasSidewalks: false,
    sidewalkWidth: 0,
    startNodeId: 'rb_giza_pyramids',
    endNodeId: 'rb_giza_dunes_camp',
    sampleSpacing: 10,
    yAt: (_x, _z, t) => ROAD_SURFACE_Y + Math.sin(t * Math.PI * 5) * 0.7 * Math.sin(t * Math.PI),
    lonLatWaypoints: [
      [31.1342, 29.9792], // Giza Pyramids Roundabout
      [31.1050, 29.9680],
      [31.0780, 29.9460],
      [31.0500, 29.9620],
      [31.0220, 29.9520],
    ],
  });

  // 7. Wadi El Natrun Connector linking Desert Hwy cleanly to rb_wadi_natrun node
  const segments: RoadSegmentSpec[] = [
    desertHighway,
    agriHighway,
    gizaConnector,
    alexCorniche,
    wadiDesertSpur,
    pyramidsOffroad,
  ];

  // Roundabouts at every hub and terminus so zero dead ends exist anywhere!
  const [rbCairoX, rbCairoZ] = lonLatToWorld(31.2357, 30.0444);
  const [rbAlexX, rbAlexZ] = lonLatToWorld(29.9187, 31.2001);
  const [rbGizaX, rbGizaZ] = lonLatToWorld(31.1342, 29.9792);
  const [rbQaitX, rbQaitZ] = lonLatToWorld(29.8856, 31.2140);
  const [rbWadiX, rbWadiZ] = lonLatToWorld(30.3550, 30.4050);
  const [rbWadiEndX, rbWadiEndZ] = lonLatToWorld(30.0050, 30.3350);
  const [rbDunesEndX, rbDunesEndZ] = lonLatToWorld(31.0220, 29.9520);

  const roundabouts: RoundaboutSpec[] = [
    {
      id: 'rb_cairo_hub',
      name: 'ميدان التحرير - القاهرة',
      x: rbCairoX,
      y: ROAD_SURFACE_Y,
      z: rbCairoZ,
      innerRadius: 11,
      outerRadius: 27,
      roadWidth: 16,
      speedLimitKmh: 50,
      surface: 'asphalt',
      connectedRoadIds: ['highway_cairo_alex_desert', 'highway_cairo_alex_agri', 'street_cairo_giza_pyramids'],
    },
    {
      id: 'rb_alex_entry',
      name: 'مدخل الإسكندرية',
      x: rbAlexX,
      y: ROAD_SURFACE_Y,
      z: rbAlexZ,
      innerRadius: 10,
      outerRadius: 26,
      roadWidth: 16,
      speedLimitKmh: 50,
      surface: 'asphalt',
      connectedRoadIds: ['highway_cairo_alex_desert', 'highway_cairo_alex_agri', 'boulevard_alex_corniche'],
    },
    {
      id: 'rb_giza_pyramids',
      name: 'دوّار أهرامات الجيزة',
      x: rbGizaX,
      y: ROAD_SURFACE_Y,
      z: rbGizaZ,
      innerRadius: 9,
      outerRadius: 22,
      roadWidth: 13,
      speedLimitKmh: 45,
      surface: 'asphalt',
      connectedRoadIds: ['street_cairo_giza_pyramids', 'offroad_giza_dunes'],
    },
    {
      id: 'rb_qaitbay',
      name: 'ميدان قلعة قايتباي',
      x: rbQaitX,
      y: ROAD_SURFACE_Y,
      z: rbQaitZ,
      innerRadius: 8,
      outerRadius: 20,
      roadWidth: 12,
      speedLimitKmh: 40,
      surface: 'asphalt',
      connectedRoadIds: ['boulevard_alex_corniche'],
    },
    {
      id: 'rb_wadi_natrun',
      name: 'تقاطع وادي النطرون',
      x: rbWadiX,
      y: ROAD_SURFACE_Y,
      z: rbWadiZ,
      innerRadius: 8,
      outerRadius: 22,
      roadWidth: 14,
      speedLimitKmh: 60,
      surface: 'asphalt',
      connectedRoadIds: ['highway_cairo_alex_desert', 'desert_wadi_natrun_west'],
    },
    {
      id: 'rb_wadi_natrun_end',
      name: 'استراحة صحراء النطرون',
      x: rbWadiEndX,
      y: ROAD_SURFACE_Y,
      z: rbWadiEndZ,
      innerRadius: 7,
      outerRadius: 17,
      roadWidth: 10,
      speedLimitKmh: 40,
      surface: 'desert_asphalt',
      connectedRoadIds: ['desert_wadi_natrun_west'],
    },
    {
      id: 'rb_giza_dunes_camp',
      name: 'مخيم كثبان الجيزة',
      x: rbDunesEndX,
      y: ROAD_SURFACE_Y,
      z: rbDunesEndZ,
      innerRadius: 6,
      outerRadius: 16,
      roadWidth: 10,
      speedLimitKmh: 35,
      surface: 'sand',
      connectedRoadIds: ['offroad_giza_dunes'],
    },
  ];

  const nodes: RoadNode[] = roundabouts.map((rb) => ({
    id: rb.id,
    name: rb.name,
    type: 'roundabout',
    x: rb.x,
    y: rb.y,
    z: rb.z,
    radius: rb.outerRadius,
    connectedRoadIds: rb.connectedRoadIds,
  }));

  const intersections: RoadIntersection[] = roundabouts.map((rb) => ({
    id: rb.id,
    x: rb.x,
    y: rb.y,
    z: rb.z,
    radius: rb.outerRadius,
    roadIds: rb.connectedRoadIds,
    kind: 'roundabout',
    primaryWidth: HIGHWAY_WIDTH,
    secondaryWidth: rb.roadWidth,
  }));

  return { segments, roundabouts, nodes, intersections };
}

const BUILT = buildEgyptPhase1Network();
export const ROAD_SEGMENTS: RoadSegmentSpec[] = BUILT.segments;
export const ROAD_ROUNDABOUTS: RoundaboutSpec[] = BUILT.roundabouts;
export const ROAD_NODES: RoadNode[] = BUILT.nodes;
export const ROAD_INTERSECTIONS: RoadIntersection[] = BUILT.intersections;

// =============================================================================
// Fast Spatial Query API (used identically by Terrain, Physics, Traffic & Map)
// =============================================================================

export function queryNearestRoad(x: number, z: number, extraMargin = 0): RoadQueryHit | null {
  let best: RoadQueryHit | null = null;
  let bestDist = Infinity;

  for (const seg of ROAD_SEGMENTS) {
    if (
      x < seg.minX - extraMargin ||
      x > seg.maxX + extraMargin ||
      z < seg.minZ - extraMargin ||
      z > seg.maxZ + extraMargin
    ) {
      continue;
    }

    const halfW = seg.width * 0.5 + extraMargin;
    const pts = seg.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + abz * abz;
      if (abLenSq < 1e-4) continue;
      const proj = clamp(((x - a.x) * abx + (z - a.z) * abz) / abLenSq, 0, 1);
      const px = a.x + abx * proj;
      const pz = a.z + abz * proj;
      const dist = Math.hypot(x - px, z - pz);
      if (dist <= halfW && dist < bestDist) {
        bestDist = dist;
        const nx = a.nx + (b.nx - a.nx) * proj;
        const nz = a.nz + (b.nz - a.nz) * proj;
        const signedLat = (x - px) * nx + (z - pz) * nz;
        const y = a.y + (b.y - a.y) * proj;
        const s = a.s + (b.s - a.s) * proj;
        best = {
          segment: seg,
          point: proj < 0.5 ? a : b,
          lateralDist: dist,
          signedLat,
          t: s / Math.max(1, seg.totalLength),
          surfaceY: y,
        };
      }
    }
  }

  return best;
}

export function queryRoundaboutAt(x: number, z: number, extraMargin = 0): RoundaboutSpec | null {
  for (const rb of ROAD_ROUNDABOUTS) {
    const d = Math.hypot(x - rb.x, z - rb.z);
    if (d <= rb.outerRadius + extraMargin) {
      return rb;
    }
  }
  return null;
}

export function isOnRoadNetwork(x: number, z: number, pad = 0): boolean {
  if (queryRoundaboutAt(x, z, pad)) return true;
  return queryNearestRoad(x, z, pad) !== null;
}

export function isOnSidewalkOrRoad(x: number, z: number): boolean {
  if (queryRoundaboutAt(x, z, 3.0)) return true;
  const hit = queryNearestRoad(x, z, 3.8);
  if (!hit) return false;
  const maxW = hit.segment.width * 0.5 + (hit.segment.hasSidewalks ? hit.segment.sidewalkWidth : 2.5);
  return hit.lateralDist <= maxW;
}

export function getRoadFlatteningFromNetwork(x: number, z: number): number {
  let factor = 0;

  for (const rb of ROAD_ROUNDABOUTS) {
    const d = Math.hypot(x - rb.x, z - rb.z);
    if (d < rb.outerRadius + 24) {
      factor = Math.max(factor, 1 - smoothstep(rb.outerRadius + 2, rb.outerRadius + 22, d));
    }
  }

  for (const seg of ROAD_SEGMENTS) {
    const margin = 24;
    if (x < seg.minX - margin || x > seg.maxX + margin || z < seg.minZ - margin || z > seg.maxZ + margin) {
      continue;
    }
    const halfW = seg.width * 0.5 + (seg.hasSidewalks ? seg.sidewalkWidth : 2.5);
    const pts = seg.points;
    let minD = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      if (lenSq < 1e-4) continue;
      const proj = clamp(((x - a.x) * abx + (z - a.z) * abz) / lenSq, 0, 1);
      const px = a.x + abx * proj;
      const pz = a.z + abz * proj;
      const d = Math.hypot(x - px, z - pz);
      if (d < minD) minD = d;
    }
    if (minD < halfW + 18) {
      factor = Math.max(factor, 1 - smoothstep(halfW + 1, halfW + 16, minD));
    }
  }

  return factor;
}

export function getRoadSurfaceInfo(x: number, z: number): {
  onRoad: boolean;
  onSidewalk: boolean;
  height: number;
  surface: SurfaceKind;
  roadId: string | null;
  kind: RoadKind | null;
} {
  const rb = queryRoundaboutAt(x, z, 2.5);
  if (rb) {
    const d = Math.hypot(x - rb.x, z - rb.z);
    return {
      onRoad: d <= rb.outerRadius && d >= rb.innerRadius * 0.65,
      onSidewalk: d > rb.outerRadius && d <= rb.outerRadius + 2.5,
      height: rb.y,
      surface: rb.surface,
      roadId: rb.id,
      kind: 'boulevard',
    };
  }

  const hit = queryNearestRoad(x, z, 4.0);
  if (hit) {
    const halfRoad = hit.segment.width * 0.5;
    const sw = hit.segment.hasSidewalks ? hit.segment.sidewalkWidth : 0;
    const onRoad = hit.lateralDist <= halfRoad;
    const onSidewalk = !onRoad && hit.lateralDist <= halfRoad + sw;
    if (onRoad || onSidewalk) {
      return {
        onRoad,
        onSidewalk,
        height: hit.surfaceY + (onSidewalk ? 0.09 : 0),
        surface: hit.segment.surface,
        roadId: hit.segment.id,
        kind: hit.segment.kind,
      };
    }
  }

  return { onRoad: false, onSidewalk: false, height: ROAD_SURFACE_Y, surface: 'sand', roadId: null, kind: null };
}

export function getTrafficCorridors(): RoadSegmentSpec[] {
  return ROAD_SEGMENTS.filter((s) => s.kind === 'highway' || s.kind === 'boulevard' || s.kind === 'desert');
}

export function getRoadBounds(): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of ROAD_SEGMENTS) {
    minX = Math.min(minX, s.minX);
    maxX = Math.max(maxX, s.maxX);
    minZ = Math.min(minZ, s.minZ);
    maxZ = Math.max(maxZ, s.maxZ);
  }
  return { minX, maxX, minZ, maxZ };
}

// =============================================================================
// Simple Route Finder (for WorldMap destination line drawing)
// =============================================================================

export interface RouteResult {
  points: [number, number][];
  distanceMeters: number;
  segmentIds: string[];
  estimatedRealKm: number;
}

/** Find a clean route polyline between two world positions or city IDs */
export function findRouteBetweenCities(fromId: string, toId: string): RouteResult | null {
  const fromCity = EGYPT_CITIES.find((c) => c.id === fromId);
  const toCity = EGYPT_CITIES.find((c) => c.id === toId);
  if (!fromCity || !toCity) return null;

  // For Phase 1 active destinations, follow exact RoadSegment polylines
  if (fromCity.phase === 1 && toCity.phase === 1) {
    // Map city pairs to preferred road segments
    const preferred =
      (fromId === 'cairo' && toId === 'alexandria') || (fromId === 'alexandria' && toId === 'cairo')
        ? 'highway_cairo_alex_desert'
        : (fromId === 'cairo' && toId === 'tanta') || (fromId === 'tanta' && toId === 'cairo') ||
          (fromId === 'cairo' && toId === 'damanhur') || (fromId === 'cairo' && toId === 'benha') ||
          (fromId === 'benha' && toId === 'tanta') || (fromId === 'tanta' && toId === 'alexandria')
          ? 'highway_cairo_alex_agri'
          : (fromId === 'cairo' && toId === 'giza_pyramids') || (fromId === 'giza_pyramids' && toId === 'cairo') ||
            (fromId === 'cairo' && toId === 'cairo_tower')
            ? 'street_cairo_giza_pyramids'
            : (fromId === 'alexandria' && toId === 'qaitbay') || (fromId === 'qaitbay' && toId === 'alexandria')
              ? 'boulevard_alex_corniche'
              : null;

    if (preferred) {
      const seg = ROAD_SEGMENTS.find((s) => s.id === preferred);
      if (seg) {
        const pts: [number, number][] = seg.points.map((p) => [p.x, p.z]);
        return {
          points: pts,
          distanceMeters: seg.totalLength,
          segmentIds: [seg.id],
          estimatedRealKm: (seg.totalLength * 50) / 1000,
        };
      }
    }
  }

  // Fallback direct geodesic line for cross-map / Phase 2 preview pins
  const dist = Math.hypot(toCity.x - fromCity.x, toCity.z - fromCity.z);
  return {
    points: [
      [fromCity.x, fromCity.z],
      [toCity.x, toCity.z],
    ],
    distanceMeters: dist,
    segmentIds: [],
    estimatedRealKm: (dist * 50) / 1000,
  };
}

// =============================================================================
// Legacy Boulevard Helpers (kept for backward compatibility with older modules)
// =============================================================================

export function getBoulevardCenterX(z: number): number {
  const seg = ROAD_SEGMENTS[0];
  let best = seg.points[0];
  let bestDz = Infinity;
  for (const p of seg.points) {
    const dz = Math.abs(p.z - z);
    if (dz < bestDz) {
      bestDz = dz;
      best = p;
    }
  }
  return best.x;
}

export function getBoulevardFrame(z: number): RoadFrame {
  const seg = ROAD_SEGMENTS[0];
  let best = seg.points[0];
  let bestDz = Infinity;
  for (const p of seg.points) {
    const dz = Math.abs(p.z - z);
    if (dz < bestDz) {
      bestDz = dz;
      best = p;
    }
  }
  return {
    x: best.x,
    z: best.z,
    tx: best.tx,
    tz: best.tz,
    nx: best.nx,
    nz: best.nz,
    yaw: best.yaw,
    curvature: best.curvature,
    bankAngle: best.bankAngle,
  };
}

export function getBoulevardLateralOffset(x: number, z: number): number {
  const f = getBoulevardFrame(z);
  return (x - f.x) * f.nx + (z - f.z) * f.nz;
}

export function getBoulevardSlope(z: number): number {
  return getBoulevardFrame(z).tx / Math.max(0.1, Math.abs(getBoulevardFrame(z).tz));
}

export function getBoulevardSurfaceY(x: number, z: number): number {
  const hit = queryNearestRoad(x, z, 2);
  return hit ? hit.surfaceY : ROAD_SURFACE_Y;
}

// =============================================================================
// Automated Integrity Validator (run by scripts/verify-road-network.ts)
// =============================================================================

export interface RoadValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  segmentCount: number;
  nodeCount: number;
  roundaboutCount: number;
  totalLengthMeters: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export function validateRoadNetwork(): RoadValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const nodeIds = new Set(ROAD_NODES.map((n) => n.id));
  let totalLengthMeters = 0;

  for (const seg of ROAD_SEGMENTS) {
    totalLengthMeters += seg.totalLength;
    if (!nodeIds.has(seg.startNodeId)) errors.push(`Segment ${seg.id} missing startNode ${seg.startNodeId}`);
    if (!nodeIds.has(seg.endNodeId)) errors.push(`Segment ${seg.id} missing endNode ${seg.endNodeId}`);
    if (seg.points.length < 4) errors.push(`Segment ${seg.id} has too few sample points (${seg.points.length})`);
    if (seg.totalLength < 20) warnings.push(`Segment ${seg.id} is unusually short (${seg.totalLength.toFixed(1)}m)`);
    for (let i = 1; i < seg.points.length; i++) {
      const a = seg.points[i - 1];
      const b = seg.points[i];
      const step = Math.hypot(b.x - a.x, b.z - a.z);
      if (step > 40) errors.push(`Segment ${seg.id} has gap of ${step.toFixed(1)}m at idx ${i}`);
      if (b.y < 1.0) errors.push(`Segment ${seg.id} dips dangerously low (y=${b.y.toFixed(2)}) near idx ${i}`);
    }
  }

  for (const seg of ROAD_SEGMENTS) {
    for (const frac of [0.05, 0.25, 0.5, 0.75, 0.95]) {
      const idx = Math.floor(frac * (seg.points.length - 1));
      const p = seg.points[idx];
      if (!isOnRoadNetwork(p.x, p.z, 0.5)) {
        errors.push(`Sample point on ${seg.id} at frac=${frac} failed isOnRoadNetwork!`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    segmentCount: ROAD_SEGMENTS.length,
    nodeCount: ROAD_NODES.length,
    roundaboutCount: ROAD_ROUNDABOUTS.length,
    totalLengthMeters,
    bounds: getRoadBounds(),
  };
}
