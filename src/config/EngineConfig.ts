export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type WeatherMode = 'clear' | 'partly_cloudy' | 'coastal_haze' | 'light_rain' | 'sandstorm' | 'agri_fog';
export type TimePreset = 'morning' | 'noon' | 'sunset' | 'night';
export type CameraMode = 'chase' | 'hood' | 'cockpit' | 'free' | 'cinematic';

export interface EngineSettings {
  graphicsQuality: GraphicsQuality;
  shadowQuality: ShadowQuality;
  resolutionScale: number; // 0.6 - 1.5
  streamingRadius: number; // 1 - 4 chunks
  masterVolume: number; // 0 - 1
  engineVolume: number; // 0 - 1
  ambientVolume: number; // 0 - 1
  muted: boolean;
  cameraSensitivity: number; // 0.3 - 2.0
  cameraAutoAlign: boolean;
  defaultCamera: CameraMode;
  autoTimeCycle: boolean;
  timeCycleSpeed: number; // minutes per game day multiplier
  timeOfDayHours: number; // 0 - 24
  weather: WeatherMode;
  trafficEnabled: boolean;
  showTouchControls: boolean;
  preferWebGPU: boolean;
}

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = {
  graphicsQuality: 'high',
  shadowQuality: 'medium',
  resolutionScale: 1.0,
  streamingRadius: 2,
  masterVolume: 0.72,
  engineVolume: 0.65,
  ambientVolume: 0.45,
  muted: false,
  cameraSensitivity: 1.0,
  cameraAutoAlign: true,
  defaultCamera: 'chase',
  autoTimeCycle: true,
  timeCycleSpeed: 0.12,
  timeOfDayHours: 16.4, // Golden coastal afternoon inspired by resort cities
  weather: 'partly_cloudy',
  trafficEnabled: true,
  showTouchControls:
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0),
  preferWebGPU: false,
};

export const QUALITY_PRESETS: Record<
  GraphicsQuality,
  {
    label: string;
    shadowQuality: ShadowQuality;
    shadowMapSize: number;
    pixelRatioCap: number;
    streamingRadius: number;
    anisotropyCap: number;
    fogDensityScale: number;
    drawDistance: number;
  }
> = {
  low: {
    label: 'منخفض',
    shadowQuality: 'off',
    shadowMapSize: 512,
    pixelRatioCap: 1.0,
    streamingRadius: 1,
    anisotropyCap: 2,
    fogDensityScale: 1.35,
    drawDistance: 460,
  },
  medium: {
    label: 'متوسط',
    shadowQuality: 'low',
    shadowMapSize: 1024,
    pixelRatioCap: 1.5,
    streamingRadius: 2,
    anisotropyCap: 4,
    fogDensityScale: 1.05,
    drawDistance: 720,
  },
  high: {
    label: 'عالي',
    shadowQuality: 'medium',
    shadowMapSize: 2048,
    pixelRatioCap: 2.0,
    streamingRadius: 2,
    anisotropyCap: 8,
    fogDensityScale: 0.9,
    drawDistance: 960,
  },
  ultra: {
    label: 'فائق',
    shadowQuality: 'high',
    shadowMapSize: 2048,
    pixelRatioCap: 2.0,
    streamingRadius: 3,
    anisotropyCap: 16,
    fogDensityScale: 0.75,
    drawDistance: 1200,
  },
};

export const TIME_PRESETS: Record<TimePreset, { label: string; hour: number }> = {
  morning: { label: 'صباح', hour: 7.5 },
  noon: { label: 'ظهيرة', hour: 12.8 },
  sunset: { label: 'غروب', hour: 18.15 },
  night: { label: 'ليل', hour: 22.5 },
};

export const WEATHER_OPTIONS: { id: WeatherMode; label: string }[] = [
  { id: 'clear', label: 'صافٍ' },
  { id: 'partly_cloudy', label: 'غائم جزئياً' },
  { id: 'coastal_haze', label: 'ضباب ساحلي' },
  { id: 'sandstorm', label: 'عاصفة رملية' },
  { id: 'agri_fog', label: 'شبورة زراعية' },
  { id: 'light_rain', label: 'مطر خفيف' },
];

export const CAMERA_OPTIONS: { id: CameraMode; label: string; key: string }[] = [
  { id: 'chase', label: 'خلفية', key: '1' },
  { id: 'hood', label: 'أمامية', key: '2' },
  { id: 'cockpit', label: 'مقصورة', key: '3' },
  { id: 'free', label: 'حرة', key: '4' },
  { id: 'cinematic', label: 'سينمائية', key: '5' },
];
