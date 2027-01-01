import { WORLD_CONFIG } from '../../config/WorldConfig';
import { chunkKey } from '../../utils/MathUtils';
import { ChunkManager } from './ChunkManager';
import { FrustumCuller } from '../performance/FrustumCuller';
import * as THREE from 'three';

/**
 * Dynamically streams world chunks around the player/camera position
 * and unloads distant chunks beyond the configured radius to keep RAM flat.
 */
export class WorldStreamingSystem {
  private chunkManager: ChunkManager;
  private frustumCuller = new FrustumCuller();
  private radius: number;
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;
  private queue: { cx: number; cz: number; key: string; distSq: number }[] = [];
  private isProcessing = false;

  constructor(chunkManager: ChunkManager, initialRadius = 2) {
    this.chunkManager = chunkManager;
    this.radius = Math.max(1, Math.min(4, initialRadius));
  }

  setRadius(radius: number): void {
    const next = Math.max(1, Math.min(4, Math.round(radius)));
    if (next !== this.radius) {
      this.radius = next;
      this.lastCenterCx = Number.NaN;
    }
  }

  getRadius(): number {
    return this.radius;
  }

  /** Synchronously queues and awaits initial chunks around spawn during loading screen */
  async preloadAround(x: number, z: number, onProgress?: (done: number, total: number) => void): Promise<void> {
    const centerCx = Math.round(x / WORLD_CONFIG.chunkSize);
    const centerCz = Math.round(z / WORLD_CONFIG.chunkSize);
    this.lastCenterCx = centerCx;
    this.lastCenterCz = centerCz;

    const initialList: { cx: number; cz: number; key: string; distSq: number }[] = [];
    for (let dz = -this.radius; dz <= this.radius; dz++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        initialList.push({ cx, cz, key: chunkKey(cx, cz), distSq: dx * dx + dz * dz });
      }
    }
    initialList.sort((a, b) => a.distSq - b.distSq);

    let done = 0;
    for (const item of initialList) {
      await this.chunkManager.loadChunk(item.cx, item.cz, item.key);
      done++;
      onProgress?.(done, initialList.length);
    }
  }

  /** Per-frame streaming check + frustum visibility culling for active chunks */
  update(focusX: number, focusZ: number, camera: THREE.Camera): void {
    const centerCx = Math.round(focusX / WORLD_CONFIG.chunkSize);
    const centerCz = Math.round(focusZ / WORLD_CONFIG.chunkSize);

    if (centerCx !== this.lastCenterCx || centerCz !== this.lastCenterCz) {
      this.lastCenterCx = centerCx;
      this.lastCenterCz = centerCz;
      this.refreshChunks(centerCx, centerCz);
    }

    // Frustum culling per chunk bounding box
    this.frustumCuller.update(camera);
    for (const chunk of this.chunkManager.chunks.values()) {
      const dist = Math.hypot(chunk.cx - centerCx, chunk.cz - centerCz);
      // Always keep immediate center chunk visible to prevent close-range shadow pop
      chunk.group.visible = dist <= 1.1 || this.frustumCuller.intersectsBox(chunk.bounds);
    }
  }

  private refreshChunks(centerCx: number, centerCz: number): void {
    const unloadRadius = this.radius + 1;
    const needed = new Set<string>();
    const pending: { cx: number; cz: number; key: string; distSq: number }[] = [];

    const maxChunk = Math.floor(WORLD_CONFIG.maxWorldHalfExtent / WORLD_CONFIG.chunkSize);

    for (let dz = -this.radius; dz <= this.radius; dz++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        if (Math.abs(cx) > maxChunk || Math.abs(cz) > maxChunk) continue;
        const key = chunkKey(cx, cz);
        needed.add(key);
        if (!this.chunkManager.chunks.has(key)) {
          pending.push({ cx, cz, key, distSq: dx * dx + dz * dz });
        }
      }
    }

    // Unload distant chunks safely
    for (const [key, chunk] of Array.from(this.chunkManager.chunks.entries())) {
      const dx = Math.abs(chunk.cx - centerCx);
      const dz = Math.abs(chunk.cz - centerCz);
      if (dx > unloadRadius || dz > unloadRadius || (!needed.has(key) && Math.hypot(dx, dz) > this.radius + 0.8)) {
        this.chunkManager.unloadChunk(key);
      }
    }

    pending.sort((a, b) => a.distSq - b.distSq);
    this.queue = pending;
    this.pumpQueue();
  }

  private async pumpQueue(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;
    while (this.queue.length > 0) {
      const item = this.queue.shift()!;
      if (
        Math.abs(item.cx - this.lastCenterCx) <= this.radius &&
        Math.abs(item.cz - this.lastCenterCz) <= this.radius
      ) {
        await this.chunkManager.loadChunk(item.cx, item.cz, item.key);
      }
    }
    this.isProcessing = false;
  }

  getActiveChunkCount(): number {
    return this.chunkManager.getActiveCount();
  }

  dispose(): void {
    this.queue.length = 0;
    this.chunkManager.disposeAll();
  }
}
