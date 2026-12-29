import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  ClipboardCheck,
  CloudRain,
  Coins,
  Crown,
  Download,
  Flag,
  Flame,
  Gauge,
  Gift,
  Home,
  Mail,
  OctagonX,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  Target,
  Timer,
  Trees,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { GraphicsDock } from './components/GraphicsDock';
import { ValleyDialsPanel } from './components/ValleyDialsPanel';
import { ShutoGameEngine } from './game/engine';
import { DEFAULT_VALLEY_DIALS, ValleyDials } from './game/valleyTypes';
import {
  CameraMode,
  CAR_CATALOG,
  CAR_FINISHES,
  CarFinish,
  CarId,
  ControlMode,
  countClaimableMissions,
  DEFAULT_GRAPHICS,
  GAME_MODES,
  GameMode,
  getCarSpec,
  getCarUpgrades,
  getFinishById,
  getPlayerProgress,
  getTodayKey,
  getUpgradeCost,
  getUpgradedCarDisplayStats,
  GraphicsSettings,
  HudSnapshot,
  loadPersistedStats,
  MISSION_DEFS,
  PersistedStats,
  UPGRADE_DEFS,
  UpgradeKey,
} from './game/types';
import { usePWAInstall } from './hooks/usePWAInstall';

type LobbyModal = 'none' | 'shop' | 'missions' | 'rankings' | 'events' | 'daily' | 'spin';

const INITIAL_STATS = loadPersistedStats();
const INITIAL_PROGRESS = getPlayerProgress(INITIAL_STATS);

const INITIAL_HUD: HudSnapshot = {
  phase: 'lobby',
  isPaused: false,
  selectedCarId: INITIAL_STATS.selectedCarId,
  gameMode: INITIAL_STATS.selectedMode,
  timeLeftSec: 75,
  raceTimeSec: 0,
  duelTargetM: 1500,
  victory: false,
  lastRewardCredits: 0,
  credits: INITIAL_STATS.credits,
  gems: INITIAL_STATS.gems,
  playerLevel: INITIAL_PROGRESS.level,
  playerXpPct: INITIAL_PROGRESS.xpPct,
  dailyClaimAvailable: INITIAL_STATS.lastDailyClaim !== getTodayKey(),
  spinAvailable: INITIAL_STATS.lastSpinDate !== getTodayKey(),
  claimableMissions: countClaimableMissions(INITIAL_STATS),
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0.14,
  score: 0,
  bestScore: INITIAL_STATS.bestScore,
  distanceM: 0,
  bestDistanceM: INITIAL_STATS.bestDistanceM,
  combo: 1,
  maxCombo: 1,
  comboTimer: 0,
  nearMissCount: 0,
  totalWeaves: INITIAL_STATS.totalWeaves,
  nitro: 0.72,
  isNitroActive: false,
  isBraking: false,
  isGasActive: false,
  isDrifting: false,
  driftPoints: 0,
  position: 3,
  totalRacers: 3,
  overtakes: 0,
  districtName: 'Синдзюку',
  nextDistrictName: 'Сибуя',
  districtIndex: 0,
  districtProgress: 0,
  fps: 60,
  crashReason: '',
  cameraMode: 'chase',
  muted: false,
  isSoftwareGl: false,
  playerXNorm: 0,
  minimapBlips: [],
  callouts: [],
};

const CAMERA_LABELS: Record<CameraMode, string> = {
  close: 'Близко',
  chase: 'Средний',
  far: 'Далеко',
  high: 'Сверху',
  low: 'Низкий',
  hood: 'Капот',
};

