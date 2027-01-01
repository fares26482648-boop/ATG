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
const UPSHIFT_RPM = 6700;
const DOWNSHIFT_RPM = 2700;

const SURFACE_PROPS: Record<
  RoadSurfaceType,
  { grip: number; rollingResistance: number; bumpScale: number }
> = {
  asphalt: { grip: 1.15, rollingResistance: 0.015, bumpScale: 1.0 },
  wet_asphalt: { grip: 0.85, rollingResistance: 0.021, bumpScale: 1.0 },
  grass: { grip: 0.70, rollingResistance: 0.038, bumpScale: 1.22 },
  sand: { grip: 0.52, rollingResistance: 0.072, bumpScale: 1.38 },
};

/**
 * Load-sensitive peak friction coefficient:
 * Real rubber tires lose slight friction efficiency as vertical load climbs.
 */
function loadSensitiveGrip(loadN: number, nominalLoadN: number, baseMu: number): number {
  const ratio = clamp(loadN / Math.max(100, nominalLoadN), 0.35, 2.2);
  return baseMu * clamp(1.06 - (ratio - 1) * 0.14, 0.78, 1.14);
}

/** Pacejka Magic Formula lateral tire curve: crisp bite, progressive breakaway & smooth drift */
function pacejkaLateral(slipAngleRad: number, peakForce: number): number {
  const B = 9.8; // Cornering stiffness
  const C = 1.46; // Shape factor
  const E = 0.62; // Curvature factor
  const bx = B * slipAngleRad;
  const shaped = bx - E * (bx - Math.atan(bx));
  return Math.sin(C * Math.atan(shaped)) * peakForce;
}

/** Naturally-aspirated V8 torque curve peaking near 4900 RPM */
function engineTorqueFactor(rpm: number): number {
  const norm = clamp((rpm - 800) / 6800, 0, 1);
  return 0.68 + Math.sin(norm * Math.PI * 0.88) * 0.44 - Math.max(0, norm - 0.86) * 1.45;
}

/**
 * High-realism GT coupe vehicle physics built on Rapier3D:
 * - Independent 4-wheel raycast coilover suspension with asymmetric bump/rebound damping
 * - Front & rear anti-roll (sway) bars tuned for responsive turn-in
 * - Combined-slip Pacejka friction ellipse (trail braking & power-on oversteer)
 * - Load-sensitive rubber tire grip across dry/wet asphalt, grass, and sand
 * - 4-channel ABS pulse modulation + gentle TCS stability + Limited-Slip Differential (LSD)
 * - Dynamic longitudinal/lateral weight transfer + second-order spring chassis dive/squat/roll/heave
 * - Ackermann front steering geometry, speed-sensitive rack & Self-Aligning Torque (SAT) feel
 * - 6-speed gearbox with shift hysteresis, torque cut & downshift rev-match blip
 */
export class VehiclePhysics {
  private physics: PhysicsWorld;
  public body!: RAPIER.RigidBody;
  public collider!: RAPIER.Collider;

  // Chassis & suspension specs
  public readonly mass = 1520;
  public readonly wheelbase = 2.74;
  public readonly trackWidth = 1.84;
  public readonly restLength = 0.36; // Full travel: -0.18m droop to +0.18m bump
  private readonly nominalDroop = 0.18; // Static equilibrium at root.y === groundY (compression = 0.50)
  private readonly rayTopOffset = 0.35; // Ray starts above wheel hub center
  public readonly wheelRadius = 0.36;
  // Exact equilibrium: 4 * (0.5 * k) * mass === mass * |gravity|
  private readonly suspensionStiffness = Math.abs(WORLD_CONFIG.gravity) * 0.5;
  private readonly bumpDamping = 1.05;
  private readonly reboundDamping = 1.55;
  private readonly antiRollFront = 3.8;
  private readonly antiRollRear = 3.0;

  // Steering & drivetrain specs
  private readonly maxSteerRad = 0.52;
  private readonly maxWheelForce = 11800;
  private readonly boostMultiplier = 1.44;
  private readonly brakeForceMax = 28800;
  private readonly frontBrakeBias = 0.62;
  private readonly cgHeight = 0.52;

