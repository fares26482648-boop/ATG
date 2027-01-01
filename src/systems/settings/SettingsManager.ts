import { DEFAULT_ENGINE_SETTINGS, EngineSettings, QUALITY_PRESETS, GraphicsQuality } from '../../config/EngineConfig';
import { EventBus } from '../events/EventBus';

const STORAGE_KEY = 'marasi_engine_settings_v1';

export class SettingsManager {
  private settings: EngineSettings;
  private eventBus: EventBus;

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
    this.settings = this.load();
  }

  private load(): EngineSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<EngineSettings>;
        return { ...DEFAULT_ENGINE_SETTINGS, ...parsed };
      }
    } catch {
      // ignore storage errors
    }
    // Auto-enable touch controls on touch-primary devices
    const isTouch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
      window.innerWidth <= 1024;
    return { ...DEFAULT_ENGINE_SETTINGS, showTouchControls: isTouch };
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage quota errors
    }
  }

  get(): EngineSettings {
    return { ...this.settings };
  }

  update(patch: Partial<EngineSettings>): EngineSettings {
    this.settings = { ...this.settings, ...patch };
    this.persist();
    this.eventBus.emit('settings:changed', this.settings);
    return this.get();
  }

  applyQualityPreset(quality: GraphicsQuality): EngineSettings {
    const preset = QUALITY_PRESETS[quality];
    return this.update({
      graphicsQuality: quality,
      shadowQuality: preset.shadowQuality,
      streamingRadius: preset.streamingRadius,
      resolutionScale: Math.min(1.25, preset.pixelRatioCap),
    });
  }

  reset(): EngineSettings {
    this.settings = { ...DEFAULT_ENGINE_SETTINGS };
    this.persist();
    this.eventBus.emit('settings:changed', this.settings);
    return this.get();
  }
}
