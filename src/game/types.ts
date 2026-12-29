export type GamePhase = 'lobby' | 'playing' | 'gameover';

export type CameraMode = 'close' | 'chase' | 'far' | 'high' | 'low' | 'hood';

export type ColorGradePreset = 'midnight' | 'noir' | 'dusk';

export type CarId =
  | 'r34'
  | 'supra'
  | 'gt3'
  | 'rx7'
  | 'nsx'
  | 'evo'
  | 'm4'
  | 'amg'
  | 'r8'
  | 'huracan';

export type ControlMode = 'buttons' | 'swipe';

export interface CarSpec {
  id: CarId;
  name: string;
  subtitle: string;
  country: string;
  powerHp: number;
  weightKg: number;
  // Normalized 0..100 stat bars for lobby display
  stats: {
    speed: number;
    accel: number;
    handling: number;
    nitro: number;
  };
  // Actual gameplay physics multipliers
  physics: {
    cruiseBonusMs: number;
    maxSpeedMs: number;
    accelRate: number;
    lateralAgility: number;
    nitroDrainRate: number;
    nitroBoostMs: number;
    enginePitch: number;
  };
  defaultFinishId: string;
  caliperHex: number;
  rimHex: number;
}

export const CAR_CATALOG: CarSpec[] = [
  {
    id: 'r34',
    name: 'Skyline R34',
    subtitle: 'GT-R V-Spec · AWD',
    country: 'Япония',
    powerHp: 580,
    weightKg: 1480,
    stats: { speed: 84, accel: 86, handling: 88, nitro: 82 },
    physics: {
      cruiseBonusMs: 0,
      maxSpeedMs: 92,
      accelRate: 2.3,
      lateralAgility: 14.8,
      nitroDrainRate: 0.34,
      nitroBoostMs: 92,
      enginePitch: 1.0,
    },
    defaultFinishId: 'bayside',
    caliperHex: 0xd97706, // classic Brembo gold
    rimHex: 0xd1d5db,
  },
  {
    id: 'supra',
    name: 'Supra MK4',
    subtitle: 'RZ-S Twin Turbo · RWD',
    country: 'Япония',
    powerHp: 690,
    weightKg: 1510,
    stats: { speed: 94, accel: 82, handling: 76, nitro: 95 },
    physics: {
      cruiseBonusMs: 4,
      maxSpeedMs: 99,
      accelRate: 2.15,
      lateralAgility: 13.6,
      nitroDrainRate: 0.27,
      nitroBoostMs: 100,
      enginePitch: 0.9,
    },
    defaultFinishId: 'crimson',
    caliperHex: 0xdc2626,
    rimHex: 0xe2e8f0,
  },
  {
    id: 'gt3',
    name: '911 GT3 RS',
    subtitle: '4.0 Flat-6 · Track',
    country: 'Германия',
    powerHp: 525,
    weightKg: 1450,
    stats: { speed: 90, accel: 94, handling: 96, nitro: 84 },
    physics: {
      cruiseBonusMs: 2.5,
      maxSpeedMs: 95,
      accelRate: 2.65,
      lateralAgility: 16.4,
      nitroDrainRate: 0.32,
      nitroBoostMs: 95,
      enginePitch: 1.18,
    },
    defaultFinishId: 'pearl',
    caliperHex: 0xeab308,
    rimHex: 0x94a3b8,
  },
  {
    id: 'rx7',
    name: 'RX-7 FD3S',
    subtitle: 'Spirit R Rotary · Lightweight',
    country: 'Япония',
    powerHp: 460,
    weightKg: 1240,
    stats: { speed: 82, accel: 90, handling: 98, nitro: 88 },
    physics: {
      cruiseBonusMs: 1,
      maxSpeedMs: 90,
      accelRate: 2.5,
      lateralAgility: 17.2,
      nitroDrainRate: 0.29,
      nitroBoostMs: 91,
      enginePitch: 1.28,
    },
    defaultFinishId: 'solar',
    caliperHex: 0xef4444,
    rimHex: 0xcbd5e1,
  },
  {
    id: 'nsx',
    name: 'NSX Type-R',
    subtitle: '3.2 V6 VTEC · Mid-Engine',
    country: 'Япония',
    powerHp: 540,
    weightKg: 1270,
    stats: { speed: 92, accel: 91, handling: 95, nitro: 86 },
    physics: {
      cruiseBonusMs: 3,
      maxSpeedMs: 96,
      accelRate: 2.55,
      lateralAgility: 16.8,
      nitroDrainRate: 0.31,
      nitroBoostMs: 96,
      enginePitch: 1.22,
    },
    defaultFinishId: 'pearl',
    caliperHex: 0xdc2626,
    rimHex: 0xf1f5f9,
  },
  {
    id: 'evo',
    name: 'Lancer Evo IX',
    subtitle: '4G63T Rally · AWD',
    country: 'Япония',
    powerHp: 510,
    weightKg: 1380,
    stats: { speed: 81, accel: 96, handling: 93, nitro: 85 },
    physics: {
      cruiseBonusMs: 0.5,
      maxSpeedMs: 91,
      accelRate: 2.75,
      lateralAgility: 15.8,
      nitroDrainRate: 0.30,
      nitroBoostMs: 92,
      enginePitch: 1.06,
    },
    defaultFinishId: 'emerald',
    caliperHex: 0xef4444,
    rimHex: 0x475569,
  },
  {
    id: 'm4',
    name: 'BMW M4',
    subtitle: 'Competition · 3.0 TwinTurbo',
    country: 'Германия',
    powerHp: 510,
    weightKg: 1725,
    stats: { speed: 89, accel: 91, handling: 92, nitro: 84 },
    physics: {
      cruiseBonusMs: 2.2,
      maxSpeedMs: 95,
      accelRate: 2.52,
      lateralAgility: 16.0,
      nitroDrainRate: 0.31,
      nitroBoostMs: 95,
      enginePitch: 0.94,
    },
    defaultFinishId: 'emerald',
    caliperHex: 0xdc2626,
    rimHex: 0x334155,
  },
  {
    id: 'amg',
    name: 'AMG GT R',
    subtitle: 'Mercedes-AMG · 4.0 V8',
    country: 'Германия',
    powerHp: 585,
    weightKg: 1630,
    stats: { speed: 93, accel: 90, handling: 87, nitro: 91 },
    physics: {
      cruiseBonusMs: 3.5,
      maxSpeedMs: 98,
      accelRate: 2.42,
      lateralAgility: 15.2,
      nitroDrainRate: 0.28,
      nitroBoostMs: 99,
      enginePitch: 0.78,
    },
    defaultFinishId: 'obsidian',
    caliperHex: 0xeab308,
    rimHex: 0x94a3b8,
  },
  {
    id: 'r8',
    name: 'Audi R8 V10',
    subtitle: 'Quattro Performance · 5.2 V10',
    country: 'Германия',
    powerHp: 620,
    weightKg: 1595,
    stats: { speed: 95, accel: 95, handling: 94, nitro: 89 },
    physics: {
      cruiseBonusMs: 3.8,
      maxSpeedMs: 99,
      accelRate: 2.68,
      lateralAgility: 16.6,
      nitroDrainRate: 0.30,
      nitroBoostMs: 100,
      enginePitch: 1.24,
    },
    defaultFinishId: 'pearl',
    caliperHex: 0xdc2626,
    rimHex: 0x475569,
  },
  {
    id: 'huracan',
    name: 'Huracán EVO',
    subtitle: 'Lamborghini · 5.2 V10 AWD',
    country: 'Италия',
    powerHp: 640,
    weightKg: 1422,
    stats: { speed: 97, accel: 97, handling: 95, nitro: 93 },
    physics: {
      cruiseBonusMs: 4.5,
      maxSpeedMs: 102,
      accelRate: 2.8,
      lateralAgility: 17.0,
      nitroDrainRate: 0.27,
      nitroBoostMs: 104,
      enginePitch: 1.32,
    },
    defaultFinishId: 'solar',
    caliperHex: 0xf97316,
    rimHex: 0x1e293b,
  },
];

