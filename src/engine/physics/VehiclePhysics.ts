import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PhysicsWorld } from './PhysicsWorld';
import { InputState } from '../../systems/input/InputManager';
import { clamp, damp } from '../../utils/MathUtils';
import { classifyDistrict, getDriveSurfaceHeight, isOnRoad } from '../world/WorldMath';
import { WORLD_CONFIG } from '../../config/WorldConfig';

export type RoadSurfaceType = 'asphalt' | 'wet_asphalt' | 'sand' | 'grass';

export interface WheelVisualState {
  localOffset: THREE.Vector3;
  suspensionCompression: number;
  steerAngle: number;
  spinAngle: number;
  isGrounded: boolean;
  loadNewtons: number;
  surface: RoadSurfaceType;
  slipRatio: number;
}

export interface VehicleTelemetry {
  speedKmh: number;
  speedMs: number;
  rpm: number;
  gear: number;
  throttle: number;
  steerAngle: number;
  lateralSlip: number;
  isGrounded: boolean;
  braking: boolean;
  reversing: boolean;
  surface: RoadSurfaceType;
  bodyRollRad: number;
  bodyPitchRad: number;
  bodyHeaveM: number;
  absActive: boolean;
  tcsActive: boolean;
}

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _prevQuat = new THREE.Quaternion();
const _prevPos = new THREE.Vector3();
const _currPos = new THREE.Vector3();

// Realistic 6-speed close-ratio GT gearbox
const GEAR_RATIOS = [3.62, 2.38, 1.68, 1.26, 0.96, 0.76];
const FINAL_DRIVE = 3.55;
const UPSHIFT_RPM = 6750;
const DOWNSHIFT_RPM = 2650;

const SURFACE_PROPS: Record<
  RoadSurfaceType,
  { grip: number; rollingResistance: number }
> = {
  asphalt: { grip: 1.32, rollingResistance: 0.013 },
  wet_asphalt: { grip: 1.06, rollingResistance: 0.019 },
  grass: { grip: 0.88, rollingResistance: 0.032 },
  sand: { grip: 0.74, rollingResistance: 0.056 },
};

/**
 * Load-sensitive peak friction coefficient:
 * Real rubber tires lose slight friction efficiency as vertical load climbs.
 */
function loadSensitiveGrip(loadN: number, nominalLoadN: number, baseMu: number): number {
  const ratio = clamp(loadN / Math.max(100, nominalLoadN), 0.4, 2.1);
  return baseMu * clamp(1.06 - (ratio - 1) * 0.08, 0.88, 1.12);
}

/**
 * Pacejka Magic Formula lateral tire curve:
 * - Immediate, linear cornering bite around center
 * - Smooth progressive plateau near the limit with zero snap-spin
 */
function pacejkaLateral(slipAngleRad: number, peakForce: number): number {
  const B = 11.4; // Crisp cornering stiffness
  const C = 1.32; // Predictable peak shape
  const E = 0.28; // Smooth saturation
  const bx = B * slipAngleRad;
  const shaped = bx - E * (bx - Math.atan(bx));
  return Math.sin(C * Math.atan(shaped)) * peakForce;
}

/** Naturally-aspirated V8 torque curve peaking near 5000 RPM */
function engineTorqueFactor(rpm: number): number {
  const norm = clamp((rpm - 800) / 6800, 0, 1);
  return 0.72 + Math.sin(norm * Math.PI * 0.88) * 0.42 - Math.max(0, norm - 0.86) * 1.4;
}

/**
 * Fully overhauled GT coupe vehicle physics built on Rapier3D with mathematically exact
 * right-handed (-Z forward, +X right, +Y up) tire kinematics:
 * - Exact front/rear axle lateral velocities (v_cm + ω × r)
 * - Exact slip angles & lateral forces pulling INTO the turn on BOTH front and rear
 * - Exact world-normal yaw torque (-F_front * a + F_rear * b) around road up axis
 * - Independent 4-wheel coilover suspension with continuous paved road sampling
 * - Progressive throttle, brake & steering actuators for silky smooth control
 * - Balanced ABS, TCS, subtle ESC stability, Ackermann steering & reverse support
 */
export class VehiclePhysics {
  private physics: PhysicsWorld;
  public body!: RAPIER.RigidBody;
  public collider!: RAPIER.Collider;

  // Chassis & suspension specs (calibrated to real Earth gravity -9.81 m/s²)
  public readonly mass = 1520;
  public readonly wheelbase = 2.74;
  public readonly trackWidth = 1.84;
  public readonly restLength = 0.36;
  public readonly nominalDroop = 0.14;
  public readonly staticCompression = 0.14 / 0.36;
  private readonly rayTopOffset = 0.35;
  public readonly wheelRadius = 0.36;
  // Exact static equilibrium: 4 * (staticCompression * k) * mass === mass * |gravity|
  private readonly suspensionStiffness = Math.abs(WORLD_CONFIG.gravity) / (4 * (0.14 / 0.36));
  private readonly bumpDamping = 0.82;
  private readonly reboundDamping = 1.38;
  private readonly antiRollFront = 2.8;
  private readonly antiRollRear = 2.2;

