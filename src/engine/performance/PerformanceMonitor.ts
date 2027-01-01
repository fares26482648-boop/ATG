import * as THREE from 'three';

export interface PerformanceSnapshot {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export class PerformanceMonitor {
  private frames = 0;
  private accumTime = 0;
  private lastFps = 60;
  private lastFrameMs = 16.6;

  recordFrame(dt: number): void {
    this.frames++;
    this.accumTime += dt;
    this.lastFrameMs = dt * 1000;
    if (this.accumTime >= 0.45) {
      this.lastFps = Math.round(this.frames / this.accumTime);
      this.frames = 0;
      this.accumTime = 0;
    }
  }

  getSnapshot(renderer: THREE.WebGLRenderer): PerformanceSnapshot {
    const info = renderer.info;
    return {
      fps: this.lastFps,
      frameTimeMs: Math.round(this.lastFrameMs * 10) / 10,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
    };
  }
}
