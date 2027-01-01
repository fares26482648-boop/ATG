import React, { useEffect, useState, useRef } from 'react';
import { X, MapPin, Navigation } from 'lucide-react';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { EngineTelemetry } from '../../engine/core/EngineTypes';
import { EGYPT_CITIES, worldToMapUV } from '../../engine/world/EgyptGeo';
import { ROAD_SEGMENTS, findRouteBetweenCities, RouteResult } from '../../engine/world/RoadNetwork';
import { WORLD_LANDMARKS } from '../../engine/world/WorldLandmarks';

let cachedMapImg: HTMLImageElement | null = null;
let loadListeners: Array<() => void> = [];

function getEgyptMapImage(onReady?: () => void): HTMLImageElement | null {
  if (cachedMapImg && cachedMapImg.complete && cachedMapImg.naturalWidth > 0) {
    return cachedMapImg;
  }
  if (onReady) loadListeners.push(onReady);
  if (!cachedMapImg && typeof Image !== 'undefined') {
    const img = new Image();
    img.src = WORLD_CONFIG.assetPaths.egyptMapPng;
    img.onload = () => {
      const cbs = loadListeners;
      loadListeners = [];
      cbs.forEach((fn) => fn());
    };
    cachedMapImg = img;
  }
  return null;
}

interface MiniMapProps {
  telemetry: EngineTelemetry | null;
  onExpand: () => void;
}