  // Steering & drivetrain specs
  private readonly maxSteerRad = 0.56;
  private readonly maxWheelForce = 12800;
  private readonly boostMultiplier = 1.42;
  private readonly brakeForceMax = 30500;
  private readonly frontBrakeBias = 0.64;
  private readonly cgHeight = 0.46;

  // Smooth actuators & dynamic state
  private steerAngle = 0;
  private smoothedThrottle = 0;
  private smoothedBrake = 0;
  private wheelSpin = 0;
  private shiftCutTimer = 0;
  private revMatchBlip = 0;
  private absPulsePhase = 0;
  private wetRoad = false;

  public rpm = 880;
  public gear = 1;
  public speedMs = 0;
  public lateralSlip = 0;
  public isGrounded = false;
  public braking = false;
  public reversing = false;
  public absActive = false;
  public tcsActive = false;
  public activeSurface: RoadSurfaceType = 'asphalt';
  public groundGapM = 0;
  private airTimeSec = 0;
  private pendingBumpIntensity = 0;
  private bumpCooldown = 0;
  private shiftKickPitch = 0;
  private wheelCompVel = [0, 0, 0, 0];

  // Second-order spring state for composed GT body motion
  public bodyRollRad = 0;
  private bodyRollVel = 0;
  public bodyPitchRad = 0;
  private bodyPitchVel = 0;
  public bodyHeaveM = 0;
  private bodyHeaveVel = 0;

  private prevForwardSpeed = 0;
  private prevLateralSpeed = 0;
  private prevVertSpeed = 0;

  // Interpolation buffers
  private prevPos = new THREE.Vector3(9, 1.91, 42);
  private currPos = new THREE.Vector3(9, 1.91, 42);
  private prevQuat = new THREE.Quaternion();
  private currQuat = new THREE.Quaternion();

