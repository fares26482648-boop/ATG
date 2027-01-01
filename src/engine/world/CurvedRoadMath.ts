import { WORLD_CONFIG } from '../../config/WorldConfig';
import { clamp, lerp, smoothstep } from '../../utils/MathUtils';

export interface RoadFrame {
  x: number;
  z: number;
  /** Unit tangent along +Z */
  tx: number;
  tz: number;
  /** Unit right normal (+X when straight) */
  nx: number;
  nz: number;
  /** Heading yaw in radians (rotation around +Y so local -Z faces road tangent -Z) */
  yaw: number;
  /** Signed horizontal curvature (d²x/dz² approx) */
  curvature: number;
  /** Subtle highway superelevation banking angle in radians */
  bankAngle: number;
}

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
  s: number; // Cumulative arc length (m)
  t: number; // Normalized [0..1]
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

const ROAD_BASE_Y = 1.85;

/**
 * Real sweeping S-curve centerline for the main 32m 6-lane Coastal Boulevard.
 * Stays straight (x = 0) through the core pavilion & tunnel corridor (z ∈ [-35, 205])
 * so spawn, plaza, and tunnel align cleanly, then sweeps into realistic coastal bends.
 */
export function getBoulevardCenterX(z: number): number {
  const northEnv = smoothstep(-35, -155, z);
  const northWave =
    Math.sin((z + 35) * 0.0095) * -22 +
    Math.sin((z + 35) * 0.0042) * -8;

  const southEnv = smoothstep(205, 335, z);
  const southWave =
    Math.sin((z - 205) * 0.0092) * -26 +
    Math.sin((z - 205) * 0.0045) * 10;

  return northEnv * northWave + southEnv * southWave;
}

/** Analytical first derivative dx/dz of the curved boulevard */
export function getBoulevardSlope(z: number): number {
  const eps = 0.5;
  return (getBoulevardCenterX(z + eps) - getBoulevardCenterX(z - eps)) / (2 * eps);
}

/** Full tangent/normal/banking frame for the main curved boulevard at world Z */
export function getBoulevardFrame(z: number): RoadFrame {
  const x = getBoulevardCenterX(z);
  const eps = 1.0;
  const xPrev = getBoulevardCenterX(z - eps);
  const xNext = getBoulevardCenterX(z + eps);
  const dxdz = (xNext - xPrev) / (2 * eps);
  const d2xdz2 = (xNext - 2 * x + xPrev) / (eps * eps);

  const len = Math.hypot(dxdz, 1);
  const tx = dxdz / len;
  const tz = 1 / len;
  // Right-hand perpendicular vector pointing +X when dxdz === 0
  const nx = tz;
  const nz = -tx;
  const yaw = Math.atan2(dxdz, 1);

  // Subtle highway curve banking (superelevation) leveled cleanly at cross streets & bridge mouths
  const curvature = d2xdz2 / Math.pow(1 + dxdz * dxdz, 1.5);
  const crossMod = Math.abs((((z + 80) % 160) + 160) % 160 - 80);
  const crossLevel = smoothstep(10, 32, crossMod);
  const rampLevel =
    smoothstep(8, 28, Math.abs(z + 200)) * smoothstep(8, 28, Math.abs(z - 270));
  const bankAngle = clamp(curvature * 14, -0.048, 0.048) * crossLevel * rampLevel;

  return { x, z, tx, tz, nx, nz, yaw, curvature, bankAngle };
}

/** Signed lateral offset from curved boulevard centerline (+ = east/right when facing +Z) */
export function getBoulevardLateralOffset(x: number, z: number): number {
  const f = getBoulevardFrame(z);
  return (x - f.x) * f.nx + (z - f.z) * f.nz;
}

/** Subtle banked surface elevation on the curved boulevard */
export function getBoulevardSurfaceY(x: number, z: number): number {
  const f = getBoulevardFrame(z);
  const lat = clamp((x - f.x) * f.nx + (z - f.z) * f.nz, -WORLD_CONFIG.roadWidthMain * 0.5, WORLD_CONFIG.roadWidthMain * 0.5);
  return ROAD_BASE_Y + WORLD_CONFIG.roadHeightOffset + lat * Math.sin(f.bankAngle);
}

