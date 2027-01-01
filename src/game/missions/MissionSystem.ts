import { WORLD_LANDMARKS } from '../../engine/world/WorldLandmarks';

export interface Checkpoint {
  id: string;
  title: string;
  x: number;
  z: number;
  radius: number;
  color: string;
  reached: boolean;
}

/** Open-world mission & Vice City discovery checkpoints synced identically with WORLD_LANDMARKS */
export class MissionSystem {
  public readonly checkpoints: Checkpoint[] = WORLD_LANDMARKS.map((lm) => ({
    id: lm.id,
    title: lm.label,
    x: lm.x,
    z: lm.z,
    radius: lm.id === 'airport' || lm.id === 'keys_mid' || lm.id === 'keys_far' ? 42 : 28,
    color: lm.color,
    reached: false,
  }));

  update(playerX: number, playerZ: number): Checkpoint | null {
    for (const cp of this.checkpoints) {
      if (!cp.reached && Math.hypot(playerX - cp.x, playerZ - cp.z) <= cp.radius) {
        cp.reached = true;
        return cp;
      }
    }
    return null;
  }

  getReachedCount(): number {
    return this.checkpoints.filter((c) => c.reached).length;
  }

  getTotalCount(): number {
    return this.checkpoints.length;
  }

  /** Returns the nearest unvisited checkpoint for guiding the player's next destination */
  getNearestUnvisited(playerX: number, playerZ: number): Checkpoint | null {
    let best: Checkpoint | null = null;
    let bestDist = Infinity;
    for (const cp of this.checkpoints) {
      if (cp.reached) continue;
      const d = Math.hypot(playerX - cp.x, playerZ - cp.z);
      if (d < bestDist) {
        bestDist = d;
        best = cp;
      }
    }
    return best;
  }
}
