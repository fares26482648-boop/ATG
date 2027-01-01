export const WORLD_CONFIG = {
  chunkSize: 160,
  terrainSegments: 24, // 24x24 grid per 160m chunk (seamless across boundaries)
  waterLevel: 0.0,
  roadWidthMain: 32,
  roadWidthSecondary: 18,
  sidewalkWidth: 4.2,
  roadHeightOffset: 0.06,
  bridgeDeckWidth: 24,
  bridgeDeckHeight: 10.5,
  bridgeStartZ: -125,
  bridgeEndZ: 125,
  bridgeCenterX: 160,
  highwayCenterX: 0,
  beachCoastX: 84, // Coastline runs roughly near x = 84..104 with organic curve
  channelWidth: 68, // Coastal lagoon channel under the bridge
  mountainStartX: -220,
  maxWorldHalfExtent: 4000, // Expansive 8km x 8km open coastal peninsula & archipelago with chunk streaming
  airport: {
    centerX: -310,
    centerZ: 420,
    runwayHalfWidth: 17,
    runwayHalfLength: 175, // 350m marked international runway!
    apronMinX: -360,
    apronMaxX: -220,
    apronMinZ: 240,
    apronMaxZ: 600,
  },
  keysStartZ: 420,
  keysEndZ: 1180,
  fixedTimestep: 1 / 60,
  maxPhysicsSubsteps: 4,
  gravity: -16.5, // Tuned automotive gravity for grounded weighty feel
  assetPaths: {
    coastalPavilion: '/assets/models/coastal_pavilion.glb',
    harborLighthouse: '/assets/models/harbor_lighthouse.glb',
  },
} as const;

export type DistrictType =
  | 'coastal'
  | 'commercial'
  | 'residential'
  | 'industrial'
  | 'hills'
  | 'ocean'
  | 'bridge'
  | 'plaza'
  | 'airport'
  | 'wetlands'
  | 'keys';

export const DISTRICT_LABELS: Record<DistrictType, string> = {
  coastal: 'الواجهة البحرية والشاطئ',
  commercial: 'وسط المدينة والأبراج',
  residential: 'الأحياء السكنية والفلل',
  industrial: 'الميناء الصناعي والرافعات',
  hills: 'المرتفعات والجبال الساحلية',
  ocean: 'الخليج البحري',
  bridge: 'الجسر الساحلي',
  plaza: 'ساحة المراسي',
  airport: 'المطار الدولي والمدرج',
  wetlands: 'الأراضي الرطبة والمستنقعات',
  keys: 'جزر الكيز الجنوبية',
};
