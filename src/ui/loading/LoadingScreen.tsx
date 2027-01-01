import React from 'react';
import { LoadingProgress } from '../../engine/core/EngineTypes';

interface LoadingScreenProps {
  progress: LoadingProgress;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ progress }) => {
  const pct = Math.max(0, Math.min(100, Math.round(progress.progress)));
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center"
      style={{
        background:
          'radial-gradient(circle at 50% 30%, #152b3c 0%, #0b131c 56%, #070b10 100%)',
      }}
    >
      <div className="w-full max-w-md gt-panel rounded-3xl px-8 py-9">
        <p className="text-xs font-bold tracking-wider text-[#2dd4bf] mb-2">
          محاكي العالم المفتوح الساحلي
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#f8f5ef] mb-2">
          مراسي الساحل
        </h1>
        <p className="text-xs sm:text-sm text-[#9fb0c0] mb-7 min-h-[20px]">
          {progress.stage}
          {progress.detail ? ` — ${progress.detail}` : ''}
        </p>

        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden mb-3">
          <div
            className="h-full rounded-full transition-all duration-200 ease-out"
            style={{
              width: `${pct}%`,
              background: 'linear-gradient(90deg, #2dd4bf 0%, #e5984a 100%)',
            }}
          />
        </div>

        <div className="flex items-center justify-between text-xs text-[#94a3b8] font-mono tabular-nums">
          <span>{progress.error ? 'تعذر التحميل' : 'جاري التهيئة'}</span>
          <span className="text-[#f1f5f9] font-bold">{pct}%</span>
        </div>

        {progress.error && (
          <div className="mt-5 p-3.5 rounded-xl border border-red-400/35 bg-red-950/75 text-red-200 text-xs text-right">
            {progress.error}
          </div>
        )}
      </div>
    </div>
  );
};
