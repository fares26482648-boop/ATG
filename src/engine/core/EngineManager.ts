import * as THREE from 'three';
import { CameraMode, EngineSettings, QUALITY_PRESETS, WeatherMode } from '../../config/EngineConfig';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { EventBus } from '../../systems/events/EventBus';
import { SettingsManager } from '../../systems/settings/SettingsManager';
import { SaveManager } from '../../systems/save/SaveManager';
import { InputManager } from '../../systems/input/InputManager';
import { RenderPipeline } from '../rendering/RenderPipeline';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { VehiclePhysics } from '../physics/VehiclePhysics';
import { LightingSystem } from '../lighting/LightingSystem';
import { AudioEngine } from '../audio/AudioEngine';
import { CameraSystem } from '../camera/CameraSystem';
import { AssetManager } from '../assets/AssetManager';
import { WorldManager } from '../world/WorldManager';
import { WebWorkerManager } from './WebWorkerManager';
import { EngineClock } from './EngineClock';
import { PerformanceMonitor } from '../performance/PerformanceMonitor';
import { EngineTelemetry, LoadingProgress } from './EngineTypes';
import { VehicleController } from '../../game/vehicles/VehicleController';
import { PlayerController } from '../../game/player/PlayerController';
import { TrafficSystem } from '../../game/traffic/TrafficSystem';
import { CoastalEnvironment } from '../../game/environment/CoastalEnvironment';
import { MissionSystem } from '../../game/missions/MissionSystem';
import { CheckpointBeaconSystem } from '../../game/missions/CheckpointBeaconSystem';
import { AIRaceState, AIRaceSystem } from '../../game/missions/AIRaceSystem';
import { VEHICLE_PAINTS } from '../../game/vehicles/VehicleCatalog';
import { DriftEffects } from '../../game/vehicles/DriftEffects';
import { getDriveSurfaceHeight } from '../world/WorldMath';
import { ROAD_SEGMENTS } from '../world/RoadNetwork';

const _carPos = new THREE.Vector3();
const _carQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

export interface EngineCallbacks {
  onProgress?: (progress: LoadingProgress) => void;
  onTelemetry?: (telemetry: EngineTelemetry) => void;
  onLandmarkReached?: (title: string) => void;
}

/**
 * Central Engine Manager coordinating all independent systems:
 * 1. 3D Scene & WebGL2/WebGPU-ready RenderPipeline
 * 2. 5-Mode CameraSystem
 * 3. Dynamic LightingSystem & Sky/Weather
 * 4. Procedural PBR MaterialLibrary
 * 5. AssetManager (real GLB/GLTF loading & caching)
 * 6. Rapier3D PhysicsWorld & decoupled VehiclePhysics
 * 7. Procedural Web AudioEngine
 * 8. WorldManager & Chunk Streaming (via Web Worker)
 * 9. TrafficSystem & MissionSystem
 * 10. PerformanceMonitor & safe GPU/WASM disposal
 */
export class EngineManager {
  public readonly eventBus: EventBus;
  public readonly settingsManager: SettingsManager;
  public readonly saveManager: SaveManager;
  public readonly inputManager: InputManager;
  public readonly audio: AudioEngine;
  public readonly scene: THREE.Scene;

