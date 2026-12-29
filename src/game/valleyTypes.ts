export interface ValleyDials {
  erosion: number;       // 0..1 hydraulic erosion relief & gully crispness
  foliage: number;       // 0..1 instanced foliage scale / lushness
  imperfections: number; // 0..1 moss, rain streaks, weathered stone variance
  goldenHour: number;    // 0..1 warm low sun & pink sunset sky saturation
  gi: number;            // 0..1 soft pink sky + warm ground bounce fill
  ao: number;            // 0..1 soft darkening under eaves/stones/trees
  sss: number;           // 0..1 backlit petal/leaf glow & lantern light spill
  reflections: number;   // 0..1 Fresnel lake reflection & ripple breakup
  volumetric: number;    // 0..1 golden sunbeams & low lake mist
  wind: number;          // 0..1 gusts, swaying branches, petals, waterfall, birds
  aerial: number;        // 0..1 Mt. Fuji & distant hills aerial haze
  bloom: number;         // 0..1 subtle golden bloom
  vignette: number;      // 0..1 cool shadows, warm highlights, vignette & grain
}

export const DEFAULT_VALLEY_DIALS: ValleyDials = {
  erosion: 0.9,
  foliage: 0.92,
  imperfections: 0.85,
  goldenHour: 0.92,
  gi: 0.82,
  ao: 0.78,
  sss: 0.88,
  reflections: 0.88,
  volumetric: 0.58,
  wind: 0.78,
  aerial: 0.85,
  bloom: 0.42,
  vignette: 0.52,
};

export interface ValleyDialDef {
  key: keyof ValleyDials;
  label: string;
}

export const VALLEY_DIAL_DEFS: ValleyDialDef[] = [
  { key: 'erosion', label: 'Эрозия скал' },
  { key: 'foliage', label: 'Листва и сакура' },
  { key: 'imperfections', label: 'Мох и износ' },
  { key: 'goldenHour', label: 'Золотой час' },
  { key: 'gi', label: 'Отраж. свет (GI)' },
  { key: 'ao', label: 'Мягкое AO' },
  { key: 'sss', label: 'Подсветка (SSS)' },
  { key: 'reflections', label: 'Fresnel вода' },
  { key: 'volumetric', label: 'Лучи и туман' },
  { key: 'wind', label: 'Ветер и птицы' },
  { key: 'aerial', label: 'Дымка Фудзи' },
  { key: 'bloom', label: 'Bloom' },
  { key: 'vignette', label: 'Виньетка и тон' },
];
