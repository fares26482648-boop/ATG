import * as THREE from 'three';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { EGYPT_CITY_MAP } from './EgyptGeo';
import { ROAD_BASE_Y } from './RoadNetwork';
import { getTerrainHeight } from './WorldMath';

/**
 * Builds Egypt's iconic Phase 1 architectural landmarks procedurally with crisp silhouettes,
 * warm limestone/sandstone PBR materials, night beacons, and solid Rapier colliders:
 * - Giza Pyramids (Khufu, Khafre with smooth cap, Menkaure) + Great Sphinx
 * - Cairo Tower (Gezira Island lattice tower + crown + aviation beacon)
 * - Qaitbay Citadel (Alexandria coastal limestone fortress & breakwater)
 */
export class EgyptLandmarksBuilder {
  public readonly group = new THREE.Group();
  private materials: MaterialLibrary;
  private physics: PhysicsWorld;
  private beaconMesh: THREE.Mesh | null = null;
  private elapsed = 0;

  constructor(materials: MaterialLibrary, physics: PhysicsWorld) {
    this.materials = materials;
    this.physics = physics;
    this.group.name = 'EgyptPhase1Landmarks';

    this.buildGizaPyramidsAndSphinx();
    this.buildCairoTower();
    this.buildQaitbayCitadel();
  }