  public readonly wheels: WheelVisualState[] = [
    { localOffset: new THREE.Vector3(-0.92, 0.36, -1.36), suspensionCompression: 0.14 / 0.36, steerAngle: 0, spinAngle: 0, isGrounded: true, loadNewtons: 3728, surface: 'asphalt', slipRatio: 0 }, // FL
    { localOffset: new THREE.Vector3(0.92, 0.36, -1.36), suspensionCompression: 0.14 / 0.36, steerAngle: 0, spinAngle: 0, isGrounded: true, loadNewtons: 3728, surface: 'asphalt', slipRatio: 0 },  // FR
    { localOffset: new THREE.Vector3(-0.92, 0.36, 1.38), suspensionCompression: 0.14 / 0.36, steerAngle: 0, spinAngle: 0, isGrounded: true, loadNewtons: 3728, surface: 'asphalt', slipRatio: 0 },  // RL
    { localOffset: new THREE.Vector3(0.92, 0.36, 1.38), suspensionCompression: 0.14 / 0.36, steerAngle: 0, spinAngle: 0, isGrounded: true, loadNewtons: 3728, surface: 'asphalt', slipRatio: 0 },   // RR
  ];

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
  }

  setWetRoad(isWet: boolean): void {
    this.wetRoad = isWet;
  }

  spawn(x: number, y: number, z: number, yawRad = 0): void {
    const R = this.physics.rapier;
    const halfY = yawRad * 0.5;
    const bodyDesc = R.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation({ x: 0, y: Math.sin(halfY), z: 0, w: Math.cos(halfY) })
      .setLinearDamping(0.08)
      .setAngularDamping(2.6)
      .setCanSleep(false);

    this.body = this.physics.world.createRigidBody(bodyDesc);

    const colliderDesc = R.ColliderDesc.cuboid(0.92, 0.32, 2.05)
      .setTranslation(0, 0.68, 0)
      .setMass(this.mass)
      .setFriction(0.12)
      .setRestitution(0.04)
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);

    this.collider = this.physics.world.createCollider(colliderDesc, this.body);
    this.prevPos.set(x, y, z);
    this.currPos.set(x, y, z);
    this.prevQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
    this.currQuat.copy(this.prevQuat);
  }

  reset(x: number, y: number, z: number, yawRad = 0): void {
    if (!this.body) return;
    const halfY = yawRad * 0.5;
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(halfY), z: 0, w: Math.cos(halfY) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steerAngle = 0;
    this.smoothedThrottle = 0;
    this.smoothedBrake = 0;
    this.wheelSpin = 0;
    this.speedMs = 0;
    this.lateralSlip = 0;
    this.braking = false;
    this.reversing = false;
    this.groundGapM = 0;
    this.prevForwardSpeed = 0;
    this.prevLateralSpeed = 0;
    this.prevVertSpeed = 0;
    this.bodyRollRad = 0;
    this.bodyRollVel = 0;
    this.bodyPitchRad = 0;
    this.bodyPitchVel = 0;
    this.bodyHeaveM = 0;
    this.bodyHeaveVel = 0;
    this.absActive = false;
    this.tcsActive = false;
    this.gear = 1;
    this.rpm = 880;
    this.shiftCutTimer = 0;
    this.revMatchBlip = 0;
    this.airTimeSec = 0;
    this.pendingBumpIntensity = 0;
    this.bumpCooldown = 0;
    this.shiftKickPitch = 0;
    this.wheelCompVel = [0, 0, 0, 0];
    for (const w of this.wheels) {
      w.suspensionCompression = this.staticCompression;
      w.steerAngle = 0;
      w.spinAngle = 0;
      w.slipRatio = 0;
      w.isGrounded = true;
      w.loadNewtons = this.mass * Math.abs(WORLD_CONFIG.gravity) * 0.25;
    }
    this.prevPos.set(x, y, z);
    this.currPos.set(x, y, z);
    this.prevQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
    this.currQuat.copy(this.prevQuat);
  }

  /** Returns and clears peak bump/landing intensity [0..1] for audio & camera jolt feedback */
  consumeBumpEvent(): number {
    const val = this.pendingBumpIntensity;
    this.pendingBumpIntensity = 0;
    return val;
  }

  /** Subtle organic surface ripples on sand/grass so off-road terrain feels natural */
  private getSurfaceMicroBump(x: number, z: number, surface: RoadSurfaceType): number {
    if (surface === 'asphalt' || surface === 'wet_asphalt') return 0;
    const amp = surface === 'sand' ? 0.014 : 0.009;
    return (Math.sin(x * 0.65 + z * 0.28) * 0.6 + Math.cos(z * 0.85 - x * 0.35) * 0.4) * amp;
  }

  private sampleSurface(x: number, z: number): RoadSurfaceType {
    if (isOnRoad(x, z)) {
      return this.wetRoad ? 'wet_asphalt' : 'asphalt';
    }
    const district = classifyDistrict(x, z);
    if (district === 'coastal' || district === 'ocean') return 'sand';
    if (district === 'plaza') return this.wetRoad ? 'wet_asphalt' : 'asphalt';
    return 'grass';
  }

  /** Fixed-timestep physics update */
  step(dt: number, input: InputState): void {
    if (!this.body) return;

    const t = this.body.translation();
    const r = this.body.rotation();
    this.prevPos.set(t.x, t.y, t.z);
    this.prevQuat.set(r.x, r.y, r.z, r.w);

    _quat.set(r.x, r.y, r.z, r.w);
    _fwd.set(0, 0, -1).applyQuaternion(_quat).normalize();
    _right.set(1, 0, 0).applyQuaternion(_quat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_quat).normalize();

    const lv = this.body.linvel();
    const av = this.body.angvel();
    const forwardSpeed = lv.x * _fwd.x + lv.y * _fwd.y + lv.z * _fwd.z;
    const lateralSpeed = lv.x * _right.x + lv.y * _right.y + lv.z * _right.z;
    const localYawRate = av.x * _up.x + av.y * _up.y + av.z * _up.z;
    const vertSpeed = lv.y;
    this.speedMs = Math.abs(forwardSpeed);

    // Smooth throttle & brake pedal actuators for silky transitions
    const effectiveThrottle = input.brake > 0.15 ? 0 : input.throttle;
    const throttleRate =
      effectiveThrottle > this.smoothedThrottle
        ? this.speedMs < 5
          ? 24
          : 16
        : input.brake > 0.15
          ? 40
          : 20;
    this.smoothedThrottle = damp(this.smoothedThrottle, effectiveThrottle, throttleRate, dt);
    this.smoothedBrake = damp(this.smoothedBrake, input.brake, input.brake > this.smoothedBrake ? 18 : 26, dt);

    // Accelerations for weight transfer & composed GT chassis pitch/roll/heave
    const longAccel = clamp((forwardSpeed - this.prevForwardSpeed) / dt, -22, 22);
    const latAccel = clamp((lateralSpeed - this.prevLateralSpeed) / dt, -24, 24);
    const vertAccel = clamp((vertSpeed - this.prevVertSpeed) / dt, -18, 18);
    this.prevForwardSpeed = forwardSpeed;
    this.prevLateralSpeed = lateralSpeed;
    this.prevVertSpeed = vertSpeed;

    this.shiftKickPitch = damp(this.shiftKickPitch, 0, 11, dt);

    // Second-order damped spring-mass chassis body motion
    const targetPitch = clamp(-longAccel * 0.0032 + this.shiftKickPitch, -0.04, 0.04);
    const targetRoll = clamp(latAccel * 0.0038 + localYawRate * this.speedMs * 0.0009, -0.052, 0.052);
    const targetHeave = clamp(-vertAccel * 0.0022, -0.03, 0.03);

    this.bodyPitchVel += ((targetPitch - this.bodyPitchRad) * 116 - this.bodyPitchVel * 14.8) * dt;
    this.bodyPitchRad = clamp(this.bodyPitchRad + this.bodyPitchVel * dt, -0.044, 0.044);

    this.bodyRollVel += ((targetRoll - this.bodyRollRad) * 114 - this.bodyRollVel * 14.4) * dt;
    this.bodyRollRad = clamp(this.bodyRollRad + this.bodyRollVel * dt, -0.058, 0.058);

    this.bodyHeaveVel += ((targetHeave - this.bodyHeaveM) * 120 - this.bodyHeaveVel * 15.2) * dt;
    this.bodyHeaveM = clamp(this.bodyHeaveM + this.bodyHeaveVel * dt, -0.032, 0.032);

    // Speed-sensitive steering rack: nimble in city, steady at 200+ km/h, calm in reverse
    const reverseScale = forwardSpeed < -0.5 ? 0.65 : 1.0;
    const speedSteerFactor = clamp(1 - this.speedMs / 108, 0.34, 1.0) * reverseScale;
    const steerMag = Math.abs(input.steer);
    const shapedSteer = Math.sign(input.steer) * Math.pow(steerMag, 1.12);
    // Negative steerAngle around +Y turns car RIGHT (+X) because forward is -Z
    const targetSteer = -shapedSteer * this.maxSteerRad * speedSteerFactor;
    const steerRate = input.steer !== 0 ? 10.5 : 15.5;
    this.steerAngle = damp(this.steerAngle, targetSteer, steerRate, dt);

    // True Ackermann geometry split: inside wheel turns sharper than outside wheel
    const ackermannLeft = this.steerAngle > 0 ? this.steerAngle * 1.11 : this.steerAngle * 0.91;
    const ackermannRight = this.steerAngle < 0 ? this.steerAngle * 1.11 : this.steerAngle * 0.91;

    if (this.bumpCooldown > 0) this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);

    // 1. Independent 4-wheel suspension (pure continuous analytical sampling on all paved roads & bridges)
    const hubToTireRay = this.rayTopOffset + this.wheelRadius;
    const castLen = hubToTireRay + this.nominalDroop + 0.65;
    let groundedCount = 0;
    let gapSum = 0;
    let gapSamples = 0;
    let maxCompVel = 0;
    const springForces = [0, 0, 0, 0];
    const hitNormals: [number, number, number][] = [
      [_up.x, _up.y, _up.z],
      [_up.x, _up.y, _up.z],
      [_up.x, _up.y, _up.z],
      [_up.x, _up.y, _up.z],
    ];

    let netFx = 0;
    let netFy = 0;
    let netFz = 0;
    let netTx = 0;
    let netTy = 0;
    let netTz = 0;

    for (let i = 0; i < 4; i++) {
      const wheel = this.wheels[i];
      _worldPos.copy(wheel.localOffset).applyQuaternion(_quat);
      const wx = t.x + _worldPos.x;
      const wy = t.y + _worldPos.y;
      const wz = t.z + _worldPos.z;

      wheel.surface = this.sampleSurface(wx, wz);
      const microBump = this.speedMs > 2 ? this.getSurfaceMicroBump(wx, wz, wheel.surface) : 0;

      const rayOriginY = wy + this.rayTopOffset;
      const analytical = getDriveSurfaceHeight(wx, wz);
      const isPavedSmooth =
        wheel.surface === 'asphalt' || wheel.surface === 'wet_asphalt' || analytical.isBridge;
      const distAnalytical = rayOriginY - (analytical.height + microBump);

      let hitDist: number | null = null;
      if (isPavedSmooth && distAnalytical <= castLen && distAnalytical >= -0.65) {
        hitDist = Math.max(0.05, distAnalytical);
        const eps = 0.6;
        const hL = getDriveSurfaceHeight(wx - eps, wz).height;
        const hR = getDriveSurfaceHeight(wx + eps, wz).height;
        const hD = getDriveSurfaceHeight(wx, wz - eps).height;
        const hU = getDriveSurfaceHeight(wx, wz + eps).height;
        const nx = hL - hR;
        const ny = 2 * eps;
        const nz = hD - hU;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        hitNormals[i] = [nx / nLen, ny / nLen, nz / nLen];
      } else {
        const hit = this.physics.castRayDown(wx, rayOriginY, wz, castLen, this.body);
        hitDist = hit ? hit.distance - microBump : null;
        if (hit) {
          hitNormals[i] = [hit.normalX, hit.normalY, hit.normalZ];
        }
        if (hitDist === null || distAnalytical < hitDist) {
          if (distAnalytical <= castLen && distAnalytical >= -0.65) {
            hitDist = Math.max(0.05, distAnalytical);
          }
        }
      }

      if (hitDist !== null) {
        const distToTireBottom = hitDist - hubToTireRay;
        gapSum += distToTireBottom;
        gapSamples++;

        if (distToTireBottom <= this.nominalDroop) {
          groundedCount++;
          wheel.isGrounded = true;
          const compression = clamp((this.nominalDroop - distToTireBottom) / this.restLength, 0, 1.38);
          const rawCompVel = clamp((compression - wheel.suspensionCompression) / dt, -5.0, 5.8);
          const compVel = damp(this.wheelCompVel[i], rawCompVel, 28, dt);
          this.wheelCompVel[i] = compVel;
          if (compVel > maxCompVel) maxCompVel = compVel;
          wheel.suspensionCompression = compression;

          const baseDamper = compVel >= 0 ? this.bumpDamping : this.reboundDamping;
          const highSpeedBump = compVel > 1.8 ? (compVel - 1.8) * 0.45 : 0;
          const bumpStop = compression > 0.86 ? Math.pow(compression - 0.86, 2) * 145 : 0;
          const sForce =
            (compression * this.suspensionStiffness + bumpStop + compVel * (baseDamper + highSpeedBump)) *
            this.mass;
          springForces[i] = Math.max(0, sForce);
        } else {
          wheel.isGrounded = false;
          this.wheelCompVel[i] = damp(this.wheelCompVel[i], 0, 12, dt);
          wheel.suspensionCompression = damp(wheel.suspensionCompression, 0, 9.5, dt);
          springForces[i] = 0;
        }
      } else {
        wheel.isGrounded = false;
        this.wheelCompVel[i] = damp(this.wheelCompVel[i], 0, 12, dt);
        wheel.suspensionCompression = damp(wheel.suspensionCompression, 0, 9.5, dt);
        springForces[i] = 0;
      }

      wheel.steerAngle = i === 0 ? ackermannLeft : i === 1 ? ackermannRight : 0;
    }

    this.groundGapM = gapSamples > 0 ? Math.max(-0.08, gapSum / gapSamples) : 1.0;

    // 2. Asymmetric Front/Rear Anti-Roll Bars
    const applyAntiRoll = (idxL: number, idxR: number, stiffness: number) => {
      const diff = this.wheels[idxL].suspensionCompression - this.wheels[idxR].suspensionCompression;
      const arbForce = diff * stiffness * this.mass;
      if (this.wheels[idxL].isGrounded) springForces[idxL] = Math.max(0, springForces[idxL] + arbForce);
      if (this.wheels[idxR].isGrounded) springForces[idxR] = Math.max(0, springForces[idxR] - arbForce);
    };
    applyAntiRoll(0, 1, this.antiRollFront);
    applyAntiRoll(2, 3, this.antiRollRear);

    // Apply suspension forces along blended road normal & car up
    let actualTotalSpringLoad = 0;
    for (let i = 0; i < 4; i++) {
      const wheel = this.wheels[i];
      const fMag = springForces[i];
      wheel.loadNewtons = fMag;
      actualTotalSpringLoad += fMag;
      if (fMag <= 0) continue;

      const hn = hitNormals[i];
      const bx = hn[0] * 0.45 + _up.x * 0.55;
      const by = hn[1] * 0.45 + _up.y * 0.55;
      const bz = hn[2] * 0.45 + _up.z * 0.55;
      const bLen = Math.hypot(bx, by, bz) || 1;
      const fx = (bx / bLen) * fMag;
      const fy = (by / bLen) * fMag;
      const fz = (bz / bLen) * fMag;
      netFx += fx;
      netFy += fy;
      netFz += fz;

      _worldPos.copy(wheel.localOffset).applyQuaternion(_quat);
      netTx += (_worldPos.y * fz - _worldPos.z * fy) * 0.76;
      netTy += (_worldPos.z * fx - _worldPos.x * fz) * 0.76;
      netTz += (_worldPos.x * fy - _worldPos.y * fx) * 0.76;
    }

    const wasGrounded = this.isGrounded;
    this.isGrounded = groundedCount >= 1;
    this.activeSurface = this.wheels[2].isGrounded ? this.wheels[2].surface : this.wheels[0].surface;

    // Trigger hydraulic thump & camera dip strictly on real airtime landings or major off-road impacts
    if (!this.isGrounded) {
      this.airTimeSec += dt;
    } else {
      if (!wasGrounded && this.airTimeSec > 0.16) {
        const landPower = clamp(this.airTimeSec * 0.8 + Math.abs(vertSpeed) * 0.055, 0.22, 1.0);
        this.pendingBumpIntensity = Math.max(this.pendingBumpIntensity, landPower);
        this.bumpCooldown = 0.22;
      } else if (maxCompVel > 2.6 && this.bumpCooldown <= 0) {
        const bumpPower = clamp((maxCompVel - 2.6) * 0.25, 0.14, 0.72);
        this.pendingBumpIntensity = Math.max(this.pendingBumpIntensity, bumpPower);
        this.bumpCooldown = 0.2;
      }
      this.airTimeSec = 0;
    }

    // Gentle upright recovery guard if flipped
    if (_up.y < 0.42) {
      this.body.applyTorqueImpulse({ x: -av.x * 130, y: 0, z: -av.z * 130 }, true);
    }

    // 3. Gearbox timers & ABS pulse clock
    if (this.shiftCutTimer > 0) this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);
    if (this.revMatchBlip > 0) this.revMatchBlip = Math.max(0, this.revMatchBlip - dt * 4.5);
    this.absPulsePhase = (this.absPulsePhase + dt * 16) % (Math.PI * 2);

    // 4. Longitudinal drivetrain + EXACT right-handed (-Z forward) Pacejka tire mechanics
    this.braking = false;
    this.reversing = false;
    this.absActive = false;
    this.tcsActive = false;
    let totalDriveForce = 0;
    let wheelSlipRatioDisplay = 0;

    if (this.isGrounded) {
      const groundScale = groundedCount / 4;
      const surfProps = SURFACE_PROPS[this.activeSurface];
      const boost = input.boost ? this.boostMultiplier : 1.0;

      // Dynamic axle load shift + crest weightlessness / landing compression
      const staticWeight = this.mass * Math.abs(WORLD_CONFIG.gravity);
      const liveWeight = clamp(
        staticWeight * 0.35 + actualTotalSpringLoad * 0.65,
        staticWeight * 0.32,
        staticWeight * 2.0,
      );
      const weightShift = clamp(
        (longAccel * this.mass * this.cgHeight) / this.wheelbase,
        -liveWeight * 0.28,
        liveWeight * 0.28,
      );
      const frontLoad = Math.max(liveWeight * 0.18, liveWeight * 0.52 - weightShift);
      const rearLoad = Math.max(liveWeight * 0.18, liveWeight * 0.48 + weightShift);

      const frontMu = loadSensitiveGrip(frontLoad, staticWeight * 0.52, surfProps.grip);
      const rearMu = loadSensitiveGrip(rearLoad, staticWeight * 0.48, surfProps.grip);

      // Engine drive torque via V8 curve + close-ratio gearbox
      const gearIdx = Math.max(0, Math.abs(this.gear) - 1);
      const gearRatio = GEAR_RATIOS[gearIdx] ?? 1.0;
      const shiftCut = this.shiftCutTimer > 0 ? 0.25 : 1.0;

      let frontLongDemand = 0;
      let rearLongDemand = 0;

      if (this.smoothedThrottle > 0.01) {
        if (forwardSpeed < -1.2) {
          this.braking = true;
          const bMag = this.brakeForceMax * this.smoothedThrottle;
          frontLongDemand += bMag * this.frontBrakeBias;
          rearLongDemand += bMag * (1 - this.frontBrakeBias);
        } else {
          const tCurve = engineTorqueFactor(this.rpm);
          const wheelTorque =
            (this.maxWheelForce * 0.72) *
            Math.pow(gearRatio * FINAL_DRIVE * 0.145, 0.72) *
            tCurve *
            boost *
            shiftCut *
            this.smoothedThrottle;

          const rearCap = rearLoad * rearMu * 1.18;
          if (!input.handbrake && wheelTorque > rearCap * 0.96 && this.speedMs > 2) {
            this.tcsActive = true;
            rearLongDemand += rearCap * (this.wetRoad ? 0.94 : 1.0);
          } else {
            rearLongDemand += wheelTorque;
          }
          wheelSlipRatioDisplay = clamp((wheelTorque - rearCap * 0.88) / Math.max(1000, rearCap), 0, 0.75);
        }
      } else if (this.speedMs > 0.8 && !input.handbrake) {
        rearLongDemand -= Math.sign(forwardSpeed) * (240 + gearRatio * 135);
      }

      if (this.smoothedBrake > 0.01) {
        if (forwardSpeed > 0.8) {
          this.braking = true;
          const reqFront = this.brakeForceMax * this.frontBrakeBias * this.smoothedBrake;
          const reqRear = this.brakeForceMax * (1 - this.frontBrakeBias) * this.smoothedBrake;
          const frontCap = frontLoad * frontMu * 1.12;
          const rearCap = rearLoad * rearMu * 1.06;

          const absMod = 0.90 + 0.10 * Math.sin(this.absPulsePhase);
          if (reqFront > frontCap * 0.94) {
            this.absActive = true;
            frontLongDemand -= frontCap * absMod;
          } else {
            frontLongDemand -= reqFront;
          }
          if (reqRear > rearCap * 0.94) {
            this.absActive = true;
            rearLongDemand -= rearCap * absMod;
          } else {
            rearLongDemand -= reqRear;
          }
        } else {
          this.reversing = true;
          const revScale = clamp(1 - Math.abs(forwardSpeed) / 18, 0, 1);
          rearLongDemand -= this.maxWheelForce * 0.92 * revScale * this.smoothedBrake;
        }
      }

      if (input.handbrake) {
        this.braking = true;
        const hbForce = Math.min(this.brakeForceMax * 0.75, rearLoad * rearMu * 0.92 + Math.abs(forwardSpeed) * 300);
        rearLongDemand -= Math.sign(forwardSpeed) * hbForce;
      }

      // === EXACT RIGHT-HANDED (-Z forward, +X right, +Y up) AXLE KINEMATICS ===
      const halfWB = this.wheelbase * 0.5;
      const vForwardSafe = Math.max(2.0, Math.abs(forwardSpeed));

      // v_point = v_cm + ω × r, with r_front = (0, 0, -halfWB) and r_rear = (0, 0, +halfWB)
      const vLatFront = lateralSpeed - localYawRate * halfWB;
      const vLatRear = lateralSpeed + localYawRate * halfWB;

      // Positive slipAngle means velocity points RIGHT of wheel heading; negative tire force pushes RIGHT (+X)
      const steerSign = forwardSpeed >= -0.25 ? 1 : -1;
      const slipFront = Math.atan2(vLatFront, vForwardSafe) + this.steerAngle * steerSign;
      const slipRear = Math.atan2(vLatRear, vForwardSafe);

      // High-grip balanced front/rear axle capacities (neutral understeer, planted tail!)
      const frontMaxLat = frontLoad * frontMu * 0.98;
      const rearGripMod = input.handbrake ? 0.36 : 1.0;
      const rearMaxLat = rearLoad * rearMu * 1.15 * rearGripMod;

      // Gentle combined-slip reduction preserves crisp cornering even under full throttle or trail braking
      const frontLongRatio = clamp(Math.abs(frontLongDemand) / Math.max(500, frontLoad * frontMu * 1.3), 0, 0.85);
      const rearLongRatio = clamp(Math.abs(rearLongDemand) / Math.max(500, rearLoad * rearMu * 1.3), 0, 0.88);
      const frontCombinedScale = Math.sqrt(Math.max(0.55, 1 - frontLongRatio * frontLongRatio * 0.35));
      const rearCombinedScale = input.handbrake
        ? 0.72
        : Math.sqrt(Math.max(0.52, 1 - rearLongRatio * rearLongRatio * 0.38));

      // Force pointing along car +RIGHT axis (both front & rear pull INTO the turn!)
      const frontLatForce = -pacejkaLateral(slipFront, frontMaxLat * frontCombinedScale) * groundScale;
      const rearLatForce = -pacejkaLateral(slipRear, rearMaxLat * rearCombinedScale) * groundScale;

      totalDriveForce =
        clamp(frontLongDemand, -frontLoad * frontMu * 1.25, frontLoad * frontMu * 1.25) +
        clamp(rearLongDemand, -rearLoad * rearMu * 1.25, rearLoad * rearMu * 1.25);

      netFx += _fwd.x * totalDriveForce * groundScale;
      netFy += _fwd.y * totalDriveForce * groundScale;
      netFz += _fwd.z * totalDriveForce * groundScale;

      // Full 3D lateral force along road-tilted _right axis (works properly on banked curves & slopes!)
      const totalLatForce = clamp(frontLatForce + rearLatForce, -this.mass * 26, this.mass * 26);
      netFx += _right.x * totalLatForce;
      netFy += _right.y * totalLatForce;
      netFz += _right.z * totalLatForce;

      // Exact yaw torque τ_y = r_z * F_x: front r_z = -halfWB, rear r_z = +halfWB
      const yawMoment = (-frontLatForce * halfWB + rearLatForce * halfWB);
      // Gentle stability & angular rate damping keeps lane changes laser-smooth without deadening turn-in
      const yawDamping = -localYawRate * this.mass * (input.handbrake ? 0.55 : 1.15);
      const escYaw =
        !input.handbrake && Math.abs(slipRear) > 0.22
          ? -Math.sign(slipRear) * (Math.abs(slipRear) - 0.22) * this.mass * 2.8
          : 0;
      const totalYawTorque = yawMoment + yawDamping + escYaw;

      // Apply yaw torque around the car's actual _up axis so sloped bridges & banked turns rotate cleanly!
      netTx += _up.x * totalYawTorque;
      netTy += _up.y * totalYawTorque;
      netTz += _up.z * totalYawTorque;

      // Clean standstill hold so the parked car doesn't creep on slight slopes
      if (this.speedMs < 0.25 && this.smoothedThrottle < 0.02 && this.smoothedBrake < 0.02) {
        netFx -= lv.x * this.mass * 4.0;
        netFz -= lv.z * this.mass * 4.0;
      }

      // Combined slip readout for tire screech audio & smoke (quiet on clean turns, rich on drifts!)
      const slipMag = clamp(
        (Math.max(0, Math.abs(slipRear) - 0.11) * 1.85 + Math.max(0, Math.abs(slipFront) - 0.15) * 0.7) *
          (this.speedMs > 2.5 ? 1 : 0) +
          (input.handbrake && this.speedMs > 3.5 ? 0.58 : 0) +
          wheelSlipRatioDisplay * 0.22,
        0,
        1,
      );
      this.lateralSlip = damp(this.lateralSlip, slipMag, 14, dt);

      // Realistic rolling resistance (smooth high-speed coasting, noticeable drag on sand/grass) + aero drag
      const aeroDrag = forwardSpeed * Math.abs(forwardSpeed) * 0.42;
      const rollingBase = Math.sign(forwardSpeed) * this.mass * surfProps.rollingResistance * 11.5 * Math.min(1, this.speedMs);
      const rollingViscous = forwardSpeed * this.mass * surfProps.rollingResistance * 0.85;
      const totalDrag = aeroDrag + rollingBase + rollingViscous;
      netFx -= _fwd.x * totalDrag;
      netFy -= _fwd.y * totalDrag;
      netFz -= _fwd.z * totalDrag;
      netFy -= this.speedMs * this.speedMs * 2.8;
    } else {
      this.lateralSlip = damp(this.lateralSlip, 0, 8, dt);
      // Realistic airborne aerodynamics + gentle nose-DOWN (+right) pitch stability
      const aeroDragAir = forwardSpeed * Math.abs(forwardSpeed) * 0.36;
      netFx -= _fwd.x * aeroDragAir;
      netFz -= _fwd.z * aeroDragAir;
      const nosePitchBias = 0.18 * this.mass;
      netTx += _right.x * nosePitchBias - av.x * this.mass * 0.55;
      netTz += _right.z * nosePitchBias - av.z * this.mass * 0.55;
    }

    // Apply total impulses to Rapier body
    this.body.applyImpulse({ x: netFx * dt, y: netFy * dt, z: netFz * dt }, true);
    this.body.applyTorqueImpulse({ x: netTx * dt, y: netTy * dt, z: netTz * dt }, true);

    // Safety recovery if driven deep into ocean
    if (t.y < WORLD_CONFIG.waterLevel - 0.8) {
      this.reset(9.0, getDriveSurfaceHeight(9.0, 42).height + 0.02, 42, 0);
    }

    // 5. Realistic wheel spin (with handbrake rear lock-up & smooth launch slip)
    const frontSpinRate = forwardSpeed / this.wheelRadius;
    const rearSpinRate = input.handbrake
      ? 0
      : frontSpinRate * (1 + wheelSlipRatioDisplay * 0.5);
    this.wheelSpin += frontSpinRate * dt;
    this.wheels[0].spinAngle = this.wheelSpin;
    this.wheels[1].spinAngle = this.wheelSpin;
    this.wheels[0].slipRatio = this.absActive ? 0.28 : 0;
    this.wheels[1].slipRatio = this.absActive ? 0.28 : 0;
    this.wheels[2].spinAngle += rearSpinRate * dt;
    this.wheels[3].spinAngle += rearSpinRate * dt;
    this.wheels[2].slipRatio = input.handbrake ? 1.0 : wheelSlipRatioDisplay;
    this.wheels[3].slipRatio = input.handbrake ? 1.0 : wheelSlipRatioDisplay;

    // 6. Smooth 6-speed automatic gearbox with shift hysteresis & rev-match blip
    const wheelRpm = (this.speedMs / (this.wheelRadius * 2 * Math.PI)) * 60;
    if (this.reversing) {
      this.gear = -1;
      const targetRevRpm = clamp(920 + wheelRpm * 3.4 * FINAL_DRIVE, 850, 5600);
      this.rpm = damp(this.rpm, targetRevRpm, 9, dt);
    } else {
      if (this.gear < 1) this.gear = 1;
      const currentRatio = GEAR_RATIOS[this.gear - 1] ?? 1.0;
      const coupledRpm = wheelRpm * currentRatio * FINAL_DRIVE;
      const targetRpm = clamp(
        Math.max(coupledRpm, 880 + this.smoothedThrottle * 1150) + this.revMatchBlip * 1150,
        840,
        7550,
      );
      this.rpm = damp(this.rpm, targetRpm, 12, dt);

      if (this.shiftCutTimer <= 0) {
        if (this.rpm > UPSHIFT_RPM && this.gear < 6 && this.smoothedThrottle > 0.1) {
          this.gear++;
          this.shiftCutTimer = 0.095;
          this.shiftKickPitch = -0.018;
          this.rpm = Math.max(2450, this.rpm * (GEAR_RATIOS[this.gear - 1] / currentRatio));
        } else if (this.rpm < DOWNSHIFT_RPM && this.gear > 1) {
          this.gear--;
          this.revMatchBlip = 0.85;
          this.rpm = Math.min(6400, this.rpm * (GEAR_RATIOS[this.gear - 1] / currentRatio));
        }
      }
    }

    const nt = this.body.translation();
    const nr = this.body.rotation();
    this.currPos.set(nt.x, nt.y, nt.z);
    this.currQuat.set(nr.x, nr.y, nr.z, nr.w);
  }

  getInterpolatedTransform(
    alpha: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion,
  ): void {
    _prevPos.copy(this.prevPos);
    _currPos.copy(this.currPos);
    _prevQuat.copy(this.prevQuat);
    outPos.lerpVectors(_prevPos, _currPos, clamp(alpha, 0, 1));
    outQuat.slerpQuaternions(_prevQuat, this.currQuat, clamp(alpha, 0, 1));
  }

  getTelemetry(): VehicleTelemetry {
    return {
      speedKmh: Math.round(this.speedMs * 3.6),
      speedMs: this.speedMs,
      rpm: Math.round(this.rpm),
      gear: this.gear,
      throttle: this.smoothedThrottle,
      steerAngle: this.steerAngle,
      lateralSlip: this.lateralSlip,
      isGrounded: this.isGrounded,
      braking: this.braking,
      reversing: this.reversing,
      surface: this.activeSurface,
      bodyRollRad: this.bodyRollRad,
      bodyPitchRad: this.bodyPitchRad,
      bodyHeaveM: this.bodyHeaveM,
      absActive: this.absActive,
      tcsActive: this.tcsActive,
    };
  }
}