  private renderPipeline: RenderPipeline;
  private materialLibrary!: MaterialLibrary;
  private physics!: PhysicsWorld;
  private vehiclePhysics!: VehiclePhysics;
  private vehicleController!: VehicleController;
  private playerController!: PlayerController;
  private lighting!: LightingSystem;
  private cameraSystem!: CameraSystem;
  private assetManager!: AssetManager;
  private workerManager!: WebWorkerManager;
  private worldManager!: WorldManager;
  private traffic!: TrafficSystem;
  private aiRace!: AIRaceSystem;
  private lastAIRaceState: AIRaceState = {
    active: false,
    finished: false,
    elapsedSeconds: 0,
    position: 1,
    totalRacers: 4,
    distanceRemainingMeters: 0,
    winnerText: null,
  };
  private driftEffects!: DriftEffects;
  private coastalEnv = new CoastalEnvironment();
  private missions = new MissionSystem();
  private beacon = new CheckpointBeaconSystem();
  private clock = new EngineClock(WORLD_CONFIG.fixedTimestep, WORLD_CONFIG.maxPhysicsSubsteps);
  private perfMonitor = new PerformanceMonitor();

  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private running = false;
  private isTitleShowcase = true;
  private telemetryTimer = 0;
  private saveTimer = 0;
  private glbErrors: string[] = [];
  private unsubscribers: (() => void)[] = [];
  private resizeObserver: ResizeObserver | null = null;
  private contextLostHandler: (e: Event) => void;
  private contextRestoredHandler: () => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.eventBus = new EventBus();
    this.settingsManager = new SettingsManager(this.eventBus);
    this.saveManager = new SaveManager();
    this.inputManager = new InputManager(this.eventBus);
    this.audio = new AudioEngine();
    this.scene = new THREE.Scene();

