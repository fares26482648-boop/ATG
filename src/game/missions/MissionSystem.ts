export interface Checkpoint {
  id: string;
  title: string;
  x: number;
  z: number;
  radius: number;
  reached: boolean;
}

/** Open-world mission & coastal discovery checkpoint foundation */
export class MissionSystem {
  public readonly checkpoints: Checkpoint[] = [
    { id: 'pavilion', title: 'جناح المراسي الساحلي', x: 34, z: -40, radius: 22, reached: false },
    { id: 'bridge', title: 'الجسر المعلق الساحلي', x: 160, z: 0, radius: 20, reached: false },
    { id: 'north_bridge', title: 'جسر الخليج الشمالي المنحني', x: 96, z: -242, radius: 22, reached: false },
    { id: 'south_bridge', title: 'جسر القوس الجنوبي', x: 96, z: 312, radius: 22, reached: false },
    { id: 'lighthouse', title: 'منارة الميناء', x: 112, z: -150, radius: 24, reached: false },
    { id: 'airport', title: 'المطار الدولي والمدرج', x: -310, z: 420, radius: 36, reached: false },
    { id: 'port', title: 'الميناء الصناعي والرافعات', x: 56, z: 460, radius: 32, reached: false },
    { id: 'keys', title: 'جزر الكيز الجنوبية', x: 165, z: 890, radius: 36, reached: false },
    { id: 'wetlands', title: 'الأراضي الرطبة والمستنقعات', x: -380, z: 720, radius: 38, reached: false },
    { id: 'tunnel', title: 'نفق الطريق السريع', x: 0, z: 180, radius: 18, reached: false },
  ];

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
}
