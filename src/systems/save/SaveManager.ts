export interface SavedWorldState {
  playerPosition: [number, number, number];
  playerYaw: number;
  vehicleColorHex: string;
  timeOfDayHours: number;
  distanceDrivenKm: number;
  lastSavedAt: number;
}

const SAVE_KEY = 'marasi_world_save_v1';

export class SaveManager {
  save(state: SavedWorldState): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...state, lastSavedAt: Date.now() }));
    } catch {
      // ignore storage failures
    }
  }

  load(): SavedWorldState | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as SavedWorldState;
    } catch {
      return null;
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
  }
}