  private buildGizaPyramidsAndSphinx(): void {
    const giza = EGYPT_CITY_MAP.giza_pyramids;
    const baseY = ROAD_BASE_Y + 0.5;
    const gizaGroup = new THREE.Group();
    gizaGroup.name = 'Landmark_GizaPyramids';

    // Stepped helper: smooth 4-sided pyramid + optional limestone casing cap
    const makePyramid = (
      x: number,
      z: number,
      baseSize: number,
      height: number,
      hasCap = false,
      name = 'pyramid',
    ) => {
      const radius = baseSize / Math.SQRT2;
      const geo = new THREE.ConeGeometry(radius, height, 4);
      geo.rotateY(Math.PI / 4);
      const mesh = new THREE.Mesh(geo, this.materials.pyramidStone);
      mesh.position.set(x, baseY + height * 0.5 - 0.5, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = name;
      gizaGroup.add(mesh);

      if (hasCap) {
        const capH = height * 0.24;
        const capR = radius * 0.24;
        const capGeo = new THREE.ConeGeometry(capR, capH, 4);
        capGeo.rotateY(Math.PI / 4);
        const cap = new THREE.Mesh(capGeo, this.materials.limestone);
        cap.position.set(x, baseY + height - capH * 0.5 - 0.45, z);
        cap.castShadow = true;
        gizaGroup.add(cap);
      }

      // Low wide collider footprint prevents driving inside the pyramid base
      this.physics.addChunkBox(
        'egypt_landmarks',
        x,
        baseY + 8,
        z,
        baseSize * 0.46,
        9,
        baseSize * 0.46,
        0,
        0.7,
        0.1,
      );
    };

    // Great Pyramid of Khufu (خوفو)
    makePyramid(giza.x - 42, giza.z + 52, 92, 62, false, 'Pyramid_Khufu');
    // Pyramid of Khafre (خفرع) with smooth original limestone cap
    makePyramid(giza.x - 118, giza.z + 105, 84, 58, true, 'Pyramid_Khafre');
    // Pyramid of Menkaure (منقرع)
    makePyramid(giza.x - 178, giza.z + 148, 48, 34, false, 'Pyramid_Menkaure');

    // Great Sphinx of Giza (أبو الهول) facing East (+X) toward Cairo & rising sun
    const sx = giza.x + 28;
    const sz = giza.z + 40;
    const sphinxGroup = new THREE.Group();
    sphinxGroup.position.set(sx, baseY, sz);
    sphinxGroup.rotation.y = Math.PI * 0.5;

    const body = new THREE.Mesh(new THREE.BoxGeometry(10, 7.5, 22), this.materials.pyramidStone);
    body.position.set(0, 3.75, 0);
    body.castShadow = true;
    sphinxGroup.add(body);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(10.8, 9.5, 8), this.materials.pyramidStone);
    chest.position.set(0, 4.8, 9);
    chest.castShadow = true;
    sphinxGroup.add(chest);

    // Front paws
    for (const side of [-3.3, 3.3]) {
      const paw = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 11), this.materials.limestone);
      paw.position.set(side, 1.1, 14);
      paw.castShadow = true;
      sphinxGroup.add(paw);
    }

    // Head + Nemes headdress
    const headdress = new THREE.Mesh(new THREE.ConeGeometry(5.6, 8.2, 4), this.materials.limestone);
    headdress.rotation.y = Math.PI / 4;
    headdress.scale.set(1.15, 1.0, 0.85);
    headdress.position.set(0, 12.2, 8.8);
    headdress.castShadow = true;
    sphinxGroup.add(headdress);

    const face = new THREE.Mesh(new THREE.BoxGeometry(3.8, 4.6, 3.2), this.materials.pyramidStone);
    face.position.set(0, 11.4, 11.1);
    sphinxGroup.add(face);

    gizaGroup.add(sphinxGroup);
    this.physics.addChunkBox('egypt_landmarks', sx, baseY + 4, sz, 11, 5, 6.5, 0, 0.6, 0.1);

    this.group.add(gizaGroup);
  }

  private buildCairoTower(): void {
    const tower = EGYPT_CITY_MAP.cairo_tower;
    const baseY = ROAD_BASE_Y;
    const tGroup = new THREE.Group();
    tGroup.name = 'Landmark_CairoTower';
    tGroup.position.set(tower.x, baseY, tower.z - 28);

    // Stepped stone pedestal base
    const base = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 10.5, 6, 16), this.materials.limestone);
    base.position.y = 3;
    base.castShadow = true;
    base.receiveShadow = true;
    tGroup.add(base);

    // Iconic lotus-inspired tapered fluted concrete shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 4.3, 62, 16, 1, false), this.materials.limestone);
    shaft.position.y = 36;
    shaft.castShadow = true;
    tGroup.add(shaft);

    // Lattice collar ribs for unmistakable Cairo Tower silhouette
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.45, 61, 0.6), this.materials.concrete);
      rib.position.set(Math.cos(ang) * 5.05, 36, Math.sin(ang) * 5.05);
      rib.rotation.y = -ang;
      tGroup.add(rib);
    }

    // Flared lotus crown & observation deck
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 5.2, 9.5, 16), this.materials.limestone);
    crown.position.y = 70.5;
    crown.castShadow = true;
    tGroup.add(crown);

    const glassRing = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 8.6, 2.8, 16), this.materials.glassTowers[0]);
    glassRing.position.y = 73.2;
    tGroup.add(glassRing);

    const dome = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 8.2, 4.5, 16), this.materials.concrete);
    dome.position.y = 77.2;
    tGroup.add(dome);

    // Spire & blinking red aviation beacon
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.55, 14, 8), this.materials.guardrailMetal);
    spire.position.y = 85;
    tGroup.add(spire);

    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff2d20,
      emissiveIntensity: 2.5,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 10), beaconMat);
    beacon.position.y = 92.5;
    this.beaconMesh = beacon;
    tGroup.add(beacon);

    this.physics.addChunkBox('egypt_landmarks', tower.x, baseY + 18, tower.z - 28, 7.5, 18, 7.5, 0, 0.6, 0.1);
    this.group.add(tGroup);
  }

  private buildQaitbayCitadel(): void {
    const qait = EGYPT_CITY_MAP.qaitbay;
    const baseY = Math.max(ROAD_BASE_Y, getTerrainHeight(qait.x, qait.z));
    const qGroup = new THREE.Group();
    qGroup.name = 'Landmark_QaitbayCitadel';
    qGroup.position.set(qait.x - 16, baseY, qait.z - 28);

    // Outer coastal fortress wall platform
    const outerWall = new THREE.Mesh(new THREE.BoxGeometry(36, 9, 32), this.materials.limestone);
    outerWall.position.y = 4.5;
    outerWall.castShadow = true;
    outerWall.receiveShadow = true;
    qGroup.add(outerWall);

    // Four cylindrical corner bastion towers
    for (const sx of [-18, 18]) {
      for (const sz of [-16, 16]) {
        const bastion = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 12.5, 14), this.materials.limestone);
        bastion.position.set(sx, 6.25, sz);
        bastion.castShadow = true;
        qGroup.add(bastion);
      }
    }

    // Iconic central 3-story keep of Qaitbay
    const keep = new THREE.Mesh(new THREE.BoxGeometry(17, 20, 17), this.materials.pyramidStone);
    keep.position.y = 14.5;
    keep.castShadow = true;
    qGroup.add(keep);

    // Keep rooftop crenellations / dome parapet
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(18.2, 2.2, 18.2), this.materials.limestone);
    parapet.position.y = 24.8;
    qGroup.add(parapet);

    const upperTurret = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 6.5, 12), this.materials.limestone);
    upperTurret.position.y = 28.5;
    qGroup.add(upperTurret);

    // Coastal stone breakwater blocks stretching into the Mediterranean
    for (let i = 0; i < 6; i++) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(4.5 + (i % 2) * 1.4, 0), this.materials.rock);
      rock.position.set(22 + i * 7.5, -0.5, -6 - i * 4.2);
      rock.scale.set(1.4, 0.75, 1.1);
      rock.receiveShadow = true;
      qGroup.add(rock);
    }

    this.physics.addChunkBox(
      'egypt_landmarks',
      qait.x - 16,
      baseY + 8,
      qait.z - 28,
      19,
      10,
      17,
      0,
      0.7,
      0.1,
    );
    this.group.add(qGroup);
  }

  update(dt: number): void {
    this.elapsed += dt;
    if (this.beaconMesh) {
      const mat = this.beaconMesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = Math.sin(this.elapsed * 3.2) > 0.2 ? 3.8 : 0.4;
    }
  }

  dispose(): void {
    this.physics.removeChunkColliders('egypt_landmarks');
    if (this.beaconMesh) {
      (this.beaconMesh.material as THREE.Material).dispose();
    }
  }
}