export interface TokyoDistrict {
  id: string;
  name: string;
  fogHex: number;
  skyTopHex: number;
  skyHorizonHex: number;
  skyGlowHex: number;
  keyLightHex: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  lampWarmHex: number;
  lampCoolHex: number;
}

export const TOKYO_DISTRICTS: TokyoDistrict[] = [
  {
    id: 'shinjuku',
    name: 'Синдзюку',
    fogHex: 0x0a1326,
    skyTopHex: 0x040711,
    skyHorizonHex: 0x142442,
    skyGlowHex: 0x1f3a68,
    keyLightHex: 0xffd2a1,
    hemiSkyHex: 0x4b74bd,
    hemiGroundHex: 0x1a1326,
    lampWarmHex: 0xffb86c,
    lampCoolHex: 0x7dd3fc,
  },
  {
    id: 'shibuya',
    name: 'Сибуя',
    fogHex: 0x140d28,
    skyTopHex: 0x070414,
    skyHorizonHex: 0x2a1640,
    skyGlowHex: 0x7c285e,
    keyLightHex: 0xf5b8ff,
    hemiSkyHex: 0x7e54c4,
    hemiGroundHex: 0x26122c,
    lampWarmHex: 0xff9ec7,
    lampCoolHex: 0x67e8f9,
  },
  {
    id: 'odaiba',
    name: 'Одайба',
    fogHex: 0x071a2b,
    skyTopHex: 0x030a14,
    skyHorizonHex: 0x0f324d,
    skyGlowHex: 0x145a78,
    keyLightHex: 0xdbeafe,
    hemiSkyHex: 0x38bdf8,
    hemiGroundHex: 0x0c1b29,
    lampWarmHex: 0xe2f0ff,
    lampCoolHex: 0x2dd4bf,
  },
  {
    id: 'ginza',
    name: 'Гиндза',
    fogHex: 0x211622,
    skyTopHex: 0x0d0e1f,
    skyHorizonHex: 0x4f2c33,
    skyGlowHex: 0x994a2d,
    keyLightHex: 0xffb275,
    hemiSkyHex: 0x946270,
    hemiGroundHex: 0x24161a,
    lampWarmHex: 0xffc87d,
    lampCoolHex: 0x93c5fd,
  },
];

