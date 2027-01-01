import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { EventBus } from '../systems-bridge';

/**
 * Central Rapier3D physics engine wrapper handling WASM initialization,
 * rigid bodies, static trimesh/cuboid colliders, raycasting, and collision events.
 */
export class PhysicsWorld {
  public rapier!: typeof RAPIER;
  public world!: RAPIER.World;
  public eventQueue!: RAPIER.EventQueue;
  private initialized = false;
  private chunkColliders = new Map<string, RAPIER.Collider[]>();
  private eventBus: EventBus;
  public collisionCount = 0;
  private lastImpactTime = 0;

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.rapier = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: WORLD_CONFIG.gravity, z: 0 });
    this.eventQueue = new RAPIER.EventQueue(true);
    this.initialized = true;
  }

  isReady(): boolean {
    return this.initialized;
  }

  step(): void {
    if (!this.initialized) return;
    this.world.step(this.eventQueue);

    const now = performance.now();
    this.eventQueue.drainCollisionEvents((handle1, handle2, started) => {
      if (!started) return;
      const c1 = this.world.getCollider(handle1);
      const c2 = this.world.getCollider(handle2);
      if (!c1 || !c2) return;
      const rb1 = c1.parent();
      const rb2 = c2.parent();
      const isVehicleInvolved =
        (rb1 && rb1.isDynamic()) || (rb2 && rb2.isDynamic());
      if (isVehicleInvolved && now - this.lastImpactTime > 120) {
        const vel1 = rb1 ? rb1.linvel() : { x: 0, y: 0, z: 0 };
        const vel2 = rb2 ? rb2.linvel() : { x: 0, y: 0, z: 0 };
        const impactSpeed = Math.hypot(vel1.x - vel2.x, vel1.y - vel2.y, vel1.z - vel2.z);
        if (impactSpeed > 3.2) {
          this.collisionCount++;
          this.lastImpactTime = now;
          this.eventBus.emit('physics:collision', {
            speed: impactSpeed,
            intensity: Math.min(1, impactSpeed / 22),
          });
        }
      }
    });
  }

  /** Register a static trimesh collider tied to a world chunk key for safe unloading */
  addChunkTrimesh(
    key: string,
    vertices: Float32Array,
    indices: Uint32Array,
    offsetX: number,
    offsetY: number,
    offsetZ: number,
    friction = 0.85,
  ): RAPIER.Collider | null {
    if (!this.initialized) return null;
    try {
      const desc = this.rapier.ColliderDesc.trimesh(vertices, indices)
        .setTranslation(offsetX, offsetY, offsetZ)
        .setFriction(friction)
        .setRestitution(0.05);
      const col = this.world.createCollider(desc);
      this.trackChunkCollider(key, col);
      return col;
    } catch (err) {
      console.warn('[PhysicsWorld] Failed to create chunk trimesh:', key, err);
      return null;
    }
  }

  /** Register a static oriented box collider (buildings, bridges, barriers, curbs) */
  addChunkBox(
    key: string,
    cx: number,
    cy: number,
    cz: number,
    halfW: number,
    halfH: number,
    halfD: number,
    rotY = 0,
    friction = 0.55,
    restitution = 0.12,
  ): RAPIER.Collider | null {
    if (!this.initialized) return null;
    const halfRot = rotY * 0.5;
    const desc = this.rapier.ColliderDesc.cuboid(halfW, halfH, halfD)
      .setTranslation(cx, cy, cz)
      .setRotation({ x: 0, y: Math.sin(halfRot), z: 0, w: Math.cos(halfRot) })
      .setFriction(friction)
      .setRestitution(restitution)
      .setActiveEvents(this.rapier.ActiveEvents.COLLISION_EVENTS);
    const col = this.world.createCollider(desc);
    this.trackChunkCollider(key, col);
    return col;
  }

  /** Register a static box collider with full 3D orientation (yaw + pitch + roll) for sloped/curved bridge decks */
  addChunkOrientedBox(
    key: string,
    cx: number,
    cy: number,
    cz: number,
    halfW: number,
    halfH: number,
    halfD: number,
    qx: number,
    qy: number,
    qz: number,
    qw: number,
    friction = 0.94,
    restitution = 0.02,
  ): RAPIER.Collider | null {
    if (!this.initialized) return null;
    const desc = this.rapier.ColliderDesc.cuboid(halfW, halfH, halfD)
      .setTranslation(cx, cy, cz)
      .setRotation({ x: qx, y: qy, z: qz, w: qw })
      .setFriction(friction)
      .setRestitution(restitution)
      .setActiveEvents(this.rapier.ActiveEvents.COLLISION_EVENTS);
    const col = this.world.createCollider(desc);
    this.trackChunkCollider(key, col);
    return col;
  }

  private trackChunkCollider(key: string, col: RAPIER.Collider): void {
    let list = this.chunkColliders.get(key);
    if (!list) {
      list = [];
      this.chunkColliders.set(key, list);
    }
    list.push(col);
  }

  removeChunkColliders(key: string): void {
    if (!this.initialized) return;
    const list = this.chunkColliders.get(key);
    if (!list) return;
    for (const col of list) {
      if (this.world.getCollider(col.handle)) {
        this.world.removeCollider(col, false);
      }
    }
    this.chunkColliders.delete(key);
  }

  castRayDown(
    x: number,
    y: number,
    z: number,
    maxDist: number,
    excludeBody?: RAPIER.RigidBody,
  ): { distance: number; normalX: number; normalY: number; normalZ: number } | null {
    if (!this.initialized) return null;
    const ray = new this.rapier.Ray({ x, y, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDist,
      true,
      undefined,
      undefined,
      undefined,
      excludeBody,
    );
    if (!hit) return null;
    return {
      distance: hit.timeOfImpact,
      normalX: hit.normal.x,
      normalY: hit.normal.y,
      normalZ: hit.normal.z,
    };
  }

  castRay(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    maxDist: number,
    excludeBody?: RAPIER.RigidBody,
  ): number | null {
    if (!this.initialized) return null;
    const ray = new this.rapier.Ray(origin, dir);
    const hit = this.world.castRay(ray, maxDist, true, undefined, undefined, undefined, excludeBody);
    return hit ? hit.timeOfImpact : null;
  }

  dispose(): void {
    if (!this.initialized) return;
    this.chunkColliders.clear();
    this.eventQueue.free();
    this.world.free();
    this.initialized = false;
  }
}
