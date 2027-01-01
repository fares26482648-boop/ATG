import * as THREE from 'three';
import { WeatherMode } from '../../config/EngineConfig';
import { SolarState } from './TimeOfDayCycle';

const SKY_VERTEX_SHADER = `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uTime;
  uniform float uCloudCover;
  uniform float uStarVisibility;

  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);
    vec3 sky = mix(uHorizonColor, uZenithColor, pow(h, 0.55));

    // Crisp sun disc + subtle atmospheric Mie halo (restrained, no muddy glare)
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    sky += uSunColor * pow(sunDot, 10.0) * 0.24;
    sky += uSunColor * smoothstep(0.9985, 0.9996, sunDot) * 2.2;

    // Soft drifting coastal clouds above the horizon
    if (dir.y > 0.02 && uCloudCover > 0.01) {
      vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.15 + vec2(uTime * 0.012, uTime * 0.005);
      float c = fbm(cloudUv);
      float cloudMask = smoothstep(0.46 - uCloudCover * 0.16, 0.78, c) * smoothstep(0.02, 0.22, dir.y);
      vec3 cloudColor = mix(uHorizonColor * 1.15, vec3(0.98, 0.96, 0.93), clamp(uSunDir.y * 1.4 + 0.35, 0.18, 1.0));
      sky = mix(sky, cloudColor, cloudMask * uCloudCover * 0.65);
    }

    // Subtle stars at night
    if (uStarVisibility > 0.01 && dir.y > 0.08) {
      vec2 starGrid = floor(dir.xz / max(dir.y, 0.08) * 140.0);
      float s = hash(starGrid);
      if (s > 0.994) {
        sky += vec3(0.92, 0.95, 1.0) * uStarVisibility * smoothstep(0.08, 0.45, dir.y) * 0.85;
      }
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

/** Renders dynamic coastal sky dome, drifting clouds, stars, and optional light rain streaks */
export class SkyWeatherSystem {
  public readonly skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private rainPoints: THREE.Points;
  private rainPositions: Float32Array;
  private sandPoints: THREE.Points;
  private sandPositions: Float32Array;
  private weather: WeatherMode = 'partly_cloudy';
  private time = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(1450, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenithColor: { value: new THREE.Color(0x286aa8) },
        uHorizonColor: { value: new THREE.Color(0xc5dce8) },
        uSunDir: { value: new THREE.Vector3(0.6, 0.5, 0.4) },
        uSunColor: { value: new THREE.Color(0xfff1cf) },
        uTime: { value: 0 },
        uCloudCover: { value: 0.48 },
        uStarVisibility: { value: 0 },
      },
    });
    this.skyMesh = new THREE.Mesh(geo, this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.name = 'DynamicSkyDome';
    scene.add(this.skyMesh);

    // Lightweight rain particle system
    const rainCount = 900;
    this.rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 90;
      this.rainPositions[i * 3 + 1] = Math.random() * 42;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xcbdbe8,
      size: 0.24,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    scene.add(this.rainPoints);

    // Lightweight Egyptian sandstorm dust streaks
    const sandCount = 700;
    this.sandPositions = new Float32Array(sandCount * 3);
    for (let i = 0; i < sandCount; i++) {
      this.sandPositions[i * 3] = (Math.random() - 0.5) * 95;
      this.sandPositions[i * 3 + 1] = Math.random() * 24;
      this.sandPositions[i * 3 + 2] = (Math.random() - 0.5) * 95;
    }
    const sandGeo = new THREE.BufferGeometry();
    sandGeo.setAttribute('position', new THREE.BufferAttribute(this.sandPositions, 3));
    const sandMat = new THREE.PointsMaterial({
      color: 0xd9a760,
      size: 0.42,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.sandPoints = new THREE.Points(sandGeo, sandMat);
    this.sandPoints.visible = false;
    this.sandPoints.frustumCulled = false;
    scene.add(this.sandPoints);
  }

  setWeather(weather: WeatherMode): void {
    this.weather = weather;
    this.rainPoints.visible = weather === 'light_rain';
    this.sandPoints.visible = weather === 'sandstorm';
  }

  getWeatherMode(): WeatherMode {
    return this.weather;
  }

  getFogMultiplier(): number {
    switch (this.weather) {
      case 'clear':
        return 0.72;
      case 'partly_cloudy':
        return 0.92;
      case 'coastal_haze':
        return 1.85;
      case 'light_rain':
        return 1.6;
      case 'sandstorm':
        return 4.2;
      case 'agri_fog':
        return 5.4;
    }
  }

  update(
    dt: number,
    solar: SolarState,
    zenith: THREE.Color,
    horizon: THREE.Color,
    sunColor: THREE.Color,
    focusPos: THREE.Vector3,
  ): void {
    this.time += dt;
    this.skyMesh.position.copy(focusPos);

    const cloudCover =
      this.weather === 'clear' ? 0.14 :
      this.weather === 'partly_cloudy' ? 0.48 :
      this.weather === 'coastal_haze' ? 0.62 : 0.9;

    this.skyMat.uniforms.uTime.value = this.time;
    this.skyMat.uniforms.uZenithColor.value.copy(zenith);
    this.skyMat.uniforms.uHorizonColor.value.copy(horizon);
    this.skyMat.uniforms.uSunColor.value.copy(sunColor);
    this.skyMat.uniforms.uSunDir.value.set(
      solar.sunDirection[0],
      solar.sunDirection[1],
      solar.sunDirection[2],
    );
    this.skyMat.uniforms.uCloudCover.value = cloudCover;
    this.skyMat.uniforms.uStarVisibility.value = solar.nightFactor * (1 - cloudCover * 0.65);

    if (this.rainPoints.visible) {
      this.rainPoints.position.set(focusPos.x, focusPos.y - 6, focusPos.z);
      const pos = this.rainPositions;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] -= dt * 36;
        if (pos[i + 1] < -2) {
          pos[i + 1] = 38 + Math.random() * 6;
        }
      }
      this.rainPoints.geometry.attributes.position.needsUpdate = true;
    }

    if (this.sandPoints.visible) {
      this.sandPoints.position.set(focusPos.x, focusPos.y - 2, focusPos.z);
      const pos = this.sandPositions;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] += dt * 24;
        pos[i + 2] += dt * 8;
        if (pos[i] > 48) pos[i] = -48;
        if (pos[i + 2] > 48) pos[i + 2] = -48;
      }
      this.sandPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
    this.rainPoints.geometry.dispose();
    (this.rainPoints.material as THREE.Material).dispose();
    this.sandPoints.geometry.dispose();
    (this.sandPoints.material as THREE.Material).dispose();
  }
}
