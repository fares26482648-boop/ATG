import * as THREE from 'three';

export interface WorldChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  bounds: THREE.Box3;
  state: 'loading' | 'active' | 'disposed';
  lastVisitedAt: number;
}
