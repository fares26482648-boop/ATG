import {
  getBoulevardCenterX,
  getBoulevardFrame,
  getBoulevardLateralOffset,
  getBoulevardSlope,
  getBoulevardSurfaceY,
} from './RoadNetwork';

export {
  getBoulevardCenterX,
  getBoulevardFrame,
  getBoulevardLateralOffset,
  getBoulevardSlope,
  getBoulevardSurfaceY,
};
export type { RoadFrame } from './RoadNetwork';

export interface BridgeSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  nx: number;
  nz: number;
  yaw: number;
  pitch: number;
  bankAngle: number;
  s: number;
  t: number;
  width: number;
}

export type BridgeStyle = 'cable_stayed' | 'curved_viaduct' | 'curved_arch';

export interface CurvedBridgeSpec {
  id: string;
  name: string;
  style: BridgeStyle;
  width: number;
  samples: BridgeSample[];
  totalLength: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * In Egypt Phase 1, the Nile bridges (Qasr El Nil near Cairo Tower & Kafr El-Zayat Rosetta branch)
 * are integrated seamlessly into the smooth RoadNetwork spline elevations so there are zero
 * disconnects or vertical steps. COASTAL_BRIDGES is left empty so old Vice City bridges are removed.
 */
export const COASTAL_BRIDGES: CurvedBridgeSpec[] = [];

export interface BridgeQueryHit {
  bridge: CurvedBridgeSpec;
  height: number;
  lateralDist: number;
  sample: BridgeSample;
}

export function queryBridgeAt(_x: number, _z: number, _extraMargin = 0.8): BridgeQueryHit | null {
  return null;
}

export function isNearAnyBridge(_x: number, _z: number, _pad = 6): boolean {
  return false;
}
