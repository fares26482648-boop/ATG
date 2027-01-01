import * as THREE from 'three';
import { VehicleRig } from './VehicleModelBuilder';

export type EgyptTrafficKind = 'sedan' | 'microbus' | 'truck' | 'tuktuk';

function makeDummySpot(): THREE.SpotLight {
  const s = new THREE.SpotLight(0xfff4d6, 0, 28, Math.PI / 5, 0.4, 1.5);
  return s;
}

function makeContactShadow(tex: THREE.CanvasTexture, w: number, l: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, l);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.02;
  return mesh;
}

function buildWheelRig(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
): { pivot: THREE.Group; mesh: THREE.Group } {
  const pivot = new THREE.Group();
  const roll = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  roll.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.03, 8), rimMat);
  rim.rotation.z = Math.PI / 2;
  roll.add(rim);
  pivot.add(roll);
  return { pivot, mesh: roll };
}

/**
 * Builds the signature lifted F-150 Raptor R off-road super-truck returning the exact VehicleRig interface.
 */
export function buildRaptorR(
  colorHex: string,
  contactShadowTex: THREE.CanvasTexture,
  isAI = false,
): VehicleRig {
  const root = new THREE.Group();
  root.name = isAI ? 'AIRaptorR' : 'PlayerRaptorR';
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex || '#c2410c'),
    metalness: 0.58,
    roughness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const matteBlack = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.85, metalness: 0.15 });
  const gunmetal = new THREE.MeshStandardMaterial({ color: 0x3f4752, roughness: 0.35, metalness: 0.8 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1620,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.82,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.96, metalness: 0.02 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e7,
    emissive: 0xffe4a8,
    emissiveIntensity: 0.45,
  });
  const amberDRLMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.8,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xb91c1c,
    emissiveIntensity: 0.55,
  });
  const leftBlinkerMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const rightBlinkerMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0 });

  // Heavy lifted steel chassis skid frame
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.38, 5.45), matteBlack);
  frame.position.set(0, 0.62, 0);
  frame.castShadow = true;
  bodyGroup.add(frame);

  // Lower body shell (wide Raptor fenders & pickup proportions)
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.66, 5.5), paintMat);
  lowerBody.position.set(0, 1.08, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  bodyGroup.add(lowerBody);

  // Vented hood power dome scoop
  const scoop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.16, 1.38), matteBlack);
  scoop.position.set(0, 1.44, 1.55);
  bodyGroup.add(scoop);

  // Crew Cab greenhouse
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.78, 2.38), paintMat);
  cab.position.set(0, 1.76, 0.35);
  cab.castShadow = true;
  bodyGroup.add(cab);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.58, 0.12), glassMat);
  windshield.position.set(0, 1.74, 1.52);
  windshield.rotation.x = -0.22;
  bodyGroup.add(windshield);

  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.46, 1.92), glassMat);
  sideGlass.position.set(0, 1.78, 0.35);
  bodyGroup.add(sideGlass);

  // Pickup bed liner + aggressive sport roll bar + roof LED light bar
  const bedLiner = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.14, 2.0), matteBlack);
  bedLiner.position.set(0, 1.40, -1.68);
  bodyGroup.add(bedLiner);

  for (const sx of [-0.9, 0.9]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.68, 0.12), gunmetal);
    bar.position.set(sx, 1.75, -0.88);
    bodyGroup.add(bar);
    const diag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 1.05), gunmetal);
    diag.position.set(sx, 1.74, -1.36);
    diag.rotation.x = -0.45;
    bodyGroup.add(diag);
  }
  const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.12, 0.12), gunmetal);
  crossBar.position.set(0, 2.06, -0.88);
  bodyGroup.add(crossBar);

  // Iconic wide matte-black Raptor grille + 3 amber marker lights
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.44, 0.18), matteBlack);
  grille.position.set(0, 1.12, 2.76);
  bodyGroup.add(grille);

  for (const ox of [-0.34, 0, 0.34]) {
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.08), amberDRLMat);
    marker.position.set(ox, 1.32, 2.86);
    bodyGroup.add(marker);
  }

  // Front steel off-road bumper & aluminum bash skidplate
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.32, 0.34), matteBlack);
  bumper.position.set(0, 0.72, 2.78);
  bodyGroup.add(bumper);
  const skid = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.12, 0.65), gunmetal);
  skid.position.set(0, 0.50, 2.55);
  skid.rotation.x = -0.35;
  bodyGroup.add(skid);

  // Headlights, taillights & amber blinkers
  for (const sx of [-0.88, 0.88]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.1), headlightMat);
    hl.position.set(sx, 1.14, 2.78);
    bodyGroup.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.1), taillightMat);
    tl.position.set(sx, 1.12, -2.76);
    bodyGroup.add(tl);
    const bl = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.1, 0.08),
      sx < 0 ? leftBlinkerMat : rightBlinkerMat,
    );
    bl.position.set(sx * 1.15, 1.46, 0.95);
    bodyGroup.add(bl);
  }

  // Flared matte-black Raptor wheel arch fenders
  const wheelCoords: [number, number][] = [
    [-1.12, 1.72],
    [1.12, 1.72],
    [-1.12, -1.68],
    [1.12, -1.68],
  ];
  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];

  for (const [wx, wz] of wheelCoords) {
    const flare = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 1.12), matteBlack);
    flare.position.set(wx * 0.98, 1.05, wz);
    bodyGroup.add(flare);

    const w = buildWheelRig(0.46, 0.34, tireMat, gunmetal);
    w.pivot.position.set(wx, 0.46, wz);
    root.add(w.pivot);
    wheelPivots.push(w.pivot);
    wheelMeshes.push(w.mesh);
  }

  // Interior steering wheel
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.48, 1.54, 1.1);
  const swRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 16), matteBlack);
  steeringWheel.add(swRing);
  bodyGroup.add(steeringWheel);

  // Dual headlight spotlights (enabled for player rig)
  const headlightSpotL = makeDummySpot();
  const headlightSpotR = makeDummySpot();
  headlightSpotL.position.set(-0.82, 1.12, 2.8);
  headlightSpotL.target.position.set(-0.82, 0.3, 18);
  headlightSpotR.position.set(0.82, 1.12, 2.8);
  headlightSpotR.target.position.set(0.82, 0.3, 18);
  if (!isAI) {
    bodyGroup.add(headlightSpotL, headlightSpotL.target, headlightSpotR, headlightSpotR.target);
  }

  const contactShadow = makeContactShadow(contactShadowTex, 2.85, 6.2);
  root.add(contactShadow);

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
    dispose: () => {
      paintMat.dispose();
      matteBlack.dispose();
      gunmetal.dispose();
      glassMat.dispose();
      tireMat.dispose();
      headlightMat.dispose();
      amberDRLMat.dispose();
      taillightMat.dispose();
      leftBlinkerMat.dispose();
      rightBlinkerMat.dispose();
    },
  };
}

