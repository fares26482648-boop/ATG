import * as THREE from 'three';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { ROAD_SEGMENTS, RoadPoint, RoadSegmentSpec } from './RoadNetwork';

/**
 * Procedural Egyptian highway furniture:
 * - Bilingual Arabic/English green overhead & roadside distance signs (CanvasTexture)
 * - Toll plazas (كمائن رسوم) with canopies, booths, and barrier arms
 * - Gas stations & highway rest stops (محطات بنزين واستراحات)
 */
export class EgyptRoadFurniture {
  public readonly group = new THREE.Group();
  private materials: MaterialLibrary;
  private physics: PhysicsWorld;
  private textures: THREE.CanvasTexture[] = [];
  private ownMaterials: THREE.Material[] = [];

  constructor(materials: MaterialLibrary, physics: PhysicsWorld) {
    this.materials = materials;
    this.physics = physics;
    this.group.name = 'EgyptRoadFurniture';

    this.buildHighwayFurniture();
  }

  private createSignTexture(arText: string, enText: string, bgColor = '#0d5e3a'): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Crisp white highway border
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    // Arabic top line
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 54px Cairo, Arial, sans-serif';
    ctx.fillText(arText, canvas.width / 2, 68);

    // English bottom line
    ctx.fillStyle = '#e2f1e8';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillText(enText, canvas.width / 2, 134);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(tex);
    return tex;
  }

  private findPointAtFrac(seg: RoadSegmentSpec, frac: number): RoadPoint {
    const idx = Math.min(seg.points.length - 1, Math.max(0, Math.floor(frac * (seg.points.length - 1))));
    return seg.points[idx];
  }

  private addOverheadSign(
    seg: RoadSegmentSpec,
    frac: number,
    arText: string,
    enText: string,
    bgColor = '#0d5e3a',
  ): void {
    const pt = this.findPointAtFrac(seg, frac);
    const halfSpan = seg.width * 0.5 + 2.2;
    const gantry = new THREE.Group();
    gantry.position.set(pt.x, pt.y, pt.z);
    gantry.rotation.y = pt.yaw;

    // Two steel support masts on outer shoulders
    for (const side of [-1, 1]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 9.2, 8), this.materials.guardrailMetal);
      mast.position.set(side * halfSpan, 4.6, 0);
      mast.castShadow = true;
      gantry.add(mast);
    }

    // Horizontal truss beam
    const beam = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + 1.2, 0.75, 0.75), this.materials.guardrailMetal);
    beam.position.set(0, 8.8, 0);
    gantry.add(beam);

    // Double-sided bilingual sign panel
    const tex = this.createSignTexture(arText, enText, bgColor);
    const signMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.45,
      metalness: 0.1,
    });
    this.ownMaterials.push(signMat);

    const panelGeo = new THREE.PlaneGeometry(Math.min(14, seg.width * 0.65), 4.2);
    const front = new THREE.Mesh(panelGeo, signMat);
    front.position.set(0, 8.6, 0.5);
    gantry.add(front);

    const back = new THREE.Mesh(panelGeo, signMat);
    back.position.set(0, 8.6, -0.5);
    back.rotation.y = Math.PI;
    gantry.add(back);

    this.group.add(gantry);
  }

  private addTollPlaza(seg: RoadSegmentSpec, frac: number, titleAr: string, titleEn: string): void {
    const pt = this.findPointAtFrac(seg, frac);
    const toll = new THREE.Group();
    toll.position.set(pt.x, pt.y, pt.z);
    toll.rotation.y = pt.yaw;

    const span = seg.width + 6;
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xe6e0d4,
      roughness: 0.65,
      metalness: 0.2,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xc2410c,
      roughness: 0.5,
    });
    this.ownMaterials.push(canopyMat, accentMat);

    // Wide overhead toll roof canopy
    const roof = new THREE.Mesh(new THREE.BoxGeometry(span, 1.35, 11), canopyMat);
    roof.position.y = 6.9;
    roof.castShadow = true;
    toll.add(roof);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(span + 0.4, 0.65, 11.4), accentMat);
    fascia.position.y = 7.6;
    toll.add(fascia);

    // Sign banner facing both directions
    const tex = this.createSignTexture(titleAr, titleEn, '#9a3412');
    const signMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 });
    this.ownMaterials.push(signMat);
    const signGeo = new THREE.PlaneGeometry(11, 3.2);
    const fSign = new THREE.Mesh(signGeo, signMat);
    fSign.position.set(0, 8.9, 5.75);
    toll.add(fSign);
    const bSign = new THREE.Mesh(signGeo, signMat);
    bSign.position.set(0, 8.9, -5.75);
    bSign.rotation.y = Math.PI;
    toll.add(bSign);

    // Concrete toll booths placed ONLY on outer edges & median so player can blast cleanly through open lanes!
    const boothOffsets = [-seg.width * 0.5 - 1.1, 0, seg.width * 0.5 + 1.1];
    for (const bx of boothOffsets) {
      const booth = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.1, 4.6), this.materials.limestone);
      booth.position.set(bx, 1.55, 0);
      booth.castShadow = true;
      toll.add(booth);

      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.2, 1.1), this.materials.concrete);
      pillar.position.set(bx, 4.8, 0);
      toll.add(pillar);
    }

    this.group.add(toll);
  }

  private addGasStationRestStop(seg: RoadSegmentSpec, frac: number, side: 1 | -1, labelAr: string): void {
    const pt = this.findPointAtFrac(seg, frac);
    const lateral = seg.width * 0.5 + 22;
    const gx = pt.x + pt.nx * lateral * side;
    const gz = pt.z + pt.nz * lateral * side;

    const st = new THREE.Group();
    st.position.set(gx, pt.y, gz);
    st.rotation.y = pt.yaw;

    // Paved service apron slab
    const apron = new THREE.Mesh(new THREE.BoxGeometry(28, 0.2, 42), this.materials.concrete);
    apron.position.y = 0.05;
    apron.receiveShadow = true;
    st.add(apron);

    // Bright red/white Egyptian highway gas canopy
    const canopyRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 });
    const canopyWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    this.ownMaterials.push(canopyRed, canopyWhite);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(14, 0.8, 22), canopyWhite);
    roof.position.set(-side * 4, 6.2, 0);
    roof.castShadow = true;
    st.add(roof);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(14.3, 0.55, 22.3), canopyRed);
    stripe.position.set(-side * 4, 6.75, 0);
    st.add(stripe);

    // Canopy columns & fuel pump islands
    for (const pz of [-6.5, 0, 6.5]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 6.0, 0.65), this.materials.concrete);
      col.position.set(-side * 4, 3.0, pz);
      st.add(col);

      const pump = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, 0.9), canopyRed);
      pump.position.set(-side * 4 + 2.4, 0.95, pz);
      st.add(pump);
    }

    // Highway convenience market & café building
    const shop = new THREE.Mesh(new THREE.BoxGeometry(9, 4.8, 24), this.materials.limestone);
    shop.position.set(side * 8.5, 2.4, 0);
    shop.castShadow = true;
    st.add(shop);

    // Rest stop Arabic sign on shop roof
    const tex = this.createSignTexture(labelAr, 'REST STOP • FUEL', '#1d4ed8');
    const signMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
    this.ownMaterials.push(signMat);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 3.0), signMat);
    sign.position.set(side * 3.8, 6.4, 0);
    sign.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    st.add(sign);

    // Solid collider on shop building (pump lanes stay drivable!)
    this.physics.addChunkBox(
      'egypt_furniture',
      gx + pt.nx * side * 8.5,
      pt.y + 2.4,
      gz + pt.nz * side * 8.5,
      4.8,
      2.6,
      12.2,
      0,
      0.7,
      0.1,
    );

    this.group.add(st);
  }

  private buildHighwayFurniture(): void {
    const desert = ROAD_SEGMENTS.find((s) => s.id === 'highway_cairo_alex_desert');
    const agri = ROAD_SEGMENTS.find((s) => s.id === 'highway_cairo_alex_agri');
    const giza = ROAD_SEGMENTS.find((s) => s.id === 'street_cairo_giza_pyramids');

    if (desert) {
      // Distance signs along Cairo → Alexandria Desert Rd
      this.addOverheadSign(desert, 0.06, 'الإسكندرية — 220 كم', 'Alexandria — 220 km');
      this.addOverheadSign(desert, 0.25, 'وادي النطرون — 70 كم', 'Wadi El Natrun — 70 km');
      this.addOverheadSign(desert, 0.56, 'الإسكندرية — 95 كم', 'Alexandria — 95 km');
      this.addOverheadSign(desert, 0.78, 'بوابة العامرية • الإسكندرية', 'Amreya Toll • Alexandria');
      this.addOverheadSign(desert, 0.94, 'أهلاً بكم في الإسكندرية', 'Welcome to Alexandria', '#0c4a6e');

      // Toll Plazas (clear lanes through center so player never snags!)
      this.addTollPlaza(desert, 0.14, 'بوابة رسوم القاهرة', 'CAIRO TOLL PLAZA');
      this.addTollPlaza(desert, 0.84, 'بوابة رسوم الإسكندرية', 'ALEXANDRIA TOLL PLAZA');

      // Gas stations & famous Wadi El Natrun Rest Stop
      this.addGasStationRestStop(desert, 0.31, 1, 'محطة استراحة أكتوبر');
      this.addGasStationRestStop(desert, 0.48, -1, 'استراحة وادي النطرون');
      this.addGasStationRestStop(desert, 0.72, 1, 'محطة وقود العامرية');
    }

    if (agri) {
      this.addOverheadSign(agri, 0.10, 'بنها • طنطا • الإسكندرية', 'Benha • Tanta • Alexandria');
      this.addOverheadSign(agri, 0.40, 'طنطا — دمنهور', 'Tanta — Damanhur');
      this.addOverheadSign(agri, 0.68, 'كفر الدوار • الإسكندرية', 'Kafr El-Dawar • Alexandria');
      this.addGasStationRestStop(agri, 0.28, -1, 'محطة طريق بنها الزراعي');
      this.addGasStationRestStop(agri, 0.58, 1, 'استراحة دمنهور');
    }

    if (giza) {
      this.addOverheadSign(giza, 0.32, 'أهرامات الجيزة وأبو الهول', 'Giza Pyramids & Sphinx', '#78350f');
    }
  }

  dispose(): void {
    this.physics.removeChunkColliders('egypt_furniture');
    this.textures.forEach((t) => t.dispose());
    this.ownMaterials.forEach((m) => m.dispose());
  }
}
