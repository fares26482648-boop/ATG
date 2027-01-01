export interface WorldLandmark {
  id: string;
  label: string;
  x: number;
  z: number;
  yaw: number;
  color: string;
}

/** Shared source of truth for map pins, teleport shortcuts, and discovery checkpoints */
export const WORLD_LANDMARKS: WorldLandmark[] = [
  { id: 'pavilion', label: 'جناح المراسي (GLB)', x: 34, z: -18, yaw: 0, color: '#e5984a' },
  { id: 'downtown', label: 'وسط المدينة والأبراج', x: -115, z: -40, yaw: Math.PI, color: '#38bdf8' },
  { id: 'bridge', label: 'الجسر المعلق الساحلي', x: 160, z: -95, yaw: Math.PI, color: '#2aa6a1' },
  { id: 'north_bridge', label: 'الجسر الشمالي المنحني', x: 98, z: -244, yaw: -1.4, color: '#2aa6a1' },
  { id: 'south_bridge', label: 'جسر القوس الجنوبي', x: 98, z: 312, yaw: -1.4, color: '#2aa6a1' },
  { id: 'lighthouse', label: 'منارة الميناء (GLB)', x: 96, z: -135, yaw: -0.6, color: '#fbbf24' },
  { id: 'airport', label: 'المطار الدولي والمدرج', x: -310, z: 540, yaw: 0, color: '#a78bfa' },
  { id: 'port', label: 'الميناء الصناعي والرافعات', x: 9, z: 420, yaw: Math.PI, color: '#f97316' },
  { id: 'keys', label: 'جزر الكيز الجنوبية', x: 160, z: 890, yaw: Math.PI, color: '#2dd4bf' },
  { id: 'wetlands', label: 'الأراضي الرطبة والمستنقعات', x: -380, z: 720, yaw: -0.5, color: '#4ade80' },
  { id: 'tunnel', label: 'نفق الطريق السريع', x: 9, z: 140, yaw: Math.PI, color: '#94a3b8' },
];
