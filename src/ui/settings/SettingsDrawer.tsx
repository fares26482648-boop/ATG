import React from 'react';
import { X, RotateCcw } from 'lucide-react';
import {
  CAMERA_OPTIONS,
  EngineSettings,
  GraphicsQuality,
  QUALITY_PRESETS,
  ShadowQuality,
  WEATHER_OPTIONS,
} from '../../config/EngineConfig';

interface SettingsDrawerProps {
  open: boolean;
  settings: EngineSettings;
  onClose: () => void;
  onUpdate: (patch: Partial<EngineSettings>) => void;
  onApplyPreset: (quality: GraphicsQuality) => void;
  onReset: () => void;
}

const ToggleSwitch: React.FC<{
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between py-1.5 text-xs text-[#e2e8f0] hover:text-white transition-colors cursor-pointer"
  >
    <span>{label}</span>
    <span
      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
        checked ? 'bg-[#e5984a] justify-start' : 'bg-white/14 justify-end'
      }`}
    >
      <span className="w-4 h-4 rounded-full bg-white shadow-sm block" />
    </span>
  </button>
);

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  settings,
  onClose,
  onUpdate,
  onApplyPreset,
  onReset,
}) => {
  if (!open) return null;

  const qualityKeys: GraphicsQuality[] = ['low', 'medium', 'high', 'ultra'];
  const shadowOptions: { id: ShadowQuality; label: string }[] = [
    { id: 'off', label: 'معطلة' },
    { id: 'low', label: 'منخفضة' },
    { id: 'medium', label: 'متوسطة' },
    { id: 'high', label: 'عالية' },
  ];

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/52" onClick={onClose}>
      <aside
        className="w-full max-w-sm h-full bg-[#0b1017] border-r border-white/10 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8">
          <div>
            <h2 className="text-base font-extrabold text-[#f8fafc]">إعدادات المحرك</h2>
            <p className="text-xs text-[#94a3b8] mt-0.5">الرسومات، الصوت، الكاميرا والتحكم</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإعدادات"
            className="w-9 h-9 rounded-xl text-[#94a3b8] hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto engine-scroll px-5 py-5 space-y-6 text-sm">
          {/* Graphics Quality */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold text-[#e5984a]">جودة الرسومات</h3>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-white/5">
              {qualityKeys.map((q) => (
                <button
                  type="button"
                  key={q}
                  onClick={() => onApplyPreset(q)}
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    settings.graphicsQuality === q
                      ? 'bg-[#e5984a] text-[#090d13] shadow-sm'
                      : 'text-[#cbd5e1] hover:text-white hover:bg-white/8'
                  }`}
                >
                  {QUALITY_PRESETS[q].label}
                </button>
              ))}
            </div>
          </section>

          {/* Shadow Quality */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold text-[#e5984a]">جودة الظلال</h3>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-white/5">
              {shadowOptions.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => onUpdate({ shadowQuality: s.id })}
                  className={`py-2 px-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    settings.shadowQuality === s.id
                      ? 'bg-[#2dd4bf] text-[#090d13] shadow-sm'
                      : 'text-[#cbd5e1] hover:text-white hover:bg-white/8'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </section>

          {/* Resolution & Streaming */}
          <section className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-[#cbd5e1]">مقياس الدقة</span>
                <span className="font-mono tabular-nums font-bold text-[#e5984a]">
                  {Math.round(settings.resolutionScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.05}
                value={settings.resolutionScale}
                onChange={(e) => onUpdate({ resolutionScale: parseFloat(e.target.value) })}
                className="w-full engine-slider"
              />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-[#cbd5e1]">نطاق تحميل المناطق</span>
                <span className="font-mono tabular-nums font-bold text-[#e5984a]">
                  {settings.streamingRadius}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={4}
                step={1}
                value={settings.streamingRadius}
                onChange={(e) => onUpdate({ streamingRadius: parseInt(e.target.value, 10) })}
                className="w-full engine-slider"
              />
            </div>
          </section>

          {/* Weather & Time */}
          <section className="space-y-3 border-t border-white/8 pt-5">
            <h3 className="text-xs font-bold text-[#e5984a]">الطقس ودورة الوقت</h3>
            <div className="grid grid-cols-2 gap-1.5">
              {WEATHER_OPTIONS.map((w) => (
                <button
                  type="button"
                  key={w.id}
                  onClick={() => onUpdate({ weather: w.id })}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    settings.weather === w.id
                      ? 'bg-[#2dd4bf] border-[#99f6e4] text-[#090d13]'
                      : 'bg-white/4 border-white/8 text-[#cbd5e1] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>

            <ToggleSwitch
              label="تفعيل حركة الزمن التلقائية"
              checked={settings.autoTimeCycle}
              onChange={(autoTimeCycle) => onUpdate({ autoTimeCycle })}
            />

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-[#cbd5e1]">سرعة دورة الليل والنهار</span>
                <span className="font-mono tabular-nums text-[#94a3b8]">
                  {settings.timeCycleSpeed.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={2.0}
                step={0.05}
                value={settings.timeCycleSpeed}
                onChange={(e) => onUpdate({ timeCycleSpeed: parseFloat(e.target.value) })}
                className="w-full engine-slider"
              />
            </div>
          </section>

          {/* Audio */}
          <section className="space-y-3 border-t border-white/8 pt-5">
            <h3 className="text-xs font-bold text-[#e5984a]">الصوت</h3>
            <ToggleSwitch
              label="كتم جميع الأصوات"
              checked={settings.muted}
              onChange={(muted) => onUpdate({ muted })}
            />

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-[#cbd5e1]">الصوت الرئيسي</span>
                <span className="font-mono tabular-nums text-[#94a3b8]">
                  {Math.round(settings.masterVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.masterVolume}
                onChange={(e) => onUpdate({ masterVolume: parseFloat(e.target.value) })}
                className="w-full engine-slider"
              />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-[#cbd5e1]">صوت المحرك والإطارات</span>
                <span className="font-mono tabular-nums text-[#94a3b8]">
                  {Math.round(settings.engineVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.engineVolume}
                onChange={(e) => onUpdate({ engineVolume: parseFloat(e.target.value) })}
                className="w-full engine-slider"
              />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-[#cbd5e1]">صوت البيئة والبحر</span>
                <span className="font-mono tabular-nums text-[#94a3b8]">
                  {Math.round(settings.ambientVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.ambientVolume}
                onChange={(e) => onUpdate({ ambientVolume: parseFloat(e.target.value) })}
                className="w-full engine-slider"
              />
            </div>
          </section>

          {/* Camera & Controls */}
          <section className="space-y-3 border-t border-white/8 pt-5">
            <h3 className="text-xs font-bold text-[#e5984a]">الكاميرا والتحكم</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {CAMERA_OPTIONS.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => onUpdate({ defaultCamera: c.id })}
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    settings.defaultCamera === c.id
                      ? 'bg-[#e5984a] text-[#090d13]'
                      : 'bg-white/5 text-[#cbd5e1] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-[#cbd5e1]">حساسية دوران الكاميرا</span>
                <span className="font-mono tabular-nums text-[#94a3b8]">
                  {settings.cameraSensitivity.toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.0}
                step={0.1}
                value={settings.cameraSensitivity}
                onChange={(e) => onUpdate({ cameraSensitivity: parseFloat(e.target.value) })}
                className="w-full engine-slider"
              />
            </div>

            <div className="pt-1 space-y-1">
              <ToggleSwitch
                label="محاذاة الكاميرا تلقائياً أثناء القيادة"
                checked={settings.cameraAutoAlign}
                onChange={(cameraAutoAlign) => onUpdate({ cameraAutoAlign })}
              />
              <ToggleSwitch
                label="تفعيل حركة المرور بالشارع"
                checked={settings.trafficEnabled}
                onChange={(trafficEnabled) => onUpdate({ trafficEnabled })}
              />
              <ToggleSwitch
                label="إظهار دواسات القيادة على الشاشة"
                checked={settings.showTouchControls}
                onChange={(showTouchControls) => onUpdate({ showTouchControls })}
              />
            </div>
          </section>
        </div>

        <div className="p-4 border-t border-white/8">
          <button
            type="button"
            onClick={onReset}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-white/12 bg-white/5 hover:bg-white/12 text-xs font-bold text-[#e2e8f0] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            إعادة الإعدادات الافتراضية
          </button>
        </div>
      </aside>
    </div>
  );
};
