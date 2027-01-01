/** Bitmask collision groups for Rapier Physics filtering */
export const COLLISION_LAYER = {
  TERRAIN: 1 << 0,
  ROAD: 1 << 1,
  BUILDING: 1 << 2,
  PROP: 1 << 3,
  VEHICLE: 1 << 4,
  TRAFFIC: 1 << 5,
  ALL: 0xffff,
} as const;

export function makeCollisionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}
