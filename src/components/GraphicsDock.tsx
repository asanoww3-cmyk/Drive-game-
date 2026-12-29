import { Check, Download, X } from 'lucide-react';
import {
  COLOR_GRADE_PRESETS,
  ColorGradePreset,
  GraphicsSettings,
  QUALITY_PRESETS,
  QualityPreset,
  TargetFps,
} from '../game/types';

interface GraphicsDockProps {
  open: boolean;
  onClose: () => void;
  settings: GraphicsSettings;
  onUpdateSettings: (next: GraphicsSettings) => void;
  fps: number;
  hdPackLoading?: boolean;
  hdPackProgress?: number;
  onInstallHdPack?: () => void;
}

export function GraphicsDock({
  open,
  onClose,
  settings,
  onUpdateSettings,
  fps,
  hdPackLoading = false,
  hdPackProgress = 0,
  onInstallHdPack,
}: GraphicsDockProps) {
  if (!open) return null;

  const toggle = (
    key:
      | 'bloom'
      | 'planarReflections'
      | 'ssr'
      | 'volumetricLights'
      | 'ambientOcclusion'
      | 'motionBlur'
      | 'colorGrading'
      | 'rain'
      | 'cameraRaindrops'
  ) => {
    onUpdateSettings({ ...settings, [key]: !settings[key] });
  };

  const applyPreset = (presetId: QualityPreset) => {
    onUpdateSettings({
      ...settings,
      ...QUALITY_PRESETS[presetId].settings,
    });
  };

  const qualityKeys: QualityPreset[] = ['low', 'medium', 'high', 'ultra'];
  const fpsKeys: TargetFps[] = [30, 60, 90];
  const presetKeys: ColorGradePreset[] = ['midnight', 'noir', 'dusk'];

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 flex justify-center p-3 pointer-events-none"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div
        className="pointer-events-auto w-full max-w-xl px-4 py-3.5 border border-white/15 rounded-2xl flex flex-col gap-3 shadow-2xl"
        style={{ backgroundColor: 'rgba(8, 13, 24, 0.95)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-sm font-bold text-white tracking-wide">
              Графика и оптимизация
            </span>
            <span className="font-mono tabular-nums text-[11px] text-emerald-300/90">
              {fps} FPS
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки графики"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quality Preset Segmented Bar (Low / Medium / High / Ultra) */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-900/80 border border-white/10">
          {qualityKeys.map((qId) => {
            const active = settings.qualityPreset === qId;
            return (
              <button
                key={qId}
                type="button"
                onClick={() => applyPreset(qId)}
                className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {QUALITY_PRESETS[qId].label}
              </button>
            );
          })}
        </div>

        {/* FPS Limit (30 / 60 / 90) + Optional Ultra HD Resource Pack */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Лимит FPS</span>
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-900/80 border border-white/10">
              {fpsKeys.map((cap) => {
                const active = settings.targetFps === cap;
                return (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, targetFps: cap })}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded transition-colors cursor-pointer tabular-nums ${
                      active ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {cap}
                  </button>
                );
              })}
            </div>
          </div>

          {onInstallHdPack && (
            <button
              type="button"
              disabled={hdPackLoading || settings.hdPackInstalled}
              onClick={onInstallHdPack}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-default ${
                settings.hdPackInstalled
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              {settings.hdPackInstalled ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>HD-пакет активен</span>
                </>
              ) : hdPackLoading ? (
                <span className="tabular-nums">Загрузка HD… {hdPackProgress}%</span>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>HD-пакет (Ultra)</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Individual AAA Pipeline Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'planarReflections', label: 'Planar Reflections' },
              { key: 'ssr', label: 'SSR' },
              { key: 'bloom', label: 'Bloom' },
              { key: 'volumetricLights', label: 'Volumetric Light' },
              { key: 'ambientOcclusion', label: 'Ambient Occlusion' },
              { key: 'motionBlur', label: 'Motion Blur' },
              { key: 'colorGrading', label: 'Color Grading' },
              { key: 'cameraRaindrops', label: 'Капли на камере' },
              { key: 'rain', label: 'Дождь' },
            ] as const
          ).map((item) => {
            const active = settings[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggle(item.key)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                    : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="h-px w-full bg-white/10" />

        {/* Color Grading preset + sliders */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-900/80 border border-white/10 self-start">
            {presetKeys.map((presetId) => {
              const preset = COLOR_GRADE_PRESETS[presetId];
              const active = settings.colorGradePreset === presetId;
              return (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, colorGradePreset: presetId })}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-300 whitespace-nowrap">
              <span className="text-slate-400">Bloom</span>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.04}
                value={settings.bloomStrength}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, bloomStrength: parseFloat(e.target.value) })
                }
                className="shuto-slider w-20"
              />
              <span className="font-mono tabular-nums text-[11px] w-7 text-right">
                {settings.bloomStrength.toFixed(1)}
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-300 whitespace-nowrap">
              <span className="text-slate-400">Свет</span>
              <input
                type="range"
                min={0.75}
                max={1.45}
                step={0.05}
                value={settings.exposure}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, exposure: parseFloat(e.target.value) })
                }
                className="shuto-slider w-16"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
