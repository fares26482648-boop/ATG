import { EGYPT_CITIES } from './EgyptGeo';

export interface WorldLandmark {
  id: string;
  label: string;
  labelEn?: string;
  x: number;
  z: number;
  yaw: number;
  color: string;
  phase: 1 | 2;
}

/**
 * Authoritative map pins, teleport shortcuts, and discovery checkpoints for Egypt.
 * Anchored to WGS84 coordinates at 1:50 scale matching egypt_roads_map_b4d03ff3.png.
 */
export const WORLD_LANDMARKS: WorldLandmark[] = EGYPT_CITIES.filter((c) => c.phase === 1).map((c) => ({
  id: c.id,
  label: c.nameAr,
  labelEn: c.nameEn,
  x: c.x,
  z: c.z,
  yaw: c.id === 'cairo' ? -0.78 : c.id === 'alexandria' ? Math.PI * 0.5 : 0,
  color: c.color,
  phase: c.phase,
}));