export function getCarSpec(id: CarId): CarSpec {
  return CAR_CATALOG.find((c) => c.id === id) ?? CAR_CATALOG[0];
}

export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';
export type TargetFps = 30 | 60 | 90;

export interface GraphicsSettings {
  qualityPreset: QualityPreset;
  targetFps: TargetFps;
  hdPackInstalled: boolean;
  bloom: boolean;
  bloomStrength: number;
  planarReflections: boolean;
  ssr: boolean;
  volumetricLights: boolean;
  ambientOcclusion: boolean;
  motionBlur: boolean;
  colorGrading: boolean;
  colorGradePreset: ColorGradePreset;
  rain: boolean;
  cameraRaindrops: boolean;
  exposure: number;
}

export const QUALITY_PRESETS: Record<
  QualityPreset,
  {
    label: string;
    pixelRatioCap: number;
    shadows: boolean;
    planarScale: number;
    rainDensity: number;
    settings: Omit<GraphicsSettings, 'colorGradePreset' | 'exposure' | 'targetFps' | 'hdPackInstalled'>;
  }
> = {
  low: {
    label: 'Low',
    pixelRatioCap: 1.0,
    shadows: false,
    planarScale: 0,
    rainDensity: 0.25,
    settings: {
      qualityPreset: 'low',
      bloom: false,
      bloomStrength: 0.16,
      planarReflections: false,
      ssr: false,
      volumetricLights: false,
      ambientOcclusion: false,
      motionBlur: false,
      colorGrading: true,
      rain: false,
      cameraRaindrops: false,
    },
  },
  medium: {
    label: 'Medium',
    pixelRatioCap: 1.35,
    shadows: false,
    planarScale: 0,
    rainDensity: 0.55,
    settings: {
      qualityPreset: 'medium',
      bloom: true,
      bloomStrength: 0.26,
      planarReflections: false,
      ssr: true,
      volumetricLights: true,
      ambientOcclusion: false,
      motionBlur: false,
      colorGrading: true,
      rain: true,
      cameraRaindrops: true,
    },
  },
  high: {
    label: 'High',
    pixelRatioCap: 1.75,
    shadows: true,
    planarScale: 0.42,
    rainDensity: 0.85,
    settings: {
      qualityPreset: 'high',
      bloom: true,
      bloomStrength: 0.28,
      planarReflections: true,
      ssr: true,
      volumetricLights: true,
      ambientOcclusion: true,
      motionBlur: true,
      colorGrading: true,
      rain: true,
      cameraRaindrops: true,
    },
  },
  ultra: {
    label: 'Ultra',
    pixelRatioCap: 2.0,
    shadows: true,
    planarScale: 0.5,
    rainDensity: 1.0,
    settings: {
      qualityPreset: 'ultra',
      bloom: true,
      bloomStrength: 0.34,
      planarReflections: true,
      ssr: true,
      volumetricLights: true,
      ambientOcclusion: true,
      motionBlur: true,
      colorGrading: true,
      rain: true,
      cameraRaindrops: true,
    },
  },
};

