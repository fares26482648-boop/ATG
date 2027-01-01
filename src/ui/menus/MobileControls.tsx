import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Flame, Octagon } from 'lucide-react';
import { InputManager, TouchAction } from '../../systems/input/InputManager';

interface MobileControlsProps {
  inputManager: InputManager | null;
}

/**
 * Multi-touch & mouse-friendly on-screen driving pedals and steering controls.
 * Uses setPointerCapture + per-pointerId tracking so sliding or pressing
 * steering + gas/brake simultaneously NEVER drops input!
 */
export const MobileControls: React.FC<MobileControlsProps> = ({ inputManager }) => {
  const [active, setActive] = useState<Set<TouchAction>>(new Set());

  useEffect(() => {
    if (!inputManager) return;
    return inputManager.subscribeTouchState((next) => setActive(next));
  }, [inputManager]);

  if (!inputManager) return null;

  const bindControl = (action: TouchAction) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }
      inputManager.setPointerAction(e.pointerId, action);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      inputManager.releasePointerAction(e.pointerId);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      inputManager.releasePointerAction(e.pointerId);
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      inputManager.releasePointerAction(e.pointerId);
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
    },
  });

  const isOn = (a: TouchAction) => active.has(a);

  return (
    <div
      dir="ltr"
      className="fixed inset-x-0 bottom-36 sm:bottom-28 z-30 flex items-end justify-between px-4 sm:px-6 pointer-events-none select-none"
    >
      {/* Steering Cluster (Always Left = Left Arrow, Right = Right Arrow) */}
      <div className="flex items-center gap-2.5 pointer-events-auto">
        <button
          type="button"
          {...bindControl('steer_left')}
          aria-label="انعطاف يسار"
          className={`w-16 h-16 rounded-2xl border flex items-center justify-center touch-none select-none transition-all duration-75 cursor-pointer shadow-xl ${
            isOn('steer_left')
              ? 'bg-[#e5984a] border-[#ffd8ab] text-[#0a0f16] scale-95 shadow-[#e5984a]/40'
              : 'bg-[#0b1118]/88 border-white/15 text-[#f1f5f9] hover:border-white/30'
          }`}
        >
          <ArrowLeft className="w-7 h-7 stroke-[2.2]" />
        </button>
        <button
          type="button"
          {...bindControl('steer_right')}
          aria-label="انعطاف يمين"
          className={`w-16 h-16 rounded-2xl border flex items-center justify-center touch-none select-none transition-all duration-75 cursor-pointer shadow-xl ${
            isOn('steer_right')
              ? 'bg-[#e5984a] border-[#ffd8ab] text-[#0a0f16] scale-95 shadow-[#e5984a]/40'
              : 'bg-[#0b1118]/88 border-white/15 text-[#f1f5f9] hover:border-white/30'
          }`}
        >
          <ArrowRight className="w-7 h-7 stroke-[2.2]" />
        </button>
      </div>

      {/* Real-Car Ordered Pedals: Handbrake · Brake/Reverse · Gas */}
      <div className="flex items-end gap-2.5 pointer-events-auto">
        <button
          type="button"
          {...bindControl('handbrake')}
          aria-label="فرامل اليد"
          className={`h-14 px-3.5 rounded-2xl border flex flex-col items-center justify-center gap-0.5 touch-none select-none transition-all duration-75 cursor-pointer shadow-xl ${
            isOn('handbrake')
              ? 'bg-[#f59e0b] border-[#fde68a] text-[#0a0f16] scale-95'
              : 'bg-[#0b1118]/88 border-white/15 text-[#e2e8f0] hover:border-white/30'
          }`}
        >
          <Octagon className="w-4 h-4" />
          <span className="text-[11px] font-bold leading-none">يدوي</span>
        </button>

        <button
          type="button"
          {...bindControl('brake')}
          aria-label="فرامل ورجوع"
          className={`w-20 h-16 rounded-2xl border flex flex-col items-center justify-center gap-0.5 touch-none select-none transition-all duration-75 cursor-pointer shadow-xl ${
            isOn('brake')
              ? 'bg-[#ef4444] border-[#fca5a5] text-white scale-95 shadow-red-500/45'
              : 'bg-[#471616]/90 border-red-400/35 text-red-50 hover:bg-[#5c1c1c]'
          }`}
        >
          <span className="text-sm font-extrabold leading-none">فرامل</span>
          <span className="text-[9px] font-mono opacity-80">S / ↓</span>
        </button>

        <button
          type="button"
          {...bindControl('throttle')}
          aria-label="بنزين وتسارع"
          className={`w-20 h-22 rounded-2xl border flex flex-col items-center justify-center gap-1 touch-none select-none transition-all duration-75 cursor-pointer shadow-xl ${
            isOn('throttle')
              ? 'bg-[#f59e0b] border-[#fef08a] text-[#0a0f16] scale-95 shadow-amber-400/45'
              : 'bg-[#d98a39]/95 border-[#f7cba0]/50 text-[#0a0f16] hover:bg-[#e5984a]'
          }`}
        >
          <Flame className="w-5 h-5" />
          <span className="text-sm font-extrabold leading-none">بنزين</span>
          <span className="text-[9px] font-mono opacity-80">W / ↑</span>
        </button>
      </div>
    </div>
  );
};
