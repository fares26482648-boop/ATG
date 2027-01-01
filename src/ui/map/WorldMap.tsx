import React, { useEffect, useRef } from 'react';
import { X, MapPin } from 'lucide-react';
import { WORLD_CONFIG } from '../../config/WorldConfig';
import { EngineTelemetry } from '../../engine/core/EngineTypes';
import {
  getCoastlineX,
  getTerrainHeight,
  isInWetlands,
  isInsideAirport,
  isOnAirportRunway,
} from '../../engine/world/WorldMath';
import {
  COASTAL_BRIDGES,
  getBoulevardCenterX,
} from '../../engine/world/CurvedRoadMath';
import { WORLD_LANDMARKS } from '../../engine/world/WorldLandmarks';

// Map covers X ∈ [-620, 340], Z ∈ [-600, 1240] — showcasing entire coast, downtown, airport, wetlands, port, bridges & Keys
const MAP_MIN_X = -620;
const MAP_MAX_X = 340;
const MAP_MIN_Z = -600;
const MAP_MAX_Z = 1240;

const MAP_W = MAP_MAX_X - MAP_MIN_X;
const MAP_H = MAP_MAX_Z - MAP_MIN_Z;

let cachedBaseCanvas: HTMLCanvasElement | null = null;

function buildBaseMapCanvas(): HTMLCanvasElement {
  if (cachedBaseCanvas) return cachedBaseCanvas;
  const cw = 320;
  const ch = Math.round((MAP_H / MAP_W) * cw);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(cw, ch);
  const data = img.data;

  for (let py = 0; py < ch; py++) {
    const wz = MAP_MIN_Z + (py / ch) * MAP_H;
    const coastX = getCoastlineX(wz);
    for (let px = 0; px < cw; px++) {
      const wx = MAP_MIN_X + (px / cw) * MAP_W;
      const h = getTerrainHeight(wx, wz);
      let r = 18;
      let g = 74;
      let b = 98;

      if (h < 0.05) {
        // Turquoise shallow vs deep bay
        const shallow = Math.max(0, 1 + h / 6);
        r = 14 + shallow * 18;
        g = 62 + shallow * 64;
        b = 88 + shallow * 58;
      } else if (isInsideAirport(wx, wz, 8)) {
        if (isOnAirportRunway(wx, wz)) {
          r = 45;
          g = 52;
          b = 62;
        } else {
          r = 92;
          g = 104;
          b = 94;
        }
      } else if (wz > WORLD_CONFIG.keysStartZ && wx > 95) {
        r = 212;
        g = 194;
        b = 146;
      } else if (wx > coastX - 24 && h < 4.5) {
        r = 218;
        g = 198;
        b = 152;
      } else if (isInWetlands(wx, wz)) {
        r = 44;
        g = 86;
        b = 58;
      } else if (h > 22) {
        r = 112;
        g = 116;
        b = 106;
      } else if (h > 6) {
        r = 66;
        g = 106;
        b = 68;
      } else if (wx > -185 && wx < coastX - 24 && wz > -240 && wz < 240) {
        // Urban downtown block tone
        r = 76;
        g = 84;
        b = 94;
      } else {
        r = 62;
        g = 94;
        b = 64;
      }

      const idx = (py * cw + px) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const toX = (x: number) => ((x - MAP_MIN_X) / MAP_W) * cw;
  const toY = (z: number) => ((z - MAP_MIN_Z) / MAP_H) * ch;

  // Draw curved 6-lane coastal boulevard
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  for (let z = MAP_MIN_Z; z <= MAP_MAX_Z; z += 16) {
    const x = getBoulevardCenterX(z);
    if (z === MAP_MIN_Z) ctx.moveTo(toX(x), toY(z));
    else ctx.lineTo(toX(x), toY(z));
  }
  ctx.stroke();

  // Draw secondary inland avenue (x = -120) & airport connector
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(toX(-120), toY(-560));
  ctx.lineTo(toX(-120), toY(1120));
  ctx.moveTo(toX(-120), toY(WORLD_CONFIG.airport.centerZ));
  ctx.lineTo(toX(WORLD_CONFIG.airport.apronMaxX), toY(WORLD_CONFIG.airport.centerZ));
  ctx.stroke();

  // Draw Keys highway (x = 160)
  ctx.beginPath();
  ctx.moveTo(toX(160), toY(-520));
  ctx.lineTo(toX(160), toY(WORLD_CONFIG.keysEndZ));
  ctx.stroke();

  // Draw all 3 elevated coastal bridges in bright teal
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 3.0;
  for (const br of COASTAL_BRIDGES) {
    ctx.beginPath();
    br.samples.forEach((s, i) => {
      if (i === 0) ctx.moveTo(toX(s.x), toY(s.z));
      else ctx.lineTo(toX(s.x), toY(s.z));
    });
    ctx.stroke();
  }

  // Runway centerline stripe
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(toX(WORLD_CONFIG.airport.centerX), toY(WORLD_CONFIG.airport.centerZ - WORLD_CONFIG.airport.runwayHalfLength));
  ctx.lineTo(toX(WORLD_CONFIG.airport.centerX), toY(WORLD_CONFIG.airport.centerZ + WORLD_CONFIG.airport.runwayHalfLength));
  ctx.stroke();
  ctx.setLineDash([]);

  cachedBaseCanvas = canvas;
  return canvas;
}

interface MiniMapProps {
  telemetry: EngineTelemetry | null;
  onExpand: () => void;
}

/** Compact live coastal radar mini-map pinned cleanly out of the center viewport */
export const MiniMap: React.FC<MiniMapProps> = ({ telemetry, onExpand }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const base = buildBaseMapCanvas();
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const px = telemetry?.playerX ?? 9;
    const pz = telemetry?.playerZ ?? 42;
    const headingDeg = telemetry?.headingDeg ?? 0;

    // Follow player centered view zoomed around ~650m radius
    const viewSpanX = 680;
    const viewSpanZ = 680;
    const sx = ((px - viewSpanX * 0.5 - MAP_MIN_X) / MAP_W) * base.width;
    const sy = ((pz - viewSpanZ * 0.5 - MAP_MIN_Z) / MAP_H) * base.height;
    const sw = (viewSpanX / MAP_W) * base.width;
    const sh = (viewSpanZ / MAP_H) * base.height;

    ctx.fillStyle = '#0d3b52';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(base, sx, sy, sw, sh, 0, 0, w, h);

    // Draw nearby landmark dots
    for (const lm of WORLD_LANDMARKS) {
      const lx = ((lm.x - (px - viewSpanX * 0.5)) / viewSpanX) * w;
      const ly = ((lm.z - (pz - viewSpanZ * 0.5)) / viewSpanZ) * h;
      if (lx < 4 || lx > w - 4 || ly < 4 || ly > h - 4) continue;
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0f14';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Player chevron arrow centered on radar
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate((headingDeg * Math.PI) / 180);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0b0f14';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [telemetry?.playerX, telemetry?.playerZ, telemetry?.headingDeg]);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.currentTarget.blur();
        onExpand();
      }}
      title="فتح الخريطة الكاملة (M)"
      className="pointer-events-auto relative rounded-2xl overflow-hidden gt-panel hover:border-[#2dd4bf]/60 transition-colors cursor-pointer shrink-0"
      style={{ width: 148, height: 122 }}
    >
      <canvas ref={canvasRef} width={148} height={122} className="block w-full h-full" />
      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-[#090d13]/85 text-[9px] font-mono font-bold text-[#e5984a]">
        N
      </span>
      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-[#090d13]/85 text-[10px] font-bold text-[#f1f5f9]">
        الخريطة · M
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

/** Interactive full peninsula map modal with click-to-teleport landmarks & live player position */
export const FullMapModal: React.FC<FullMapModalProps> = ({
  open,
  telemetry,
  onClose,
  onTeleport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const base = buildBaseMapCanvas();
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(base, 0, 0, w, h);

    const toX = (x: number) => ((x - MAP_MIN_X) / MAP_W) * w;
    const toY = (z: number) => ((z - MAP_MIN_Z) / MAP_H) * h;

    // Landmark pins
    for (const lm of WORLD_LANDMARKS) {
      const lx = toX(lm.x);
      const ly = toY(lm.z);
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0f14';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Player live marker
    const px = toX(telemetry?.playerX ?? 9);
    const pz = toY(telemetry?.playerZ ?? 42);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#e5984a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(px, pz, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, [open, telemetry?.playerX, telemetry?.playerZ]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/68" onClick={onClose}>
      <div
        className="w-full max-w-4xl max-h-[90vh] rounded-2xl gt-panel flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8">
          <div>
            <h2 className="text-base font-extrabold text-[#f8fafc]">خريطة شبه جزيرة مراسي الساحل (8 × 8 كم)</h2>
            <p className="text-xs text-[#94a3b8] mt-0.5">الأبراج، الشاطئ، الجسور الثلاثة، المطار الدولي، الميناء الصناعي، الأراضي الرطبة، وجزر الكيز</p>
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

        <div className="flex-1 overflow-y-auto engine-scroll p-4 grid grid-cols-1 md:grid-cols-[1fr_272px] gap-4 items-start">
          <div className="rounded-xl overflow-hidden border border-white/10 bg-[#0d3b52] flex items-center justify-center">
            <canvas ref={canvasRef} width={440} height={600} className="w-full max-h-[68vh] object-contain" />
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-bold text-[#e5984a] mb-2.5">الانتقال السريع إلى المعالم</p>
            {WORLD_LANDMARKS.map((lm) => (
              <button
                type="button"
                key={lm.id}
                onClick={() => {
                  onTeleport(lm.x, lm.z, lm.yaw);
                  onClose();
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/4 hover:bg-white/10 border border-white/8 hover:border-white/18 text-xs font-semibold text-[#f1f5f9] transition-all cursor-pointer text-right"
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: lm.color }} />
                <span className="flex-1 truncate">{lm.label}</span>
                <MapPin className="w-3.5 h-3.5 text-[#94a3b8] shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
