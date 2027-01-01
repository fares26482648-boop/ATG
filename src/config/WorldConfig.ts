import {
  AIRPORT_APRON_MAX_X,
  AIRPORT_APRON_MAX_Z,
  AIRPORT_APRON_MIN_X,
  AIRPORT_APRON_MIN_Z,
  AIRPORT_CENTER_X,
  AIRPORT_CENTER_Z,
  AIRPORT_RUNWAY_HALF_LENGTH,
  AIRPORT_RUNWAY_HALF_WIDTH,
  AVENUE_WIDTH,
  BOULEVARD_WIDTH,
  CAUSEWAY_NORTH_END_Z,
  CAUSEWAY_SOUTH_END_Z,
  CAUSEWAY_WIDTH,
  CAUSEWAY_X,
  DESERT_ROAD_WIDTH,
  HIGHWAY_WIDTH,
  INLAND_AVENUE_X,
  LOCAL_STREET_WIDTH,
  MAIN_BRIDGE_DECK_HEIGHT,
  MAIN_BRIDGE_DECK_WIDTH,
  MAIN_BRIDGE_END_Z,
  MAIN_BRIDGE_START_Z,
  NORTH_HWY_Z,
  OFFROAD_TRACK_WIDTH,
  ROAD_BASE_Y,
  ROAD_SURFACE_OFFSET,
  SIDEWALK_WIDTH_MAIN,
  SOUTH_HWY_Z,
  WEST_RING_X,
  WORLD_HALF_EXTENT,
} from '../engine/world/RoadNetwork';

/**
 * Authoritative World Configuration for Egypt Open-World (1:50 scale).
 * Synchronized directly with EgyptGeo.ts and RoadNetwork.ts.
 */
export const WORLD_CONFIG = {
  chunkSize: 160,
  terrainSegments: 24,
  waterLevel: 0.0,
  roadBaseY: ROAD_BASE_Y,
  roadWidthMain: HIGHWAY_WIDTH, // 23m (3 lanes/dir + 2m median)
  roadWidthSecondary: BOULEVARD_WIDTH, // 18m
  roadWidthLocal: LOCAL_STREET_WIDTH,
  roadWidthDesert: DESERT_ROAD_WIDTH, // 8.4m
  roadWidthOffroad: OFFROAD_TRACK_WIDTH, // 7.2m
  roadWidthCauseway: CAUSEWAY_WIDTH,
  sidewalkWidth: SIDEWALK_WIDTH_MAIN,
  roadHeightOffset: ROAD_SURFACE_OFFSET,
  bridgeDeckWidth: MAIN_BRIDGE_DECK_WIDTH,
  bridgeDeckHeight: MAIN_BRIDGE_DECK_HEIGHT,
  bridgeStartZ: MAIN_BRIDGE_START_Z,
  bridgeEndZ: MAIN_BRIDGE_END_Z,
  bridgeCenterX: CAUSEWAY_X,
  inlandAvenueX: INLAND_AVENUE_X,
  highwayCenterX: 0,
  beachCoastX: 84,
  channelWidth: 68,
  mountainStartX: 1200,
  maxWorldHalfExtent: WORLD_HALF_EXTENT, // 18500m half-extent for full Egypt
  northCausewayEndZ: CAUSEWAY_NORTH_END_Z,
  westHighwayEndX: WEST_RING_X,
  northHighwayZ: NORTH_HWY_Z,
  southHighwayZ: SOUTH_HWY_Z,
  northTownMinZ: -2650,
  northTownMaxZ: -2450,
  airport: {
    centerX: AIRPORT_CENTER_X,
    centerZ: AIRPORT_CENTER_Z,
    runwayHalfWidth: AIRPORT_RUNWAY_HALF_WIDTH,
    runwayHalfLength: AIRPORT_RUNWAY_HALF_LENGTH,
    apronMinX: AIRPORT_APRON_MIN_X,
    apronMaxX: AIRPORT_APRON_MAX_X,
    apronMinZ: AIRPORT_APRON_MIN_Z,
    apronMaxZ: AIRPORT_APRON_MAX_Z,
  },
  keysStartZ: 99999,
  keysEndZ: CAUSEWAY_SOUTH_END_Z,
  fixedTimestep: 1 / 60,
  maxPhysicsSubsteps: 4,
  gravity: -9.81,
  assetPaths: {
    coastalPavilion: '/assets/models/coastal_pavilion.glb',
    harborLighthouse: '/assets/models/harbor_lighthouse.glb',
    egyptMapPng: '/assets/aistudio/egypt_roads_map_b4d03ff3.png',
  },
} as const;

export { AVENUE_WIDTH };

export type DistrictType =
  | 'cairo'
  | 'giza_pyramids'
  | 'alexandria'
  | 'delta_farmland'
  | 'nile_river'
  | 'western_desert'
  | 'eastern_mountains'
  | 'med_sea'
  | 'red_sea'
  | 'desert_road'
  | 'offroad'
  | 'bridge'
  // Legacy aliases retained so existing switch statements never crash
  | 'coastal'
  | 'commercial'
  | 'residential'
  | 'industrial'
  | 'hills'
  | 'ocean'
  | 'plaza'
  | 'airport'
  | 'wetlands'
  | 'keys'
  | 'north_town'
  | 'highlands_lake';

export const DISTRICT_LABELS: Record<DistrictType, string> = {
  cairo: 'القاهرة الكبرى',
  giza_pyramids: 'هضبة أهرامات الجيزة',
  alexandria: 'الإسكندرية والكورنيش',
  delta_farmland: 'دلتا النيل والأراضي الزراعية',
  nile_river: 'نهر النيل',
  western_desert: 'الصحراء الغربية والكثبان',
  eastern_mountains: 'الصحراء الشرقية وجبال سيناء',
  med_sea: 'البحر المتوسط',
  red_sea: 'البحر الأحمر',
  desert_road: 'الطريق الصحراوي',
  offroad: 'مدق صحراوي بري',
  bridge: 'كوبري النيل',
  coastal: 'ساحل الإسكندرية',
  commercial: 'القاهرة الكبرى',
  residential: 'ضواحي الجيزة والدلتا',
  industrial: 'المنطقة اللوجستية',
  hills: 'مرتفعات الصحراء',
  ocean: 'البحر المتوسط',
  plaza: 'ميدان التحرير',
  airport: 'المطار',
  wetlands: 'أراضي الدلتا الزراعية',
  keys: 'ساحل البحر',
  north_town: 'الإسكندرية',
  highlands_lake: 'وادي النطرون',
};
