import React from 'react';
import { Play, SlidersHorizontal, BookOpen } from 'lucide-react';

interface StartOverlayProps {
  onStart: () => void;
  onOpenSettings: () => void;
  onOpenDocs: () => void;
  glbLoadedCount: number;
  glbErrors: string[];
}

export const StartOverlay: React.FC<StartOverlayProps> = ({
  onStart,
  onOpenSettings,
  onOpenDocs,
  glbLoadedCount,
  glbErrors,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-between py-10 px-6 pointer-events-none">
      {/* Top coastal brand presentation */}
      <div className="flex flex-col items-center text-center pointer-events-auto">
        <p className="text-xs font-bold tracking-wider text-[#f0aa5e] mb-1.5 drop-shadow-[0_1px_10px_rgba(0,0,0,0.85)]">
          محاكي عالم مفتوح ثلاثي الأبعاد
        </p>
        <h1 className="text-4xl sm:text-6xl font-extrabold text-[#f8f5ef] tracking-tight drop-shadow-[0_4px_22px_rgba(0,0,0,0.72)]">
          مراسي الساحل
        </h1>
        <p className="mt-2.5 text-xs sm:text-sm text-[#e2e8f0]/95 max-w-md drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]">
          شبه جزيرة ساحلية 8×8 كم مع طرق منحنية وجسور ومطار دولي وفيزياء قيادة واقعية
        </p>
      </div>

      {/* Bottom primary entry action keeping center 3D car & skyline unobstructed */}
      <div className="flex flex-col items-center gap-3.5 pointer-events-auto">
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="flex items-center gap-2 px-8 py-3.5 rounded-2xl bg-[#e5984a] hover:bg-[#f2aa60] text-[#090d13] font-extrabold text-sm transition-all cursor-pointer whitespace-nowrap shadow-xl shadow-[#e5984a]/25"
          >
            <Play className="w-4 h-4 fill-current" />
            ابدأ القيادة
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            className="flex items-center gap-2 px-5 py-3.5 rounded-2xl gt-panel text-[#f1f5f9] hover:border-white/25 font-bold text-sm transition-all cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-4 h-4" />
            الإعدادات
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenDocs();
            }}
            className="flex items-center gap-2 px-5 py-3.5 rounded-2xl gt-panel text-[#f1f5f9] hover:border-white/25 font-bold text-sm transition-all cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4" />
            الخريطة والتوثيق
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 text-[11px] text-[#e2e8f0]/90 gt-panel rounded-xl px-4 py-1.5">
          <span>WASD / الأسهم للقيادة</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>Space فرامل اليد</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>M الخريطة</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>C الكاميرا</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>{glbLoadedCount} معالم GLB</span>
        </div>

        {glbErrors.length > 0 && (
          <div className="max-w-lg text-xs text-red-200 bg-red-950/90 border border-red-400/35 rounded-xl px-4 py-2.5">
            تحذير تحميل الأصول: {glbErrors[0]}
          </div>
        )}
      </div>
    </div>
  );
};