const MODE_ICONS: Record<GameMode, typeof Gauge> = {
  traffic: Car,
  nature: Trees,
  time: Timer,
  duel: Flag,
  storm: CloudRain,
};

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatStopwatch(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = Math.floor(safe % 60);
  const hundredths = Math.floor((safe % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ShutoGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [stats, setStats] = useState<PersistedStats>(INITIAL_STATS);
  const [graphics, setGraphics] = useState<GraphicsSettings>(DEFAULT_GRAPHICS);
  const [valleyDials, setValleyDials] = useState<ValleyDials>(DEFAULT_VALLEY_DIALS);
  const [valleyDialsOpen, setValleyDialsOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [lobbyModal, setLobbyModal] = useState<LobbyModal>('none');
  const [spinDeg, setSpinDeg] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinResult, setSpinResult] = useState<string | null>(null);
  const [finishId, setFinishId] = useState(INITIAL_STATS.selectedFinishId);
  const [portraitPreview, setPortraitPreview] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [loadPct, setLoadPct] = useState(0);
  const [loadStage, setLoadStage] = useState('Инициализация…');
  const [showLoader, setShowLoader] = useState(true);
  const [hdPackLoading, setHdPackLoading] = useState(false);
  const [hdPackProgress, setHdPackProgress] = useState(0);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const touchStateRef = useRef({ left: false, right: false, nitro: false, brake: false, gas: false });
  const [controlMode, setControlMode] = useState<ControlMode>(INITIAL_STATS.controlMode);
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);
  const [gasPressed, setGasPressed] = useState(false);

  const syncStatsFromEngine = () => {
    const next = engineRef.current?.getStats();
    if (next) setStats(next);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new ShutoGameEngine(
      container,
      (snapshot) => {
        setHud(snapshot);
        if (snapshot.phase !== 'playing' && engineRef.current) {
          setStats(engineRef.current.getStats());
        }
      },
      (pct, stage) => {
        setLoadPct(pct);
        setLoadStage(stage);
        if (pct < 100) {
          setShowLoader(true);
        } else {
          window.setTimeout(() => setShowLoader(false), 180);
        }
      }
    );
    engineRef.current = engine;
    setGraphics(engine.getGraphicsSettings());
    setValleyDials(engine.getValleyDials());
    setStats(engine.getStats());

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setDockOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleInstallHdPack = async () => {
    const engine = engineRef.current;
    if (!engine || hdPackLoading) return;
    setHdPackLoading(true);
    setHdPackProgress(10);
    await engine.installHdPack((pct) => setHdPackProgress(pct));
    setGraphics(engine.getGraphicsSettings());
    setHdPackLoading(false);
  };

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      engineRef.current?.triggerResize();
    });
    return () => cancelAnimationFrame(id);
  }, [portraitPreview]);

  const syncTouch = () => {
    const t = touchStateRef.current;
    const steer = (t.right ? 1 : 0) - (t.left ? 1 : 0);
    engineRef.current?.setTouchControls(steer, t.nitro, t.brake, t.gas);
  };

  const toggleControlMode = () => {
    const next: ControlMode = controlMode === 'buttons' ? 'swipe' : 'buttons';
    setControlMode(next);
    engineRef.current?.setControlMode(next);
    resetTouchControls();
  };

  const handleStepCar = (dir: -1 | 1) => {
    const nextFinish = engineRef.current?.stepCar(dir);
    if (nextFinish) setFinishId(nextFinish.id);
  };

  const resetTouchControls = () => {
    touchStateRef.current = { left: false, right: false, nitro: false, brake: false, gas: false };
    setLeftPressed(false);
    setRightPressed(false);
    setBrakePressed(false);
    setGasPressed(false);
    engineRef.current?.setTouchControls(0, false, false, false);
  };

  const handleStart = () => {
    setDockOpen(false);
    resetTouchControls();
    engineRef.current?.startGame();
  };

  const handleReturnToLobby = () => {
    setDockOpen(false);
    setValleyDialsOpen(false);
    resetTouchControls();
    engineRef.current?.returnToLobby();
    syncStatsFromEngine();
  };

  const handleValleyDialsChange = (next: ValleyDials) => {
    setValleyDials(next);
    engineRef.current?.setValleyDials(next);
  };

  const handleSelectCar = (carId: CarId) => {
    const spec = getCarSpec(carId);
    setFinishId(spec.defaultFinishId);
    engineRef.current?.selectCar(carId, true);
  };

  const handleSelectFinish = (finish: CarFinish) => {
    setFinishId(finish.id);
    engineRef.current?.setCarFinish(finish);
  };

  const handleSelectMode = (mode: GameMode) => {
    engineRef.current?.setGameMode(mode);
    syncStatsFromEngine();
  };

  const handleUpgrade = (key: UpgradeKey) => {
    if (engineRef.current?.upgradeCarPart(hud.selectedCarId, key)) {
      syncStatsFromEngine();
    }
  };

  const handleClaimMission = (missionId: string) => {
    if (engineRef.current?.claimMission(missionId)) {
      syncStatsFromEngine();
    }
  };

  const handleClaimDaily = () => {
    if (engineRef.current?.claimDailyReward()) {
      syncStatsFromEngine();
    }
  };

  const handleSpinWheel = () => {
    if (isSpinning || !hud.spinAvailable) return;
    setIsSpinning(true);
    setSpinResult(null);
    setSpinDeg((prev) => prev + 1440 + Math.floor(Math.random() * 360));
    window.setTimeout(() => {
      const won = engineRef.current?.spinDailyWheel();
      setIsSpinning(false);
      if (won) {
        setSpinResult(won.label);
        syncStatsFromEngine();
      }
    }, 1800);
  };

  const handleUpdateGraphics = (next: GraphicsSettings) => {
    setGraphics(next);
    engineRef.current?.applyGraphicsSettings(next);
  };

  const formatDist = (m: number) => {
    if (m >= 1000) return `${(m / 1000).toFixed(2)} км`;
    return `${m} м`;
  };

  const activeCar = getCarSpec(hud.selectedCarId);
  const activeUpgrades = getCarUpgrades(stats, hud.selectedCarId);
  const displayStats = getUpgradedCarDisplayStats(activeCar, activeUpgrades);
  const totalUpLevel =
    activeUpgrades.engine + activeUpgrades.turbo + activeUpgrades.tires + activeUpgrades.brakes;
  const activeModeDef = GAME_MODES.find((m) => m.id === hud.gameMode) ?? GAME_MODES[0];

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#04060c] flex items-center justify-center">
      {/* Frame wrapper: edge-to-edge on mobile / default, optional 9:16 vertical APK preview on desktop */}
      <div
        className={`relative overflow-hidden bg-[#07090f] ${
          portraitPreview
            ? 'h-[100dvh] aspect-[9/16] max-w-full border-x border-white/15 shadow-2xl'
            : 'w-full h-full'
        }`}
      >
        {/* Dedicated WebGL canvas container */}
        <div
          ref={mountRef}
          className="absolute inset-0 w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            engineRef.current?.onCanvasPointerDown(e.clientX);
          }}
          onPointerMove={(e) => engineRef.current?.onCanvasPointerMove(e.clientX)}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            engineRef.current?.onCanvasPointerUp();
          }}
          onLostPointerCapture={() => engineRef.current?.onCanvasPointerUp()}
          onPointerCancel={() => engineRef.current?.onCanvasPointerUp()}
          onPointerLeave={() => engineRef.current?.onCanvasPointerUp()}
        />

        {/* Top Bar (safe-area aware, matches reference Tokyo midnight racing layout) */}
        <div
          className="pointer-events-none absolute top-0 inset-x-0 z-20 flex items-start justify-between px-3.5 sm:px-5"
          style={{ paddingTop: 'max(0.8rem, env(safe-area-inset-top))' }}
        >
          {hud.phase === 'playing' ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-start gap-2.5">
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  aria-label="Пауза"
                  className="pointer-events-auto flex items-center justify-center w-10 h-10 rounded-xl border border-white/25 text-white hover:bg-white/15 active:scale-95 transition-all cursor-pointer shrink-0"
                  style={{ backgroundColor: 'rgba(6, 10, 18, 0.60)' }}
                >
                  <Pause className="w-4.5 h-4.5 fill-white" />
                </button>
                <div className="flex flex-col leading-none">
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300/90">
                    Счёт
                  </span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span
                      className="font-display italic tabular-nums text-2xl sm:text-[28px] font-extrabold tracking-tight text-white"
                      style={{ textShadow: '0 2px 12px rgba(0,0,0,0.9)' }}
                    >
                      {hud.score.toLocaleString('ru-RU')}
                    </span>
                    {hud.combo > 1 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-display italic text-xs font-extrabold tabular-nums">
                        x{hud.combo}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-col leading-none pl-1">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300/85">
                  Дрифт
                </span>
                <span
                  className="font-display italic tabular-nums text-lg font-bold text-white mt-0.5"
                  style={{ textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}
                >
                  {hud.driftPoints > 0 ? `+${hud.driftPoints}` : `${hud.distanceM} м`}
                </span>
                {hud.combo > 1 && (
                  <div className="w-24 h-1 rounded-full bg-white/18 overflow-hidden mt-1.5">
                    <div
                      className="h-full bg-amber-400 transition-all duration-75"
                      style={{ width: `${Math.round(hud.comboTimer * 100)}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Top-Left Player Badge (exact reference match!) */
            <div className="pointer-events-auto flex items-center gap-2.5">
              <div
                className="relative flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-lg border-2 border-amber-400/80 shrink-0 shadow-[0_0_16px_rgba(251,191,36,0.28)]"
                style={{ background: 'linear-gradient(145deg, #181e2c 0%, #090d16 100%)' }}
              >
                <Crown className="w-5 h-5 sm:w-6 sm:h-6 text-slate-100 drop-shadow-[0_1px_6px_rgba(255,255,255,0.45)]" />
              </div>
              <div className="flex flex-col leading-tight min-w-0">
                <span
                  className="font-display italic font-extrabold text-sm sm:text-base tracking-wide text-white whitespace-nowrap"
                  style={{ textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}
                >
                  Player_123
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <span
                    className="text-[11px] font-bold text-slate-200 tabular-nums whitespace-nowrap"
                    style={{ textShadow: '0 1px 6px rgba(0,0,0,0.9)' }}
                  >
                    Lv. {hud.playerLevel}
                  </span>
                  <div className="w-16 sm:w-24 h-1.5 rounded-sm bg-black/65 border border-white/15 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-300"
                      style={{ width: `${Math.max(12, hud.playerXpPct)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Top-right: Position/Lap/Stopwatch during race, Currencies & Icons in lobby */}
          {hud.phase === 'playing' ? (
            <div className="flex flex-col items-end text-right leading-none gap-1">
              {hud.gameMode === 'nature' ? (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-200/90">
                    Открытый мир
                  </span>
                  <span
                    className="font-display italic tabular-nums text-xl sm:text-2xl font-extrabold text-white leading-none"
                    style={{ textShadow: '0 2px 14px rgba(0,0,0,0.9)' }}
                  >
                    Япония
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300/90">
                    Позиция
                  </span>
                  <span
                    className="font-display italic tabular-nums text-3xl sm:text-[34px] font-extrabold text-white leading-none"
                    style={{ textShadow: '0 2px 14px rgba(0,0,0,0.9)' }}
                  >
                    {hud.position}
                    <span className="text-lg text-slate-300/80 font-bold">/{hud.totalRacers}</span>
                  </span>
                </>
              )}
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200/90 mt-1 tabular-nums">
                <span className="uppercase tracking-wider text-slate-400 text-[10px]">
                  {hud.gameMode === 'duel' ? 'Этап' : hud.gameMode === 'nature' ? 'Зона' : 'Район'}
                </span>
                <span className="font-display italic font-bold text-white">
                  {hud.gameMode === 'duel' && hud.duelTargetM > 0
                    ? `${Math.min(hud.distanceM, hud.duelTargetM)}/${hud.duelTargetM}м`
                    : hud.districtName}
                </span>
              </div>
              <div
                className={`flex items-center gap-1 font-mono tabular-nums text-xs sm:text-sm font-bold mt-0.5 ${
                  hud.gameMode === 'time' && hud.timeLeftSec <= 12 ? 'text-rose-400' : 'text-white'
                }`}
                style={{ textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}
              >
                <Timer className="w-3.5 h-3.5 text-sky-300" />
                <span>
                  {hud.gameMode === 'time'
                    ? formatTimer(hud.timeLeftSec)
                    : formatStopwatch(hud.raceTimeSec)}
                </span>
              </div>
              {hud.gameMode === 'nature' && (
                <div className="mt-1.5 flex flex-col items-end">
                  <ValleyDialsPanel
                    open={valleyDialsOpen}
                    onToggle={() => setValleyDialsOpen((prev) => !prev)}
                    dials={valleyDials}
                    onChange={handleValleyDialsChange}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {/* Gold Coins Pill */}
              <div
                className="flex items-center h-8 sm:h-9 rounded-md border border-white/15 overflow-hidden shadow-lg"
                style={{ backgroundColor: 'rgba(8, 12, 22, 0.78)' }}
              >
                <span className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 ml-0.5">
                  <span className="flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-b from-yellow-300 to-amber-500 text-amber-950 font-black text-[10px] shadow-[0_0_8px_rgba(251,191,36,0.55)]">
                    ★
                  </span>
                </span>
                <span className="px-1.5 sm:px-2.5 font-display font-extrabold tabular-nums text-xs sm:text-sm text-white">
                  {hud.credits.toLocaleString('ru-RU')}
                </span>
                <button
                  type="button"
                  onClick={() => setLobbyModal('shop')}
                  aria-label="Открыть магазин"
                  className="flex items-center justify-center w-7 h-8 sm:w-8 sm:h-9 bg-gradient-to-b from-yellow-300 to-amber-400 hover:from-yellow-200 hover:to-amber-300 text-slate-950 cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                </button>
              </div>

              {/* Blue Diamonds Pill */}
              <div
                className="hidden sm:flex items-center h-9 rounded-md border border-white/15 overflow-hidden shadow-lg"
                style={{ backgroundColor: 'rgba(8, 12, 22, 0.78)' }}
              >
                <span className="flex items-center justify-center w-8 h-8 ml-0.5">
                  <svg viewBox="0 0 24 24" className="w-5 h-5 drop-shadow-[0_0_8px_rgba(56,189,248,0.6)]">
                    <polygon points="12,2 21,9 12,22 3,9" fill="#38bdf8" />
                    <polygon points="12,2 17,9 12,22 7,9" fill="#7dd3fc" opacity="0.65" />
                    <polygon points="3,9 12,9 12,2" fill="#e0f2fe" opacity="0.7" />
                  </svg>
                </span>
                <span className="px-2.5 font-display font-extrabold tabular-nums text-sm text-white">
                  {hud.gems.toLocaleString('ru-RU')}
                </span>
                <button
                  type="button"
                  onClick={() => setLobbyModal('daily')}
                  aria-label="Получить кристаллы"
                  className="flex items-center justify-center w-8 h-9 bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                </button>
              </div>

              {hud.phase === 'lobby' && !isInstalled && (isInstallable || isIOS) && (
                <button
                  type="button"
                  onClick={() => (isInstallable ? void install() : setShowIOSGuide(true))}
                  title="Установить приложение"
                  aria-label="Установить приложение"
                  className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-md border border-amber-400/50 text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
                  style={{ backgroundColor: 'rgba(8, 12, 22, 0.72)' }}
                >
                  <Download className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label={hud.muted ? 'Включить звук' : 'Выключить звук'}
                className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-md text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                {hud.muted ? <VolumeX className="w-4.5 h-4.5 text-slate-400" /> : <Volume2 className="w-4.5 h-4.5" />}
              </button>

              <button
                type="button"
                onClick={() => setDockOpen((prev) => !prev)}
                title="Настройки графики"
                aria-label="Настройки графики"
                className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-md text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Settings className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setLobbyModal('missions')}
                aria-label="Миссии и почта"
                className="relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-md text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Mail className="w-5 h-5" />
                {(hud.claimableMissions > 0 || hud.dailyClaimAvailable) && (
                  <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-red-600 text-[8px] font-black text-white flex items-center justify-center shadow">
                    !
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setLobbyModal('rankings')}
                aria-label="Рейтинг"
                className="hidden sm:flex items-center justify-center w-9 h-9 rounded-md text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Users className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>

        {/* Floating Near-Miss / Callouts */}
        {hud.phase === 'playing' && hud.callouts.length > 0 && (
          <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5">
            {hud.callouts.map((c) => (
              <div
                key={c.id}
                className="animate-callout whitespace-nowrap flex items-baseline gap-2"
                style={{ textShadow: '0 2px 14px rgba(0,0,0,0.9)' }}
              >
                <span
                  className={`font-display text-lg font-bold tracking-wide ${
                    c.tone === 'cyan' ? 'text-sky-300' : c.tone === 'red' ? 'text-rose-400' : 'text-amber-300'
                  }`}
                >
                  {c.text}
                </span>
                <span className="font-mono tabular-nums text-sm font-semibold text-white">{c.bonus}</span>
              </div>
            ))}
          </div>
        )}

        {/* EXACT REFERENCE-MATCHED FLAGSHIP GARAGE LOBBY */}
        {hud.phase === 'lobby' && !dockOpen && (
          <>
            {/* Left Vertical Slanted Navigation Stack */}
            <nav
              className="pointer-events-auto absolute left-2 sm:left-3 top-[14%] sm:top-[17%] z-20 flex flex-col gap-1.5 sm:gap-2"
              aria-label="Меню гаража"
            >
              {[
                { id: 'none' as LobbyModal, label: 'Гараж', icon: Home, active: lobbyModal === 'none' },
                { id: 'shop' as LobbyModal, label: 'Магазин', icon: ShoppingCart, active: lobbyModal === 'shop' },
                {
                  id: 'missions' as LobbyModal,
                  label: 'Миссии',
                  icon: ClipboardCheck,
                  active: lobbyModal === 'missions',
                  badge: hud.claimableMissions > 0,
                },
                { id: 'rankings' as LobbyModal, label: 'Рейтинг', icon: Trophy, active: lobbyModal === 'rankings' },
                { id: 'events' as LobbyModal, label: 'События', icon: Calendar, active: lobbyModal === 'events' },
                { id: 'settings' as const, label: 'Настройки', icon: Settings, active: false },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      if (item.id === 'settings') setDockOpen(true);
                      else setLobbyModal(item.id === lobbyModal && item.id !== 'none' ? 'none' : item.id);
                    }}
                    className={`relative flex items-center gap-2 sm:gap-2.5 h-9 sm:h-11 w-[112px] sm:w-[138px] px-2.5 sm:px-3.5 rounded-r-md rounded-l-sm border transition-all cursor-pointer active:scale-95 ${
                      item.active
                        ? 'border-yellow-200/80 text-slate-950 font-extrabold shadow-[0_6px_22px_rgba(250,204,21,0.42)]'
                        : 'border-white/10 text-white hover:border-white/25 hover:bg-slate-800/75 font-semibold'
                    }`}
                    style={
                      item.active
                        ? { background: 'linear-gradient(135deg, #facc15 0%, #eab308 100%)' }
                        : { backgroundColor: 'rgba(12, 16, 26, 0.72)', backdropFilter: 'blur(8px)' }
                    }
                  >
                    <Icon className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 ${item.active ? 'text-slate-950' : 'text-white'}`} />
                    <span className="text-[11px] sm:text-[13px] tracking-wide truncate">{item.label}</span>
                    {item.badge && (
                      <span className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 rounded-full bg-red-600 text-[10px] font-black text-white flex items-center justify-center shadow-[0_2px_8px_rgba(220,38,38,0.8)]">
                        !
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Top-Right Floating Blue Update Banner (matches reference WINTER UPDATE card!) */}
            <button
              type="button"
              onClick={() => {
                handleSelectMode('storm');
                setLobbyModal('events');
              }}
              className="pointer-events-auto hidden sm:flex absolute right-3 sm:right-5 top-[13%] z-20 w-[212px] h-[84px] rounded-md overflow-hidden border-2 border-sky-300/70 shadow-[0_8px_28px_rgba(14,165,233,0.42)] hover:scale-[1.03] active:scale-[0.98] transition-transform cursor-pointer text-left"
              style={{
                background: 'linear-gradient(125deg, #0c4a6e 0%, #0284c7 48%, #1d4ed8 100%)',
              }}
            >
              {/* Ice / neon diagonal sheen */}
              <div
                className="absolute inset-0 opacity-35"
                style={{
                  background:
                    'repeating-linear-gradient(-30deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 2px, transparent 2px, transparent 18px)',
                }}
              />
              <div className="relative z-10 flex flex-col justify-between h-full p-2.5">
                <div className="leading-[0.95]">
                  <div className="font-display italic font-black text-base tracking-tight text-white drop-shadow">
                    НОЧНОЙ
                  </div>
                  <div className="font-display italic font-black text-base tracking-tight text-sky-100 drop-shadow">
                    ТОКИО
                  </div>
                </div>
                <span className="text-[9px] font-extrabold uppercase tracking-wider text-sky-100 drop-shadow">
                  НОВЫЕ ТАЧКИ И ДОЖДЬ
                </span>
              </div>
              {/* Stylized Electric Blue Coupe Graphic */}
              <svg viewBox="0 0 120 70" className="absolute -right-2 bottom-1 w-28 h-16 drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]">
                <path
                  d="M12,48 L22,30 L48,20 L84,22 L106,36 L112,46 L110,54 L14,54 Z"
                  fill="#1d4ed8"
                  stroke="#93c5fd"
                  strokeWidth="1.5"
                />
                <path d="M36,30 L52,23 L80,25 L90,34 L34,34 Z" fill="#0f172a" opacity="0.88" />
                <polygon points="10,43 22,40 22,46 10,47" fill="#bae6fd" />
                <circle cx="32" cy="52" r="9.5" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
                <circle cx="32" cy="52" r="4" fill="#38bdf8" />
                <circle cx="88" cy="52" r="9.5" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
                <circle cx="88" cy="52" r="4" fill="#38bdf8" />
              </svg>
            </button>

            {/* Bottom-Right Slanted Race Mode Selector + HUGE Golden PLAY » Button */}
            <div className="pointer-events-auto absolute right-3 sm:right-5 bottom-[82px] sm:bottom-[92px] z-20 flex flex-col items-end gap-2">
              <button
                type="button"
                onClick={() => setLobbyModal('events')}
                className="flex items-center justify-between gap-3 w-[178px] sm:w-[218px] h-11 sm:h-12 px-3.5 rounded-md border border-white/15 hover:border-amber-400/60 transition-colors cursor-pointer shadow-xl"
                style={{
                  backgroundColor: 'rgba(10, 14, 22, 0.84)',
                  transform: 'skewX(-10deg)',
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0" style={{ transform: 'skewX(10deg)' }}>
                  <Flag className="w-5 h-5 text-white shrink-0" />
                  <div className="flex flex-col text-left leading-tight min-w-0">
                    <span className="font-display italic font-extrabold text-[11px] sm:text-xs uppercase tracking-wider text-white">
                      Режим гонки
                    </span>
                    <span className="text-[10px] font-semibold text-slate-300 truncate">
                      {activeModeDef.label}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-yellow-400 shrink-0" style={{ transform: 'skewX(10deg)' }} />
              </button>

              <button
                type="button"
                onClick={handleStart}
                className="group relative flex items-center justify-center gap-2 w-[196px] sm:w-[244px] h-[54px] sm:h-[64px] rounded-md active:scale-[0.97] transition-transform cursor-pointer border-2 border-yellow-200/75 overflow-hidden"
                style={{
                  background: 'linear-gradient(180deg, #fde047 0%, #facc15 55%, #f59e0b 100%)',
                  boxShadow: '0 10px 34px rgba(250, 204, 21, 0.48), inset 0 2px 0 rgba(255,255,255,0.55)',
                  transform: 'skewX(-10deg)',
                }}
              >
                <div
                  className="flex items-center justify-center gap-1.5"
                  style={{ transform: 'skewX(10deg)' }}
                >
                  <span className="font-display italic font-black text-2xl sm:text-[32px] tracking-[0.06em] text-slate-950 uppercase leading-none">
                    ИГРАТЬ
                  </span>
                  <ChevronsRight className="w-7 h-7 sm:w-8 sm:h-8 text-slate-950 stroke-[3] group-hover:translate-x-1 transition-transform" />
                </div>
              </button>
            </div>

            {/* Bottom Bar: Car Thumbnail Strip (left) + Daily / Spin / Pass Trio (right) */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-2 px-2.5 sm:px-4 pb-2.5 sm:pb-3.5"
              style={{
                paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom))',
                background: 'linear-gradient(to top, rgba(3, 6, 12, 0.86) 0%, rgba(3, 6, 12, 0.35) 68%, transparent 100%)',
              }}
            >
              {/* Bottom-Left Horizontal Car Card Strip with Gold Selected Border */}
              <div className="pointer-events-auto flex items-stretch gap-1.5 sm:gap-2 max-w-[66%] sm:max-w-[62%] overflow-x-auto no-scrollbar py-1 pr-1">
                {CAR_CATALOG.map((car) => {
                  const selected = car.id === hud.selectedCarId;
                  const fin = getFinishById(selected ? finishId : car.defaultFinishId);
                  const shortLabel = car.name
                    .replace('Skyline ', '')
                    .replace('Lancer ', '')
                    .replace('Mercedes-', '');
                  return (
                    <button
                      key={car.id}
                      type="button"
                      onClick={() => handleSelectCar(car.id)}
                      className={`relative shrink-0 w-[86px] sm:w-[118px] h-[54px] sm:h-[68px] rounded-md overflow-hidden transition-all cursor-pointer ${
                        selected
                          ? 'border-2 border-yellow-400 shadow-[0_0_16px_rgba(250,204,21,0.52)] scale-[1.03]'
                          : 'border border-white/15 opacity-82 hover:opacity-100 hover:border-white/35'
                      }`}
                      style={{
                        background: selected
                          ? 'linear-gradient(180deg, #1f293b 0%, #090d16 100%)'
                          : 'linear-gradient(180deg, #141a26 0%, #070a12 100%)',
                      }}
                    >
                      {/* Stylized Showroom Car Thumbnail matching real finish color */}
                      <svg viewBox="0 0 120 68" className="absolute inset-0 w-full h-full">
                        <ellipse cx="60" cy="52" rx="46" ry="7" fill="#000000" opacity="0.6" />
                        <path
                          d="M14,45 L24,29 L46,20 L84,21 L104,35 L108,45 L104,50 L16,50 Z"
                          fill={fin.swatch}
                          stroke="rgba(255,255,255,0.45)"
                          strokeWidth="1.2"
                        />
                        <path d="M35,30 L50,23 L78,24 L90,33 L32,33 Z" fill="#0a101d" opacity="0.88" />
                        <polygon points="16,40 28,38 26,43 15,44" fill="#bae6fd" opacity="0.95" />
                        <polygon points="102,38 106,40 105,43 100,42" fill="#ef4444" opacity="0.9" />
                        <circle cx="33" cy="48" r="8.5" fill="#0b101b" stroke="#cbd5e1" strokeWidth="1.8" />
                        <circle cx="33" cy="48" r="3.4" fill="#64748b" />
                        <circle cx="88" cy="48" r="8.5" fill="#0b101b" stroke="#cbd5e1" strokeWidth="1.8" />
                        <circle cx="88" cy="48" r="3.4" fill="#64748b" />
                      </svg>
                      <span
                        className={`relative z-10 block text-left px-1.5 pt-1 text-[8px] sm:text-[9px] font-display font-bold tracking-wide truncate ${
                          selected ? 'text-yellow-300' : 'text-slate-200/85'
                        }`}
                        style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
                      >
                        {shortLabel}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => handleStepCar(1)}
                  aria-label="Следующая машина"
                  className="shrink-0 flex items-center justify-center w-8 sm:w-9 h-[54px] sm:h-[68px] rounded-md border border-white/15 bg-black/75 text-white hover:border-yellow-400/60 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              {/* Bottom-Right Reward Trio (Daily Rewards / Spin / Pass) */}
              <div className="pointer-events-auto flex items-stretch gap-1.5 sm:gap-2 shrink-0">
                {[
                  {
                    id: 'daily' as LobbyModal,
                    label: 'Награды',
                    icon: Gift,
                    gold: false,
                    badge: hud.dailyClaimAvailable,
                  },
                  {
                    id: 'spin' as LobbyModal,
                    label: 'Рулетка',
                    icon: RotateCcw,
                    gold: false,
                    badge: hud.spinAvailable,
                  },
                  {
                    id: 'missions' as LobbyModal,
                    label: 'Пасс',
                    icon: Crown,
                    gold: true,
                    badge: hud.claimableMissions > 0,
                  },
                ].map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <button
                      key={tile.label}
                      type="button"
                      onClick={() => setLobbyModal(tile.id)}
                      className="relative flex flex-col items-center justify-center w-[56px] sm:w-[76px] h-[54px] sm:h-[66px] rounded-md border border-white/12 hover:border-yellow-400/50 transition-colors cursor-pointer"
                      style={{
                        backgroundColor: 'rgba(10, 14, 24, 0.84)',
                        transform: 'skewX(-10deg)',
                      }}
                    >
                      <div className="flex flex-col items-center gap-1" style={{ transform: 'skewX(10deg)' }}>
                        <Icon className={`w-4.5 h-4.5 sm:w-5.5 sm:h-5.5 ${tile.gold ? 'text-yellow-400' : 'text-white'}`} />
                        <span className="text-[8.5px] sm:text-[10px] font-bold text-slate-100 leading-none whitespace-nowrap">
                          {tile.label}
                        </span>
                      </div>
                      {tile.badge && (
                        <span
                          className="absolute -top-1.5 -right-1 w-4 h-4 rounded-full bg-red-600 text-[9px] font-black text-white flex items-center justify-center shadow"
                          style={{ transform: 'skewX(10deg)' }}
                        >
                          !
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clean Centered Interactive Modal Drawers (opened from Left Nav / Mode / Rewards) */}
            {lobbyModal !== 'none' && (
              <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
                <div className="w-full max-w-md rounded-2xl border border-white/18 bg-[#0b101d]/96 shadow-2xl overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                    <h2 className="font-display italic font-extrabold text-base uppercase tracking-wider text-yellow-400">
                      {lobbyModal === 'shop' && `Магазин и тюнинг · ${activeCar.name}`}
                      {lobbyModal === 'missions' && 'Миссии и Пасс'}
                      {lobbyModal === 'rankings' && 'Рейтинг Токио'}
                      {lobbyModal === 'events' && 'Режим гонки и события'}
                      {lobbyModal === 'daily' && 'Ежедневная награда'}
                      {lobbyModal === 'spin' && 'Колесо фортуны'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setLobbyModal('none')}
                      className="flex items-center justify-center w-8 h-8 rounded-lg bg-white/8 hover:bg-white/18 text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 max-h-[65dvh] overflow-y-auto flex flex-col gap-3">
                    {lobbyModal === 'shop' && (
                      <>
                        {/* Paint Swatches */}
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                          <span className="text-xs font-bold text-slate-300">Цвет кузова</span>
                          <div className="flex items-center gap-2">
                            {CAR_FINISHES.map((finish) => {
                              const active = finishId === finish.id;
                              return (
                                <button
                                  key={finish.id}
                                  type="button"
                                  onClick={() => handleSelectFinish(finish)}
                                  title={finish.label}
                                  className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                                    active
                                      ? 'ring-2 ring-yellow-400 ring-offset-2 ring-offset-[#0b101d] scale-110'
                                      : 'border border-white/30 opacity-85 hover:opacity-100'
                                  }`}
                                  style={{ backgroundColor: finish.swatch }}
                                />
                              );
                            })}
                          </div>
                        </div>

                        {/* Upgraded Display Stats */}
                        <div className="grid grid-cols-4 gap-2 text-[10px]">
                          {[
                            { label: 'Скор.', val: displayStats.speed, base: activeCar.stats.speed },
                            { label: 'Разг.', val: displayStats.accel, base: activeCar.stats.accel },
                            { label: 'Упр.', val: displayStats.handling, base: activeCar.stats.handling },
                            { label: 'Нитро', val: displayStats.nitro, base: activeCar.stats.nitro },
                          ].map((s) => (
                            <div key={s.label} className="rounded-lg bg-white/[0.04] p-2 text-center">
                              <div className="text-slate-400">{s.label}</div>
                              <div className={`font-mono font-bold text-xs ${s.val > s.base ? 'text-emerald-300' : 'text-white'}`}>
                                {s.val}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Tuning Upgrade Cards */}
                        <div className="grid grid-cols-2 gap-2">
                          {UPGRADE_DEFS.map((def) => {
                            const lvl = activeUpgrades[def.key];
                            const cost = getUpgradeCost(def.key, lvl);
                            const maxed = cost === null;
                            const canAfford = cost !== null && hud.credits >= cost;
                            return (
                              <button
                                key={def.key}
                                type="button"
                                onClick={() => handleUpgrade(def.key)}
                                disabled={maxed || !canAfford}
                                className={`flex flex-col gap-1.5 p-2.5 rounded-xl border text-left transition-colors ${
                                  maxed
                                    ? 'border-emerald-400/35 bg-emerald-500/10 cursor-default'
                                    : canAfford
                                      ? 'border-white/15 bg-white/[0.05] hover:border-yellow-400/70 cursor-pointer'
                                      : 'border-white/8 bg-white/[0.02] opacity-55 cursor-not-allowed'
                                }`}
                              >
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="font-display text-xs font-bold text-white">{def.label}</span>
                                  <span className={`font-mono text-[10px] font-bold ${maxed ? 'text-emerald-300' : canAfford ? 'text-yellow-300' : 'text-slate-400'}`}>
                                    {maxed ? 'MAX' : `${cost} ★`}
                                  </span>
                                </div>
                                <span className="text-[10px] text-slate-400">{def.desc}</span>
                                <div className="flex items-center gap-1 pt-0.5">
                                  {Array.from({ length: def.maxLevel }).map((_, i) => (
                                    <span key={i} className={`h-1.5 flex-1 rounded-full ${i < lvl ? 'bg-yellow-400' : 'bg-white/12'}`} />
                                  ))}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-[10px] text-center text-slate-400">
                          Мощность: <strong className="text-white">{displayStats.powerHp} л.с.</strong> · Тюнинг {totalUpLevel}/20
                        </p>
                      </>
                    )}

                    {lobbyModal === 'events' && (
                      <div className="grid grid-cols-2 gap-2.5">
                        {GAME_MODES.map((m) => {
                          const active = hud.gameMode === m.id;
                          const Icon = MODE_ICONS[m.id];
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                handleSelectMode(m.id);
                                setLobbyModal('none');
                              }}
                              className={`flex flex-col gap-2 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                active
                                  ? 'border-yellow-400 bg-yellow-400/15 text-white'
                                  : 'border-white/12 bg-white/[0.04] text-slate-200 hover:border-white/30'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${active ? 'bg-yellow-400 text-slate-950' : 'bg-white/10 text-white'}`}>
                                  <Icon className="w-4 h-4" />
                                </div>
                                <span className="font-mono text-[10px] font-bold text-amber-300">x{m.rewardMult.toFixed(2)}</span>
                              </div>
                              <div>
                                <div className="font-display font-bold text-sm">{m.label}</div>
                                <div className="text-[10px] text-slate-400 mt-0.5">{m.desc}</div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {lobbyModal === 'missions' && (
                      <div className="flex flex-col gap-2">
                        {MISSION_DEFS.map((m) => {
                          const st = stats.missions[m.id] ?? { progress: 0, claimed: false };
                          const pct = Math.min(100, Math.round((st.progress / m.target) * 100));
                          const done = st.progress >= m.target;
                          return (
                            <div
                              key={m.id}
                              className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-white/10 bg-white/[0.04]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="font-display text-xs font-bold text-white truncate">{m.title}</span>
                                  <span className="font-mono text-[10px] text-yellow-300 shrink-0">+{m.reward} ★ · +25 💎</span>
                                </div>
                                <p className="text-[10px] text-slate-400 truncate">{m.desc}</p>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                                    <div className={`h-full rounded-full ${done ? 'bg-emerald-400' : 'bg-yellow-400'}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <span className="font-mono text-[9px] text-slate-300 shrink-0">
                                    {Math.min(st.progress, m.target)}/{m.target}{m.unit}
                                  </span>
                                </div>
                              </div>
                              {st.claimed ? (
                                <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-emerald-500/20 text-emerald-300 shrink-0">
                                  <Check className="w-4 h-4" />
                                </span>
                              ) : done ? (
                                <button
                                  type="button"
                                  onClick={() => handleClaimMission(m.id)}
                                  className="h-8 px-2.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-[10px] font-black uppercase cursor-pointer"
                                >
                                  Забрать
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {lobbyModal === 'rankings' && (
                      <div className="flex flex-col gap-2">
                        {[
                          { rank: 1, name: 'Kuro_R34', score: Math.max(24500, hud.bestScore + 6200), you: false },
                          { rank: 2, name: 'Midnight_FD', score: Math.max(18200, hud.bestScore + 2100), you: false },
                          { rank: 3, name: 'Player_123 (Вы)', score: hud.bestScore, you: true },
                          { rank: 4, name: 'Shibuya_Drift', score: Math.max(4200, Math.round(hud.bestScore * 0.65)), you: false },
                        ]
                          .sort((a, b) => b.score - a.score)
                          .map((r, i) => (
                            <div
                              key={r.name}
                              className={`flex items-center justify-between px-3 py-2.5 rounded-xl border ${
                                r.you ? 'border-yellow-400/70 bg-yellow-400/12' : 'border-white/10 bg-white/[0.03]'
                              }`}
                            >
                              <div className="flex items-center gap-3">
                                <span className={`font-display italic font-black text-base w-6 ${i === 0 ? 'text-yellow-400' : 'text-slate-300'}`}>
                                  #{i + 1}
                                </span>
                                <span className={`text-xs font-bold ${r.you ? 'text-yellow-200' : 'text-white'}`}>{r.name}</span>
                              </div>
                              <span className="font-mono font-bold text-xs text-slate-200 tabular-nums">
                                {r.score.toLocaleString('ru-RU')}
                              </span>
                            </div>
                          ))}
                      </div>
                    )}

                    {lobbyModal === 'daily' && (
                      <div className="flex flex-col items-center gap-4 py-2 text-center">
                        <div className="w-16 h-16 rounded-2xl bg-yellow-400/15 border border-yellow-400/50 flex items-center justify-center">
                          <Gift className="w-8 h-8 text-yellow-400" />
                        </div>
                        <div>
                          <div className="font-display font-black text-xl text-white">+1 500 ★ и +75 💎</div>
                          <p className="text-xs text-slate-400 mt-1">
                            {hud.dailyClaimAvailable ? 'Ваш ежедневный бонус готов!' : 'Вы уже забрали бонус сегодня. Возвращайтесь завтра!'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleClaimDaily}
                          disabled={!hud.dailyClaimAvailable}
                          className={`w-full h-11 rounded-xl font-display font-black uppercase tracking-wider text-sm transition-all ${
                            hud.dailyClaimAvailable
                              ? 'bg-yellow-400 hover:bg-yellow-300 text-slate-950 cursor-pointer'
                              : 'bg-white/10 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          {hud.dailyClaimAvailable ? 'Забрать награду' : 'Получено сегодня'}
                        </button>
                      </div>
                    )}

                    {lobbyModal === 'spin' && (
                      <div className="flex flex-col items-center gap-4 py-2 text-center">
                        <div className="relative w-36 h-36">
                          <div
                            className="w-full h-full rounded-full border-4 border-yellow-400 shadow-[0_0_24px_rgba(250,204,21,0.35)] transition-transform duration-[1800ms] ease-out"
                            style={{
                              transform: `rotate(${spinDeg}deg)`,
                              background:
                                'conic-gradient(#f59e0b 0deg 60deg, #0284c7 60deg 120deg, #7c3aed 120deg 180deg, #059669 180deg 240deg, #dc2626 240deg 300deg, #d97706 300deg 360deg)',
                            }}
                          />
                          <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[8px] border-r-[8px] border-t-[14px] border-l-transparent border-r-transparent border-t-white drop-shadow" />
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span className="w-8 h-8 rounded-full bg-slate-950 border-2 border-yellow-400" />
                          </div>
                        </div>
                        {spinResult && (
                          <div className="font-display font-black text-lg text-yellow-300">Выигрыш: {spinResult}!</div>
                        )}
                        <button
                          type="button"
                          onClick={handleSpinWheel}
                          disabled={isSpinning || !hud.spinAvailable}
                          className={`w-full h-11 rounded-xl font-display font-black uppercase tracking-wider text-sm transition-all ${
                            !isSpinning && hud.spinAvailable
                              ? 'bg-yellow-400 hover:bg-yellow-300 text-slate-950 cursor-pointer'
                              : 'bg-white/10 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          {isSpinning ? 'Крутится...' : hud.spinAvailable ? 'Крутить бесплатно' : 'Использовано сегодня'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Active Gameplay Reference-Matched Controls, Mini-Map, Nitro Ring & Arc Speedometer */}
        {hud.phase === 'playing' && !dockOpen && !hud.isPaused && (
          <>
            {/* Mid-Left Flagship Circular GPS Radar Mini-Map (Tokyo Expressway / 360° Open-World Valley) */}
            {(() => {
              const isOW = Boolean(hud.openWorld);
              const districts = [
                { color: '#38bdf8', glow: 'rgba(56,189,248,0.45)', block: 'rgba(56,189,248,0.14)' },
                { color: '#e879f9', glow: 'rgba(232,121,249,0.45)', block: 'rgba(232,121,249,0.14)' },
                { color: '#2dd4bf', glow: 'rgba(45,212,191,0.45)', block: 'rgba(45,212,191,0.14)' },
                { color: '#fbbf24', glow: 'rgba(251,191,36,0.45)', block: 'rgba(251,191,36,0.14)' },
              ];
              const natureZones = [
                { color: '#f9a8d4', glow: 'rgba(249,168,212,0.42)', block: 'rgba(249,168,212,0.16)' },
                { color: '#4ade80', glow: 'rgba(74,222,128,0.42)', block: 'rgba(74,222,128,0.16)' },
                { color: '#2dd4bf', glow: 'rgba(45,212,191,0.42)', block: 'rgba(45,212,191,0.16)' },
                { color: '#f87171', glow: 'rgba(248,113,113,0.42)', block: 'rgba(248,113,113,0.16)' },
                { color: '#fb923c', glow: 'rgba(251,146,60,0.42)', block: 'rgba(251,146,60,0.16)' },
              ];
              const d = isOW
                ? natureZones[hud.districtIndex % natureZones.length]
                : districts[hud.districtIndex % districts.length];
              const activeColor = hud.isNitroActive ? '#38bdf8' : d.color;
              const progress = Math.max(0.02, Math.min(1, hud.districtProgress));
              const remainingM = Math.max(0, Math.round((1 - progress) * 280));

              const cx = 54;
              const cy = 54;
              const mapR = 45;
              const ringR = 49.5;
              const roadHalfW = 16.5;
              const playerY = 74;
              const playerX = cx + Math.max(-1, Math.min(1, hud.playerXNorm)) * (roadHalfW - 3.6);
              const playerTilt = Math.max(-1, Math.min(1, hud.playerXNorm)) * 10;

              const scrollFast = (hud.distanceM * 2.2) % 24;
              const scrollDash = (hud.distanceM * 2.4) % 14;
              const gridStep = 24;
              const gridRows = [-1, 0, 1, 2, 3, 4, 5];

              // Open-world exact winding road loop coordinates mapped to radar radius
              const owScale = 39 / 304;
              const owLoopPath = isOW
                ? Array.from({ length: 49 }, (_, i) => {
                    const theta = (i / 48) * Math.PI * 2;
                    const wobble = Math.sin(theta * 3) * 14 + Math.cos(theta * 2) * 10;
                    const r = Math.hypot(Math.cos(theta) * 136, Math.sin(theta) * 112) + wobble;
                    const px = (cx + Math.cos(theta) * r * owScale).toFixed(1);
                    const py = (cy + Math.sin(theta) * r * owScale).toFixed(1);
                    return `${i === 0 ? 'M' : 'L'}${px},${py}`;
                  }).join(' ') + ' Z'
                : '';

              // Static city block pattern scrolling downward with distance
              const leftBlocks = [
                { x: 10, w: 12, h: 15, lit: true },
                { x: 24, w: 9, h: 12, lit: false },
                { x: 8, w: 15, h: 13, lit: false },
                { x: 25, w: 8, h: 16, lit: true },
              ];
              const rightBlocks = [
                { x: 74, w: 10, h: 14, lit: true },
                { x: 86, w: 13, h: 13, lit: false },
                { x: 73, w: 12, h: 16, lit: false },
                { x: 87, w: 11, h: 12, lit: true },
              ];

              const ringCircumference = 2 * Math.PI * ringR;
              const ringDashOffset = ringCircumference * (1 - progress);

              const owPx = hud.openWorld ? cx + hud.openWorld.xNorm * 39 : cx;
              const owPy = hud.openWorld ? cy + hud.openWorld.zNorm * 39 : cy;
              const owDeg = hud.openWorld ? (-hud.openWorld.headingRad * 180) / Math.PI : 0;

              return (
                <div className="pointer-events-none absolute left-3 sm:left-5 top-[42%] -translate-y-1/2 z-20 flex flex-col items-center gap-1.5 select-none">
                  <div
                    className="relative w-[100px] h-[100px] sm:w-[110px] sm:h-[110px] rounded-full transition-shadow duration-300"
                    style={{
                      background: 'radial-gradient(circle at 50% 24%, rgba(255, 255, 255, 0.08) 0%, rgba(10, 18, 34, 0.16) 72%, rgba(4, 8, 18, 0.24) 100%)',
                      boxShadow: hud.isNitroActive
                        ? '0 0 18px rgba(56,189,248,0.42), inset 0 1px 0 rgba(255,255,255,0.22)'
                        : `0 0 12px ${d.glow}, inset 0 1px 0 rgba(255,255,255,0.16)`,
                    }}
                  >
                    <svg viewBox="0 0 108 108" className="w-full h-full overflow-visible">
                      <defs>
                        <clipPath id="shutoRadarClip">
                          <circle cx={cx} cy={cy} r={mapR} />
                        </clipPath>
                        <linearGradient id="shutoHeadlightCone" x1="0" y1="1" x2="0" y2="0">
                          <stop offset="0%" stopColor={activeColor} stopOpacity="0.48" />
                          <stop offset="100%" stopColor={activeColor} stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="shutoNitroTail" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.95" />
                          <stop offset="100%" stopColor="#818cf8" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="shutoGlassGloss" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="rgba(255,255,255,0.18)" />
                          <stop offset="45%" stopColor="rgba(255,255,255,0.03)" />
                          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
                        </linearGradient>
                        <filter id="shutoRailGlow" x="-40%" y="-10%" width="180%" height="120%">
                          <feGaussianBlur stdDeviation="1.4" result="blur" />
                          <feMerge>
                            <feMergeNode in="blur" />
                            <feMergeNode in="SourceGraphic" />
                          </feMerge>
                        </filter>
                      </defs>

                      {/* Clipped Map World (Transparent Glass Style!) */}
                      <g clipPath="url(#shutoRadarClip)">
                        {/* Ultra-light tinted base so the road/nature shows cleanly right through */}
                        <rect x={0} y={0} width={108} height={108} fill="rgba(7,12,24,0.10)" />

                        {isOW ? (
                          <>
                            {/* Soft Translucent Biome Glows */}
                            <circle cx={cx + 0 * owScale} cy={cy + 98 * owScale} r={11} fill="rgba(244,114,182,0.18)" />
                            <circle cx={cx + -68 * owScale} cy={cy + -48 * owScale} r={10} fill="rgba(248,113,113,0.16)" />
                            <circle cx={cx + 76 * owScale} cy={cy + -54 * owScale} r={11} fill="rgba(52,211,153,0.16)" />

                            {/* Subtle Radar Compass Rings & Crosshairs */}
                            <circle cx={cx} cy={cy} r={22} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="0.6" strokeDasharray="2 3" />
                            <line x1={cx} y1={10} x2={cx} y2={98} stroke="rgba(255,255,255,0.08)" strokeWidth="0.6" />
                            <line x1={10} y1={cy} x2={98} y2={cy} stroke="rgba(255,255,255,0.08)" strokeWidth="0.6" />

                            {/* Central Mirror Lake */}
                            <ellipse
                              cx={cx + 2 * owScale}
                              cy={cy + -4 * owScale}
                              rx={54 * owScale}
                              ry={34 * owScale}
                              fill="rgba(56,189,248,0.34)"
                              stroke="rgba(186,230,253,0.58)"
                              strokeWidth="0.7"
                            />
                            {/* Waterfall Marker */}
                            <circle cx={cx + 4 * owScale} cy={cy + -38 * owScale} r={1.8} fill="#67e8f9" stroke="#ecfeff" strokeWidth="0.45" />
                            {/* Red Torii Gate Marker */}
                            <circle cx={cx + -14 * owScale} cy={cy + 36 * owScale} r={1.9} fill="#ef4444" stroke="#fecaca" strokeWidth="0.5" />

                            {/* Winding Valley Loop Road */}
                            <path d={owLoopPath} fill="none" stroke="rgba(10,14,22,0.45)" strokeWidth="4.6" strokeLinejoin="round" />
                            <path d={owLoopPath} fill="none" stroke="rgba(226,232,240,0.42)" strokeWidth="1.0" strokeDasharray="3 3" strokeLinejoin="round" />

                            {/* 5-Story Red Pagoda Marker (Left) */}
                            <g transform={`translate(${cx + -68 * owScale}, ${cy + -48 * owScale})`}>
                              <circle r={3.4} fill="rgba(239,68,68,0.28)" />
                              <rect x={-2} y={-2} width={4} height={4} rx={0.6} fill="#ef4444" stroke="#fff" strokeWidth="0.5" />
                            </g>

                            {/* 5-Tier Castle Marker (Right) */}
                            <g transform={`translate(${cx + 76 * owScale}, ${cy + -54 * owScale})`}>
                              <circle r={3.8} fill="rgba(52,211,153,0.26)" />
                              <rect x={-2.2} y={-2.2} width={4.4} height={4.4} rx={0.6} fill="#10b981" stroke="#fde68a" strokeWidth="0.6" />
                            </g>

                            {/* Mount Fuji Peak Marker (North-Left) */}
                            <polygon
                              points={`${cx - 10},13 ${cx - 14.2},19.5 ${cx - 5.8},19.5`}
                              fill="rgba(241,245,249,0.78)"
                              stroke="rgba(15,23,42,0.5)"
                              strokeWidth="0.5"
                            />

                            {/* Free-Roaming Rotating Player Chevron */}
                            <g transform={`translate(${owPx}, ${owPy}) rotate(${owDeg})`}>
                              <polygon points="0,-5 -9,-22 9,-22" fill="url(#shutoHeadlightCone)" />
                              {hud.isNitroActive && (
                                <polygon points="-2.4,4 2.4,4 0,15" fill="url(#shutoNitroTail)" />
                              )}
                              <circle r={6.4} fill="rgba(239,68,68,0.26)" />
                              <polygon
                                points="0,-6.6 4.8,4.8 0,2.2 -4.8,4.8"
                                fill="#ef4444"
                                stroke="#ffffff"
                                strokeWidth="1.15"
                                strokeLinejoin="round"
                              />
                            </g>
                          </>
                        ) : (
                          <>
                            {/* Scrolling Tokyo side streets & building blocks */}
                            {gridRows.map((row) => {
                              const baseY = row * gridStep + scrollFast - 16;
                              const idx = ((row % 4) + 4) % 4;
                              const lb = leftBlocks[idx];
                              const rb = rightBlocks[idx];
                              return (
                                <g key={row}>
                                  {/* Cross street line */}
                                  <line
                                    x1={6}
                                    y1={baseY - 3}
                                    x2={102}
                                    y2={baseY - 3}
                                    stroke="rgba(226,232,240,0.16)"
                                    strokeWidth="1.2"
                                  />
                                  {/* Left city block */}
                                  <rect
                                    x={lb.x}
                                    y={baseY}
                                    width={lb.w}
                                    height={lb.h}
                                    rx={1.8}
                                    fill={lb.lit ? `${d.color}18` : 'rgba(255,255,255,0.05)'}
                                    stroke={lb.lit ? `${d.color}40` : 'rgba(255,255,255,0.10)'}
                                    strokeWidth="0.6"
                                  />
                                  {/* Right city block */}
                                  <rect
                                    x={rb.x}
                                    y={baseY + 2}
                                    width={rb.w}
                                    height={rb.h}
                                    rx={1.8}
                                    fill={rb.lit ? `${d.color}18` : 'rgba(255,255,255,0.05)'}
                                    stroke={rb.lit ? `${d.color}40` : 'rgba(255,255,255,0.10)'}
                                    strokeWidth="0.6"
                                  />
                                </g>
                              );
                            })}

                            {/* Subtle vertical side avenue lines */}
                            <line x1={22} y1={0} x2={22} y2={108} stroke="rgba(226,232,240,0.10)" strokeWidth="0.9" />
                            <line x1={86} y1={0} x2={86} y2={108} stroke="rgba(226,232,240,0.10)" strokeWidth="0.9" />

                            {/* Radar range rings */}
                            <circle
                              cx={cx}
                              cy={playerY}
                              r={24}
                              fill="none"
                              stroke="rgba(226,232,240,0.22)"
                              strokeWidth="0.7"
                              strokeDasharray="2 3"
                            />
                            <circle
                              cx={cx}
                              cy={playerY}
                              r={44}
                              fill="none"
                              stroke="rgba(226,232,240,0.16)"
                              strokeWidth="0.7"
                            />

                            {/* Main 4-Lane Expressway Corridor (translucent tinted ribbon) */}
                            <rect
                              x={cx - roadHalfW - 2}
                              y={0}
                              width={(roadHalfW + 2) * 2}
                              height={108}
                              fill="rgba(4, 10, 22, 0.22)"
                            />
                            <rect
                              x={cx - roadHalfW}
                              y={0}
                              width={roadHalfW * 2}
                              height={108}
                              fill="rgba(22, 34, 56, 0.30)"
                            />

                            {/* Glowing District-Tinted Expressway Guardrails */}
                            <g filter="url(#shutoRailGlow)">
                              <line
                                x1={cx - roadHalfW}
                                y1={0}
                                x2={cx - roadHalfW}
                                y2={108}
                                stroke={activeColor}
                                strokeWidth="1.8"
                                strokeOpacity="0.92"
                              />
                              <line
                                x1={cx + roadHalfW}
                                y1={0}
                                x2={cx + roadHalfW}
                                y2={108}
                                stroke={activeColor}
                                strokeWidth="1.8"
                                strokeOpacity="0.92"
                              />
                            </g>

                            {/* 3 Scrolling Dashed Lane Dividers (4 distinct lanes) */}
                            {[-roadHalfW * 0.5, 0, roadHalfW * 0.5].map((offset, idx) => (
                              <line
                                key={idx}
                                x1={cx + offset}
                                y1={-16}
                                x2={cx + offset}
                                y2={124}
                                stroke={idx === 1 ? 'rgba(226,232,240,0.44)' : 'rgba(148,163,184,0.3)'}
                                strokeWidth={idx === 1 ? '1.1' : '0.85'}
                                strokeDasharray="5 9"
                                strokeDashoffset={-scrollDash}
                              />
                            ))}

                            {/* Soft Forward Radar / Headlight Cone from Player */}
                            <polygon
                              points={`${playerX},${playerY - 4} ${playerX - 13},${playerY - 38} ${playerX + 13},${playerY - 38}`}
                              fill="url(#shutoHeadlightCone)"
                            />

                            {/* Live Moving Traffic & Rival Car Silhouettes */}
                            {hud.minimapBlips.map((b, i) => {
                              const by = playerY - b.zNorm * 64;
                              if (by < -6 || by > 112) return null;
                              const bx = cx + Math.max(-1, Math.min(1, b.xNorm)) * (roadHalfW - 3.4);
                              if (b.kind === 'rival') {
                                return (
                                  <g key={i} transform={`translate(${bx}, ${by})`}>
                                    <circle r={5.4} fill="rgba(56,189,248,0.22)" />
                                    <rect
                                      x={-2.6}
                                      y={-4.6}
                                      width={5.2}
                                      height={9.2}
                                      rx={1.5}
                                      fill="#38bdf8"
                                      stroke="#e0f2fe"
                                      strokeWidth="0.7"
                                    />
                                    <rect x={-1.6} y={-2.4} width={3.2} height={2.3} rx={0.6} fill="#0c4a6e" />
                                    <rect x={-2.2} y={3.7} width={1.4} height={0.9} rx={0.3} fill="#ef4444" />
                                    <rect x={0.8} y={3.7} width={1.4} height={0.9} rx={0.3} fill="#ef4444" />
                                  </g>
                                );
                              }
                              return (
                                <g key={i} transform={`translate(${bx}, ${by})`}>
                                  <rect
                                    x={-2.1}
                                    y={-3.8}
                                    width={4.2}
                                    height={7.6}
                                    rx={1.1}
                                    fill="#cbd5e1"
                                    stroke="rgba(15,23,42,0.8)"
                                    strokeWidth="0.55"
                                  />
                                  <rect x={-1.3} y={-4.1} width={1.0} height={0.8} rx={0.2} fill="#fef08a" />
                                  <rect x={0.3} y={-4.1} width={1.0} height={0.8} rx={0.2} fill="#fef08a" />
                                  <rect x={-1.4} y={3.2} width={1.1} height={0.8} rx={0.2} fill="#ef4444" />
                                  <rect x={0.3} y={3.2} width={1.1} height={0.8} rx={0.2} fill="#ef4444" />
                                </g>
                              );
                            })}

                            {/* Nitro Jet Trail behind Player Chevron */}
                            {hud.isNitroActive && (
                              <polygon
                                points={`${playerX - 3},${playerY + 4} ${playerX + 3},${playerY + 4} ${playerX},${playerY + 20}`}
                                fill="url(#shutoNitroTail)"
                              />
                            )}

                            {/* Glowing Player Navigation Chevron */}
                            <g transform={`translate(${playerX}, ${playerY}) rotate(${playerTilt})`}>
                              <circle r={7.2} fill="rgba(239,68,68,0.22)" />
                              <polygon
                                points="0,-7.5 5.4,5.4 0,2.6 -5.4,5.4"
                                fill="#ef4444"
                                stroke="#ffffff"
                                strokeWidth="1.25"
                                strokeLinejoin="round"
                              />
                            </g>
                          </>
                        )}

                        {/* Top Glass Specular Sheen */}
                        <ellipse cx={cx} cy={22} rx={36} ry={18} fill="url(#shutoGlassGloss)" />
                      </g>

                      {/* Inner Metallic Hairline Rim */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={mapR}
                        fill="none"
                        stroke="rgba(255,255,255,0.2)"
                        strokeWidth="1"
                      />

                      {/* Outer Compass Tick Track */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={ringR}
                        fill="none"
                        stroke="rgba(255,255,255,0.14)"
                        strokeWidth="2.4"
                      />

                      {/* Outer District Progress Arc Ring */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={ringR}
                        fill="none"
                        stroke={activeColor}
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringDashOffset}
                        transform={`rotate(-90 ${cx} ${cy})`}
                      />

                      {/* Crisp Mini North Marker */}
                      <g transform={`translate(${cx}, 4.5)`}>
                        <rect x={-5.5} y={-4.5} width={11} height={8.5} rx={3} fill="rgba(6,10,20,0.42)" stroke="rgba(255,255,255,0.28)" strokeWidth="0.6" />
                        <text
                          x={0}
                          y={2.1}
                          textAnchor="middle"
                          fontSize="5.8"
                          fontWeight="800"
                          fill="#f8fafc"
                          style={{ letterSpacing: '0.02em' }}
                        >
                          N
                        </text>
                      </g>
                    </svg>
                  </div>

                  {/* Next District Compact Translucent Distance Tag */}
                  <div
                    className="flex items-center gap-1.5 rounded-full border border-white/15 px-2.5 py-0.5"
                    style={{ backgroundColor: 'rgba(6, 10, 20, 0.28)' }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: activeColor, boxShadow: `0 0 6px ${activeColor}` }}
                    />
                    <span className="text-[9.5px] font-bold tracking-wide text-slate-100 whitespace-nowrap">
                      {isOW ? hud.districtName : hud.nextDistrictName}
                    </span>
                    <span className="text-[9.5px] font-semibold tabular-nums text-slate-300/90 whitespace-nowrap">
                      {isOW ? '360°' : `${remainingM}м`}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Mid-Right Vertical Action Stack: Gear, Camera, Large Blue Electric Nitro Ring */}
            <div className="pointer-events-auto absolute right-3 sm:right-5 top-[48%] -translate-y-1/2 z-20 flex flex-col items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDockOpen(true)}
                title="Графика"
                aria-label="Настройки графики"
                className="flex items-center justify-center w-11 h-11 rounded-full border border-white/25 text-white hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
                style={{ backgroundColor: 'rgba(6, 10, 18, 0.56)' }}
              >
                <Settings className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.cycleCamera()}
                title={`Камера: ${CAMERA_LABELS[hud.cameraMode]}`}
                aria-label={`Камера: ${CAMERA_LABELS[hud.cameraMode]}`}
                className="flex items-center justify-center w-11 h-11 rounded-full border border-white/25 text-white hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
                style={{ backgroundColor: 'rgba(6, 10, 18, 0.56)' }}
              >
                <Camera className="w-5 h-5" />
              </button>

              {/* Big Circular Electric-Blue Nitro Ring Button */}
              <button
                type="button"
                aria-label="Нитро"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchStateRef.current.nitro = true;
                  syncTouch();
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  touchStateRef.current.nitro = false;
                  syncTouch();
                }}
                onPointerCancel={() => {
                  touchStateRef.current.nitro = false;
                  syncTouch();
                }}
                className={`touch-none select-none relative w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-full flex items-center justify-center transition-transform cursor-pointer mt-1 ${
                  hud.isNitroActive ? 'scale-95' : 'active:scale-95'
                }`}
                style={{
                  background: hud.isNitroActive
                    ? 'radial-gradient(circle, rgba(56,189,248,0.65) 0%, rgba(14,116,144,0.45) 70%)'
                    : 'radial-gradient(circle, rgba(14,165,233,0.34) 0%, rgba(6,24,48,0.72) 74%)',
                  boxShadow: hud.isNitroActive
                    ? '0 0 28px rgba(56, 189, 248, 0.85), inset 0 0 18px rgba(125,211,252,0.5)'
                    : '0 0 18px rgba(14, 165, 233, 0.45)',
                }}
              >
                <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 80 80">
                  <circle cx="40" cy="40" r="35" fill="none" stroke="rgba(125,211,252,0.28)" strokeWidth="4" />
                  <circle
                    cx="40"
                    cy="40"
                    r="35"
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={`${2 * Math.PI * 35}`}
                    strokeDashoffset={`${2 * Math.PI * 35 * (1 - Math.max(0, Math.min(1, hud.nitro)))}`}
                  />
                </svg>
                {/* NOS Bottle Icon */}
                <svg width="28" height="32" viewBox="0 0 28 32" className="rotate-[22deg] drop-shadow-[0_0_8px_rgba(56,189,248,0.9)]">
                  <rect x="11" y="2" width="6" height="4" rx="1.2" fill="#e0f2fe" />
                  <rect x="9" y="6" width="10" height="3" rx="1" fill="#7dd3fc" />
                  <path d="M7 11 C7 9 9 9 14 9 C19 9 21 9 21 11 L21 27 C21 29.2 19.2 30 14 30 C8.8 30 7 29.2 7 27 Z" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.2" />
                  <rect x="10" y="15" width="8" height="9" rx="1.5" fill="rgba(255,255,255,0.26)" />
                </svg>
              </button>
            </div>

            {/* Bottom Controls Row: Circular Steer Buttons | Curved Speedometer | Ribbed Brake & Gas Pedals */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between px-3 sm:px-6 gap-2"
              style={{ paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom))' }}
            >
              {/* Bottom-Left: Two sleek circular steering buttons */}
              {controlMode === 'buttons' ? (
                <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3.5">
                  <button
                    type="button"
                    aria-label="Влево"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      touchStateRef.current.left = true;
                      setLeftPressed(true);
                      syncTouch();
                    }}
                    onPointerUp={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                      touchStateRef.current.left = false;
                      setLeftPressed(false);
                      syncTouch();
                    }}
                    onPointerCancel={() => {
                      touchStateRef.current.left = false;
                      setLeftPressed(false);
                      syncTouch();
                    }}
                    onLostPointerCapture={() => {
                      touchStateRef.current.left = false;
                      setLeftPressed(false);
                      syncTouch();
                    }}
                    className={`touch-none select-none w-[62px] h-[62px] sm:w-[74px] sm:h-[74px] flex items-center justify-center rounded-full border-2 transition-all cursor-pointer ${
                      leftPressed
                        ? 'border-white bg-white/25 text-white scale-95'
                        : 'border-white/45 text-white/95 hover:border-white/75'
                    }`}
                    style={{ backgroundColor: leftPressed ? undefined : 'rgba(10, 14, 22, 0.42)' }}
                  >
                    <ChevronLeft className="w-9 h-9 stroke-[2.5]" />
                  </button>
                  <button
                    type="button"
                    aria-label="Вправо"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      touchStateRef.current.right = true;
                      setRightPressed(true);
                      syncTouch();
                    }}
                    onPointerUp={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                      touchStateRef.current.right = false;
                      setRightPressed(false);
                      syncTouch();
                    }}
                    onPointerCancel={() => {
                      touchStateRef.current.right = false;
                      setRightPressed(false);
                      syncTouch();
                    }}
                    onLostPointerCapture={() => {
                      touchStateRef.current.right = false;
                      setRightPressed(false);
                      syncTouch();
                    }}
                    className={`touch-none select-none w-[62px] h-[62px] sm:w-[74px] sm:h-[74px] flex items-center justify-center rounded-full border-2 transition-all cursor-pointer ${
                      rightPressed
                        ? 'border-white bg-white/25 text-white scale-95'
                        : 'border-white/45 text-white/95 hover:border-white/75'
                    }`}
                    style={{ backgroundColor: rightPressed ? undefined : 'rgba(10, 14, 22, 0.42)' }}
                  >
                    <ChevronRight className="w-9 h-9 stroke-[2.5]" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center h-[68px] px-1 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-200/80" style={{ textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}>
                  ← Свайп →
                </div>
              )}

              {/* Bottom-Center: Bold Italic Speedometer + Curved Cyan-to-Red Arc RPM Bar */}
              <div className="hidden xs:flex sm:flex flex-col items-center justify-end pb-0.5 select-none">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`font-display italic tabular-nums text-3xl sm:text-[42px] font-extrabold leading-none tracking-tight ${
                      hud.isNitroActive ? 'text-sky-300' : 'text-white'
                    }`}
                    style={{ textShadow: '0 2px 18px rgba(0,0,0,0.95)' }}
                  >
                    {hud.speedKmh}
                  </span>
                  <span
                    className="text-[10px] sm:text-xs font-bold uppercase text-slate-300 tracking-wider"
                    style={{ textShadow: '0 1px 8px rgba(0,0,0,0.95)' }}
                  >
                    КМ/Ч
                  </span>
                  <span className="text-slate-500 font-light mx-0.5">|</span>
                  <span
                    className="font-display italic text-lg sm:text-xl font-extrabold text-amber-400 tabular-nums"
                    style={{ textShadow: '0 2px 10px rgba(0,0,0,0.95)' }}
                  >
                    {hud.gear === 0 ? 'R' : `M${hud.gear}`}
                  </span>
                </div>
                <svg width="206" height="22" viewBox="0 0 206 22" className="mt-0.5 overflow-visible">
                  <defs>
                    <linearGradient id="rpmArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#38bdf8" />
                      <stop offset="62%" stopColor="#60a5fa" />
                      <stop offset="82%" stopColor="#f59e0b" />
                      <stop offset="100%" stopColor="#ef4444" />
                    </linearGradient>
                  </defs>
                  {/* Track */}
                  <path
                    d="M 8 18 Q 103 0 198 18"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  {/* Live RPM Fill */}
                  <path
                    d="M 8 18 Q 103 0 198 18"
                    fill="none"
                    stroke="url(#rpmArcGrad)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    pathLength="100"
                    strokeDasharray="100"
                    strokeDashoffset={`${Math.max(0, 100 - Math.round(hud.rpmRatio * 100))}`}
                  />
                </svg>
              </div>

              {/* Bottom-Right: Realistic Automotive BRAKE & GAS Pedals */}
              <div className="pointer-events-auto flex items-end gap-2.5 sm:gap-3.5">
                <button
                  type="button"
                  aria-label="Тормоз"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    touchStateRef.current.brake = true;
                    setBrakePressed(true);
                    syncTouch();
                  }}
                  onPointerUp={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    touchStateRef.current.brake = false;
                    setBrakePressed(false);
                    syncTouch();
                  }}
                  onPointerCancel={() => {
                    touchStateRef.current.brake = false;
                    setBrakePressed(false);
                    syncTouch();
                  }}
                  onLostPointerCapture={() => {
                    touchStateRef.current.brake = false;
                    setBrakePressed(false);
                    syncTouch();
                  }}
                  className={`touch-none select-none flex flex-col items-center gap-1 transition-transform cursor-pointer ${
                    brakePressed ? 'scale-95' : ''
                  }`}
                >
                  <div
                    className={`w-[54px] h-[48px] sm:w-[62px] sm:h-[54px] rounded-xl border-2 flex flex-col justify-evenly p-1.5 transition-colors ${
                      brakePressed
                        ? 'border-rose-400 bg-rose-500/35'
                        : 'border-white/55 bg-slate-900/55'
                    }`}
                  >
                    <svg viewBox="0 0 44 36" className="w-full h-full">
                      <path d="M5 10 L14 3 M5 20 L25 3 M5 30 L36 3 M13 33 L39 10 M24 33 L39 20" stroke={brakePressed ? '#fecdd3' : '#e2e8f0'} strokeWidth="4.2" strokeLinecap="round" opacity="0.88" />
                    </svg>
                  </div>
                  <span
                    className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/90 leading-none"
                    style={{ textShadow: '0 2px 8px rgba(0,0,0,0.95)' }}
                  >
                    Тормоз
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Газ"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    touchStateRef.current.gas = true;
                    setGasPressed(true);
                    syncTouch();
                  }}
                  onPointerUp={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    touchStateRef.current.gas = false;
                    setGasPressed(false);
                    syncTouch();
                  }}
                  onPointerCancel={() => {
                    touchStateRef.current.gas = false;
                    setGasPressed(false);
                    syncTouch();
                  }}
                  onLostPointerCapture={() => {
                    touchStateRef.current.gas = false;
                    setGasPressed(false);
                    syncTouch();
                  }}
                  className={`touch-none select-none flex flex-col items-center gap-1 transition-transform cursor-pointer ${
                    gasPressed ? 'scale-95' : ''
                  }`}
                >
                  <div
                    className={`w-[50px] h-[74px] sm:w-[58px] sm:h-[86px] rounded-xl border-2 flex flex-col justify-evenly p-1.5 transition-colors ${
                      gasPressed
                        ? 'border-sky-300 bg-sky-500/35'
                        : 'border-white/55 bg-slate-900/55'
                    }`}
                  >
                    <svg viewBox="0 0 38 64" className="w-full h-full">
                      <path d="M5 12 L22 3 M5 24 L33 6 M5 36 L33 18 M5 48 L33 30 M5 60 L33 42 M18 61 L33 52" stroke={gasPressed ? '#bae6fd' : '#e2e8f0'} strokeWidth="4.2" strokeLinecap="round" opacity="0.88" />
                    </svg>
                  </div>
                  <span
                    className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/90 leading-none"
                    style={{ textShadow: '0 2px 8px rgba(0,0,0,0.95)' }}
                  >
                    Газ
                  </span>
                </button>
              </div>
            </div>

            {/* Compact mobile-only centered speedometer above pedals on very narrow portrait phones */}
            <div className="pointer-events-none flex sm:hidden absolute bottom-[106px] left-1/2 -translate-x-1/2 z-20 flex-col items-center">
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`font-display italic tabular-nums text-3xl font-extrabold leading-none ${
                    hud.isNitroActive ? 'text-sky-300' : 'text-white'
                  }`}
                  style={{ textShadow: '0 2px 14px rgba(0,0,0,0.95)' }}
                >
                  {hud.speedKmh}
                </span>
                <span className="text-[9px] font-bold text-slate-300">КМ/Ч</span>
                <span className="font-display italic text-sm font-extrabold text-amber-400">{hud.gear === 0 ? 'R' : `M${hud.gear}`}</span>
              </div>
            </div>
          </>
        )}

        {/* Pause Menu Overlay */}
        {hud.phase === 'playing' && hud.isPaused && (
          <div className="absolute inset-0 z-30 flex items-center justify-center px-5" style={{ backgroundColor: 'rgba(3, 6, 14, 0.62)' }}>
            <div
              className="w-full max-w-xs p-5 rounded-2xl border border-white/15 shadow-2xl flex flex-col gap-2.5 text-center"
              style={{ backgroundColor: 'rgba(7, 11, 20, 0.94)' }}
            >
              <h2 className="font-display italic text-2xl font-extrabold tracking-wide text-white mb-1">
                ПАУЗА
              </h2>
              <button
                type="button"
                onClick={() => engineRef.current?.setPaused(false)}
                className="w-full h-11 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm uppercase tracking-wider cursor-pointer"
              >
                Продолжить
              </button>
              <button
                type="button"
                onClick={toggleControlMode}
                className="w-full h-10 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Управление: {controlMode === 'buttons' ? 'Кнопки и педали' : 'Свайп'}
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="w-full h-10 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Начать заново
              </button>
              <button
                type="button"
                onClick={handleReturnToLobby}
                className="w-full h-10 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                В гараж
              </button>
            </div>
          </div>
        )}

        {/* Race Summary / Victory Overlay */}
        {hud.phase === 'gameover' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center px-5" style={{ backgroundColor: 'rgba(3, 5, 11, 0.56)' }}>
            <div
              className="w-full max-w-sm p-6 rounded-2xl border border-white/12 shadow-2xl flex flex-col items-center text-center"
              style={{ backgroundColor: 'rgba(6, 10, 18, 0.95)' }}
            >
              {hud.victory ? (
                <Trophy className="w-7 h-7 text-amber-400 mb-1" />
              ) : null}
              <span
                className={`text-[10px] font-semibold uppercase tracking-[0.2em] ${
                  hud.victory ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {hud.crashReason || 'Заезд окончен'}
              </span>
              <h2 className="mt-1 font-display text-3xl font-bold text-white tracking-tight">
                {hud.victory ? 'ФИНИШ!' : 'ИТОГ ЗАЕЗДА'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {activeCar.name} · {activeModeDef.label}
              </p>

              <div className="mt-3 flex items-center gap-1.5 font-mono tabular-nums text-sm font-bold text-amber-300">
                <Coins className="w-4 h-4 text-amber-400" />
                <span>+{hud.lastRewardCredits.toLocaleString('ru-RU')} ¥</span>
              </div>

              <div className="w-full mt-4 grid grid-cols-2 gap-y-4 gap-x-6 py-4 border-y border-white/10">
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">Счёт</span>
                  <span className="font-mono tabular-nums text-xl font-bold text-white mt-0.5">
                    {hud.score.toLocaleString('ru-RU')}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">Рекорд</span>
                  <span className="font-mono tabular-nums text-xl font-bold text-amber-400 mt-0.5">
                    {hud.bestScore.toLocaleString('ru-RU')}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">Дистанция</span>
                  <span className="font-mono tabular-nums text-lg font-semibold text-slate-100 mt-0.5">
                    {formatDist(hud.distanceM)}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">Шашки · Комбо</span>
                  <span className="font-mono tabular-nums text-lg font-semibold text-sky-300 mt-0.5">
                    {hud.nearMissCount} · x{hud.maxCombo}
                  </span>
                </div>
              </div>

              {hud.claimableMissions > 0 && (
                <p className="mt-2.5 text-xs font-medium text-emerald-300">
                  Доступно наград в миссиях: {hud.claimableMissions}
                </p>
              )}

              <div className="mt-5 w-full flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleReturnToLobby}
                  className="h-12 flex items-center justify-center gap-1.5 px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Home className="w-4 h-4" />
                  <span>Гараж</span>
                </button>
                <button
                  type="button"
                  onClick={handleStart}
                  className="h-12 flex-1 flex items-center justify-center gap-2 rounded-xl text-slate-950 font-display font-bold text-base uppercase tracking-wider active:scale-[0.985] transition-transform cursor-pointer whitespace-nowrap"
                  style={{
                    background: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%)',
                  }}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Повторить</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* iOS Safari Install Guide Modal */}
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div
              className="w-full max-w-xs rounded-2xl border border-white/15 p-5 shadow-2xl"
              style={{ backgroundColor: 'rgba(8, 13, 24, 0.96)' }}
            >
              <h3 className="font-display text-lg font-bold text-white">Установить на iPhone</h3>
              <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                1. Нажмите кнопку <strong>Поделиться</strong> внизу Safari.<br />
                2. Выберите <strong>На экран «Домой»</strong> — игра откроется как вертикальное приложение.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm cursor-pointer"
              >
                Понятно
              </button>
            </div>
          </div>
        )}
        {/* Real-Percentage Resource Streaming Loading Overlay (Initial Boot & Lazy Open-World Valley) */}
        {showLoader && (
          <div
            className="absolute inset-0 z-50 flex flex-col items-center justify-center px-6 transition-opacity duration-200"
            style={{ backgroundColor: 'rgba(5, 8, 16, 0.94)' }}
          >
            <div className="w-full max-w-xs flex flex-col items-center gap-3">
              <div className="font-display italic text-2xl sm:text-3xl font-black tracking-wide text-white text-center">
                CITY DRIFT <span className="text-red-500">RACING 3D</span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden border border-white/10">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${Math.min(100, Math.max(4, loadPct))}%`,
                    background: 'linear-gradient(90deg, #f59e0b 0%, #fde047 100%)',
                  }}
                />
              </div>
              <div className="w-full flex items-center justify-between text-[11px] font-semibold tracking-wide text-slate-300">
                <span className="truncate pr-2">{loadStage}</span>
                <span className="font-mono tabular-nums text-amber-300 shrink-0">{Math.round(loadPct)}%</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Graphics Drawer */}
      <GraphicsDock
        open={dockOpen}
        onClose={() => setDockOpen(false)}
        settings={graphics}
        onUpdateSettings={handleUpdateGraphics}
        fps={hud.fps}
        hdPackLoading={hdPackLoading}
        hdPackProgress={hdPackProgress}
        onInstallHdPack={handleInstallHdPack}
      />
    </div>
  );
}