export interface CarFinish {
  id: string;
  label: string;
  hex: number;
  swatch: string;
  metalness: number;
  roughness: number;
  accentHex: number;
}

export const CAR_FINISHES: CarFinish[] = [
  {
    id: 'bayside',
    label: 'Полночь',
    hex: 0x0d2b6e,
    swatch: '#1d4ed8',
    metalness: 0.82,
    roughness: 0.22,
    accentHex: 0x38bdf8,
  },
  {
    id: 'pearl',
    label: 'Жемчуг',
    hex: 0xaab2bd,
    swatch: '#e2e8f0',
    metalness: 0.38,
    roughness: 0.21,
    accentHex: 0xf59e0b,
  },
  {
    id: 'crimson',
    label: 'Алый GT',
    hex: 0x7c1118,
    swatch: '#b91c1c',
    metalness: 0.76,
    roughness: 0.22,
    accentHex: 0xf97316,
  },
  {
    id: 'solar',
    label: 'Янтарь',
    hex: 0x996508,
    swatch: '#d97706',
    metalness: 0.72,
    roughness: 0.22,
    accentHex: 0xfbbf24,
  },
  {
    id: 'emerald',
    label: 'Изумруд',
    hex: 0x064635,
    swatch: '#047857',
    metalness: 0.82,
    roughness: 0.22,
    accentHex: 0x10b981,
  },
  {
    id: 'obsidian',
    label: 'Карбон',
    hex: 0x161b24,
    swatch: '#334155',
    metalness: 0.88,
    roughness: 0.24,
    accentHex: 0xf59e0b,
  },
  {
    id: 'violet',
    label: 'Ультра',
    hex: 0x351763,
    swatch: '#6d28d9',
    metalness: 0.84,
    roughness: 0.21,
    accentHex: 0xa855f7,
  },
];

export function getFinishById(id: string): CarFinish {
  return CAR_FINISHES.find((f) => f.id === id) ?? CAR_FINISHES[0];
}

export interface ColorGradeConfig {
  id: ColorGradePreset;
  label: string;
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  contrast: number;
  saturation: number;
  brightness: number;
  vignette: number;
  fogHex: number;
  skyTopHex: number;
  skyHorizonHex: number;
  keyLightHex: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
}

export const COLOR_GRADE_PRESETS: Record<ColorGradePreset, ColorGradeConfig> = {
  midnight: {
    id: 'midnight',
    label: 'Полночь',
    shadowTint: [0.89, 0.96, 1.09],
    highlightTint: [1.05, 1.0, 0.93],
    contrast: 1.08,
    saturation: 1.08,
    brightness: -0.015,
    vignette: 0.34,
    fogHex: 0x070d1b,
    skyTopHex: 0x03050c,
    skyHorizonHex: 0x0f1d36,
    keyLightHex: 0xffd2a1,
    hemiSkyHex: 0x3c5d99,
    hemiGroundHex: 0x100c18,
  },
  noir: {
    id: 'noir',
    label: 'Неон-Нуар',
    shadowTint: [0.86, 0.93, 1.12],
    highlightTint: [1.09, 0.94, 1.06],
    contrast: 1.13,
    saturation: 1.16,
    brightness: -0.02,
    vignette: 0.4,
    fogHex: 0x080816,
    skyTopHex: 0x04020a,
    skyHorizonHex: 0x170e29,
    keyLightHex: 0xd8b4fe,
    hemiSkyHex: 0x453d96,
    hemiGroundHex: 0x1e0b1d,
  },
  dusk: {
    id: 'dusk',
    label: 'Закат',
    shadowTint: [0.93, 0.95, 1.05],
    highlightTint: [1.11, 0.98, 0.85],
    contrast: 1.06,
    saturation: 1.1,
    brightness: -0.005,
    vignette: 0.28,
    fogHex: 0x16111e,
    skyTopHex: 0x090b18,
    skyHorizonHex: 0x3d222e,
    keyLightHex: 0xffa869,
    hemiSkyHex: 0x624461,
    hemiGroundHex: 0x1b1116,
  },
};

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  qualityPreset: 'high',
  targetFps: 60,
  hdPackInstalled: false,
  bloom: true,
  bloomStrength: 0.3,
  planarReflections: true,
  ssr: true,
  volumetricLights: true,
  ambientOcclusion: true,
  motionBlur: true,
  colorGrading: true,
  colorGradePreset: 'midnight',
  rain: true,
  cameraRaindrops: true,
  exposure: 0.94,
};

