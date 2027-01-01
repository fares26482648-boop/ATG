import { useEffect, useRef, useState } from 'react';
import { EngineManager } from './engine/core/EngineManager';
import { EngineTelemetry, LoadingProgress } from './engine/core/EngineTypes';
import {
  CameraMode,
  DEFAULT_ENGINE_SETTINGS,
  EngineSettings,
  GraphicsQuality,
} from './config/EngineConfig';
import { VEHICLE_PAINTS } from './game/vehicles/VehicleCatalog';
import { LoadingScreen } from './ui/loading/LoadingScreen';
import { StartOverlay } from './ui/menus/StartOverlay';
import { HUD } from './ui/menus/HUD';
import { SettingsDrawer } from './ui/settings/SettingsDrawer';
import { EngineDocsModal } from './ui/menus/EngineDocsModal';
import { MobileControls } from './ui/menus/MobileControls';
import { FullMapModal } from './ui/map/WorldMap';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EngineManager | null>(null);

  const [loading, setLoading] = useState<LoadingProgress>({
    stage: 'بدء تشغيل المحرك',
    progress: 4,
  });
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [telemetry, setTelemetry] = useState<EngineTelemetry | null>(null);
  const [settings, setSettings] = useState<EngineSettings>(DEFAULT_ENGINE_SETTINGS);
  const [dockOpen, setDockOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [activePaint, setActivePaint] = useState(VEHICLE_PAINTS[0].hex);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    let disposed = false;

    const engine = new EngineManager(mount, {
      onProgress: (p) => {
        if (!disposed) setLoading(p);
      },
      onTelemetry: (t) => {
        if (!disposed) setTelemetry(t);
      },
      onLandmarkReached: (title) => {
        if (disposed) return;
        setToastText(title);
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => setToastText(null), 3500);
      },
    });
    engineRef.current = engine;
    setSettings(engine.settingsManager.get());

    const offHud = engine.eventBus.on('ui:toggleHud', () => {
      setDockOpen((prev) => !prev);
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyM' && !e.repeat) {
        setMapOpen((prev) => !prev);
      } else if (e.code === 'F3' && !e.repeat) {
        e.preventDefault();
        engineRef.current?.toggleRoadDebug();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    engine
      .initialize()
      .then(() => {
        if (!disposed) {
          setReady(true);
        }
      })
      .catch((err) => {
        if (!disposed) {
          const message = err instanceof Error ? err.message : String(err);
          console.error('[App] Engine initialization failed:', err);
          setLoading({
            stage: 'فشل تهيئة المحرك',
            progress: 100,
            error: message,
          });
        }
      });

    return () => {
      disposed = true;
      offHud();
      window.removeEventListener('keydown', onKeyDown);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => {
    engineRef.current?.startDriving();
    setStarted(true);
  };

  const handleUpdateSettings = (patch: Partial<EngineSettings>) => {
    const next = engineRef.current?.settingsManager.update(patch);
    if (next) setSettings(next);
  };

  const handleApplyPreset = (quality: GraphicsQuality) => {
    const next = engineRef.current?.settingsManager.applyQualityPreset(quality);
    if (next) setSettings(next);
  };

  const handleResetSettings = () => {
    const next = engineRef.current?.settingsManager.reset();
    if (next) setSettings(next);
  };

  const handleSelectCamera = (mode: CameraMode) => {
    engineRef.current?.setCameraMode(mode);
  };

  const handleSelectTime = (hour: number) => {
    engineRef.current?.setTimeOfDay(hour);
  };

  const handleSelectPaint = (hex: string) => {
    setActivePaint(hex);
    engineRef.current?.setVehiclePaint(hex);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b0f14]">
      {/* Isolated WebGL mount container outside sibling HUD overlays */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {!ready && <LoadingScreen progress={loading} />}

      {ready && !started && (
        <StartOverlay
          onStart={handleStart}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenDocs={() => setDocsOpen(true)}
          glbLoadedCount={telemetry?.glbLoadedCount ?? 2}
          glbErrors={telemetry?.glbErrors ?? []}
        />
      )}

      {ready && started && (
        <>
          <HUD
            telemetry={telemetry}
            dockOpen={dockOpen}
            showTouchControls={settings.showTouchControls}
            activePaint={activePaint}
            toastText={toastText}
            onToggleDock={() => setDockOpen((v) => !v)}
            onToggleTouchControls={() =>
              handleUpdateSettings({ showTouchControls: !settings.showTouchControls })
            }
            onSelectCamera={handleSelectCamera}
            onSelectTime={handleSelectTime}
            onSelectPaint={handleSelectPaint}
            onToggleHeadlights={() => engineRef.current?.toggleHeadlights()}
            onToggleBlinker={(side) => engineRef.current?.toggleBlinker(side)}
            onResetVehicle={() => engineRef.current?.resetVehicle()}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenDocs={() => setDocsOpen(true)}
            onOpenMap={() => setMapOpen(true)}
            onToggleRoadDebug={() => engineRef.current?.toggleRoadDebug()}
            onToggleAIRace={() => engineRef.current?.toggleAIRace()}
          />
          {settings.showTouchControls && (
            <MobileControls inputManager={engineRef.current?.inputManager ?? null} />
          )}
        </>
      )}

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onUpdate={handleUpdateSettings}
        onApplyPreset={handleApplyPreset}
        onReset={handleResetSettings}
      />

      <EngineDocsModal
        open={docsOpen}
        telemetry={telemetry}
        onClose={() => setDocsOpen(false)}
        onTeleport={(x, z, yaw) => engineRef.current?.teleportToLandmark(x, z, yaw)}
      />

      <FullMapModal
        open={mapOpen}
        telemetry={telemetry}
        onClose={() => setMapOpen(false)}
        onTeleport={(x, z, yaw) => engineRef.current?.teleportToLandmark(x, z, yaw)}
      />
    </div>
  );
}
