import {
  buildTerrainChunkBuffers,
  TerrainWorkerRequest,
  TerrainWorkerResponse,
} from '../../workers/terrainWorker';

type PendingJob = {
  resolve: (data: TerrainWorkerResponse) => void;
  reject: (err: unknown) => void;
};

/**
 * Manages the dedicated terrain Web Worker with automatic synchronous fallback
 * if Worker creation is restricted by the runtime environment.
 */
export class WebWorkerManager {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingJob>();
  public readonly usingWorker: boolean;

  constructor() {
    try {
      this.worker = new Worker(new URL('../../workers/terrainWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (e: MessageEvent<TerrainWorkerResponse>) => {
        const job = this.pending.get(e.data.id);
        if (job) {
          this.pending.delete(e.data.id);
          job.resolve(e.data);
        }
      };
      this.worker.onerror = (err) => {
        console.warn('[WebWorkerManager] Terrain worker error, falling back to main thread:', err.message);
        for (const job of this.pending.values()) {
          job.reject(err);
        }
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
      this.usingWorker = true;
    } catch {
      this.worker = null;
      this.usingWorker = false;
    }
  }

  generateTerrainChunk(
    cx: number,
    cz: number,
    chunkSize: number,
    segments: number,
  ): Promise<TerrainWorkerResponse> {
    const id = this.nextId++;
    const req: TerrainWorkerRequest = { id, cx, cz, chunkSize, segments };

    if (!this.worker) {
      return Promise.resolve(buildTerrainChunkBuffers(req));
    }

    return new Promise<TerrainWorkerResponse>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.worker!.postMessage(req);
      } catch {
        this.pending.delete(id);
        resolve(buildTerrainChunkBuffers(req));
      }
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }
}