export const MiniMap: React.FC<MiniMapProps> = ({ telemetry, onExpand }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgTick, setImgTick] = useState(0);

  useEffect(() => {
    const img = getEgyptMapImage(() => setImgTick((t) => t + 1));
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#d9c598';
    ctx.fillRect(0, 0, w, h);

    const px = telemetry?.playerX ?? 0;
    const pz = telemetry?.playerZ ?? 0;
    const headingDeg = telemetry?.headingDeg ?? 0;
    const [pu, pv] = worldToMapUV(px, pz);

    // Zoomed window centered on player showing Cairo–Delta–Alexandria neighborhood clearly
    const uvSpanX = 0.22;
    const uvSpanY = 0.20;
    const u0 = pu - uvSpanX * 0.5;
    const v0 = pv - uvSpanY * 0.5;

    if (img) {
      const sx = u0 * img.naturalWidth;
      const sy = v0 * img.naturalHeight;
      const sw = uvSpanX * img.naturalWidth;
      const sh = uvSpanY * img.naturalHeight;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    }

    const toCanvas = (wx: number, wz: number): [number, number] => {
      const [u, v] = worldToMapUV(wx, wz);
      return [((u - u0) / uvSpanX) * w, ((v - v0) / uvSpanY) * h];
    };

    // Highlight active Phase 1 drivable roads crisp over the PNG
    for (const seg of ROAD_SEGMENTS) {
      ctx.beginPath();
      seg.points.forEach((p, idx) => {
        const [cx, cy] = toCanvas(p.x, p.z);
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.strokeStyle =
        seg.kind === 'highway'
          ? 'rgba(250, 204, 21, 0.92)'
          : seg.kind === 'desert'
            ? 'rgba(180, 83, 9, 0.92)'
            : seg.kind === 'offroad'
              ? 'rgba(120, 53, 15, 0.92)'
              : 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = seg.kind === 'highway' ? 3.2 : 2.2;
      ctx.stroke();
    }

    // Active landmark dots
    for (const lm of WORLD_LANDMARKS) {
      const [lx, ly] = toCanvas(lm.x, lm.z);
      if (lx < -4 || lx > w + 4 || ly < -4 || ly > h + 4) continue;
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090d13';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Player chevron in exact center
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate((headingDeg * Math.PI) / 180);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [telemetry?.playerX, telemetry?.playerZ, telemetry?.headingDeg, imgTick]);

  return (
    <button
      type="button"
      onClick={onExpand}
      title="افتح خريطة مصر الكاملة (M)"
      className="group relative block rounded-2xl overflow-hidden border-2 border-amber-400/50 bg-[#0b1017]/85 shadow-2xl hover:border-amber-300 transition-all cursor-pointer"
    >
      <canvas ref={canvasRef} width={176} height={156} className="block w-[160px] h-[142px]" />
      <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-[#090d13]/85 text-[10px] font-bold text-amber-300 border border-white/10">
        خريطة مصر (M)
      </span>
    </button>
  );
};

interface FullMapModalProps {
  open: boolean;
  telemetry: EngineTelemetry | null;
  onClose: () => void;
  onTeleport: (x: number, z: number, yaw?: number) => void;
}

export const FullMapModal: React.FC<FullMapModalProps> = ({
  open,
  telemetry,
  onClose,
  onTeleport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgTick, setImgTick] = useState(0);
  const [selectedCityId, setSelectedCityId] = useState<string>('alexandria');
  const [route, setRoute] = useState<RouteResult | null>(() => findRouteBetweenCities('cairo', 'alexandria'));

  useEffect(() => {
    if (!open) return;
    const img = getEgyptMapImage(() => setImgTick((t) => t + 1));
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#d9c598';
    ctx.fillRect(0, 0, w, h);

    if (img) {
      ctx.drawImage(img, 0, 0, w, h);
    }

    const toCanvas = (wx: number, wz: number): [number, number] => {
      const [u, v] = worldToMapUV(wx, wz);
      return [u * w, v * h];
    };

    // Draw active Phase 1 drivable network highlighted
    for (const seg of ROAD_SEGMENTS) {
      ctx.beginPath();
      seg.points.forEach((p, idx) => {
        const [cx, cy] = toCanvas(p.x, p.z);
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.strokeStyle =
        seg.kind === 'highway'
          ? '#facc15'
          : seg.kind === 'desert'
            ? '#ea580c'
            : seg.kind === 'offroad'
              ? '#78350f'
              : '#0ea5e9';
      ctx.lineWidth = seg.kind === 'highway' ? 3.5 : 2.5;
      ctx.stroke();
    }

    // Draw selected GPS route line glowing cyan
    if (route && route.points.length >= 2) {
      ctx.save();
      ctx.beginPath();
      route.points.forEach(([rx, rz], idx) => {
        const [cx, cy] = toCanvas(rx, rz);
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.95)';
      ctx.lineWidth = 4.5;
      ctx.setLineDash([8, 6]);
      ctx.shadowColor = '#06b6d4';
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.restore();
    }

    // Phase 1 active city pins
    for (const city of EGYPT_CITIES.filter((c) => c.phase === 1)) {
      const [cx, cy] = toCanvas(city.x, city.z);
      const isSelected = city.id === selectedCityId;
      ctx.fillStyle = isSelected ? '#06b6d4' : city.color;
      ctx.beginPath();
      ctx.arc(cx, cy, isSelected ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090d13';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Live player marker
    const [px, py] = toCanvas(telemetry?.playerX ?? 0, telemetry?.playerZ ?? 0);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(px, py, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }, [open, telemetry?.playerX, telemetry?.playerZ, imgTick, route, selectedCityId]);

  if (!open) return null;

  const selectCity = (id: string) => {
    setSelectedCityId(id);
    // Find nearest Phase 1 city to player as origin
    const px = telemetry?.playerX ?? 0;
    const pz = telemetry?.playerZ ?? 0;
    let nearest = EGYPT_CITIES[0];
    let bestD = Infinity;
    for (const c of EGYPT_CITIES) {
      const d = Math.hypot(px - c.x, pz - c.z);
      if (d < bestD) {
        bestD = d;
        nearest = c;
      }
    }
    setRoute(findRouteBetweenCities(nearest.id, id));
  };

  const selectedCity = EGYPT_CITIES.find((c) => c.id === selectedCityId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] bg-[#0b1017] border border-white/12 rounded-2xl overflow-hidden flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="text-base font-extrabold text-white">خريطة طرق مصر (مقياس 1:50)</h2>
            <p className="text-xs text-slate-400">
              المرحلة 1 مفعّلة بالكامل: القاهرة • الطريق الصحراوي • الطريق الزراعي • الإسكندرية
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الخريطة"
            className="w-9 h-9 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          <div className="flex-1 bg-[#141922] flex items-center justify-center p-3 overflow-auto">
            <canvas
              ref={canvasRef}
              width={800}
              height={752}
              className="w-full max-w-[600px] h-auto rounded-xl border border-white/12 shadow-xl"
            />
          </div>

          <aside className="w-full md:w-72 border-t md:border-t-0 md:border-r border-white/10 flex flex-col bg-[#0d131c]">
            {selectedCity && (
              <div className="p-4 border-b border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-amber-300">{selectedCity.nameAr}</span>
                  <span className="text-[11px] font-mono text-slate-400">{selectedCity.nameEn}</span>
                </div>
                {route && (
                  <div className="flex items-center gap-1.5 text-xs text-cyan-300">
                    <Navigation className="w-3.5 h-3.5" />
                    <span>المسافة التقريبية: {route.estimatedRealKm.toFixed(0)} كم ({Math.round(route.distanceMeters)} م باللعبة)</span>
                  </div>
                )}
                {selectedCity.phase === 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      onTeleport(selectedCity.x, selectedCity.z, 0);
                      onClose();
                    }}
                    className="w-full mt-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#090d13] text-xs font-extrabold transition-colors cursor-pointer"
                  >
                    انتقل فوراً إلى {selectedCity.nameAr}
                  </button>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    ضمن المراحل القادمة (تحديد المسار مفعّل على الخريطة)
                  </p>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5 engine-scroll">
              <div className="text-[11px] font-bold text-emerald-400 px-1 mb-1">مدن ومعالم المرحلة 1</div>
              {EGYPT_CITIES.filter((c) => c.phase === 1).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectCity(c.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    selectedCityId === c.id
                      ? 'bg-cyan-500/20 border border-cyan-400/50 text-white'
                      : 'bg-white/4 hover:bg-white/10 text-slate-200 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5" style={{ color: c.color }} />
                    {c.nameAr}
                  </span>
                  <span className="text-[10px] text-slate-400">مفعّلة</span>
                </button>
              ))}

              <div className="text-[11px] font-bold text-slate-400 px-1 pt-3 mb-1">باقي محافظات مصر (قريباً)</div>
              <div className="grid grid-cols-2 gap-1">
                {EGYPT_CITIES.filter((c) => c.phase === 2).slice(0, 16).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCity(c.id)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-medium truncate text-right transition-all cursor-pointer ${
                      selectedCityId === c.id
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                        : 'bg-white/3 hover:bg-white/8 text-slate-400'
                    }`}
                  >
                    {c.nameAr}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
