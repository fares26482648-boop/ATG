import * as THREE from 'three';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  paintMaterial: THREE.MeshPhysicalMaterial;
  wheelPivots: THREE.Group[]; // steer pivots (front 0,1; rear 2,3)
  wheelMeshes: THREE.Group[]; // rolling wheels
  steeringWheel: THREE.Group;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  leftBlinkerMat: THREE.MeshStandardMaterial;
  rightBlinkerMat: THREE.MeshStandardMaterial;
  headlightSpotL: THREE.SpotLight;
  headlightSpotR: THREE.SpotLight;
  contactShadow: THREE.Mesh;
  dispose: () => void;
}

/**
 * Builds a high-detail composite multi-part coastal GT coupe:
 * - Sculpted beveled side-profile chassis (ExtrudeGeometry)
 * - Fastback cabin canopy with dark tinted optical glass
 * - Interior cockpit dashboard + rotating steering wheel (for Cockpit Cam)
 * - Split front intake grille, headlights, brake/tail lamps, amber turn signals
 * - Side mirrors, sculpted ducktail wing, rear diffuser & twin chrome exhausts
 * - 4 articulated wheels (tire + machined alloy rim + brake disc + caliper)
 */
export function buildCoastalGTCoupe(
  colorHex: string,
  contactShadowTex: THREE.CanvasTexture,
  isTraffic = false,
): VehicleRig {
  const root = new THREE.Group();
  root.name = isTraffic ? 'TrafficSedan' : 'PlayerCoastalGT';
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.45,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.58, metalness: 0.35 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9e0e6, roughness: 0.14, metalness: 0.95, envMapIntensity: 1.5 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f1f2b,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.78,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x191b1f, roughness: 0.9, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd4, roughness: 0.22, metalness: 0.88 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xd64a38, roughness: 0.35, metalness: 0.45 });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x262320, roughness: 0.82, metalness: 0.08 });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffe6b0,
    emissiveIntensity: 0.25,
    roughness: 0.15,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xa11a1a,
    emissive: 0xff2b1f,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });
  const leftBlinkerMat = new THREE.MeshStandardMaterial({
    color: 0x9c6514,
    emissive: 0xff9f1a,
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });
  const rightBlinkerMat = leftBlinkerMat.clone();

  // 1. Primary sculpted side-profile body extruded along X
  const profile = new THREE.Shape();
  profile.moveTo(-2.15, 0.22); // rear bottom
  profile.lineTo(2.12, 0.22);  // front bottom splitter
  profile.lineTo(2.22, 0.48);  // front bumper nose
  profile.quadraticCurveTo(2.18, 0.72, 1.85, 0.78); // nose curve
  profile.lineTo(0.85, 0.86);  // hood slope
  profile.lineTo(0.05, 1.32);  // raked windshield base
  profile.lineTo(-0.78, 1.32); // fastback roof top
  profile.quadraticCurveTo(-1.35, 1.24, -1.85, 0.94); // rear window slope
  profile.lineTo(-2.20, 0.88); // rear deck
  profile.lineTo(-2.24, 0.42); // rear bumper
  profile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.78,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  bodyGeo.translate(0, 0, -0.89);
  bodyGeo.rotateY(Math.PI / 2); // Align nose toward -Z (forward)
  const mainBody = new THREE.Mesh(bodyGeo, paintMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bodyGroup.add(mainBody);

  // 2. Dark lower aerodynamic skirts, splitter & rear diffuser
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.18, 4.18), trimMat);
  skirt.position.set(0, 0.24, 0.02);
  bodyGroup.add(skirt);

  const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.07, 0.36), trimMat);
  frontSplitter.position.set(0, 0.19, -2.14);
  bodyGroup.add(frontSplitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.26, 0.1), trimMat);
  grille.position.set(0, 0.48, -2.23);
  bodyGroup.add(grille);

  const grilleTrim = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.03, 0.11), chromeMat);
  grilleTrim.position.set(0, 0.61, -2.235);
  bodyGroup.add(grilleTrim);

  // 3. Tinted greenhouse windshield & side windows
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.48, 0.92), glassMat);
  windshield.position.set(0, 1.07, -0.35);
  windshield.rotation.x = 0.68;
  bodyGroup.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.44, 0.96), glassMat);
  rearGlass.position.set(0, 1.09, 1.15);
  rearGlass.rotation.x = -0.46;
  bodyGroup.add(rearGlass);

  const sideWindowGeo = new THREE.BoxGeometry(1.78, 0.32, 1.48);
  const sideGlass = new THREE.Mesh(sideWindowGeo, glassMat);
  sideGlass.position.set(0, 1.09, 0.38);
  bodyGroup.add(sideGlass);

  // 4. Sculpted rear spoiler wing & twin chrome exhausts
  const wingDeck = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.06, 0.28), trimMat);
  wingDeck.position.set(0, 1.07, 2.02);
  wingDeck.castShadow = true;
  bodyGroup.add(wingDeck);

  for (const sx of [-0.55, 0.55]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.16), trimMat);
    strut.position.set(sx, 0.96, 2.0);
    bodyGroup.add(strut);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.26, 12), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(sx * 0.85, 0.28, 2.22);
    bodyGroup.add(pipe);
  }

  // 5. Side mirrors
  for (const sx of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.14), paintMat);
    mirror.position.set(sx * 1.04, 0.88, -0.58);
    mirror.castShadow = true;
    bodyGroup.add(mirror);
  }

  // 6. Headlights, taillights & turn signals
  const hlGeo = new THREE.BoxGeometry(0.42, 0.12, 0.1);
  const blGeo = new THREE.BoxGeometry(0.16, 0.11, 0.1);
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(sx * 0.66, 0.66, -2.20);
    bodyGroup.add(hl);

    const tl = new THREE.Mesh(hlGeo, taillightMat);
    tl.position.set(sx * 0.66, 0.72, 2.23);
    bodyGroup.add(tl);

    const bMat = sx < 0 ? leftBlinkerMat : rightBlinkerMat;
    const frontBlink = new THREE.Mesh(blGeo, bMat);
    frontBlink.position.set(sx * 0.89, 0.62, -2.18);
    const rearBlink = new THREE.Mesh(blGeo, bMat);
    rearBlink.position.set(sx * 0.89, 0.68, 2.22);
    bodyGroup.add(frontBlink, rearBlink);
  }

  // 7. Interior dashboard & rotatable steering wheel (for Cockpit camera)
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.34, 0.96, -0.44);
  if (!isTraffic) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.28, 0.42), interiorMat);
    dash.position.set(0, 0.88, -0.62);
    bodyGroup.add(dash);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 20), trimMat);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.02), chromeMat);
    steeringWheel.add(rim, spoke);
    steeringWheel.rotation.x = -0.35;
    bodyGroup.add(steeringWheel);
  }

  // 8. Real headlight SpotLights (only for player car to keep shader cost lean)
  const headlightSpotL = new THREE.SpotLight(0xfff0d0, 0, 58, Math.PI / 6.5, 0.55, 1.5);
  const headlightSpotR = new THREE.SpotLight(0xfff0d0, 0, 58, Math.PI / 6.5, 0.55, 1.5);
  if (!isTraffic) {
    headlightSpotL.position.set(-0.65, 0.68, -2.25);
    headlightSpotL.target.position.set(-0.85, 0.0, -24);
    headlightSpotR.position.set(0.65, 0.68, -2.25);
    headlightSpotR.target.position.set(0.85, 0.0, -24);
    bodyGroup.add(headlightSpotL, headlightSpotL.target, headlightSpotR, headlightSpotR.target);
  }

  // 9. Four articulated multi-part wheels
  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  const wheelOffsets: [number, number, number][] = [
    [-0.92, 0.36, -1.36],
    [0.92, 0.36, -1.36],
    [-0.92, 0.36, 1.38],
    [0.92, 0.36, 1.38],
  ];

  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.27, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.285, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.3, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.295, 0.045, 0.42);
  const discGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.06, 14);
  discGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.08, 0.14, 0.09);

  wheelOffsets.forEach(([x, y, z]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    const hub = new THREE.Mesh(hubGeo, trimMat);
    spinGroup.add(tire, rim, hub);
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.x = (s / 3) * Math.PI;
      spinGroup.add(spoke);
    }

    const disc = new THREE.Mesh(discGeo, chromeMat);
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(x < 0 ? 0.06 : -0.06, 0.08, 0.12);

    pivot.add(spinGroup, disc, caliper);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelMeshes.push(spinGroup);
  });

  // 10. Grounded radial contact shadow beneath chassis
  const shadowGeo = new THREE.PlaneGeometry(2.65, 5.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.58,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  const dispose = () => {
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    paintMat.dispose();
    trimMat.dispose();
    chromeMat.dispose();
    glassMat.dispose();
    tireMat.dispose();
    rimMat.dispose();
    caliperMat.dispose();
    interiorMat.dispose();
    headlightMat.dispose();
    taillightMat.dispose();
    leftBlinkerMat.dispose();
    rightBlinkerMat.dispose();
    shadowMat.dispose();
  };

  return {
    root,
    bodyGroup,
    paintMaterial: paintMat,
    wheelPivots,
    wheelMeshes,
    steeringWheel,
    headlightMat,
    taillightMat,
    leftBlinkerMat,
    rightBlinkerMat,
    headlightSpotL,
    headlightSpotR,
    contactShadow,
    dispose,
  };
}