const GRAPHICS_STORAGE_KEY = 'shuto_graphics_v2';

export function loadGraphicsSettings(fallback: GraphicsSettings): GraphicsSettings {
  try {
    const raw = window.localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (!raw) return { ...fallback };
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    const validPresets: QualityPreset[] = ['low', 'medium', 'high', 'ultra'];
    const validFps: TargetFps[] = [30, 60, 90];
    return {
      ...fallback,
      ...parsed,
      qualityPreset: validPresets.includes(parsed.qualityPreset as QualityPreset)
        ? (parsed.qualityPreset as QualityPreset)
        : fallback.qualityPreset,
      targetFps: validFps.includes(parsed.targetFps as TargetFps)
        ? (parsed.targetFps as TargetFps)
        : fallback.targetFps,
      hdPackInstalled: Boolean(parsed.hdPackInstalled),
    };
  } catch {
    return { ...fallback };
  }
}

export function saveGraphicsSettings(next: GraphicsSettings): void {
  try {
    window.localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors on private browsing
  }
}

export interface CalloutItem {
  id: number;
  text: string;
  bonus: string;
  tone: 'amber' | 'cyan' | 'red';
}

export type GameMode = 'traffic' | 'time' | 'duel' | 'storm' | 'nature';

export interface GameModeDef {
  id: GameMode;
  label: string;
  desc: string;
  rewardMult: number;
  timeLimitSec?: number;
  targetDistM?: number;
}

export const GAME_MODES: ReadonlyArray<GameModeDef> = [
  { id: 'traffic', label: 'Трафик', desc: 'Бесконечный поток', rewardMult: 1.0 },
  { id: 'nature', label: 'Природа', desc: 'Открытая Япония', rewardMult: 1.15 },
  { id: 'time', label: 'Время', desc: '75 сек на рекорд', rewardMult: 1.25, timeLimitSec: 75 },
  { id: 'duel', label: 'Погоня', desc: 'Финиш 1.5 км', rewardMult: 1.4, targetDistM: 1500 },
  { id: 'storm', label: 'Дождь', desc: 'Ливень · x1.5 ¥', rewardMult: 1.5 },
];

export type UpgradeKey = 'engine' | 'turbo' | 'tires' | 'brakes';

export interface CarUpgrades {
  engine: number;
  turbo: number;
  tires: number;
  brakes: number;
}

export const DEFAULT_CAR_UPGRADES: CarUpgrades = {
  engine: 0,
  turbo: 0,
  tires: 0,
  brakes: 0,
};

export interface UpgradeDef {
  key: UpgradeKey;
  label: string;
  desc: string;
  maxLevel: number;
  costs: number[];
}

export const UPGRADE_DEFS: ReadonlyArray<UpgradeDef> = [
  { key: 'engine', label: 'Двигатель', desc: 'Макс. скорость', maxLevel: 5, costs: [250, 450, 750, 1150, 1650] },
  { key: 'turbo', label: 'Турбо', desc: 'Разгон и нитро', maxLevel: 5, costs: [250, 450, 750, 1150, 1650] },
  { key: 'tires', label: 'Шины', desc: 'Манёвренность', maxLevel: 5, costs: [200, 400, 680, 1050, 1500] },
  { key: 'brakes', label: 'Тормоза', desc: 'Контроль в потоке', maxLevel: 5, costs: [200, 380, 650, 980, 1400] },
];

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number | null {
  const def = UPGRADE_DEFS.find((d) => d.key === key);
  if (!def || currentLevel >= def.maxLevel) return null;
  return def.costs[currentLevel] ?? null;
}

export function getUpgradedCarDisplayStats(spec: CarSpec, up: CarUpgrades) {
  return {
    speed: Math.min(100, spec.stats.speed + up.engine * 3),
    accel: Math.min(100, spec.stats.accel + up.turbo * 3),
    handling: Math.min(100, spec.stats.handling + up.tires * 3 + up.brakes),
    nitro: Math.min(100, spec.stats.nitro + up.turbo * 3),
    powerHp: spec.powerHp + up.engine * 38 + up.turbo * 24,
  };
}