  // Dynamic state
  private steerAngle = 0;
  private smoothedThrottle = 0;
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

  // Second-order spring state for lifelike chassis motion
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
    { localOffset: new THREE.Vector3(-0.92, 0.36, -1.36), suspensionCompression: 0.5, steerAngle: 0, spinAngle: 0, isGrounded: true, loadNewtons: 6270, surface: 'asphalt', slipRatio: 0 }, // FL
    { localOffset: new THREE.Vector3(0.92, 0.36, -1.36), suspensionCompression: 0.5, steerAngle: 0, spinAngle: 0, isGrounded: true, loadNewtons: 6270, surface: 'asphalt', slipRatio: 0 },  // FR
    { localOffset: new THREE.Vector3(-0.92, 0.36, 1.38), suspensionCompression: 0.5, steerAngle: 0, spinAngle: 0, isGrounded: true, loadNewtons: 6270, surface: 'asphalt', slipRatio: 0 },  // RL
    { localOffset: new THREE.Vector3(0.92, 0.36, 1.38), suspensionCompression: 0.5, steerAngle: 0, spinAngle: 0, isGrounded: true, loadNewtons: 6270, surface: 'asphalt', slipRatio: 0 },   // RR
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
      .setLinearDamping(0.11)
      .setAngularDamping(1.75)
      .setCanSleep(false);

    this.body = this.physics.world.createRigidBody(bodyDesc);

