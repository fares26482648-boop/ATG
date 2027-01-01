import * as THREE from 'three';
import { RoadSurfaceType, WheelVisualState } from '../../engine/physics/VehiclePhysics';

interface Puff {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  startSize: number;
  endSize: number;
  maxAlpha: number;
  rotation: number;
  rotSpeed: number;
  color: THREE.Color;
  drag: number;
  buoyancy: number;
  groundY: number;
  turbulencePhase: number;
}

const MAX_PUFFS = 240;

/**
 * Generates a high-detail procedural billowing smoke puff sprite (512x512)
 * using layered soft radial lobes and subtle wispy edges — zero external files.
 */
function createSmokeSpriteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const half = size * 0.5;
  // Deterministic soft billowing multi-lobe silhouette
  const lobes: [number, number, number, number][] = [
    [0, 0, 0.42, 0.52],
    [-0.16, -0.10, 0.30, 0.40],
    [0.18, -0.08, 0.29, 0.38],
    [-0.12, 0.16, 0.28, 0.34],
    [0.15, 0.14, 0.27, 0.32],
    [-0.03, -0.22, 0.25, 0.30],
    [0.02, 0.22, 0.24, 0.26],
    [-0.24, 0.03, 0.22, 0.26],
    [0.25, 0.04, 0.21, 0.24],
    [-0.10, -0.02, 0.18, 0.35],
    [0.09, -0.05, 0.17, 0.34],
    [0.0, 0.05, 0.22, 0.38],
  ];

  for (const [ox, oy, rad, alpha] of lobes) {
    const cx = half + ox * size;
    const cy = half + oy * size;
    const r = rad * size;
    const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.45, `rgba(244, 246, 250, ${alpha * 0.62})`);
    g.addColorStop(0.78, `rgba(225, 232, 242, ${alpha * 0.2})`);
    g.addColorStop(1, 'rgba(215, 224, 236, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine wispy micro-clusters for realistic curling tire-smoke texture
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 28; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = (0.08 + rand() * 0.26) * size;
    const cx = half + Math.cos(ang) * dist;
    const cy = half + Math.sin(ang) * dist;
    const r = (0.08 + rand() * 0.12) * size;
    const a = 0.08 + rand() * 0.14;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
    g.addColorStop(0.6, `rgba(235, 240, 246, ${a * 0.45})`);
    g.addColorStop(1, 'rgba(220, 228, 240, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth circular edge mask so no quad border is ever visible
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(half, half, half * 0.3, half, half, half * 0.96);
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.72, 'rgba(255,255,255,0.68)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface DriftEmitInput {
  dt: number;
  carPos: THREE.Vector3;
  carQuat: THREE.Quaternion;
  speedMs: number;
  lateralSlip: number;
  braking: boolean;
  absActive: boolean;
  isGrounded: boolean;
  surface: RoadSurfaceType;
  wheels: WheelVisualState[];
  rpm: number;
  throttle: number;
  boost: boolean;
  nightFactor: number;
}

/**
 * Single-draw-call volumetric soft-billboard particle system for ultra-realistic:
 * - Billowing tire drift & burnout smoke (with per-wheel slip emission & ground hugging)
 * - Front tire ABS lock-up smoke
 * - Wet asphalt rain spray mist
 * - Warm golden beach sand & olive-tan grass dust plumes
 * - Twin chrome exhaust wisps & high-RPM boost puffs
 */
export class DriftEffects {
  public readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly texture: THREE.CanvasTexture;

  private readonly offsets = new Float32Array(MAX_PUFFS * 3);
  private readonly params = new Float32Array(MAX_PUFFS * 4); // size, alpha, rotation, ageNorm
  private readonly colors = new Float32Array(MAX_PUFFS * 3);

  private readonly offsetAttr: THREE.InstancedBufferAttribute;
  private readonly paramAttr: THREE.InstancedBufferAttribute;
  private readonly colorAttr: THREE.InstancedBufferAttribute;

  private readonly puffs: Puff[] = [];
  private cursor = 0;
  private wheelAccum = [0, 0, 0, 0];
  private exhaustAccum = 0;
  private elapsedTime = 0;

  // Scratch math objects (zero GC in loop)
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _emitPos = new THREE.Vector3();
  private readonly _emitVel = new THREE.Vector3();

  private readonly colorTireSmoke = new THREE.Color(0xf2f4f7);
  private readonly colorRainSpray = new THREE.Color(0xcbdbe6);
  private readonly colorSandDust = new THREE.Color(0xdec294);
  private readonly colorGrassDust = new THREE.Color(0x9a966e);
  private readonly colorExhaustIdle = new THREE.Color(0xcad0d8);
  private readonly colorExhaustRich = new THREE.Color(0x6e7278);

  constructor() {
    this.texture = createSmokeSpriteTexture();

    const baseGeo = new THREE.PlaneGeometry(1, 1);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = baseGeo.index;
    this.geometry.attributes.position = baseGeo.attributes.position;
    this.geometry.attributes.uv = baseGeo.attributes.uv;
    this.geometry.instanceCount = MAX_PUFFS;
    baseGeo.dispose();

    this.offsetAttr = new THREE.InstancedBufferAttribute(this.offsets, 3);
    this.offsetAttr.setUsage(THREE.DynamicDrawUsage);
    this.paramAttr = new THREE.InstancedBufferAttribute(this.params, 4);
    this.paramAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.InstancedBufferAttribute(this.colors, 3);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('aOffset', this.offsetAttr);
    this.geometry.setAttribute('aParams', this.paramAttr);
    this.geometry.setAttribute('aColor', this.colorAttr);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.texture },
        uLightLevel: { value: 1.0 },
        uSunTint: { value: new THREE.Color(0xfff6e8) },
        uShadowTint: { value: new THREE.Color(0x8a9eb5) },
      },
      vertexShader: `
        attribute vec3 aOffset;
        attribute vec4 aParams; // x = size, y = alpha, z = rotation, w = ageNorm
        attribute vec3 aColor;

        varying vec2 vUv;
        varying float vAlpha;
        varying vec3 vColor;
        varying float vAge;

        void main() {
          vUv = uv;
          vAlpha = aParams.y;
          vColor = aColor;
          vAge = aParams.w;

          float size = aParams.x;
          float rot = aParams.z;
          float cs = cos(rot);
          float sn = sin(rot);
          vec2 rotated = vec2(
            position.x * cs - position.y * sn,
            position.x * sn + position.y * cs
          ) * size;

          // True camera-aligned spherical billboard in view space
          vec4 mvCenter = modelViewMatrix * vec4(aOffset, 1.0);
          mvCenter.xy += rotated;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uLightLevel;
        uniform vec3 uSunTint;
        uniform vec3 uShadowTint;

        varying vec2 vUv;
        varying float vAlpha;
        varying vec3 vColor;
        varying float vAge;

        void main() {
          if (vAlpha <= 0.004) discard;
          vec4 tex = texture2D(uMap, vUv);
          float density = tex.a * vAlpha;
          if (density <= 0.004) discard;

          // Soft pseudo-3D top-down sunlight shading across each billowing puff
          float topLight = smoothstep(0.12, 0.88, vUv.y);
          vec3 litShade = mix(uShadowTint, uSunTint, topLight * 0.82 + 0.18);
          // Slightly cooler, softer haze as the plume expands and ages
          vec3 baseCol = mix(vColor, vColor * 0.86 + vec3(0.06, 0.08, 0.11), vAge * 0.55);
          vec3 finalCol = baseCol * litShade * uLightLevel;

          // Soft rim translucency so overlapping plumes blend like volumetric vapor
          float outAlpha = clamp(density * (1.0 - vAge * 0.18), 0.0, 0.72);
          gl_FragColor = vec4(finalCol, outAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'VehicleDriftVolumetricSmoke';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;

    for (let i = 0; i < MAX_PUFFS; i++) {
      this.puffs.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 1,
        startSize: 0.4,
        endSize: 2.2,
        maxAlpha: 0.5,
        rotation: 0,
        rotSpeed: 0,
        color: new THREE.Color(1, 1, 1),
        drag: 2.0,
        buoyancy: 0.8,
        groundY: 0,
        turbulencePhase: 0,
      });
      this.params[i * 4] = 0;
      this.params[i * 4 + 1] = 0;
    }
    this.paramAttr.needsUpdate = true;
  }

  update(inp: DriftEmitInput): void {
    const {
      dt,
      carPos,
      carQuat,
      speedMs,
      lateralSlip,
      braking,
      absActive,
      isGrounded,
      surface,
      wheels,
      rpm,
      throttle,
      boost,
      nightFactor,
    } = inp;

    this.elapsedTime += dt;

    // Scene-aware illumination so smoke looks natural in golden hour, midday & night
    const lightLevel = 1.02 - nightFactor * 0.62;
    this.material.uniforms.uLightLevel.value = lightLevel;
    this.material.uniforms.uSunTint.value.setRGB(
      1.0 + (nightFactor > 0.3 ? -0.18 : 0.02),
      0.96 - nightFactor * 0.12,
      0.90 + nightFactor * 0.08,
    );

    this._fwd.set(0, 0, -1).applyQuaternion(carQuat);
    this._right.set(1, 0, 0).applyQuaternion(carQuat);

    const isOffroad = surface === 'sand' || surface === 'grass';
    const isWet = surface === 'wet_asphalt';

    // 1. Per-wheel tire smoke / rain spray / off-road dust emission
    if (isGrounded) {
      for (let i = 0; i < 4; i++) {
        const w = wheels[i];
        const isRear = i >= 2;
        if (!w || !w.isGrounded) {
          this.wheelAccum[i] = 0;
          continue;
        }

        let rate = 0;
        let color = this.colorTireSmoke;
        let startSize = 0.44;
        let endSize = 2.6;
        let lifeMin = 0.85;
        let lifeVar = 0.55;
        let maxAlpha = 0.55;
        let buoyancy = 0.85;
        let rearKick = 2.4;

        const tireSlip = Math.max(w.slipRatio, isRear ? lateralSlip : lateralSlip * 0.45);
        const absSmoke = !isRear && absActive && speedMs > 8;
        const rearLockSmoke = isRear && braking && speedMs > 8.5;

        if (isOffroad && speedMs > 3.8) {
          // Billowing golden sand or earthy grass dust plumes behind moving tires
          rate = (isRear ? 16 : 6) + Math.min(24, speedMs * 0.95) + tireSlip * 12;
          color = surface === 'sand' ? this.colorSandDust : this.colorGrassDust;
          startSize = 0.52;
          endSize = 3.15 + Math.min(1.1, speedMs * 0.03);
          lifeMin = 0.95;
          lifeVar = 0.65;
          maxAlpha = surface === 'sand' ? 0.50 : 0.42;
          buoyancy = 0.95;
          rearKick = 1.8 + speedMs * 0.08;
        } else if (isWet && speedMs > 6.0) {
          // Cool translucent wet-road mist spray behind every tire at speed
          rate = (isRear ? 14 : 7) + Math.min(20, speedMs * 0.65);
          color = this.colorRainSpray;
          startSize = 0.48;
          endSize = 2.8;
          lifeMin = 0.55;
          lifeVar = 0.35;
          maxAlpha = 0.30;
          buoyancy = 0.55;
          rearKick = 2.6 + speedMs * 0.14;
        } else if (
          (isRear && speedMs > 2.4 && (tireSlip > 0.30 || rearLockSmoke)) ||
          absSmoke ||
          (isRear && throttle > 0.78 && w.slipRatio > 0.25)
        ) {
          // Dense volumetric white-silver drift & burnout tire smoke
          const intensity = Math.min(1.3, tireSlip * 1.15 + (rearLockSmoke ? 0.45 : 0) + (absSmoke ? 0.35 : 0));
          rate = (isRear ? 22 : 12) + intensity * 30;
          color = this.colorTireSmoke;
          startSize = 0.42 + intensity * 0.16;
          endSize = 2.65 + intensity * 1.25;
          lifeMin = 1.05;
          lifeVar = 0.65;
          maxAlpha = 0.44 + Math.min(0.24, intensity * 0.18);
          buoyancy = 1.05;
          rearKick = 1.4 + Math.min(4.2, speedMs * 0.09);
        }

        if (rate > 0) {
          this.wheelAccum[i] += dt * rate;
          while (this.wheelAccum[i] >= 1) {
            this.wheelAccum[i] -= 1;
            // Exact world contact patch under this wheel
            this._emitPos
              .set(w.localOffset.x, 0.14, w.localOffset.z + 0.18)
              .applyQuaternion(carQuat)
              .add(carPos);

            const sideSign = w.localOffset.x < 0 ? -1 : 1;
            this._emitVel
              .copy(this._fwd)
              .multiplyScalar(-rearKick * (0.7 + Math.random() * 0.6))
              .addScaledVector(this._right, sideSign * (0.55 + Math.random() * 1.15))
              .addScaledVector(this._right, (Math.random() - 0.5) * 1.2);
            this._emitVel.y = 0.45 + Math.random() * 0.75;

            this.spawn(
              this._emitPos,
              this._emitVel,
              color,
              startSize,
              endSize,
              lifeMin + Math.random() * lifeVar,
              maxAlpha,
              1.65 + Math.random() * 0.55,
              buoyancy,
              carPos.y + 0.06,
            );
          }
        } else {
          this.wheelAccum[i] = Math.max(0, this.wheelAccum[i] - dt * 4);
        }
      }
    }

    // 2. Twin chrome tailpipe exhaust wisps (subtle at idle, crisp dark-tinted under boost/high RPM)
    const exhaustRate = boost ? 26 : throttle > 0.35 ? 10 + (rpm / 7500) * 12 : 4.2;
    this.exhaustAccum += dt * exhaustRate;
    while (this.exhaustAccum >= 1) {
      this.exhaustAccum -= 1;
      const side = this.cursor % 2 === 0 ? -0.4675 : 0.4675;
      this._emitPos.set(side, 0.28, 2.36).applyQuaternion(carQuat).add(carPos);
      const rich = boost || (throttle > 0.7 && rpm > 5200);
      this._emitVel
        .copy(this._fwd)
        .multiplyScalar(-(boost ? 5.2 : 2.1 + throttle * 2.4))
        .addScaledVector(this._right, (Math.random() - 0.5) * 0.45);
      this._emitVel.y = 0.25 + Math.random() * 0.35;

      this.spawn(
        this._emitPos,
        this._emitVel,
        rich ? this.colorExhaustRich : this.colorExhaustIdle,
        boost ? 0.22 : 0.16,
        boost ? 1.05 : 0.72,
        boost ? 0.45 + Math.random() * 0.2 : 0.38 + Math.random() * 0.22,
        boost ? 0.34 : 0.16 + throttle * 0.08,
        3.2,
        0.55,
        carPos.y + 0.04,
      );
    }

    // 3. Simulate billowing turbulence, drag, ground clamping & smooth fade-in / fade-out
    let anyActive = false;
    const windX = 0.42;
    const windZ = -0.18;

    for (let i = 0; i < MAX_PUFFS; i++) {
      const p = this.puffs[i];
      if (!p.active) continue;
      anyActive = true;

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.params[i * 4] = 0;
        this.params[i * 4 + 1] = 0;
        continue;
      }

      const t = p.age / p.life;
      // Exponential velocity drag + buoyant rising + soft curl crosswind
      const dampFactor = Math.exp(-p.drag * dt);
      p.vel.multiplyScalar(dampFactor);
      p.vel.y += p.buoyancy * (1 - t * 0.72) * dt;
      p.vel.x += (windX + Math.sin(this.elapsedTime * 2.1 + p.turbulencePhase) * 0.65) * dt;
      p.vel.z += (windZ + Math.cos(this.elapsedTime * 1.7 + p.turbulencePhase) * 0.65) * dt;

      p.pos.addScaledVector(p.vel, dt);
      // Roll across the asphalt instead of sinking underground
      const minY = p.groundY + p.startSize * 0.35;
      if (p.pos.y < minY) {
        p.pos.y = minY;
        p.vel.y = Math.max(0, p.vel.y * -0.15);
      }

      // Billowing expansion (fast bloom off the tire, slow spread later)
      const expand = 1 - Math.pow(1 - t, 2.2);
      const size = p.startSize + (p.endSize - p.startSize) * expand;
      // Smooth fade-in over first 10% of life, lingering wispy fade-out over remainder
      const fadeIn = Math.min(1, t / 0.10);
      const fadeOut = Math.pow(1 - t, 1.65);
      const alpha = p.maxAlpha * fadeIn * fadeOut;

      p.rotation += p.rotSpeed * dt * (1 - t * 0.55);

      const i3 = i * 3;
      const i4 = i * 4;
      this.offsets[i3] = p.pos.x;
      this.offsets[i3 + 1] = p.pos.y;
      this.offsets[i3 + 2] = p.pos.z;

      this.params[i4] = size;
      this.params[i4 + 1] = alpha;
      this.params[i4 + 2] = p.rotation;
      this.params[i4 + 3] = t;
    }

    if (anyActive) {
      this.offsetAttr.needsUpdate = true;
      this.paramAttr.needsUpdate = true;
      this.colorAttr.needsUpdate = true;
    }
  }

  private spawn(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    color: THREE.Color,
    startSize: number,
    endSize: number,
    life: number,
    maxAlpha: number,
    drag: number,
    buoyancy: number,
    groundY: number,
  ): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_PUFFS;
    const p = this.puffs[idx];

    p.active = true;
    p.pos.set(
      origin.x + (Math.random() - 0.5) * 0.24,
      origin.y + Math.random() * 0.08,
      origin.z + (Math.random() - 0.5) * 0.24,
    );
    p.vel.copy(vel);
    p.age = 0;
    p.life = life;
    p.startSize = startSize * (0.85 + Math.random() * 0.3);
    p.endSize = endSize * (0.88 + Math.random() * 0.28);
    p.maxAlpha = maxAlpha * (0.85 + Math.random() * 0.25);
    p.rotation = Math.random() * Math.PI * 2;
    p.rotSpeed = (Math.random() - 0.5) * 2.1;
    p.drag = drag;
    p.buoyancy = buoyancy;
    p.groundY = groundY;
    p.turbulencePhase = Math.random() * Math.PI * 2;
    p.color.copy(color);

    // Subtle organic shade variation per puff
    const shade = 0.92 + Math.random() * 0.12;
    const i3 = idx * 3;
    this.offsets[i3] = p.pos.x;
    this.offsets[i3 + 1] = p.pos.y;
    this.offsets[i3 + 2] = p.pos.z;
    this.colors[i3] = Math.min(1, color.r * shade);
    this.colors[i3 + 1] = Math.min(1, color.g * shade);
    this.colors[i3 + 2] = Math.min(1, color.b * shade);
    this.offsetAttr.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