/** Catmull-Rom 1D/3D interpolation for pure worker-safe curved bridge splines */
function catmullRom3(
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  t: number,
): [number, number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  const interp = (a: number, b: number, c: number, d: number) =>
    0.5 *
    (2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3);
  return [
    interp(p0[0], p1[0], p2[0], p3[0]),
    interp(p0[1], p1[1], p2[1], p3[1]),
    interp(p0[2], p1[2], p2[2], p3[2]),
  ];
}

function sampleBridgeSpline(
  controlPoints: [number, number, number][],
  numSamples: number,
  width: number,
  id: string,
  name: string,
  style: BridgeStyle,
): CurvedBridgeSpec {
  const rawPts: [number, number, number][] = [];
  const segs = controlPoints.length - 1;

  for (let i = 0; i <= numSamples; i++) {
    const u = (i / numSamples) * segs;
    const segIdx = Math.min(segs - 1, Math.floor(u));
    const localT = u - segIdx;
    const p0 = controlPoints[Math.max(0, segIdx - 1)];
    const p1 = controlPoints[segIdx];
    const p2 = controlPoints[segIdx + 1];
    const p3 = controlPoints[Math.min(segs, segIdx + 2)];
    rawPts.push(catmullRom3(p0, p1, p2, p3, localT));
  }

  let s = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const samples: BridgeSample[] = [];

  for (let i = 0; i < rawPts.length; i++) {
    const prev = rawPts[Math.max(0, i - 1)];
    const curr = rawPts[i];
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];

    if (i > 0) {
      s += Math.hypot(curr[0] - prev[0], curr[1] - prev[1], curr[2] - prev[2]);
    }

    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const dz = next[2] - prev[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const horizLen = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;
    const nx = dz / horizLen;
    const nz = -dx / horizLen;
    const yaw = Math.atan2(dx, dz);
    const pitch = Math.atan2(dy, horizLen);

    // Subtle banking proportional to turn rate on curved bridges
    let bankAngle = 0;
    if (i > 0 && i < rawPts.length - 1 && style !== 'cable_stayed') {
      const a0 = Math.atan2(curr[0] - prev[0], curr[2] - prev[2]);
      const a1 = Math.atan2(next[0] - curr[0], next[2] - curr[2]);
      let dAng = a1 - a0;
      if (dAng > Math.PI) dAng -= Math.PI * 2;
      if (dAng < -Math.PI) dAng += Math.PI * 2;
      bankAngle = clamp(dAng * 1.15, -0.055, 0.055);
    }

    minX = Math.min(minX, curr[0] - width);
    maxX = Math.max(maxX, curr[0] + width);
    minZ = Math.min(minZ, curr[2] - width);
    maxZ = Math.max(maxZ, curr[2] + width);

    samples.push({
      x: curr[0],
      y: curr[1],
      z: curr[2],
      tx,
      ty,
      tz,
      nx,
      nz,
      yaw,
      pitch,
      bankAngle,
      s,
      t: i / (rawPts.length - 1),
      width,
    });
  }

  return { id, name, style, width, samples, totalLength: s, minX, maxX, minZ, maxZ };
}

