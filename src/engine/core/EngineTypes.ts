import { CameraMode, WeatherMode } from '../../config/EngineConfig';
import { DistrictType } from '../../config/WorldConfig';
import type { AIRaceState } from '../../game/missions/AIRaceSystem';

export interface EngineTelemetry {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  activeChunks: number;
  loadedAssets: number;
  memoryGeometries: number;
  memoryTextures: number;
  backend: 'WebGL2' | 'WebGPU' | 'WebGL';
  isSoftwareGl: boolean;
  speedKmh: number;
  rpm: number;
  gear: number;
  headingDeg: number;
  altitude: number;
  district: DistrictType;
  timeOfDayHours: number;
  weather: WeatherMode;
  cameraMode: CameraMode;
  headlightsOn: boolean;
  blinkerLeft: boolean;
  blinkerRight: boolean;
  isGrounded: boolean;
  throttleInput: number;
  braking: boolean;
  absActive: boolean;
  tcsActive: boolean;
  distanceKm: number;
  playerX: number;
  playerZ: number;
  collisionCount: number;
  glbLoadedCount: number;
  glbErrors: string[];
  checkpointsReached: number;
  checkpointsTotal: number;
  roadDebugVisible?: boolean;
  aiRace?: AIRaceState;
}

export interface LoadingProgress {
  stage: string;
  progress: number; // 0..100
  detail?: string;
  error?: string;
}

export type EngineLifecycleState = 'idle' | 'initializing' | 'ready' | 'running' | 'error';
