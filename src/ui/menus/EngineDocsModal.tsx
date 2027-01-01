import React from 'react';
import { X, MapPin } from 'lucide-react';
import { EngineTelemetry } from '../../engine/core/EngineTypes';
import { WORLD_LANDMARKS } from '../../engine/world/WorldLandmarks';

interface EngineDocsModalProps {
  open: boolean;
  telemetry: EngineTelemetry | null;
  onClose: () => void;
  onTeleport: (x: number, z: number, yaw?: number) => void;
}

const SYSTEMS_DOCS = [
  {
    name: 'إدارة المحرك المركزية',
    path: 'src/engine/core/EngineManager.ts',
    desc: 'تنسيق دورة المحاكاة، الخطوة الزمنية الثابتة (Fixed Timestep)، ربط جميع الأنظمة المستقلة، والتخلص الآمن من الذاكرة.',
  },
  {
    name: 'محرك العرض ثلاثي الأبعاد',
    path: 'src/engine/rendering/RenderPipeline.ts',
    desc: 'دعم WebGL2 مع اكتشاف WebGPU، خريطة انعكاس RoomEnvironment IBL، موازنة ACES Filmic، وتكييف تلقائي للبطاقات البرمجية.',
  },
  {
    name: 'خامات PBR والإكساءات',
    path: 'src/engine/rendering/MaterialLibrary.ts',
    desc: 'خامات إجرائية عالية الدقة للإسفلت، الأرصفة، واجهات Art-Deco، أبراج الزجاج، والمياه مع خرائط Normal وRoughness وEmissive ليلاً.',
  },
  {
    name: 'الفيزياء والتصادمات (Rapier3D)',
    path: 'src/engine/physics/PhysicsWorld.ts',
    desc: 'تصادمات Trimesh مطابقة للتضاريس وBox colliders للمباني والجسور والنفق، منفصلة كلياً عن فيزياء المركبات.',
  },
  {
    name: 'نظام فيزياء السيارات',
    path: 'src/engine/physics/VehiclePhysics.ts',
    desc: 'تعليق رباعي العجلات عبر Raycasts، عزم محرك بـ 6 سرعات، تماسك جانبي للانجراف، واستقرار هوائي عند السرعات العالية.',
  },
  {
    name: 'التضاريس وWeb Worker',
    path: 'src/workers/terrainWorker.ts',
    desc: 'حساب ارتفاعات الساحل والتلال والشواطئ ومتجهات السطح والألوان الحيوية في خيط مستقل لمنع تجمّد الواجهة.',
  },
  {
    name: 'بث العالم المفتوح (Chunks)',
    path: 'src/engine/streaming/WorldStreamingSystem.ts',
    desc: 'تحميل تدريجي لمربعات 160×160م حول اللاعب وإزالة المناطق البعيدة مع تفريغ المجسمات والتصادمات وFrustum Culling.',
  },
  {
    name: 'تحميل أصول GLB / GLTF',
    path: 'src/engine/assets/AssetManager.ts',
    desc: 'تحميل حقيقي لملفي coastal_pavilion.glb وharbor_lighthouse.glb مع ذاكرة مؤقتة، عدّاد مراجع، وإبلاغ صريح بالأخطاء.',
  },
  {
    name: 'الإضاءة ودورة الوقت والطقس',
    path: 'src/engine/lighting/LightingSystem.ts',
    desc: 'قبة سماء GLSL، دورة 24 ساعة، ظلال تتبع المركبة، ضباب متناغم مع الأفق، وإضاءة تلقائية للشوارع والمباني والسيارات ليلاً.',
  },
  {
    name: 'الصوت الإجرائي',
    path: 'src/engine/audio/AudioEngine.ts',
    desc: 'توليف فوري لصوت المحرك حسب RPM، صرير الإطارات، الرياح، أمواج البحر، الاصطدامات، إشارات الانعطاف، والبوق.',
  },
];