/**
 * Lightweight distinct Egyptian traffic rigs:
 * - sedan (ملاكي)
 * - microbus (ميكروباص أبيض/أزرق)
 * - truck (نقل ثقيل)
 * - tuktuk (توك توك أصفر وأسود داخل القرى فقط)
 */
export function buildEgyptianTrafficVehicle(
  kind: EgyptTrafficKind,
  colorHex: string,
  contactShadowTex: THREE.CanvasTexture,
): VehicleRig {
  const root = new THREE.Group();
  root.name = `EgyptTraffic_${kind}`;
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    metalness: kind === 'tuktuk' ? 0.25 : 0.45,
    roughness: 0.4,
    clearcoat: 0.65,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f1f2d, roughness: 0.15, metalness: 0.4 });
  const blueStripe = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.6 });
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff8e7, emissive: 0xffe4a8, emissiveIntensity: 0.4 });
  const taillightMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.4 });
  const leftBlinkerMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const rightBlinkerMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0 });

  let wheelCoords: [number, number][] = [];
  let wheelR = 0.34;
  let shadowW = 2.1;
  let shadowL = 4.6;

  if (kind === 'microbus') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.98, 1.48, 4.95), paintMat);
    body.position.set(0, 1.05, 0);
    body.castShadow = true;
    bodyGroup.add(body);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.24, 4.98), blueStripe);
    stripe.position.set(0, 0.92, 0);
    bodyGroup.add(stripe);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.01, 0.52, 4.1), glassMat);
    win.position.set(0, 1.42, 0.12);
    bodyGroup.add(win);
    wheelCoords = [[-0.96, 1.55], [0.96, 1.55], [-0.96, -1.55], [0.96, -1.55]];
    wheelR = 0.36;
    shadowW = 2.4;
    shadowL = 5.4;
  } else if (kind === 'truck') {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.25, 2.1, 2.3), paintMat);
    cab.position.set(0, 1.55, 2.15);
    cab.castShadow = true;
    bodyGroup.add(cab);
    const cabWin = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.72, 0.16), glassMat);
    cabWin.position.set(0, 1.95, 3.25);
    bodyGroup.add(cabWin);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.65, 5.4), darkMat);
    cargo.position.set(0, 1.88, -1.8);
    cargo.castShadow = true;
    bodyGroup.add(cargo);
    wheelCoords = [[-1.12, 2.0], [1.12, 2.0], [-1.12, -2.5], [1.12, -2.5]];
    wheelR = 0.48;
    shadowW = 2.9;
    shadowL = 8.4;
  } else if (kind === 'tuktuk') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.55, 2.25), darkMat);
    base.position.set(0, 0.48, 0);
    bodyGroup.add(base);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.95, 1.65), paintMat);
    cabin.position.set(0, 1.15, -0.2);
    cabin.castShadow = true;
    bodyGroup.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.18, 2.0), darkMat);
    roof.position.set(0, 1.66, -0.1);
    bodyGroup.add(roof);
    wheelCoords = [[0, 0.95], [0, 0.95], [-0.62, -0.82], [0.62, -0.82]];
    wheelR = 0.24;
    shadowW = 1.5;
    shadowL = 2.6;
  } else {
    // Classic Egyptian sedan (ملاكي)
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.58, 4.4), paintMat);
    lower.position.set(0, 0.65, 0);
    lower.castShadow = true;
    bodyGroup.add(lower);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.56, 2.2), paintMat);
    cabin.position.set(0, 1.16, -0.15);
    bodyGroup.add(cabin);
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.69, 0.4, 1.95), glassMat);
    win.position.set(0, 1.16, -0.15);
    bodyGroup.add(win);
    wheelCoords = [[-0.92, 1.38], [0.92, 1.38], [-0.92, -1.32], [0.92, -1.32]];
    wheelR = 0.33;
  }

  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  for (const [wx, wz] of wheelCoords) {
    const w = buildWheelRig(wheelR, 0.22, tireMat, rimMat);
    w.pivot.position.set(wx, wheelR, wz);
    root.add(w.pivot);
    wheelPivots.push(w.pivot);
    wheelMeshes.push(w.mesh);
  }

  const steeringWheel = new THREE.Group();
  const contactShadow = makeContactShadow(contactShadowTex, shadowW, shadowL);
  root.add(contactShadow);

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
    headlightSpotL: makeDummySpot(),
    headlightSpotR: makeDummySpot(),
    contactShadow,
    dispose: () => {
      paintMat.dispose();
      darkMat.dispose();
      glassMat.dispose();
      blueStripe.dispose();
      tireMat.dispose();
      rimMat.dispose();
      headlightMat.dispose();
      taillightMat.dispose();
      leftBlinkerMat.dispose();
      rightBlinkerMat.dispose();
    },
  };
}
