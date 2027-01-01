import * as THREE from 'three';
import { CameraMode } from '../../config/EngineConfig';
import { InputState } from '../../systems/input/InputManager';
import { damp, clamp } from '../../utils/MathUtils';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { getDriveSurfaceHeight } from '../world/WorldMath';
import type RAPIER from '@dimforge/rapier3d-compat';

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _behind = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _yawAxis = new THREE.Vector3(0, 1, 0);
const _yawQuat = new THREE.Quaternion();
const _liftVec = new THREE.Vector3();
const _targetLift = new THREE.Vector3();

/**
 * 5-Mode Camera System:
 * 1. chase     (خلف السيارة - damped follow, FOV speed surge, collision raycast)
 * 2. hood      (أمامية - crisp front bumper view)
 * 3. cockpit   (داخل المقصورة - inside sculpted interior)
 * 4. free      (خارجية حرة - drag/wheel orbit camera)
 * 5. cinematic (سينمائية - smooth dramatic coastal sweep)
 */
export class CameraSystem {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'chase';
  private currentPos = new THREE.Vector3(9, 4.6, 52);
  private currentTarget = new THREE.Vector3(9, 2.8, 42);
  private orbitYaw = 0;
  private orbitPitch = 0.24;
  private freeDistance = 12;
  private cinematicAngle = 0.35;
  private sensitivity = 1.0;
  private autoAlign = true;
  private baseFov = 58;
  private bumpJoltY = 0;
  private bumpJoltVel = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(this.baseFov, aspect, 0.2, 1650);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
    if (mode === 'free') {
      this.freeDistance = 14;
      this.orbitPitch = 0.32;
    }
  }

  cycleMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'hood', 'cockpit', 'free', 'cinematic'];
    const idx = order.indexOf(this.mode);
    const next = order[(idx + 1) % order.length];
    this.setMode(next);
    return next;
  }

  configure(sensitivity: number, autoAlign: boolean, farDistance = 1650): void {
    this.sensitivity = sensitivity;
    this.autoAlign = autoAlign;
    this.camera.far = farDistance;
    this.camera.updateProjectionMatrix();
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  /** Adds a subtle realistic vertical spring kick when hitting bumps or landing from hills */
  triggerBumpJolt(intensity: number): void {
    const clamped = clamp(intensity, 0, 1);
    this.bumpJoltVel -= clamped * 2.2;
  }

  update(
    dt: number,
    targetPos: THREE.Vector3,
    targetQuat: THREE.Quaternion,
    speedMs: number,
    input: InputState,
    physics: PhysicsWorld,
    excludeBody?: RAPIER.RigidBody,
    isTitleShowcase = false,
    steerAngle = 0,
    lateralSlip = 0,
  ): void {
    // Handle manual pointer orbit across chase / free / cinematic modes
    if (input.isDragging && (input.cameraDeltaX !== 0 || input.cameraDeltaY !== 0)) {
      this.orbitYaw -= input.cameraDeltaX * 0.0055 * this.sensitivity;
      this.orbitPitch = clamp(
        this.orbitPitch + input.cameraDeltaY * 0.004 * this.sensitivity,
        -0.08,
        1.15,
      );
    } else if (this.autoAlign && this.mode === 'chase' && !isTitleShowcase && speedMs > 1.5) {
      this.orbitYaw = damp(this.orbitYaw, 0, 2.2, dt);
      this.orbitPitch = damp(this.orbitPitch, 0.16, 1.8, dt);
    }

    if (input.wheelDelta !== 0) {
      this.freeDistance = clamp(this.freeDistance + input.wheelDelta * 0.015, 5.5, 45);
    }

    _fwd.set(0, 0, -1).applyQuaternion(targetQuat).normalize();
    _right.set(1, 0, 0).applyQuaternion(targetQuat).normalize();

    const activeMode: CameraMode = isTitleShowcase ? 'cinematic' : this.mode;
    let targetFov = this.baseFov + clamp(speedMs * 0.35, 0, 14);
    let smoothLambda = 8.5;

    if (activeMode === 'chase') {
      // Silky throttle pullback & braking tuck without jarring distance snaps
      const accelPush = input.throttle * clamp(speedMs * 0.022, 0.2, 0.55) - input.brake * 0.36;
      const dist = 7.3 + clamp(speedMs * 0.048, 0, 2.0) + accelPush;
      _yawQuat.setFromAxisAngle(_yawAxis, this.orbitYaw);
      _behind.copy(_fwd).negate().applyQuaternion(_yawQuat);
      // Subtle smooth apex swing follows tight turns cleanly with zero wobble
      const cornerSwing = clamp(-steerAngle * (0.95 + lateralSlip * 0.9) * clamp(speedMs / 18, 0, 1), -0.68, 0.68);
      const pitchLift = 2.45 + Math.sin(this.orbitPitch) * dist * 0.52;
      _liftVec.set(0, pitchLift, 0);
      _targetLift.set(0, 1.24, 0);
      _desiredPos
        .copy(targetPos)
        .addScaledVector(_behind, dist)
        .addScaledVector(_right, cornerSwing)
        .add(_liftVec);
      _desiredTarget
        .copy(targetPos)
        .add(_targetLift)
        .addScaledVector(_fwd, 3.8)
        .addScaledVector(_right, cornerSwing * -0.28);
      smoothLambda = 9.6;
    } else if (activeMode === 'hood') {
      _desiredPos.copy(targetPos).addScaledVector(_fwd, 1.28).add(new THREE.Vector3(0, 1.18, 0));
      _desiredTarget.copy(targetPos).addScaledVector(_fwd, 18.0).add(new THREE.Vector3(0, 0.95, 0));
      smoothLambda = 28;
      targetFov = 68 + clamp(speedMs * 0.28, 0, 10);
    } else if (activeMode === 'cockpit') {
      _desiredPos
        .copy(targetPos)
        .addScaledVector(_fwd, -0.18)
        .addScaledVector(_right, -0.34)
        .add(new THREE.Vector3(0, 1.22, 0));
      _desiredTarget.copy(targetPos).addScaledVector(_fwd, 16.0).add(new THREE.Vector3(0, 1.02, 0));
      smoothLambda = 32;
      targetFov = 72;
    } else if (activeMode === 'free') {
      const cosP = Math.cos(this.orbitPitch);
      _desiredPos.set(
        targetPos.x + Math.sin(this.orbitYaw) * cosP * this.freeDistance,
        targetPos.y + Math.max(1.2, Math.sin(this.orbitPitch) * this.freeDistance + 1.5),
        targetPos.z + Math.cos(this.orbitYaw) * cosP * this.freeDistance,
      );
      _desiredTarget.copy(targetPos).add(new THREE.Vector3(0, 1.2, 0));
      smoothLambda = 10;
      targetFov = 56;
    } else {
      // Cinematic sweeping showcase orbiting the coastal hero car & skyline
      this.cinematicAngle += dt * (isTitleShowcase ? 0.14 : 0.22);
      const rad = isTitleShowcase ? 10.2 : 9.4;
      const elev = isTitleShowcase ? 3.4 : 2.9 + Math.sin(this.cinematicAngle * 1.4) * 0.9;
      _desiredPos.set(
        targetPos.x + Math.sin(this.cinematicAngle) * rad,
        targetPos.y + elev,
        targetPos.z + Math.cos(this.cinematicAngle) * rad,
      );
      _desiredTarget.copy(targetPos).add(new THREE.Vector3(0, 1.2, 0));
      smoothLambda = 4.2;
      targetFov = 52;
    }

    // Prevent camera from clipping into buildings via Rapier raycast in chase mode
    if (activeMode === 'chase') {
      _rayDir.subVectors(_desiredPos, targetPos);
      const maxRay = _rayDir.length();
      if (maxRay > 0.5) {
        _rayDir.divideScalar(maxRay);
        const hitDist = physics.castRay(
          { x: targetPos.x, y: targetPos.y + 1.2, z: targetPos.z },
          { x: _rayDir.x, y: _rayDir.y, z: _rayDir.z },
          maxRay,
          excludeBody,
        );
        if (hitDist !== null && hitDist < maxRay - 0.5 && hitDist > 1.8) {
          _desiredPos.copy(targetPos).addScaledVector(_rayDir, hitDist - 0.45);
        }
      }
    }

    // Prevent camera from clipping below terrain or ocean surface
    const minGround = Math.max(0.6, getDriveSurfaceHeight(_desiredPos.x, _desiredPos.z).height + 0.65);
    if (_desiredPos.y < minGround) _desiredPos.y = minGround;

    // Frame-rate independent exponential damping
    this.currentPos.x = damp(this.currentPos.x, _desiredPos.x, smoothLambda, dt);
    this.currentPos.y = damp(this.currentPos.y, _desiredPos.y, smoothLambda, dt);
    this.currentPos.z = damp(this.currentPos.z, _desiredPos.z, smoothLambda, dt);

    this.currentTarget.x = damp(this.currentTarget.x, _desiredTarget.x, smoothLambda + 2, dt);
    this.currentTarget.y = damp(this.currentTarget.y, _desiredTarget.y, smoothLambda + 2, dt);
    this.currentTarget.z = damp(this.currentTarget.z, _desiredTarget.z, smoothLambda + 2, dt);

    // Subtle spring-damped vertical camera dip on bumps & landings
    this.bumpJoltVel += (-this.bumpJoltY * 95 - this.bumpJoltVel * 12) * dt;
    this.bumpJoltY = clamp(this.bumpJoltY + this.bumpJoltVel * dt, -0.22, 0.14);

    this.camera.position.copy(this.currentPos);
    this.camera.position.y += this.bumpJoltY;
    this.camera.lookAt(this.currentTarget);

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }
  }
}
