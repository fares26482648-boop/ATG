export interface WorldLandmark {
  id: string;
  label: string;
  x: number;
  z: number;
  yaw: number;
  color: string;
}

/** Shared source of truth for map pins, teleport shortcuts, and discovery checkpoints across 12x12 km (144 km²) */
export const WORLD_LANDMARKS: WorldLandmark[] = [
  { id: 'pavilion', label: 'جناح المراسي (GLB)', x: 34, z: -18, yaw: 0, color: '#e5984a' },
  { id: 'downtown', label: 'وسط المدينة والأبراج', x: -115, z: -40, yaw: Math.PI, color: '#38bdf8' },
  { id: 'bridge', label: 'الجسر المعلق الساحلي', x: 160, z: -95, yaw: Math.PI, color: '#2aa6a1' },
  { id: 'north_bridge', label: 'الجسر الشمالي المنحني', x: 98, z: -244, yaw: -1.4, color: '#2aa6a1' },
  { id: 'south_bridge', label: 'جسر القوس الجنوبي', x: 98, z: 312, yaw: -1.4, color: '#2aa6a1' },
  { id: 'lighthouse', label: 'منارة الميناء (GLB)', x: 105, z: -143, yaw: -0.78, color: '#fbbf24' },
  { id: 'airport', label: 'المطار الدولي والمدرج', x: -310, z: 540, yaw: 0, color: '#a78bfa' },
  { id: 'port', label: 'الميناء الصناعي والرافعات', x: 9, z: 420, yaw: Math.PI, color: '#f97316' },
  { id: 'tunnel', label: 'نفق الطريق السريع', x: 9, z: 140, yaw: Math.PI, color: '#94a3b8' },
  { id: 'north_town', label: 'بورت جيلهورن الشمالية', x: -120, z: -2240, yaw: 0, color: '#f43f5e' },
  { id: 'north_causeway', label: 'جزر الخليج الشمالية', x: 160, z: -1450, yaw: 0, color: '#38bdf8' },
  { id: 'highlands_west', label: 'طريق المرتفعات الغربية', x: -1450, z: -1600, yaw: Math.PI / 2, color: '#84cc16' },
  { id: 'mount_ridge', label: 'قمم وجبال الشمال الغربي', x: -2280, z: -1600, yaw: Math.PI / 2, color: '#a3e635' },
  { id: 'wetlands', label: 'الأراضي الرطبة والمستنقعات', x: -460, z: 1600, yaw: Math.PI / 2, color: '#4ade80' },
  { id: 'deep_glades', label: 'قلب المستنقعات الغربية', x: -1850, z: 1600, yaw: Math.PI / 2, color: '#22c55e' },
  { id: 'keys_mid', label: 'وسط أرخبيل جزر الكيز', x: 160, z: 2150, yaw: Math.PI, color: '#2dd4bf' },
  { id: 'keys_far', label: 'نهاية جزر الكيز الاستوائية', x: 160, z: 4420, yaw: 0, color: '#06b6d4' },
];
