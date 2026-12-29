import { SlidersHorizontal, X } from 'lucide-react';
import { DEFAULT_VALLEY_DIALS, VALLEY_DIAL_DEFS, ValleyDials } from '../game/valleyTypes';

interface ValleyDialsPanelProps {
  open: boolean;
  onToggle: () => void;
  dials: ValleyDials;
  onChange: (next: ValleyDials) => void;
}

export function ValleyDialsPanel({ open, onToggle, dials, onChange }: ValleyDialsPanelProps) {
  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggle}
        title="Настройки долины (0–1)"
        className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/25 px-3 py-1.5 text-[11px] font-bold text-amber-100 hover:bg-white/15 transition-colors cursor-pointer"
        style={{ backgroundColor: 'rgba(12, 16, 28, 0.58)' }}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 text-amber-300" />
        <span>Сцена</span>
      </button>
    );
  }

  return (
    <div
      className="pointer-events-auto w-[252px] max-h-[62vh] overflow-y-auto rounded-2xl border border-white/20 p-3 shadow-2xl flex flex-col gap-2"
      style={{ backgroundColor: 'rgba(9, 13, 24, 0.90)' }}
    >
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/10">
        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
          Долина Японии · 0–1
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_VALLEY_DIALS })}
            className="text-[10px] font-semibold text-slate-300 hover:text-white px-1.5 py-0.5 rounded bg-white/10 cursor-pointer"
          >
            Сброс
          </button>
          <button
            type="button"
            onClick={onToggle}
            aria-label="Закрыть панель сцены"
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        {VALLEY_DIAL_DEFS.map((def) => (
          <label key={def.key} className="flex flex-col gap-0.5 text-[10.5px] text-slate-200">
            <div className="flex items-center justify-between">
              <span className="font-medium">{def.label}</span>
              <span className="font-mono tabular-nums text-amber-300 text-[10px]">
                {dials[def.key].toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={dials[def.key]}
              onChange={(e) => onChange({ ...dials, [def.key]: parseFloat(e.target.value) })}
              className="shuto-slider w-full"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
