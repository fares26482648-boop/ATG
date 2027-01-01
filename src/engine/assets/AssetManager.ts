import * as THREE from 'three';
import { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLBLoaderService, GLBLoadOptions } from './GLBLoaderService';
import { disposeObject3D } from '../../utils/DisposalUtils';

interface CachedModelEntry {
  gltf: GLTF;
  refCount: number;
  lastUsedAt: number;
}

/**
 * Scalable AssetManager providing deduplicated async GLB/GLTF loading,
 * reference-counted caching, explicit error reporting (never silently hiding
 * corrupt files with fake placeholder cubes), and safe memory cleanup.
 */
export class AssetManager {
  private models = new Map<string, CachedModelEntry>();
  private inFlight = new Map<string, Promise<GLTF>>();
  private textures = new Map<string, THREE.Texture>();
  private errors: string[] = [];
  private loadingManager: THREE.LoadingManager;
  private glbLoader: GLBLoaderService;

  constructor() {
    this.loadingManager = new THREE.LoadingManager();
    this.glbLoader = new GLBLoaderService(this.loadingManager);
    THREE.Cache.enabled = true;
  }

  async loadGLB(key: string, url: string, options?: GLBLoadOptions): Promise<THREE.Group> {
    const cached = this.models.get(key);
    if (cached) {
      cached.refCount++;
      cached.lastUsedAt = performance.now();
      return cached.gltf.scene.clone(true);
    }

    let promise = this.inFlight.get(key);
    if (!promise) {
      promise = this.glbLoader.load(url, options);
      this.inFlight.set(key, promise);
    }

    try {
      const gltf = await promise;
      this.inFlight.delete(key);
      this.models.set(key, {
        gltf,
        refCount: 1,
        lastUsedAt: performance.now(),
      });
      return gltf.scene.clone(true);
    } catch (err) {
      this.inFlight.delete(key);
      const msg = err instanceof Error ? err.message : String(err);
      this.errors.push(msg);
      console.error('[AssetManager]', msg);
      throw err;
    }
  }

  releaseModel(key: string): void {
    const entry = this.models.get(key);
    if (!entry) return;
    entry.refCount = Math.max(0, entry.refCount - 1);
    entry.lastUsedAt = performance.now();
  }

  pruneUnused(maxAgeMs = 120_000): number {
    const now = performance.now();
    let freed = 0;
    for (const [key, entry] of this.models.entries()) {
      if (entry.refCount === 0 && now - entry.lastUsedAt > maxAgeMs) {
        disposeObject3D(entry.gltf.scene, false);
        this.models.delete(key);
        freed++;
      }
    }
    return freed;
  }

  getLoadedModelCount(): number {
    return this.models.size;
  }

  getErrors(): string[] {
    return [...this.errors];
  }

  clearErrors(): void {
    this.errors.length = 0;
  }

  dispose(): void {
    for (const entry of this.models.values()) {
      disposeObject3D(entry.gltf.scene, false);
    }
    this.models.clear();
    for (const tex of this.textures.values()) {
      tex.dispose();
    }
    this.textures.clear();
    this.inFlight.clear();
  }
}
