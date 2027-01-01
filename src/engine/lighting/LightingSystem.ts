import * as THREE from 'three';
import { QUALITY_PRESETS, EngineSettings, WeatherMode } from '../../config/EngineConfig';
import { TimeOfDayCycle, SolarState } from './TimeOfDayCycle';
import { SkyWeatherSystem } from './SkyWeatherSystem';
import { MaterialLibrary } from '../rendering/MaterialLibrary';

const _dayZenith = new THREE.Color(0x2867a3);
const _sunsetZenith = new THREE.Color(0x3a426e);
const _nightZenith = new THREE.Color(0x0a1324);

const _dayHorizon = new THREE.Color(0xc4dde9);
const _sunsetHorizon = new THREE.Color(0xe6956a);
const _nightHorizon = new THREE.Color(0x182538);

const _daySun = new THREE.Color(0xfff1d6);
const _sunsetSun = new THREE.Color(0xff9f60);
const _moonColor = new THREE.Color(0x88a8d8);

const _currZenith = new THREE.Color();
const _currHorizon = new THREE.Color();
const _currSun = new THREE.Color();

/**
 * Coordinates the warm/cool key DirectionalLight (with player-tracking shadow frustum),
 * HemisphereLight fill, horizon-matched exponential fog, dynamic sky dome, and night emissives.
 */
export class LightingSystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly timeCycle: TimeOfDayCycle;
  public readonly skyWeather: SkyWeatherSystem;
  private scene: THREE.Scene;
  private materials: MaterialLibrary;
  private fog: THREE.FogExp2;
  private baseFogDensity = 0.00145;
  private fogQualityScale = 0.9;

  constructor(
    scene: THREE.Scene,
    materials: MaterialLibrary,
    settings: EngineSettings,
    isSoftwareGl: boolean,
  ) {
    this.scene = scene;
    this.materials = materials;
    this.timeCycle = new TimeOfDayCycle(
      settings.timeOfDayHours,
      settings.autoTimeCycle,
      settings.timeCycleSpeed,
    );

    // Key solar directional light with tight orthographic shadow bounds following player
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
    this.sunLight.position.set(80, 110, 60);
    this.sunLight.castShadow = !isSoftwareGl && settings.shadowQuality !== 'off';
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    const d = 115;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 340;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Cool sky / warm ground hemisphere fill (never flat ambient alone)
    this.hemiLight = new THREE.HemisphereLight(0x9ac6e8, 0x6b604e, 0.92);
    this.scene.add(this.hemiLight);

    this.fog = new THREE.FogExp2(0xc4dde9, this.baseFogDensity);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0xc4dde9);

    this.skyWeather = new SkyWeatherSystem(scene);
    this.applySettings(settings, isSoftwareGl);
  }

  applySettings(settings: EngineSettings, isSoftwareGl: boolean): void {
    const preset = QUALITY_PRESETS[settings.graphicsQuality];
    this.fogQualityScale = preset.fogDensityScale;
    this.timeCycle.autoAdvance = settings.autoTimeCycle;
    this.timeCycle.speedMultiplier = settings.timeCycleSpeed;
    this.skyWeather.setWeather(settings.weather);

    const shadowMapDim =
      settings.shadowQuality === 'high' ? 2048 :
      settings.shadowQuality === 'medium' ? 1024 : 512;

    this.sunLight.castShadow = !isSoftwareGl && settings.shadowQuality !== 'off';
    if (this.sunLight.shadow.mapSize.width !== shadowMapDim) {
      this.sunLight.shadow.mapSize.set(shadowMapDim, shadowMapDim);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  setWeather(weather: WeatherMode): void {
    this.skyWeather.setWeather(weather);
  }

  setHour(hour: number): void {
    this.timeCycle.setHour(hour);
  }

  update(dt: number, focusPos: THREE.Vector3): SolarState {
    const solar = this.timeCycle.update(dt);

    // Blend zenith, horizon, and solar tint cleanly
    _currZenith.copy(_dayZenith).lerp(_sunsetZenith, solar.sunsetFactor * 0.85).lerp(_nightZenith, solar.nightFactor);
    _currHorizon.copy(_dayHorizon).lerp(_sunsetHorizon, solar.sunsetFactor * 0.88).lerp(_nightHorizon, solar.nightFactor);
    _currSun.copy(_daySun).lerp(_sunsetSun, solar.sunsetFactor).lerp(_moonColor, solar.nightFactor);

    // Follow player focus smoothly for crisp shadows everywhere in the open world
    const dirY = Math.max(0.22, Math.abs(solar.sunElevation));
    this.sunLight.position.set(
      focusPos.x + solar.sunDirection[0] * 140,
      focusPos.y + dirY * 145,
      focusPos.z + solar.sunDirection[2] * 140,
    );
    this.sunLight.target.position.copy(focusPos);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.color.copy(_currSun);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.45, 0.55, solar.nightFactor);

    this.hemiLight.color.copy(_currHorizon);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.36, solar.nightFactor);

    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.88, 0.28, solar.nightFactor);

    // Match fog color seamlessly to sky horizon (amber for sandstorms, misty white for agricultural fog)
    const activeWeather = this.skyWeather.getWeatherMode();
    if (activeWeather === 'sandstorm') {
      _currHorizon.lerp(new THREE.Color(0xcfa062), 0.72);
      _currZenith.lerp(new THREE.Color(0xb88446), 0.55);
    } else if (activeWeather === 'agri_fog') {
      _currHorizon.lerp(new THREE.Color(0xe2e8f0), 0.78);
      _currZenith.lerp(new THREE.Color(0xcbd5e1), 0.45);
    }
    this.fog.color.copy(_currHorizon);
    this.fog.density =
      this.baseFogDensity * this.fogQualityScale * this.skyWeather.getFogMultiplier();
    (this.scene.background as THREE.Color).copy(_currHorizon);

    this.skyWeather.update(dt, solar, _currZenith, _currHorizon, _currSun, focusPos);
    this.materials.updateNightFactor(solar.nightFactor);

    return solar;
  }

  dispose(): void {
    this.skyWeather.dispose();
    this.scene.remove(this.sunLight, this.sunLight.target, this.hemiLight);
  }
}
