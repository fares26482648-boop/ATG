import * as THREE from 'three';
import { VehiclePhysics, VehicleTelemetry } from '../../engine/physics/VehiclePhysics';
import { VehicleRig } from './VehicleModelBuilder';
import { buildRaptorR } from './EgyptVehicleBuilder';
import { AudioEngine } from '../../engine/audio/AudioEngine';

/** Syncs Rapier VehiclePhysics with the 3D VehicleRig, lights, blinkers, steering wheel, and audio */
export class VehicleController {
  public readonly physics: VehiclePhysics;
  public readonly rig: VehicleRig;
  private audio: AudioEngine;
  public headlightsOn = false;
  public blinkerLeft = false;
  public blinkerRight = false;
  private blinkerTimer = 0;
  private blinkerPhase = false;
  private posScratch = new THREE.Vector3();
  private quatScratch = new THREE.Quaternion();
  private distanceMeters = 0;
  private lastPos = new THREE.Vector3();

  constructor(
    physics: VehiclePhysics,
    audio: AudioEngine,
    colorHex: string,
    contactShadowTex: THREE.CanvasTexture,
  ) {
    this.physics = physics;
    this.audio = audio;
    this.rig = buildRaptorR(colorHex, contactShadowTex, false);
  }

  setPaintColor(hex: string): void {
    this.rig.paintMaterial.color.set(hex);
  }

  toggleHeadlights(): boolean {
    this.headlightsOn = !this.headlightsOn;
    return this.headlightsOn;
  }

  toggleBlinker(side: 'left' | 'right'): void {
    if (side === 'left') {
      this.blinkerLeft = !this.blinkerLeft;
      if (this.blinkerLeft) this.blinkerRight = false;
    } else {
      this.blinkerRight = !this.blinkerRight;
      if (this.blinkerRight) this.blinkerLeft = false;
    }
    this.blinkerTimer = 0;
    this.blinkerPhase = this.blinkerLeft || this.blinkerRight;
  }

  updateVisuals(dt: number, alpha: number, nightFactor: number, throttle: number): VehicleTelemetry {
    this.physics.getInterpolatedTransform(alpha, this.posScratch, this.quatScratch);

    // Track distance driven
    if (this.lastPos.lengthSq() > 0.01) {
      const stepDist = this.posScratch.distanceTo(this.lastPos);
      if (stepDist < 15) this.distanceMeters += stepDist;
    }
    this.lastPos.copy(this.posScratch);

    this.rig.root.position.copy(this.posScratch);
    this.rig.root.quaternion.copy(this.quatScratch);
    // Physical chassis pitch (brake dive / accel squat), cornering roll & spring heave
    this.rig.bodyGroup.position.y = this.physics.bodyHeaveM;
    this.rig.bodyGroup.rotation.x = this.physics.bodyPitchRad;
    this.rig.bodyGroup.rotation.z = this.physics.bodyRollRad;

    // Articulated wheel suspension, steering & rolling rotation (staticCompression = exact 0.36 hub = tire bottom flush at 0.00m)
    for (let i = 0; i < 4; i++) {
      const ws = this.physics.wheels[i];
      const pivot = this.rig.wheelPivots[i];
      const mesh = this.rig.wheelMeshes[i];
      const suspOffset = Math.max(
        -0.14,
        Math.min(0.20, (ws.suspensionCompression - this.physics.staticCompression) * this.physics.restLength),
      );
      pivot.position.y = this.physics.wheelRadius + suspOffset;
      pivot.rotation.y = ws.steerAngle;
      mesh.rotation.x = -ws.spinAngle;
    }

    // Keep contact shadow flat on the asphalt below the car & fade gracefully when airborne
    const gap = this.physics.groundGapM;
    this.rig.contactShadow.position.y = Math.max(-1.2, Math.min(0.03, -gap + 0.02));
    const shadowMat = this.rig.contactShadow.material as THREE.MeshBasicMaterial;
    shadowMat.opacity = Math.max(0, 0.58 * (1 - Math.max(0, gap) / 1.1));

    // Rotate interior cockpit steering wheel matching front wheels
    this.rig.steeringWheel.rotation.z = this.physics.wheels[0].steerAngle * 2.8;

    // Auto-illuminate headlights at dusk/night or manual override
    const lightsActive = this.headlightsOn || nightFactor > 0.48;
    const beamIntensity = lightsActive ? 28 : 0;
    this.rig.headlightSpotL.intensity = beamIntensity;
    this.rig.headlightSpotR.intensity = beamIntensity;
    this.rig.headlightMat.emissiveIntensity = lightsActive ? 2.6 : 0.25;
    this.rig.taillightMat.emissiveIntensity = this.physics.braking ? 3.2 : lightsActive ? 1.35 : 0.35;

    // Turn signal blinker relay timing
    if (this.blinkerLeft || this.blinkerRight) {
      this.blinkerTimer += dt;
      if (this.blinkerTimer >= 0.44) {
        this.blinkerTimer = 0;
        this.blinkerPhase = !this.blinkerPhase;
        this.audio.playBlinkerClick(this.blinkerPhase);
      }
    } else {
      this.blinkerPhase = false;
    }
    this.rig.leftBlinkerMat.emissiveIntensity = this.blinkerLeft && this.blinkerPhase ? 2.8 : 0;
    this.rig.rightBlinkerMat.emissiveIntensity = this.blinkerRight && this.blinkerPhase ? 2.8 : 0;

    // Update procedural audio engine
    this.audio.update(this.physics.rpm, this.physics.speedMs, throttle, this.physics.lateralSlip);

    return this.physics.getTelemetry();
  }

  getPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.posScratch);
  }

  getQuaternion(out: THREE.Quaternion): THREE.Quaternion {
    return out.copy(this.quatScratch);
  }

  getDistanceKm(): number {
    return this.distanceMeters / 1000;
  }

  setDistanceKm(km: number): void {
    this.distanceMeters = Math.max(0, km * 1000);
  }

  dispose(): void {
    this.rig.dispose();
  }
}
