import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/addons/loaders/GLTFLoader.js';

export interface GLBLoadOptions {
  timeoutMs?: number;
  retries?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/** Handles async loading and validation of real binary GLB/GLTF models */
export class GLBLoaderService {
  private loader: GLTFLoader;

  constructor(manager?: THREE.LoadingManager) {
    this.loader = new GLTFLoader(manager);
  }

  async load(url: string, options: GLBLoadOptions = {}): Promise<GLTF> {
    const timeoutMs = options.timeoutMs ?? 20000;
    const retries = options.retries ?? 1;
    let lastError: unknown;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const gltf = await this.loadOnce(url, timeoutMs);
        gltf.scene.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = options.castShadow ?? true;
            mesh.receiveShadow = options.receiveShadow ?? true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial) {
                m.envMapIntensity = 1.15;
              }
            }
          }
        });
        return gltf;
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }
    throw new Error(
      `فشل تحميل المجسم ثلاثي الأبعاد (${url}): ${lastError instanceof Error ? lastError.message : String(lastError)}`,
    );
  }

  private loadOnce(url: string, timeoutMs: number): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('انتهت مهلة تحميل الملف'));
        }
      }, timeoutMs);

      this.loader.load(
        url,
        (gltf) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          if (!gltf?.scene || gltf.scene.children.length === 0) {
            reject(new Error('ملف GLB فارغ أو تالف'));
            return;
          }
          resolve(gltf);
        },
        undefined,
        (error) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          reject(error);
        },
      );
    });
  }
}
