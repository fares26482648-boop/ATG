import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  BookOpen,
  RotateCcw,
  Sun,
  Lightbulb,
  ArrowLeft,
  ArrowRight,
  Map as MapIcon,
  Gamepad2,
  Route,
  Flag,
} from 'lucide-react';
import { CAMERA_OPTIONS, CameraMode, TIME_PRESETS, TimePreset } from '../../config/EngineConfig';
import { DISTRICT_LABELS } from '../../config/WorldConfig';
import { EngineTelemetry } from '../../engine/core/EngineTypes';
import { VEHICLE_PAINTS } from '../../game/vehicles/VehicleCatalog';
import { formatHour } from '../../utils/MathUtils';
import { MiniMap } from '../map/WorldMap';

interface HUDProps {
  telemetry: EngineTelemetry | null;
  dockOpen: boolean;
  showTouchControls: boolean;
  activePaint: string;
  toastText: string | null;
  onToggleDock: () => void;
  onToggleTouchControls: () => void;
  onSelectCamera: (mode: CameraMode) => void;
  onSelectTime: (hour: number) => void;
  onSelectPaint: (hex: string) => void;
  onToggleHeadlights: () => void;
  onToggleBlinker: (side: 'left' | 'right') => void;
  onResetVehicle: () => void;
  onOpenSettings: () => void;
  onOpenDocs: () => void;
  onOpenMap: () => void;
  onToggleRoadDebug: () => void;
  onToggleAIRace?: () => void;
}

const blurAfterClick = (fn: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
  e.currentTarget.blur();
  fn();
};