export interface MissionDef {
  id: string;
  title: string;
  desc: string;
  target: number;
  reward: number;
  unit: string;
}

export const MISSION_DEFS: ReadonlyArray<MissionDef> = [
  { id: 'weaves_12', title: 'Чистые шашки', desc: 'Близкие обгоны трафика', target: 12, reward: 450, unit: '' },
  { id: 'dist_2500', title: 'Ночной круиз', desc: 'Пройти дистанцию суммарно', target: 2500, reward: 600, unit: ' м' },
  { id: 'speed_500', title: 'За гранью 250', desc: 'Ехать быстрее 250 км/ч', target: 500, reward: 700, unit: ' м' },
  { id: 'drift_1000', title: 'Король дрифта', desc: 'Набрать очки заноса', target: 1000, reward: 550, unit: '' },
  { id: 'win_duel', title: 'Победа в погоне', desc: 'Финишировать 1-м в «Погоне»', target: 1, reward: 950, unit: '' },
  { id: 'storm_1200', title: 'Сквозь ливень', desc: 'Дистанция в режиме «Дождь»', target: 1200, reward: 850, unit: ' м' },
];

export interface MissionState {
  progress: number;
  claimed: boolean;
}

export interface MinimapBlip {
  xNorm: number; // -1..1 across highway width
  zNorm: number; // 0 (player) .. 1 (far ahead)
  kind: 'traffic' | 'rival';
}

export interface HudSnapshot {
  phase: GamePhase;
  isPaused: boolean;
  selectedCarId: CarId;
  gameMode: GameMode;
  timeLeftSec: number;
  raceTimeSec: number;
  duelTargetM: number;
  victory: boolean;
  lastRewardCredits: number;
  credits: number;
  gems: number;
  playerLevel: number;
  playerXpPct: number;
  dailyClaimAvailable: boolean;
  spinAvailable: boolean;
  claimableMissions: number;
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  score: number;
  bestScore: number;
  distanceM: number;
  bestDistanceM: number;
  combo: number;
  maxCombo: number;
  comboTimer: number;
  nearMissCount: number;
  totalWeaves: number;
  nitro: number;
  isNitroActive: boolean;
  isBraking: boolean;
  isGasActive: boolean;
  isDrifting: boolean;
  driftPoints: number;
  position: number;
  totalRacers: number;
  overtakes: number;
  districtName: string;
  nextDistrictName: string;
  districtIndex: number;
  districtProgress: number; // 0..1 within current district
  fps: number;
  crashReason: string;
  cameraMode: CameraMode;
  muted: boolean;
  isSoftwareGl: boolean;
  playerXNorm: number;
  openWorld?: {
    xNorm: number; // -1..1 across open world valley
    zNorm: number; // -1..1 across open world valley
    headingRad: number;
  };
  minimapBlips: MinimapBlip[];
  callouts: CalloutItem[];
}

export interface PersistedStats {
  bestScore: number;
  bestDistanceM: number;
  bestCombo: number;
  totalWeaves: number;
  selectedCarId: CarId;
  selectedFinishId: string;
  controlMode: ControlMode;
  selectedMode: GameMode;
  credits: number;
  gems: number;
  lastDailyClaim: string;
  lastSpinDate: string;
  upgrades: Record<string, CarUpgrades>;
  missions: Record<string, MissionState>;
}

export const STORAGE_KEY = 'shuto_midnight_stats_v3';

const VALID_CAR_IDS: ReadonlyArray<CarId> = [
  'r34',
  'supra',
  'gt3',
  'rx7',
  'nsx',
  'evo',
  'm4',
  'amg',
  'r8',
  'huracan',
];

const VALID_GAME_MODES: ReadonlyArray<GameMode> = ['traffic', 'time', 'duel', 'storm', 'nature'];

function createDefaultMissions(): Record<string, MissionState> {
  const out: Record<string, MissionState> = {};
  for (const m of MISSION_DEFS) {
    out[m.id] = { progress: 0, claimed: false };
  }
  return out;
}

export function getCarUpgrades(stats: PersistedStats, carId: CarId): CarUpgrades {
  const raw = stats.upgrades?.[carId];
  return {
    engine: Math.min(5, Math.max(0, Number(raw?.engine) || 0)),
    turbo: Math.min(5, Math.max(0, Number(raw?.turbo) || 0)),
    tires: Math.min(5, Math.max(0, Number(raw?.tires) || 0)),
    brakes: Math.min(5, Math.max(0, Number(raw?.brakes) || 0)),
  };
}