    const settings = this.settingsManager.get();
    this.renderPipeline = new RenderPipeline(container, settings);

    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
      this.running = false;
    };
    this.contextRestoredHandler = () => {
      this.renderPipeline.initEnvironment(this.scene);
      this.startLoop();
    };
    this.renderPipeline.renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
    this.renderPipeline.renderer.domElement.addEventListener('webglcontextrestored', this.contextRestoredHandler);
  }

  async initialize(): Promise<void> {
    const report = (stage: string, progress: number, detail?: string) => {
      this.callbacks.onProgress?.({ stage, progress, detail });
    };

    const settings = this.settingsManager.get();
    const saved = this.saveManager.load();

    report('تهيئة محرك العرض والبيئة', 12, this.renderPipeline.info.backend);
    this.renderPipeline.initEnvironment(this.scene);
    this.cameraSystem = new CameraSystem(
      Math.max(1, this.container.clientWidth) / Math.max(1, this.container.clientHeight),
    );
    this.cameraSystem.setMode(settings.defaultCamera);
    this.cameraSystem.configure(
      settings.cameraSensitivity,
      settings.cameraAutoAlign,
      QUALITY_PRESETS[settings.graphicsQuality].drawDistance * 1.65,
    );

    report('بناء خامات PBR والإكساءات', 26, 'إسفلت، واجهات Art-Deco، مياه، تضاريس');
    const maxAniso = Math.min(
      this.renderPipeline.info.maxAnisotropy,
      QUALITY_PRESETS[settings.graphicsQuality].anisotropyCap,
    );
    this.materialLibrary = new MaterialLibrary(maxAniso);

    report('تهيئة السماء والإضاءة الديناميكية', 38, 'دورة الليل والنهار والطقس الساحلي');
    this.lighting = new LightingSystem(
      this.scene,
      this.materialLibrary,
      settings,
      this.renderPipeline.info.isSoftwareGl,
    );

    report('تشغيل محرك الفيزياء Rapier3D', 52, 'تهيئة WASM ونظام التصادمات');
    this.physics = new PhysicsWorld(this.eventBus);
    await this.physics.init();

    report('تشغيل Web Worker وتحميل خريطة العالم', 66, 'تقسيم Chunks وبث المناطق');
    this.workerManager = new WebWorkerManager();
    this.assetManager = new AssetManager();
    this.worldManager = new WorldManager(
      this.scene,
      this.workerManager,
      this.materialLibrary,
      this.physics,
      this.assetManager,
      settings.streamingRadius,
    );

    // Preload initial chunks around Cairo Hub (Cairo → Alexandria Desert Road start)
    const desertSeg = ROAD_SEGMENTS.find((s) => s.id === 'highway_cairo_alex_desert');
    const spawnPt = desertSeg?.points[Math.min(2, (desertSeg?.points.length ?? 1) - 1)];
    const spawnX = spawnPt ? spawnPt.x + spawnPt.nx * 3.8 : 0;
    const spawnZ = spawnPt ? spawnPt.z + spawnPt.nz * 3.8 : 0;
    const spawnYaw = spawnPt ? spawnPt.yaw : -0.78;

    await this.worldManager.streaming.preloadAround(spawnX, spawnZ, (done, total) => {
      const pct = 66 + Math.round((done / Math.max(1, total)) * 18);
      report('بناء خريطة مصر والطرق السريعة', pct, `منطقة ${done} من ${total}`);
    });

    report('تجهيز المعالم المصرية', 88, 'الأهرامات، برج القاهرة، وقلعة قايتباي');
    const landmarkResult = await this.worldManager.loadLandmarks();
    this.glbErrors = landmarkResult.errors;

    report('تجهيز سيارة F-150 Raptor R وحركة المرور', 96, 'نظام التعليق والصوت الإجرائي والسباق');
    this.vehiclePhysics = new VehiclePhysics(this.physics);
    this.vehiclePhysics.setWetRoad(settings.weather === 'light_rain');
    const spawnY = getDriveSurfaceHeight(spawnX, spawnZ).height + 0.08;
    this.vehiclePhysics.spawn(spawnX, spawnY, spawnZ, spawnYaw);

    const paintHex = saved?.vehicleColorHex ?? '#c2410c';
    this.vehicleController = new VehicleController(
      this.vehiclePhysics,
      this.audio,
      paintHex,
      this.materialLibrary.contactShadowTexture,
    );
    if (saved?.distanceDrivenKm) {
      this.vehicleController.setDistanceKm(saved.distanceDrivenKm);
    }
    this.scene.add(this.vehicleController.rig.root);

    this.traffic = new TrafficSystem(this.materialLibrary.contactShadowTexture);
    this.traffic.setEnabled(settings.trafficEnabled);
    this.scene.add(this.traffic.group);

    this.aiRace = new AIRaceSystem(this.materialLibrary.contactShadowTexture);
    this.scene.add(this.aiRace.group);

    this.driftEffects = new DriftEffects();
    this.scene.add(this.driftEffects.mesh);
    this.scene.add(this.beacon.group);

    this.playerController = new PlayerController(this.inputManager, this.audio);
    this.inputManager.attach(this.renderPipeline.renderer.domElement);
    this.audio.setVolumes(settings.masterVolume, settings.engineVolume, settings.ambientVolume, settings.muted);

    this.bindEvents();
    this.observeResize();

    // Sync initial visual transform so lighting & camera start dead-on at spawn
    this.vehicleController.updateVisuals(0, 1, 0.1, 0);
    this.vehicleController.getPosition(_carPos);
    this.lighting.update(0.016, _carPos);
    this.renderPipeline.prewarmShaders(this.scene, this.cameraSystem.camera);

    report('جاهز للقيادة', 100, 'اكتملت جميع الأنظمة بنجاح');
    this.startLoop();
  }

  private bindEvents(): void {
    this.unsubscribers.push(
      this.eventBus.on<EngineSettings>('settings:changed', (s) => this.applySettings(s)),
      this.eventBus.on<CameraMode>('camera:set', (mode) => this.cameraSystem.setMode(mode)),
      this.eventBus.on('camera:cycle', () => {
        this.cameraSystem.cycleMode();
        this.emitTelemetry();
      }),
      this.eventBus.on('vehicle:toggleHeadlights', () => {
        this.vehicleController.toggleHeadlights();
        this.emitTelemetry();
      }),
      this.eventBus.on<'left' | 'right'>('vehicle:toggleBlinker', (side) => {
        this.vehicleController.toggleBlinker(side);
        this.emitTelemetry();
      }),
      this.eventBus.on('vehicle:reset', () => this.resetVehicle()),
      this.eventBus.on<{ intensity: number }>('physics:collision', (ev) => {
        this.audio.playCollision(ev.intensity);
      }),
    );
  }

  private observeResize(): void {
    this.resizeObserver = new ResizeObserver(() => {
      this.renderPipeline.resize();
      this.cameraSystem.resize(
        Math.max(1, this.container.clientWidth),
        Math.max(1, this.container.clientHeight),
      );
    });
    this.resizeObserver.observe(this.container);
  }

  private applySettings(settings: EngineSettings): void {
    this.renderPipeline.applySettings(settings);
    this.lighting.applySettings(settings, this.renderPipeline.info.isSoftwareGl);
    this.worldManager.streaming.setRadius(settings.streamingRadius);
    this.cameraSystem.configure(
      settings.cameraSensitivity,
      settings.cameraAutoAlign,
      QUALITY_PRESETS[settings.graphicsQuality].drawDistance * 1.65,
    );
    this.audio.setVolumes(settings.masterVolume, settings.engineVolume, settings.ambientVolume, settings.muted);
    this.traffic.setEnabled(settings.trafficEnabled);
    this.vehiclePhysics?.setWetRoad(settings.weather === 'light_rain');
  }

  startDriving(): void {
    this.isTitleShowcase = false;
    this.audio.unlock();
    this.cameraSystem.setMode(this.settingsManager.get().defaultCamera);
    this.emitTelemetry();
  }

  setTimeOfDay(hour: number): void {
    this.lighting.setHour(hour);
    this.settingsManager.update({ timeOfDayHours: hour });
    this.emitTelemetry();
  }

  setWeather(weather: WeatherMode): void {
    this.lighting.setWeather(weather);
    this.vehiclePhysics?.setWetRoad(weather === 'light_rain');
    this.settingsManager.update({ weather });
    this.emitTelemetry();
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraSystem.setMode(mode);
    this.emitTelemetry();
  }

  setVehiclePaint(hex: string): void {
    this.vehicleController.setPaintColor(hex);
    this.persistState(hex);
  }

  toggleHeadlights(): void {
    this.vehicleController.toggleHeadlights();
    this.emitTelemetry();
  }

  toggleBlinker(side: 'left' | 'right'): void {
    this.vehicleController.toggleBlinker(side);
    this.emitTelemetry();
  }

  toggleRoadDebug(): boolean {
    const next = this.worldManager?.roadDebug.toggle() ?? false;
    this.emitTelemetry();
    return next;
  }

  toggleAIRace(): boolean {
    if (!this.aiRace) return false;
    if (this.lastAIRaceState.active) {
      this.aiRace.stopRace();
      this.lastAIRaceState = { ...this.lastAIRaceState, active: false, finished: false, winnerText: null };
      this.emitTelemetry();
      return false;
    }
    const start = this.aiRace.startRace();
    if (start) {
      this.vehiclePhysics.reset(start.spawnX, start.spawnY, start.spawnZ, start.yaw);
    }
    this.emitTelemetry();
    return true;
  }

  resetVehicle(): void {
    const desertSeg = ROAD_SEGMENTS.find((s) => s.id === 'highway_cairo_alex_desert');
    const spawnPt = desertSeg?.points[Math.min(2, (desertSeg?.points.length ?? 1) - 1)];
    const x = spawnPt ? spawnPt.x + spawnPt.nx * 3.8 : 0;
    const z = spawnPt ? spawnPt.z + spawnPt.nz * 3.8 : 0;
    const yaw = spawnPt ? spawnPt.yaw : -0.78;
    const y = getDriveSurfaceHeight(x, z).height + 0.08;
    this.vehiclePhysics.reset(x, y, z, yaw);
    this.emitTelemetry();
  }

  teleportToLandmark(x: number, z: number, yaw = 0): void {
    const surface = getDriveSurfaceHeight(x, z);
    const y = surface.height + 0.06;
    this.vehiclePhysics.reset(x, y, z, yaw);
    this.emitTelemetry();
  }

  private persistState(paintOverride?: string): void {
    this.vehicleController.getPosition(_carPos);
    this.vehicleController.getQuaternion(_carQuat);
    _euler.setFromQuaternion(_carQuat);
    this.saveManager.save({
      playerPosition: [_carPos.x, _carPos.y, _carPos.z],
      playerYaw: _euler.y,
      vehicleColorHex: paintOverride ?? '#' + this.vehicleController.rig.paintMaterial.color.getHexString(),
      timeOfDayHours: this.lighting.timeCycle.hours,
      distanceDrivenKm: this.vehicleController.getDistanceKm(),
      lastSavedAt: Date.now(),
    });
  }

  private startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.clock.reset();

    const tick = (nowMs: number) => {
      if (!this.running) return;
      const dt = this.clock.tick(nowMs);
      this.perfMonitor.recordFrame(dt);

      const input = this.playerController.sample(dt);

      // Fixed-timestep Rapier + Vehicle Physics simulation
      const alpha = this.clock.consumeFixedSteps((fixedDt) => {
        if (!this.isTitleShowcase) {
          this.vehiclePhysics.step(fixedDt, input);
        } else {
          this.vehiclePhysics.step(fixedDt, {
            throttle: 0,
            brake: 0,
            steer: 0,
            handbrake: true,
            boost: false,
            headlightsToggle: false,
            horn: false,
            cameraDeltaX: 0,
            cameraDeltaY: 0,
            wheelDelta: 0,
            isDragging: false,
          });
        }
        this.physics.step();
      });

      const bumpIntensity = this.vehiclePhysics.consumeBumpEvent();
      if (bumpIntensity > 0.05) {
        this.audio.playSuspensionThump(bumpIntensity);
        this.cameraSystem.triggerBumpJolt(bumpIntensity);
      }

      // Dynamic lighting, sky dome & night emissives
      this.vehicleController.getPosition(_carPos);
      const solar = this.lighting.update(dt, _carPos);

      // Interpolated vehicle rendering + lights + audio
      this.vehicleController.updateVisuals(dt, alpha, solar.nightFactor, input.throttle);
      this.vehicleController.getPosition(_carPos);
      this.vehicleController.getQuaternion(_carQuat);

      // Smooth 5-mode camera update with dynamic accel/cornering motion & collision protection
      const vTel = this.vehiclePhysics.getTelemetry();
      this.cameraSystem.update(
        dt,
        _carPos,
        _carQuat,
        this.vehiclePhysics.speedMs,
        input,
        this.physics,
        this.vehiclePhysics.body,
        this.isTitleShowcase,
        vTel.steerAngle,
        vTel.lateralSlip,
      );

      // World streaming, ocean waves, drift/dust particles, and autonomous traffic
      this.worldManager.update(dt, _carPos.x, _carPos.z, this.cameraSystem.camera);
      this.driftEffects.update({
        dt,
        carPos: _carPos,
        carQuat: _carQuat,
        speedMs: this.vehiclePhysics.speedMs,
        lateralSlip: this.vehiclePhysics.lateralSlip,
        braking: this.vehiclePhysics.braking,
        absActive: this.vehiclePhysics.absActive,
        isGrounded: this.vehiclePhysics.isGrounded,
        surface: this.vehiclePhysics.activeSurface,
        wheels: this.vehiclePhysics.wheels,
        rpm: this.vehiclePhysics.rpm,
        throttle: vTel.throttle,
        boost: input.boost && !this.isTitleShowcase,
        nightFactor: solar.nightFactor,
      });
      this.traffic.update(dt, solar.nightFactor, _carPos.x, _carPos.z);
      this.lastAIRaceState = this.aiRace.update(dt, _carPos.x, _carPos.z);

      // Discovery checkpoints & 3D glowing destination beacon
      if (!this.isTitleShowcase) {
        const reached = this.missions.update(_carPos.x, _carPos.z);
        if (reached) {
          this.callbacks.onLandmarkReached?.(reached.title);
        }
        this.beacon.update(dt, this.missions.getNearestUnvisited(_carPos.x, _carPos.z));
      } else {
        this.beacon.update(dt, null);
      }

      this.renderPipeline.render(this.scene, this.cameraSystem.camera);

      // Throttled UI telemetry & periodic save
      this.telemetryTimer += dt;
      if (this.telemetryTimer >= 0.14) {
        this.telemetryTimer = 0;
        this.emitTelemetry();
      }
      this.saveTimer += dt;
      if (this.saveTimer >= 12) {
        this.saveTimer = 0;
        this.persistState();
      }

      if (this.running) {
        this.renderPipeline.scheduleNextFrame(tick);
      }
    };

    this.renderPipeline.scheduleNextFrame(tick);
  }

  private emitTelemetry(): void {
    const perf = this.perfMonitor.getSnapshot(this.renderPipeline.renderer);
    this.vehicleController.getPosition(_carPos);
    this.vehicleController.getQuaternion(_carQuat);
    _euler.setFromQuaternion(_carQuat);
    const heading = (((-_euler.y * 180) / Math.PI) % 360 + 360) % 360;

    this.callbacks.onTelemetry?.({
      fps: perf.fps,
      frameTimeMs: perf.frameTimeMs,
      drawCalls: perf.drawCalls,
      triangles: perf.triangles,
      activeChunks: this.worldManager.streaming.getActiveChunkCount(),
      loadedAssets: this.assetManager.getLoadedModelCount(),
      memoryGeometries: perf.geometries,
      memoryTextures: perf.textures,
      backend: this.renderPipeline.info.backend,
      isSoftwareGl: this.renderPipeline.info.isSoftwareGl,
      speedKmh: Math.round(this.vehiclePhysics.speedMs * 3.6),
      rpm: Math.round(this.vehiclePhysics.rpm),
      gear: this.vehiclePhysics.gear,
      headingDeg: Math.round(heading),
      altitude: Math.round(_carPos.y * 10) / 10,
      district: this.coastalEnv.getDistrictAt(_carPos.x, _carPos.z),
      timeOfDayHours: this.lighting.timeCycle.hours,
      weather: this.settingsManager.get().weather,
      cameraMode: this.cameraSystem.mode,
      headlightsOn: this.vehicleController.headlightsOn,
      blinkerLeft: this.vehicleController.blinkerLeft,
      blinkerRight: this.vehicleController.blinkerRight,
      isGrounded: this.vehiclePhysics.isGrounded,
      throttleInput: this.vehiclePhysics.getTelemetry().throttle,
      braking: this.vehiclePhysics.braking,
      absActive: this.vehiclePhysics.absActive,
      tcsActive: this.vehiclePhysics.tcsActive,
      distanceKm: Math.round(this.vehicleController.getDistanceKm() * 100) / 100,
      playerX: Math.round(_carPos.x),
      playerZ: Math.round(_carPos.z),
      collisionCount: this.physics.collisionCount,
      glbLoadedCount: this.worldManager.glbLoadedCount,
      glbErrors: [...this.glbErrors],
      checkpointsReached: this.missions.getReachedCount(),
      checkpointsTotal: this.missions.getTotalCount(),
      roadDebugVisible: this.worldManager?.roadDebug.isVisible() ?? false,
      aiRace: this.lastAIRaceState,
    });
  }

  dispose(): void {
    this.running = false;
    this.renderPipeline.cancelScheduledFrame();
    this.resizeObserver?.disconnect();
    this.unsubscribers.forEach((u) => u());
    this.unsubscribers.length = 0;
    this.inputManager.detach();

    const canvas = this.renderPipeline.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.contextLostHandler);
    canvas.removeEventListener('webglcontextrestored', this.contextRestoredHandler);

    this.driftEffects?.dispose();
    this.beacon?.dispose();
    this.aiRace?.dispose();
    this.traffic?.dispose();
    this.vehicleController?.dispose();
    this.worldManager?.dispose();
    this.lighting?.dispose();
    this.assetManager?.dispose();
    this.materialLibrary?.dispose();
    this.workerManager?.dispose();
    this.physics?.dispose();
    this.audio.dispose();
    this.renderPipeline.dispose();
  }
}
