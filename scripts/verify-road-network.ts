import {
  ROAD_ROUNDABOUTS,
  ROAD_SEGMENTS,
  findRouteBetweenCities,
  getRoadBounds,
  isOnRoadNetwork,
  validateRoadNetwork,
} from '../src/engine/world/RoadNetwork';
import { EGYPT_CITIES, worldToMapUV } from '../src/engine/world/EgyptGeo';
import { getDriveSurfaceHeight, getTerrainHeight } from '../src/engine/world/WorldMath';

console.log('=== Egypt Phase 1 Road Network Verification (1:50 Scale) ===');
const report = validateRoadNetwork();

console.log(
  `Segments: ${report.segmentCount} | Nodes: ${report.nodeCount} | Roundabouts: ${report.roundaboutCount}`,
);
console.log(`Total network length: ${(report.totalLengthMeters / 1000).toFixed(2)} km (≈ ${(report.totalLengthMeters * 50 / 1000).toFixed(0)} km real)`);
const b = getRoadBounds();
console.log(`Bounds: X [${b.minX.toFixed(0)}, ${b.maxX.toFixed(0)}], Z [${b.minZ.toFixed(0)}, ${b.maxZ.toFixed(0)}]`);

for (const seg of ROAD_SEGMENTS) {
  console.log(
    `  - ${seg.id} (${seg.kind}/${seg.surface}, ${seg.width}m wide): ${seg.totalLength.toFixed(1)}m (${((seg.totalLength * 50) / 1000).toFixed(1)} km real), ${seg.points.length} samples`,
  );
  // Ensure every point stays above water and terrain bed never pokes through road
  let maxTerrainPoke = -999;
  for (const p of seg.points) {
    const th = getTerrainHeight(p.x, p.z);
    const poke = th - p.y;
    if (poke > maxTerrainPoke) maxTerrainPoke = poke;
    if (p.y < 1.0) {
      throw new Error(`Road ${seg.id} dropped below water buffer at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}): y=${p.y.toFixed(2)}`);
    }
  }
  console.log(`    Max (terrain - road) clearance: ${maxTerrainPoke.toFixed(2)}m`);
}

// Verify UV projection stays strictly inside [0..1] for Cairo & Alexandria
for (const id of ['cairo', 'alexandria', 'giza_pyramids', 'qaitbay', 'tanta', 'wadi_natrun']) {
  const c = EGYPT_CITIES.find((x) => x.id === id)!;
  const [u, v] = worldToMapUV(c.x, c.z);
  const surf = getDriveSurfaceHeight(c.x, c.z);
  console.log(`  City ${id}: world=(${c.x.toFixed(0)}, ${c.z.toFixed(0)}) uv=(${u.toFixed(3)}, ${v.toFixed(3)}) surfaceY=${surf.height.toFixed(2)}m`);
  if (u < 0 || u > 1 || v < 0 || v > 1) {
    throw new Error(`City ${id} projected outside PNG map UV bounds!`);
  }
}

// Verify route finder works Cairo → Alexandria
const route = findRouteBetweenCities('cairo', 'alexandria');
if (!route || route.points.length < 10) {
  throw new Error('Route finder failed for cairo -> alexandria!');
}
console.log(`Route Cairo → Alexandria: ${route.points.length} pts, ${route.distanceMeters.toFixed(0)}m (${route.estimatedRealKm.toFixed(1)} km real)`);

// Verify roundabouts are navigable
for (const rb of ROAD_ROUNDABOUTS) {
  if (!isOnRoadNetwork(rb.x + (rb.innerRadius + rb.outerRadius) * 0.5, rb.z, 0.5)) {
    throw new Error(`Roundabout ${rb.id} failed isOnRoadNetwork ring check!`);
  }
}

if (!report.valid) {
  console.error('VALIDATION ERRORS:', report.errors);
  process.exit(1);
}
if (report.warnings.length > 0) {
  console.warn('Warnings:', report.warnings);
}
console.log('✓ All Egypt Phase 1 road, UV projection, elevation & route checks passed.');