function buildCoastalBridges(): CurvedBridgeSpec[] {
  const bridges: CurvedBridgeSpec[] = [];

  // 1. Main Coastal Cable-Stayed Bridge (x = 160, z = -125..125) with smooth gentle ramp transitions
  const mainStart = WORLD_CONFIG.bridgeStartZ;
  const mainEnd = WORLD_CONFIG.bridgeEndZ;
  const bx = WORLD_CONFIG.bridgeCenterX;
  const mainPts: [number, number, number][] = [];
  const mainSteps = 14;
  for (let i = 0; i <= mainSteps; i++) {
    const t = i / mainSteps;
    const z = lerp(mainStart, mainEnd, t);
    const archT = 1 - Math.abs(t - 0.5) * 2;
    const smoothRamp = smoothstep(0, 0.55, archT);
    const y = ROAD_BASE_Y + WORLD_CONFIG.roadHeightOffset + WORLD_CONFIG.bridgeDeckHeight * smoothRamp;
    mainPts.push([bx, y, z]);
  }
  bridges.push(
    sampleBridgeSpline(
      mainPts,
      40,
      WORLD_CONFIG.bridgeDeckWidth,
      'cable_stayed_main',
      'الجسر المعلق الساحلي',
      'cable_stayed',
    ),
  );

  // 2. North Bay Curved Flyover Bridge (evenly spaced smooth curve with level touchdown aprons)
  const nStartX = getBoulevardCenterX(-200);
  const northPts: [number, number, number][] = [
    [nStartX + 16.0, ROAD_BASE_Y + 0.06, -200],
    [nStartX + 35.0, ROAD_BASE_Y + 0.25, -210],
    [nStartX + 54.0, ROAD_BASE_Y + 3.0, -225],
    [nStartX + 74.0, ROAD_BASE_Y + 6.9, -238],
    [118.0, ROAD_BASE_Y + 7.6, -238],
    [136.0, ROAD_BASE_Y + 4.0, -223],
    [146.5, ROAD_BASE_Y + 0.45, -211],
    [bx - 8.5, ROAD_BASE_Y + 0.06, -200],
  ];
  bridges.push(
    sampleBridgeSpline(
      northPts,
      40,
      18,
      'north_bay_curve',
      'جسر الخليج الشمالي المنحني',
      'curved_viaduct',
    ),
  );

  // 3. South Bay Curved Arch Bridge (evenly spaced smooth arch loop with level touchdown aprons)
  const sStartX = getBoulevardCenterX(270);
  const southPts: [number, number, number][] = [
    [sStartX + 16.0, ROAD_BASE_Y + 0.06, 270],
    [sStartX + 36.0, ROAD_BASE_Y + 0.25, 281],
    [sStartX + 58.0, ROAD_BASE_Y + 3.0, 297],
    [sStartX + 82.0, ROAD_BASE_Y + 6.8, 309],
    [116.0, ROAD_BASE_Y + 7.4, 306],
    [134.0, ROAD_BASE_Y + 3.8, 287],
    [145.5, ROAD_BASE_Y + 0.42, 269],
    [bx - 8.5, ROAD_BASE_Y + 0.06, 254],
  ];
  bridges.push(
    sampleBridgeSpline(
      southPts,
      40,
      18,
      'south_bay_curve',
      'جسر القوس الجنوبي',
      'curved_arch',
    ),
  );

  return bridges;
}

export const COASTAL_BRIDGES: CurvedBridgeSpec[] = buildCoastalBridges();

export interface BridgeQueryHit {
  bridge: CurvedBridgeSpec;
  height: number;
  lateralDist: number;
  sample: BridgeSample;
}

/** Query the closest elevated bridge deck at (x, z), if within deck width */
export function queryBridgeAt(x: number, z: number, extraMargin = 0.8): BridgeQueryHit | null {
  let best: BridgeQueryHit | null = null;
  let bestDistSq = Infinity;

  for (const bridge of COASTAL_BRIDGES) {
    if (x < bridge.minX - extraMargin || x > bridge.maxX + extraMargin) continue;
    if (z < bridge.minZ - extraMargin || z > bridge.maxZ + extraMargin) continue;

    const halfW = bridge.width * 0.5 + extraMargin;
    const samples = bridge.samples;
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + abz * abz;
      if (abLenSq < 1e-4) continue;
      const proj = clamp(((x - a.x) * abx + (z - a.z) * abz) / abLenSq, 0, 1);
      const px = a.x + abx * proj;
      const pz = a.z + abz * proj;
      const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);

      if (dSq <= halfW * halfW && dSq < bestDistSq) {
        bestDistSq = dSq;
        const y = lerp(a.y, b.y, proj);
        const bank = lerp(a.bankAngle, b.bankAngle, proj);
        const nx = lerp(a.nx, b.nx, proj);
        const nz = lerp(a.nz, b.nz, proj);
        const signedLat = (x - px) * nx + (z - pz) * nz;
        const bankedY = y + signedLat * Math.sin(bank);
        best = {
          bridge,
          height: bankedY,
          lateralDist: Math.sqrt(dSq),
          sample: proj < 0.5 ? a : b,
        };
      }
    }
  }

  return best;
}

/** Check if (x, z) is near any bridge deck/ramp (for clearing buildings/trees) */
export function isNearAnyBridge(x: number, z: number, pad = 6): boolean {
  return queryBridgeAt(x, z, pad) !== null;
}