    const colliderDesc = R.ColliderDesc.cuboid(0.95, 0.36, 2.2)
      .setTranslation(0, 0.58, 0)
      .setMass(this.mass)
      .setFriction(0.14)
      .setRestitution(0.05)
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
    for (const w of this.wheels) {
      w.suspensionCompression = 0.5;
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
    const vertSpeed = lv.y;
    this.speedMs = Math.abs(forwardSpeed);

    // Real smoothed throttle pedal actuator — crisp launch response & instant cut on brake!
    const effectiveThrottle = input.brake > 0.15 ? 0 : input.throttle;
    const throttleRate =
      effectiveThrottle > this.smoothedThrottle
        ? this.speedMs < 4
          ? 28
          : 18
        : input.brake > 0.15
          ? 42
          : 22;
    this.smoothedThrottle = damp(this.smoothedThrottle, effectiveThrottle, throttleRate, dt);

    // Compute real accelerations for dynamic weight transfer & spring chassis kinematics
    const longAccel = clamp((forwardSpeed - this.prevForwardSpeed) / dt, -24, 24);
    const latAccel = clamp((lateralSpeed - this.prevLateralSpeed) / dt, -26, 26);
    const vertAccel = clamp((vertSpeed - this.prevVertSpeed) / dt, -20, 20);
    this.prevForwardSpeed = forwardSpeed;
    this.prevLateralSpeed = lateralSpeed;
    this.prevVertSpeed = vertSpeed;

    // Second-order damped spring-mass chassis body motion (clamped so front splitter never clips road)
    const targetPitch = clamp(-longAccel * 0.0036, -0.044, 0.042);
    const targetRoll = clamp(latAccel * 0.0052, -0.068, 0.068);
    const targetHeave = clamp(-vertAccel * 0.0028, -0.036, 0.036);

    this.bodyPitchVel += ((targetPitch - this.bodyPitchRad) * 95 - this.bodyPitchVel * 11.8) * dt;
    this.bodyPitchRad = clamp(this.bodyPitchRad + this.bodyPitchVel * dt, -0.052, 0.05);

    this.bodyRollVel += ((targetRoll - this.bodyRollRad) * 88 - this.bodyRollVel * 11.0) * dt;
    this.bodyRollRad = clamp(this.bodyRollRad + this.bodyRollVel * dt, -0.075, 0.075);

    this.bodyHeaveVel += ((targetHeave - this.bodyHeaveM) * 110 - this.bodyHeaveVel * 13.0) * dt;
    this.bodyHeaveM = clamp(this.bodyHeaveM + this.bodyHeaveVel * dt, -0.038, 0.038);

    // Speed-sensitive steering rack + subtle self-aligning counter-steer assist on rear slides
    const speedSteerFactor = clamp(1 - this.speedMs / 78, 0.28, 1.0);
    const selfAlignAssist = input.steer === 0 && this.speedMs > 6
      ? clamp(-lateralSpeed * 0.018, -0.14, 0.14)
      : 0;
    const targetSteer = -input.steer * this.maxSteerRad * speedSteerFactor + selfAlignAssist;
    const steerRate = input.steer !== 0 ? 8.2 : 12.0;
    this.steerAngle = damp(this.steerAngle, targetSteer, steerRate, dt);

    // True Ackermann geometry split
    const ackermannLeft = this.steerAngle > 0 ? this.steerAngle * 1.11 : this.steerAngle * 0.91;
    const ackermannRight = this.steerAngle < 0 ? this.steerAngle * 1.11 : this.steerAngle * 0.91;

    // 1. Independent 4-wheel raycast coilover suspension + continuous analytical fallback
    const hubToTireRay = this.rayTopOffset + this.wheelRadius;
    const castLen = hubToTireRay + this.nominalDroop + 0.55;
    let groundedCount = 0;
    let gapSum = 0;
    let gapSamples = 0;
    const springForces = [0, 0, 0, 0];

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

      const rayOriginY = wy + this.rayTopOffset;
      const hit = this.physics.castRayDown(wx, rayOriginY, wz, castLen, this.body);
      const analytical = getDriveSurfaceHeight(wx, wz);
      const distAnalytical = rayOriginY - analytical.height;
      let hitDist: number | null = hit ? hit.distance : null;

      // Prefer whichever surface is highest so curved/banked bridges always support smoothly
      if (hitDist === null || (analytical.isBridge && distAnalytical < hitDist + 0.25) || distAnalytical < hitDist) {
        if (distAnalytical <= castLen && distAnalytical >= -0.65) {
          hitDist = Math.max(0.05, distAnalytical);
        }
      }

      if (hitDist !== null) {
        const distToTireBottom = hitDist - hubToTireRay;
        gapSum += distToTireBottom;
        gapSamples++;

        if (distToTireBottom <= this.nominalDroop) {
          groundedCount++;
          wheel.isGrounded = true;
          const compression = clamp((this.nominalDroop - distToTireBottom) / this.restLength, 0, 1.35);
          const compVel = (compression - wheel.suspensionCompression) / dt;
          wheel.suspensionCompression = compression;

          const damperCoeff = compVel >= 0 ? this.bumpDamping : this.reboundDamping;
          // Progressive bump-stop stiffness above 88% travel prevents chassis bottom-out on bridge crests
          const bumpStop = compression > 0.88 ? (compression - 0.88) * 32 : 0;
          const sForce =
            (compression * this.suspensionStiffness + bumpStop + compVel * damperCoeff) *
            this.mass;
          springForces[i] = Math.max(0, sForce);
        } else {
          wheel.isGrounded = false;
          wheel.suspensionCompression = damp(wheel.suspensionCompression, 0, 10, dt);
          springForces[i] = 0;
        }
      } else {
        wheel.isGrounded = false;
        wheel.suspensionCompression = damp(wheel.suspensionCompression, 0, 10, dt);
        springForces[i] = 0;
      }

      wheel.steerAngle = i === 0 ? ackermannLeft : i === 1 ? ackermannRight : 0;
    }

    this.groundGapM = gapSamples > 0 ? Math.max(-0.08, gapSum / gapSamples) : 1.0;

    // 2. Asymmetric Front/Rear Anti-Roll (Sway) Bars for neutral high-speed cornering
    const applyAntiRoll = (idxL: number, idxR: number, stiffness: number) => {
      const diff = this.wheels[idxL].suspensionCompression - this.wheels[idxR].suspensionCompression;
      const arbForce = diff * stiffness * this.mass;
      if (this.wheels[idxL].isGrounded) springForces[idxL] = Math.max(0, springForces[idxL] + arbForce);
      if (this.wheels[idxR].isGrounded) springForces[idxR] = Math.max(0, springForces[idxR] - arbForce);
    };
    applyAntiRoll(0, 1, this.antiRollFront);
    applyAntiRoll(2, 3, this.antiRollRear);