export const HUD: React.FC<HUDProps> = ({
  telemetry,
  dockOpen,
  showTouchControls,
  activePaint,
  toastText,
  onToggleDock,
  onToggleTouchControls,
  onSelectCamera,
  onSelectTime,
  onSelectPaint,
  onToggleHeadlights,
  onToggleBlinker,
  onResetVehicle,
  onOpenSettings,
  onOpenDocs,
  onOpenMap,
  onToggleRoadDebug,
  onToggleAIRace,
}) => {
  const speed = telemetry?.speedKmh ?? 0;
  const gear = telemetry?.gear ?? 1;
  const gearLabel = gear === -1 ? 'R' : speed < 2 ? 'N' : String(gear);
  const rpmPct = Math.min(100, Math.round(((telemetry?.rpm ?? 850) / 7600) * 100));
  const throttlePct = Math.min(100, Math.round((telemetry?.throttleInput ?? 0) * 100));
  const braking = telemetry?.braking ?? false;
  const districtLabel = telemetry ? DISTRICT_LABELS[telemetry.district] : 'الواجهة البحرية';
  const timePresets: TimePreset[] = ['morning', 'noon', 'sunset', 'night'];

  const iconBtnClass =
    'w-10 h-10 rounded-xl gt-panel flex items-center justify-center text-[#cbd5e1] hover:text-white hover:border-white/24 transition-all cursor-pointer';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-5">
      {/* Top Bar: quiet location card + clean action buttons */}
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto gt-panel rounded-2xl px-4 py-2.5">
          <div className="flex items-center gap-2 text-sm leading-tight">
            <span className="font-extrabold text-[#f8fafc]">مصر 1:50</span>
            <span className="text-white/25" aria-hidden="true">·</span>
            <span className="font-medium text-[#cbd5e1] text-xs">{districtLabel}</span>
          </div>
          {telemetry && (
            <div className="flex items-center gap-2 text-[11px] text-[#94a3b8] font-mono tabular-nums mt-1">
              <span>{formatHour(telemetry.timeOfDayHours)}</span>
              <span aria-hidden="true">·</span>
              <span>{telemetry.fps} FPS</span>
              <span aria-hidden="true">·</span>
              <span>{telemetry.drawCalls} DC</span>
              <span aria-hidden="true">·</span>
              <span>F-150 Raptor R</span>
            </div>
          )}
          {telemetry?.aiRace?.active && (
            <div className="mt-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-2">
              <Flag className="w-3.5 h-3.5 text-amber-400" />
              {telemetry.aiRace.winnerText ? (
                <span>{telemetry.aiRace.winnerText}</span>
              ) : (
                <span>
                  المركز {telemetry.aiRace.position}/{telemetry.aiRace.totalRacers} ·{' '}
                  {telemetry.aiRace.elapsedSeconds.toFixed(1)} ث · متبقي {telemetry.aiRace.distanceRemainingMeters} م
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {onToggleAIRace && (
            <button
              type="button"
              onClick={blurAfterClick(onToggleAIRace)}
              title="سباق الطريق الصحراوي (القاهرة → الإسكندرية)"
              aria-label="سباق الطريق الصحراوي"
              className={`h-10 px-3 rounded-xl border flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                telemetry?.aiRace?.active
                  ? 'bg-amber-500 border-amber-300 text-[#090d13] shadow-lg'
                  : 'gt-panel text-amber-300 hover:text-white hover:border-amber-400/50'
              }`}
            >
              <Flag className="w-4 h-4" />
              <span className="hidden sm:inline">{telemetry?.aiRace?.active ? 'إيقاف السباق' : 'سباق AI'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={blurAfterClick(onToggleRoadDebug)}
            title="وضع تشخيص شبكة الطرق (F3)"
            aria-label="وضع تشخيص شبكة الطرق"
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
              telemetry?.roadDebugVisible
                ? 'bg-[#06b6d4] border-[#67e8f9] text-[#090d13] shadow-lg'
                : 'gt-panel text-[#cbd5e1] hover:text-white hover:border-white/24'
            }`}
          >
            <Route className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={blurAfterClick(onOpenMap)}
            title="خريطة العالم (M)"
            aria-label="خريطة العالم"
            className="w-10 h-10 rounded-xl gt-panel flex items-center justify-center text-[#2dd4bf] hover:text-white hover:border-[#2dd4bf]/45 transition-all cursor-pointer"
          >
            <MapIcon className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={blurAfterClick(onToggleTouchControls)}
            title="إظهار أو إخفاء دواسات القيادة على الشاشة"
            aria-label="دواسات القيادة على الشاشة"
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
              showTouchControls
                ? 'bg-[#e5984a] border-[#ffd8ab] text-[#090d13] shadow-lg'
                : 'gt-panel text-[#cbd5e1] hover:text-white hover:border-white/24'
            }`}
          >
            <Gamepad2 className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={blurAfterClick(onResetVehicle)}
            title="إعادة ضبط المركبة (R)"
            aria-label="إعادة ضبط المركبة"
            className={iconBtnClass}
          >
            <RotateCcw className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={blurAfterClick(onOpenDocs)}
            title="توثيق المحرك ومعالم الاختبار"
            aria-label="توثيق المحرك"
            className={iconBtnClass}
          >
            <BookOpen className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={blurAfterClick(onOpenSettings)}
            title="الإعدادات"
            aria-label="الإعدادات"
            className={iconBtnClass}
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>

      {/* Transient landmark discovery toast */}
      {toastText && (
        <div className="self-center gt-panel rounded-xl px-5 py-2.5 border-[#e5984a]/45 text-xs font-bold text-[#f8fafc]">
          تم الوصول إلى: <span className="text-[#e5984a]">{toastText}</span>
        </div>
      )}

      {/* Bottom Row: GT Speedometer + Collapsible Unified Dock + Radar Mini-Map */}
      <div className="flex items-end justify-between gap-4 relative">
        {/* Luxury GT Digital Speedometer Cluster */}
        <div className="pointer-events-auto gt-panel rounded-2xl px-4 py-3 min-w-[178px]">
          <div className="flex items-end justify-between gap-4">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono tabular-nums text-[38px] font-bold text-[#f8fafc] leading-none tracking-tight">
                {speed}
              </span>
              <span className="text-[11px] font-medium text-[#94a3b8]">كم/س</span>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[#e5984a]/16 border border-[#e5984a]/40 flex items-center justify-center">
              <span className="font-mono text-lg font-bold text-[#f3b068] leading-none">
                {gearLabel}
              </span>
            </div>
          </div>

          {/* Segmented RPM gauge */}
          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden mt-2.5">
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{
                width: `${rpmPct}%`,
                background:
                  rpmPct > 84
                    ? 'linear-gradient(90deg, #f59e0b 0%, #ef4444 100%)'
                    : 'linear-gradient(90deg, #2dd4bf 0%, #e5984a 100%)',
              }}
            />
          </div>

          {/* Live Gas & Brake pedal telemetry bars so every press shows instant feedback */}
          <div className="grid grid-cols-2 gap-2 mt-2">
            <div>
              <div className="flex justify-between text-[9px] text-[#94a3b8] mb-0.5">
                <span>بنزين</span>
                <span className="font-mono tabular-nums">{throttlePct}%</span>
              </div>
              <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#e5984a] transition-all duration-75"
                  style={{ width: `${throttlePct}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[9px] text-[#94a3b8] mb-0.5">
                <span>فرامل</span>
                <span className="font-mono">{braking ? 'نشط' : '—'}</span>
              </div>
              <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#ef4444] transition-all duration-75"
                  style={{ width: braking ? '100%' : '0%' }}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-white/8">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={blurAfterClick(() => onToggleBlinker('right'))}
                aria-label="إشارة يمين"
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  telemetry?.blinkerRight
                    ? 'bg-[#e5984a]/20 text-[#f3b068]'
                    : 'text-[#64748b] hover:text-[#e2e8f0] hover:bg-white/6'
                }`}
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={blurAfterClick(() => onToggleBlinker('left'))}
                aria-label="إشارة يسار"
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  telemetry?.blinkerLeft
                    ? 'bg-[#e5984a]/20 text-[#f3b068]'
                    : 'text-[#64748b] hover:text-[#e2e8f0] hover:bg-white/6'
                }`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={blurAfterClick(onToggleHeadlights)}
                aria-label="الأضواء الأمامية"
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  telemetry?.headlightsOn
                    ? 'bg-[#fde68a]/20 text-[#fde68a]'
                    : 'text-[#64748b] hover:text-[#e2e8f0] hover:bg-white/6'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2 font-mono tabular-nums text-[10px] text-[#94a3b8]">
              {(telemetry?.absActive || telemetry?.tcsActive) && (
                <span className="text-[#f59e0b] font-bold">
                  {telemetry.absActive ? 'ABS' : 'TCS'}
                </span>
              )}
              <span>{telemetry?.distanceKm?.toFixed(2) ?? '0.00'} كم</span>
            </div>
          </div>
        </div>

        {/* Collapsible Unified Bottom Control Dock */}
        <div className="hidden lg:flex flex-col items-center pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-0">
          <button
            type="button"
            onClick={blurAfterClick(onToggleDock)}
            className="flex items-center gap-1.5 px-3.5 py-1 rounded-t-xl gt-panel border-b-0 text-[11px] font-bold text-[#cbd5e1] hover:text-white cursor-pointer whitespace-nowrap"
          >
            {dockOpen ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                إخفاء الشريط
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                إظهار الشريط
              </>
            )}
          </button>

          {dockOpen && (
            <div className="flex items-center gap-3 px-3.5 py-2 rounded-2xl rounded-t-none gt-panel">
              {/* Camera segmented selector */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-white/5">
                {CAMERA_OPTIONS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={blurAfterClick(() => onSelectCamera(cam.id))}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      telemetry?.cameraMode === cam.id
                        ? 'bg-[#e5984a] text-[#090d13] shadow-sm'
                        : 'text-[#cbd5e1] hover:text-white hover:bg-white/8'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>

              <div className="w-px h-6 bg-white/10" />

              {/* Time of Day quick presets */}
              <div className="flex items-center gap-1">
                <Sun className="w-4 h-4 text-[#e5984a] ml-0.5 shrink-0" />
                {timePresets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={blurAfterClick(() => onSelectTime(TIME_PRESETS[p].hour))}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#cbd5e1] hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {TIME_PRESETS[p].label}
                  </button>
                ))}
              </div>

              <div className="w-px h-6 bg-white/10" />

              {/* Paint swatches */}
              <div className="flex items-center gap-1.5">
                {VEHICLE_PAINTS.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={blurAfterClick(() => onSelectPaint(sw.hex))}
                    title={sw.label}
                    aria-label={sw.label}
                    className={`w-5 h-5 rounded-full border-2 transition-transform cursor-pointer ${
                      activePaint === sw.hex
                        ? 'border-white scale-115 ring-2 ring-[#e5984a]/50'
                        : 'border-white/25 hover:scale-108'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Coastal Radar Mini-Map */}
        <MiniMap telemetry={telemetry} onExpand={onOpenMap} />
      </div>
    </div>
  );
};