export function countClaimableMissions(stats: PersistedStats): number {
  let n = 0;
  for (const def of MISSION_DEFS) {
    const st = stats.missions?.[def.id];
    if (st && !st.claimed && st.progress >= def.target) n++;
  }
  return n;
}

export function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getPlayerProgress(stats: PersistedStats): { level: number; xpPct: number } {
  const xp =
    Math.floor(stats.bestScore / 120) +
    Math.floor(stats.bestDistanceM / 45) +
    stats.totalWeaves * 12 +
    Object.values(stats.missions ?? {}).filter((m) => m.claimed).length * 140 +
    120;
  const level = Math.min(99, 1 + Math.floor(xp / 250));
  const xpPct = Math.round(((xp % 250) / 250) * 100);
  return { level, xpPct };
}

export function loadPersistedStats(): PersistedStats {
  const defaults: PersistedStats = {
    bestScore: 0,
    bestDistanceM: 0,
    bestCombo: 0,
    totalWeaves: 0,
    selectedCarId: 'r34',
    selectedFinishId: 'bayside',
    controlMode: 'buttons',
    selectedMode: 'traffic',
    credits: 1200,
    gems: 250,
    lastDailyClaim: '',
    lastSpinDate: '',
    upgrades: {},
    missions: createDefaultMissions(),
  };
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('shuto_midnight_stats_v2') ||
      localStorage.getItem('shuto_midnight_stats_v1');
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedStats>;
    const validCar: CarId =
      parsed.selectedCarId && VALID_CAR_IDS.includes(parsed.selectedCarId)
        ? parsed.selectedCarId
        : 'r34';
    const validControl: ControlMode = parsed.controlMode === 'swipe' ? 'swipe' : 'buttons';
    const validMode: GameMode =
      parsed.selectedMode && VALID_GAME_MODES.includes(parsed.selectedMode)
        ? parsed.selectedMode
        : 'traffic';
    const missions = createDefaultMissions();
    if (parsed.missions && typeof parsed.missions === 'object') {
      for (const m of MISSION_DEFS) {
        const entry = parsed.missions[m.id];
        if (entry) {
          missions[m.id] = {
            progress: Math.max(0, Number(entry.progress) || 0),
            claimed: Boolean(entry.claimed),
          };
        }
      }
    }
    return {
      bestScore: Number(parsed.bestScore) || 0,
      bestDistanceM: Number(parsed.bestDistanceM) || 0,
      bestCombo: Number(parsed.bestCombo) || 0,
      totalWeaves: Number(parsed.totalWeaves) || 0,
      selectedCarId: validCar,
      selectedFinishId: typeof parsed.selectedFinishId === 'string' ? parsed.selectedFinishId : 'bayside',
      controlMode: validControl,
      selectedMode: validMode,
      credits: typeof parsed.credits === 'number' && Number.isFinite(parsed.credits) ? Math.max(0, Math.round(parsed.credits)) : 1200,
      gems: typeof parsed.gems === 'number' && Number.isFinite(parsed.gems) ? Math.max(0, Math.round(parsed.gems)) : 250,
      lastDailyClaim: typeof parsed.lastDailyClaim === 'string' ? parsed.lastDailyClaim : '',
      lastSpinDate: typeof parsed.lastSpinDate === 'string' ? parsed.lastSpinDate : '',
      upgrades: parsed.upgrades && typeof parsed.upgrades === 'object' ? parsed.upgrades : {},
      missions,
    };
  } catch {
    return defaults;
  }
}

export function savePersistedStats(stats: PersistedStats): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
}

// Road geometry constants (shared across scene, traffic, physics)
export const LANE_COUNT = 4;
export const LANE_WIDTH = 3.55;
export const ROAD_WIDTH = LANE_COUNT * LANE_WIDTH; // 14.2m
export const SHOULDER_WIDTH = 1.4;
export const HALF_DRIVE_WIDTH = ROAD_WIDTH / 2 - 0.88;
export const LANE_CENTERS: number[] = [
  -1.5 * LANE_WIDTH,
  -0.5 * LANE_WIDTH,
  0.5 * LANE_WIDTH,
  1.5 * LANE_WIDTH,
];
export const ROAD_LENGTH = 560;
