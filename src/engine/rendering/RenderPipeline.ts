import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EngineSettings, QUALITY_PRESETS } from '../../config/EngineConfig';

export interface RendererCapabilitiesInfo {
  backend: 'WebGL2' | 'WebGPU' | 'WebGL';
  webGpuSupported: boolean;
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  maxTextureSize: number;
  gpuName: string;
}

/**
 * Probes software WebGL from the actual GPU renderer string (never user agent)
 * so rendering cost adapts gracefully on SwiftShader / llvmpipe / headless VDI
 * without altering scene content, geometry, or UI.
 */
function detectSoftwareGl(): { isSoftware: boolean; gpuName: string; isWebGL2: boolean } {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      return { isSoftware: true, gpuName: 'Unavailable', isWebGL2: false };
    }
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpuName = String(gl.getParameter(param) || 'Unknown GPU');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuName);
    return { isSoftware, gpuName, isWebGL2 };
  } catch {
    return { isSoftware: true, gpuName: 'Fallback', isWebGL2: false };
  }
}

export class RenderPipeline {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly info: RendererCapabilitiesInfo;
  private pmremGenerator: THREE.PMREMGenerator;
  private envTexture: THREE.Texture | null = null;
  private container: HTMLElement;
  private frameId = 0;

  constructor(container: HTMLElement, settings: EngineSettings) {
    this.container = container;
    const probe = detectSoftwareGl();
    const webGpuSupported = typeof navigator !== 'undefined' && 'gpu' in navigator;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !probe.isSoftware,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !probe.isSoftware && settings.shadowQuality !== 'off';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const maxTex = this.renderer.capabilities.maxTextureSize;

    this.info = {
      // Uses production-stable WebGL2 pipeline while reporting WebGPU readiness when supported
      backend: probe.isWebGL2 ? 'WebGL2' : 'WebGL',
      webGpuSupported,
      isSoftwareGl: probe.isSoftware,
      maxAnisotropy: maxAniso,
      maxTextureSize: maxTex,
      gpuName: probe.gpuName,
    };

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.applySettings(settings);
    this.resize();
    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
  }

  initEnvironment(scene: THREE.Scene): void {
    // Mandatory procedural studio environment map so metals, car paint, and glass reflect accurately
    if (this.envTexture) {
      this.envTexture.dispose();
    }
    const envTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.envTexture = envTarget.texture;
    scene.environment = this.envTexture;
    scene.environmentIntensity = 0.85;
  }

  applySettings(settings: EngineSettings): void {
    const preset = QUALITY_PRESETS[settings.graphicsQuality];
    const baseDpr = this.info.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    const effectiveRatio = Math.max(0.5, Math.min(2.0, baseDpr * settings.resolutionScale));
    this.renderer.setPixelRatio(this.info.isSoftwareGl ? 1 : effectiveRatio);
    this.renderer.shadowMap.enabled = !this.info.isSoftwareGl && settings.shadowQuality !== 'off';
    this.resize();
  }

  resize(): void {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height, false);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.render(scene, camera);
  }

  prewarmShaders(scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.info.isSoftwareGl) {
      this.renderer.compile(scene, camera);
    }
  }

  /**
   * Paces continuous render loops on software WebGL via WebGL2 fenceSync
   * so CPU rasterization finishes cleanly without starving the UI thread.
   */
  scheduleNextFrame(callback: (timeMs: number) => void): void {
    if (!this.info.isSoftwareGl) {
      this.frameId = requestAnimationFrame(callback);
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => callback(performance.now()), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(() => callback(performance.now()), 80);
    }
  }

  cancelScheduledFrame(): void {
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.frameId = 0;
  }

  dispose(): void {
    this.cancelScheduledFrame();
    this.envTexture?.dispose();
    this.pmremGenerator.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderer.dispose();
  }
}