export const EngineDocsModal: React.FC<EngineDocsModalProps> = ({
  open,
  telemetry,
  onClose,
  onTeleport,
}) => {
  if (!open) return null;

  const landmarks = WORLD_LANDMARKS;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/62" onClick={onClose}>
      <div
        className="w-full max-w-3xl max-h-[86vh] rounded-2xl gt-panel flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8">
          <div>
            <h2 className="text-base font-extrabold text-[#f8fafc]">توثيق معمارية المحرك ومعالم الاختبار</h2>
            <p className="text-xs text-[#94a3b8] mt-0.5">بنية الأنظمة المستقلة ومقاييس الأداء الفعلية</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-xl text-[#94a3b8] hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto engine-scroll px-5 py-4 space-y-5">
          {telemetry && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-white/5 border border-white/8">
                <p className="text-[#94a3b8] mb-0.5">الإطارات / الزمن</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-[#e5984a]">
                  {telemetry.fps} FPS · {telemetry.frameTimeMs}ms
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white/5 border border-white/8">
                <p className="text-[#94a3b8] mb-0.5">المناطق النشطة</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-[#2aa6a1]">
                  {telemetry.activeChunks} Chunks
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white/5 border border-white/8">
                <p className="text-[#94a3b8] mb-0.5">أوامر الرسم / المثلثات</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-[#f1f5f9]">
                  {telemetry.drawCalls} · {Math.round(telemetry.triangles / 1000)}k
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white/5 border border-white/8">
                <p className="text-[#94a3b8] mb-0.5">أصول GLB / المحرك</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-[#f1f5f9]">
                  {telemetry.glbLoadedCount} GLB · {telemetry.backend}
                </p>
              </div>
            </div>
          )}

          {/* Quick Teleport Landmarks for Testing Streaming & GLBs */}
          <div>
            <h3 className="text-xs font-bold text-[#e5984a] mb-2">الانتقال السريع لاختبار المناطق والمعالم</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {landmarks.map((lm) => (
                <button
                  key={lm.label}
                  onClick={() => {
                    onTeleport(lm.x, lm.z, lm.yaw);
                    onClose();
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-white/6 hover:bg-[#2aa6a1] hover:text-[#0b0f14] text-xs font-semibold text-[#e2e8f0] transition-colors cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{lm.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Systems Reference */}
          <div className="divide-y divide-white/8 border-t border-white/10">
            {SYSTEMS_DOCS.map((sys) => (
              <div key={sys.path} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-0.5">
                  <h4 className="text-sm font-bold text-[#f1f5f9]">{sys.name}</h4>
                  <code className="text-[11px] font-mono text-[#2aa6a1]">{sys.path}</code>
                </div>
                <p className="text-xs text-[#9fb0c0] leading-relaxed">{sys.desc}</p>
              </div>
            ))}
          </div>

          <div className="p-3 rounded-lg bg-white/4 border border-white/8 text-xs text-[#9fb0c0] space-y-1">
            <p className="font-semibold text-[#f1f5f9]">اختصارات لوحة المفاتيح</p>
            <p>
              <span className="font-mono text-[#e5984a]">WASD / الأسهم</span> قيادة ·{' '}
              <span className="font-mono text-[#e5984a]">Shift</span> تسارع ·{' '}
              <span className="font-mono text-[#e5984a]">Space</span> فرامل اليد ·{' '}
              <span className="font-mono text-[#e5984a]">1-5 / C</span> الكاميرات ·{' '}
              <span className="font-mono text-[#e5984a]">L</span> الأضواء ·{' '}
              <span className="font-mono text-[#e5984a]">Q / E</span> الإشارات ·{' '}
              <span className="font-mono text-[#e5984a]">F</span> البوق ·{' '}
              <span className="font-mono text-[#e5984a]">R</span> إعادة ضبط السيارة ·{' '}
              <span className="font-mono text-[#e5984a]">H</span> إخفاء الواجهة
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