    // Apply suspension forces & resulting real roll/pitch chassis moments
    for (let i = 0; i < 4; i++) {
      const wheel = this.wheels[i];
      const fMag = springForces[i];
      wheel.loadNewtons = fMag;
      if (fMag <= 0) continue;

      _worldPos.copy(wheel.localOffset).applyQuaternion(_quat);
      const fx = _up.x * fMag;
      const fy = _up.y * fMag;
      const fz = _up.z * fMag;
      netFx += fx;
      netFy += fy;
      netFz += fz;

      netTx += (_worldPos.y * fz - _worldPos.z * fy) * 0.65;
      netTy += (_worldPos.z * fx - _worldPos.x * fz) * 0.65;
      netTz += (_worldPos.x * fy - _worldPos.y * fx) * 0.65;
    }

    this.isGrounded = groundedCount >= 1;
    this.activeSurface = this.wheels[2].isGrounded ? this.wheels[2].surface : this.wheels[0].surface;

    // Gentle upright recovery guard if flipped
    if (_up.y < 0.42) {
      this.body.applyTorqueImpulse({ x: -av.x * 130, y: 0, z: -av.z * 130 }, true);
    }

    // 3. Gearbox timers & ABS pulse clock
    if (this.shiftCutTimer > 0) this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);
    if (this.revMatchBlip > 0) this.revMatchBlip = Math.max(0, this.revMatchBlip - dt * 4.5);
    this.absPulsePhase = (this.absPulsePhase + dt * 16) % (Math.PI * 2);

    // 4. Longitudinal drivetrain + combined-slip Pacejka friction ellipse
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

      // Dynamic axle load shift from longitudinal acceleration
      const baseWeight = this.mass * Math.abs(WORLD_CONFIG.gravity);
      const weightShift = clamp((longAccel * this.mass * this.cgHeight) / this.wheelbase, -baseWeight * 0.30, baseWeight * 0.30);
      const frontLoad = Math.max(baseWeight * 0.18, baseWeight * 0.51 - weightShift);
      const rearLoad = Math.max(baseWeight * 0.18, baseWeight * 0.49 + weightShift);

      // Load-sensitive rubber friction per axle
      const frontMu = loadSensitiveGrip(frontLoad, baseWeight * 0.51, surfProps.grip);
      const rearMu = loadSensitiveGrip(rearLoad, baseWeight * 0.49, surfProps.grip);

      // Engine drive torque via V8 curve + close-ratio gearbox
      const gearIdx = Math.max(0, Math.abs(this.gear) - 1);
      const gearRatio = GEAR_RATIOS[gearIdx] ?? 1.0;
      const shiftCut = this.shiftCutTimer > 0 ? 0.16 : 1.0;

      let frontLongDemand = 0;
      let rearLongDemand = 0;

      if (this.smoothedThrottle > 0.01) {
        if (forwardSpeed < -1.5) {
          this.braking = true;
          const bMag = this.brakeForceMax * this.smoothedThrottle;
          frontLongDemand += bMag * this.frontBrakeBias;
          rearLongDemand += bMag * (1 - this.frontBrakeBias);
        } else {
          const tCurve = engineTorqueFactor(this.rpm);
          const wheelTorque =
            (this.maxWheelForce * 0.58) *
            (gearRatio * FINAL_DRIVE * 0.165) *
            tCurve *
            boost *
            shiftCut *
            this.smoothedThrottle;

          const rearCap = rearLoad * rearMu * 1.12;
          // Gentle TCS on wet/offroad surfaces when not drifting with handbrake
          if (!input.handbrake && wheelTorque > rearCap * 0.96 && this.speedMs > 2) {
            this.tcsActive = true;
            rearLongDemand += rearCap * (this.wetRoad ? 0.92 : 0.98);
          } else {
            rearLongDemand += wheelTorque;
          }
          wheelSlipRatioDisplay = clamp((wheelTorque - rearCap * 0.85) / Math.max(1000, rearCap), 0, 0.85);
        }
      } else if (this.speedMs > 1.0 && !input.handbrake) {
        // Realistic engine braking off-throttle
        rearLongDemand -= Math.sign(forwardSpeed) * (290 + gearRatio * 155);
      }

      if (input.brake > 0) {
        if (forwardSpeed > 1.0) {
          this.braking = true;
          const reqFront = this.brakeForceMax * this.frontBrakeBias * input.brake;
          const reqRear = this.brakeForceMax * (1 - this.frontBrakeBias) * input.brake;
          const frontCap = frontLoad * frontMu * 1.06;
          const rearCap = rearLoad * rearMu * 1.02;

          // 4-channel ABS prevents total front lock-up during hard braking in curves
          const absMod = 0.88 + 0.12 * Math.sin(this.absPulsePhase);
          if (reqFront > frontCap * 0.92) {
            this.absActive = true;
            frontLongDemand -= frontCap * absMod;
          } else {
            frontLongDemand -= reqFront;
          }
          if (reqRear > rearCap * 0.92) {
            this.absActive = true;
            rearLongDemand -= rearCap * absMod;
          } else {
            rearLongDemand -= reqRear;
          }
        } else {
          this.reversing = true;
          const revScale = clamp(1 - Math.abs(forwardSpeed) / 18, 0, 1);
          rearLongDemand -= this.maxWheelForce * 1.05 * revScale * input.brake;
        }
      }

      if (input.handbrake) {
        this.braking = true;
        const hbForce = Math.min(this.brakeForceMax * 0.78, rearLoad * rearMu * 0.95 + Math.abs(forwardSpeed) * 340);
        rearLongDemand -= Math.sign(forwardSpeed) * hbForce;
      }

      // Per-axle lateral slip angles
      const halfWB = this.wheelbase * 0.5;
      const vForwardSafe = Math.max(2.2, Math.abs(forwardSpeed));
      const vLatFront = lateralSpeed + av.y * halfWB;
      const vLatRear = lateralSpeed - av.y * halfWB;

      const steerSign = forwardSpeed >= -0.2 ? 1 : -1;
      const slipFront = Math.atan2(vLatFront, vForwardSafe) - this.steerAngle * steerSign;
      const slipRear = Math.atan2(vLatRear, vForwardSafe);

      // Peak axle capacities for combined-slip friction ellipse
      const frontMaxLat = frontLoad * frontMu * 0.58;
      const rearGripMod = input.handbrake ? 0.30 : 1.0;
      const rearMaxLat = rearLoad * rearMu * 0.61 * rearGripMod;

      // Combined-slip reduction: heavy braking or full throttle reduces lateral bite realistically!
      const frontLongRatio = clamp(Math.abs(frontLongDemand) / Math.max(500, frontLoad * frontMu * 1.15), 0, 0.92);
      const rearLongRatio = clamp(Math.abs(rearLongDemand) / Math.max(500, rearLoad * rearMu * 1.15), 0, 0.94);

      const frontCombinedLatScale = Math.sqrt(Math.max(0.18, 1 - frontLongRatio * frontLongRatio * 0.68));
      const rearCombinedLatScale = Math.sqrt(Math.max(0.14, 1 - rearLongRatio * rearLongRatio * 0.72));

      const frontLatForce = -pacejkaLateral(slipFront, frontMaxLat * frontCombinedLatScale) * groundScale;
      const rearLatForce = -pacejkaLateral(slipRear, rearMaxLat * rearCombinedLatScale) * groundScale;

      totalDriveForce =
        clamp(frontLongDemand, -frontLoad * frontMu * 1.15, frontLoad * frontMu * 1.15) +
        clamp(rearLongDemand, -rearLoad * rearMu * 1.15, rearLoad * rearMu * 1.15);

      netFx += _fwd.x * totalDriveForce * groundScale;
      netFy += _fwd.y * totalDriveForce * groundScale;
      netFz += _fwd.z * totalDriveForce * groundScale;

      const totalLatForce = clamp(frontLatForce + rearLatForce, -this.mass * 24, this.mass * 24);
      netFx += _right.x * totalLatForce;
      netFz += _right.z * totalLatForce;

      // Limited-Slip Differential (LSD) subtle stabilizing yaw torque on curved corner exits
      const lsdYaw =
        this.smoothedThrottle > 0.25 && !input.handbrake
          ? -av.y * this.mass * 0.35 * this.smoothedThrottle
          : 0;

      // Yaw moment from front/rear lateral grip gives authentic turn-in, trail-braking rotation, and smooth drift
      const yawMoment = (frontLatForce * halfWB - rearLatForce * halfWB) * 0.80;
      const yawDamping = -av.y * this.mass * (input.handbrake ? 0.78 : 2.25);
      netTy += yawMoment + yawDamping + lsdYaw;

      // Combined slip readout for tire screech Web Audio feedback
      const slipMag = clamp(
        (Math.abs(slipRear) * 1.45 + Math.abs(slipFront) * 0.82) * (this.speedMs > 2.2 ? 1 : 0) +
          (input.handbrake && this.speedMs > 3.5 ? 0.48 : 0) +
          wheelSlipRatioDisplay * 0.35,
        0,
        1,
      );
      this.lateralSlip = damp(this.lateralSlip, slipMag, 12, dt);

      // Surface rolling resistance + quadratic aero drag + speed-squared downforce
      const aeroDrag = forwardSpeed * Math.abs(forwardSpeed) * 0.45;
      const rolling = forwardSpeed * this.mass * surfProps.rollingResistance * 6.4;
      netFx -= _fwd.x * (aeroDrag + rolling);
      netFz -= _fwd.z * (aeroDrag + rolling);
      netFy -= this.speedMs * this.speedMs * 3.1;
    } else {
      this.lateralSlip = damp(this.lateralSlip, 0, 8, dt);
    }

    // Apply total impulses to Rapier body
    this.body.applyImpulse({ x: netFx * dt, y: netFy * dt, z: netFz * dt }, true);
    this.body.applyTorqueImpulse({ x: netTx * dt, y: netTy * dt, z: netTz * dt }, true);

    // Safety recovery if driven deep into ocean
    if (t.y < WORLD_CONFIG.waterLevel - 0.8) {
      this.reset(9.0, getDriveSurfaceHeight(9.0, 42).height + 0.02, 42, 0);
    }

    // 5. Realistic wheel spin (with handbrake rear lock-up & launch wheelspin!)
    const frontSpinRate = forwardSpeed / this.wheelRadius;
    const rearSpinRate = input.handbrake
      ? 0
      : frontSpinRate * (1 + wheelSlipRatioDisplay * 0.55);
    this.wheelSpin += frontSpinRate * dt;
    this.wheels[0].spinAngle = this.wheelSpin;
    this.wheels[1].spinAngle = this.wheelSpin;
    this.wheels[0].slipRatio = this.absActive ? 0.25 : 0;
    this.wheels[1].slipRatio = this.absActive ? 0.25 : 0;
    this.wheels[2].spinAngle += rearSpinRate * dt;
    this.wheels[3].spinAngle += rearSpinRate * dt;
    this.wheels[2].slipRatio = input.handbrake ? 1.0 : wheelSlipRatioDisplay;
    this.wheels[3].slipRatio = input.handbrake ? 1.0 : wheelSlipRatioDisplay;

    // 6. Automatic 6-speed gearbox with shift hysteresis & downshift rev-match blip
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
        Math.max(coupledRpm, 880 + this.smoothedThrottle * 1150) + this.revMatchBlip * 1200,
        840,
        7550,
      );
      this.rpm = damp(this.rpm, targetRpm, 12, dt);

      if (this.shiftCutTimer <= 0) {
        if (this.rpm > UPSHIFT_RPM && this.gear < 6 && this.smoothedThrottle > 0.1) {
          this.gear++;
          this.shiftCutTimer = 0.105;
          this.rpm = Math.max(2450, this.rpm * (GEAR_RATIOS[this.gear - 1] / currentRatio));
        } else if (this.rpm < DOWNSHIFT_RPM && this.gear > 1) {
          this.gear--;
          this.revMatchBlip = 0.85; // Crisp GT downshift blip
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
