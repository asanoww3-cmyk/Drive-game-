import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { ShutoAudio } from './audio';
import { CarPBRAssets, createHeroCar, createTrafficCar, HeroCarRig, TrafficCarRig, TrafficType } from './carModels';
import { createTokyoEnvironment, TokyoEnvironment } from './environment';
import { createGarageShowroom, GarageShowroom } from './garage';
import {
  createJapaneseNatureEnvironment,
  JapaneseNatureEnvironment,
  NATURE_ZONES,
  OPEN_WORLD_HALF,
} from './natureEnv';
import { ColorGradeShader } from './shaders';
import { DEFAULT_VALLEY_DIALS, ValleyDials } from './valleyTypes';
import {
  CarbonPBRTextures,
  createBrushedMetalPBRTextures,
  createBuildingFacadeSets,
  createCarbonPBRTextures,
  createCarBodyPBRTextures,
  createCarFlakeNormalTexture,
  createCarLiveryPBRTextures,
  createConcretePBRTextures,
  createContactShadowTexture,
  createEmbankmentTexture,
  createGrilleMeshTexture,
  createHeadlightPoolTexture,
  createJapaneseNatureTextures,
  JapaneseNatureTextureSet,
  RoadPBRTextures,
  SakuraTextureSet,
  SurfacePBRTextures,
  createMountainTextures,
  createRainDropTexture,
  createRoadPBRTextures,
  createSakuraBlossomTextures,
  createSignageTextures,
  createSoftSmokeTexture,
  createTirePBRTextures,
  createTokyoHdrSkyTexture,
  createTrainWindowTexture,
  createWindowGlassTexture,
} from './textures';
import {
  CalloutItem,
  CameraMode,
  CAR_CATALOG,
  CarFinish,
  CarId,
  CarUpgrades,
  COLOR_GRADE_PRESETS,
  ControlMode,
  countClaimableMissions,
  DEFAULT_GRAPHICS,
  GAME_MODES,
  GameMode,
  GamePhase,
  getCarSpec,
  getCarUpgrades,
  getFinishById,
  getPlayerProgress,
  getTodayKey,
  getUpgradeCost,
  GraphicsSettings,
  HALF_DRIVE_WIDTH,
  HudSnapshot,
  LANE_CENTERS,
  LANE_COUNT,
  loadGraphicsSettings,
  loadPersistedStats,
  MISSION_DEFS,
  PersistedStats,
  QUALITY_PRESETS,
  saveGraphicsSettings,
  savePersistedStats,
  TOKYO_DISTRICTS,
  UpgradeKey,
} from './types';

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function detectMobileDevice(): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

interface RivalRacer {
  rig: HeroCarRig;
  lane: number;
  targetLane: number;
  x: number;
  z: number; // relative to player (player is at z=0)
  speedMs: number;
  baseSpeedMs: number;
  wasAhead: boolean;
  aiTimer: number;
  beaconMat: THREE.MeshBasicMaterial;
}

export class ShutoGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private cubeRenderTarget: THREE.WebGLCubeRenderTarget | null = null;
  private cubeCamera: THREE.CubeCamera | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private colorGradePass: ShaderPass | null = null;
  private isSoftwareGl: boolean;
  private env: TokyoEnvironment;
  private natureEnv: JapaneseNatureEnvironment | null = null;
  private natureTex: JapaneseNatureTextureSet | null = null;
  private natureLoadPromise: Promise<JapaneseNatureEnvironment> | null = null;
  private roadTexRef!: RoadPBRTextures;
  private sakuraTexRef!: SakuraTextureSet;
  private mountainTexRef!: SurfacePBRTextures;
  private maxAniso = 4;
  private onLoadProgress?: (pct: number, stage: string) => void;
  private garage: GarageShowroom;
  private hero: HeroCarRig;
  private garageShowcaseCar: HeroCarRig | null = null;
  private carbonTex: CarbonPBRTextures;
  private carPBR: CarPBRAssets;
  private shadowTexture: THREE.CanvasTexture;
  private headlightPoolTex: THREE.CanvasTexture;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private lobbySpotLight: THREE.PointLight;
  private turntableGroup: THREE.Group;
  private turntableRingMat: THREE.MeshBasicMaterial;
  private audio = new ShutoAudio();
  private disposeTextures: Array<() => void> = [];

  private trafficPool: TrafficCarRig[] = [];
  private rivals: RivalRacer[] = [];
  private spawnCooldown = 0.6;
  private phase: GamePhase = 'lobby';
  private cameraMode: CameraMode = 'chase';
  private graphics: GraphicsSettings;
  private valleyDials: ValleyDials = { ...DEFAULT_VALLEY_DIALS };
  private stats: PersistedStats = loadPersistedStats();
  private selectedCarId: CarId;
  private activeFinish: CarFinish;

  // Showroom heroic front-3/4 framing matching reference garage (draggable 360°!)
  private lobbyAngle = -2.48;
  private displayLobbyAngle = -2.48;
  private lobbyDragVelocity = 0;
  private carSwapPop = 0;

  // Physics, drift & rival state
  private playerX = 0;
  private playerVx = 0;
  private worldX = 0;
  private worldZ = 118;
  private worldYaw = 0;
  private worldPitch = 0;
  private worldRoll = 0;
  private driftAngle = 0;
  private isDrifting = false;
  private readonly baseKeyIntensity = 1.15;
  private readonly baseHemiIntensity = 0.58;
  private readonly baseRimIntensity = 0.65;
  private driftPoints = 0;
  private driftSmokeAccum = 0;
  private splashAccum = 0;
  private skidAccum = 0;
  private speedMs = 12;
  private targetSpeedMs = 12;
  private distanceM = 0;
  private score = 0;
  private combo = 1;
  private maxCombo = 1;
  private comboTimer = 0;
  private readonly comboDuration = 4.2;
  private nearMissCount = 0;
  private overtakes = 0;
  private nitro = 0.72;
  private isNitroActive = false;
  private isBraking = false;
  private isGasActive = false;
  private isPaused = false;
  private raceTimeSec = 0;
  private crashReason = '';
  private gameMode: GameMode = 'traffic';
  private timeLeftSec = 75;
  private duelTargetM = 1500;
  private victory = false;
  private lastRewardCredits = 0;
  private runDriftPoints = 0;
  private highSpeedDistM = 0;
  private screenShake = 0;
  private hitstopTimer = 0;
  private lastWeaveTime = 0;
  private districtIndex = 0;
  private tmpColor = new THREE.Color();
  private tmpColorB = new THREE.Color();
  private callouts: CalloutItem[] = [];
  private calloutSeq = 1;
  private calloutTimers = new Map<number, number>();

  // Controls
  private controlMode: ControlMode = 'buttons';
  private keys = new Set<string>();
  private touchSteer = 0;
  private smoothSteer = 0;
  private touchNitro = false;
  private touchBrake = false;
  private touchGas = false;
  private pointerLastX: number | null = null;
  private swipeTargetX: number | null = null;
  private natureDragStartX: number | null = null;
  private natureDragSteer = 0;

  // Timing & FPS
  private frameId = 0;
  private lastTime = 0;
  private lastFrameTime = 0;
  private elapsed = 0;
  private lastHudPush = 0;
  private fpsSamples = 60;
  private adaptiveScale = 1.0;
  private adaptiveTimer = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onLoadProgress?: (pct: number, stage: string) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onLoadProgress = onLoadProgress;
    this.isSoftwareGl = detectSoftwareGl();

    this.onLoadProgress?.(10, 'Инициализация WebGL2');

    // Auto-select optimal default preset for Android mobile vs desktop GPU vs software WebGL, then restore saved prefs
    const defaultPreset = this.isSoftwareGl ? 'low' : detectMobileDevice() ? 'medium' : 'high';
    const baseGraphics: GraphicsSettings = {
      ...DEFAULT_GRAPHICS,
      ...QUALITY_PRESETS[defaultPreset].settings,
      targetFps: detectMobileDevice() ? 60 : 60,
    };
    this.graphics = loadGraphicsSettings(baseGraphics);
    if (this.isSoftwareGl) {
      this.graphics.qualityPreset = 'low';
    }

    this.selectedCarId = this.stats.selectedCarId;
    this.activeFinish = getFinishById(this.stats.selectedFinishId);
    this.controlMode = this.stats.controlMode;
    this.gameMode = this.stats.selectedMode;

    // Renderer (disable redundant backbuffer MSAA because EffectComposer handles post-processing offscreen)
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.graphics.exposure;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, QUALITY_PRESETS[this.graphics.qualityPreset].pixelRatioCap)
    );
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && QUALITY_PRESETS[this.graphics.qualityPreset].shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Scene & Fog
    this.scene = new THREE.Scene();
    const initialGrade = COLOR_GRADE_PRESETS[this.graphics.colorGradePreset];
    this.scene.background = new THREE.Color(initialGrade.fogHex);
    this.scene.fog = new THREE.FogExp2(initialGrade.fogHex, 0.0029);

    // Camera
    const aspect = width / height;
    this.camera = new THREE.PerspectiveCamera(aspect < 0.78 ? 52 : 46, aspect, 0.35, 780);
    this.camera.position.set(4.5, 2.2, 5.2);
    this.camera.lookAt(0, 0.75, 0);

    // True Floating-Point HDR Equirectangular Sky Environment (PMREM IBL)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();
    const hdrSkyTex = createTokyoHdrSkyTexture(
      initialGrade.skyTopHex,
      initialGrade.skyHorizonHex,
      TOKYO_DISTRICTS[0].skyGlowHex,
      TOKYO_DISTRICTS[0].lampWarmHex
    );
    this.envRenderTarget = this.pmremGenerator.fromEquirectangular(hdrSkyTex);
    this.scene.environment = this.envRenderTarget.texture;
    hdrSkyTex.dispose();

    if (!this.isSoftwareGl) {
      this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(128, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      });
      this.cubeCamera = new THREE.CubeCamera(1.5, 560, this.cubeRenderTarget);
      this.cubeCamera.position.set(0, 2.6, 0);
      this.scene.add(this.cubeCamera);
    }

    // Warm/cool 3-point lighting rig + overhead showroom light
    this.hemiLight = new THREE.HemisphereLight(initialGrade.hemiSkyHex, initialGrade.hemiGroundHex, 0.58);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(initialGrade.keyLightHex, 1.15);
    this.keyLight.position.set(16, 26, 12);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = this.isSoftwareGl ? 1024 : 2048;
    this.keyLight.shadow.mapSize.height = this.isSoftwareGl ? 1024 : 2048;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 95;
    this.keyLight.shadow.camera.left = -22;
    this.keyLight.shadow.camera.right = 22;
    this.keyLight.shadow.camera.top = 24;
    this.keyLight.shadow.camera.bottom = -28;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    this.rimLight.position.set(-14, 9, -18);
    this.scene.add(this.rimLight);

    this.lobbySpotLight = new THREE.PointLight(0xffffff, 3.5, 20, 1.65);
    this.lobbySpotLight.position.set(0, 5.8, 1.8);
    this.scene.add(this.lobbySpotLight);

    // Procedural PBR & VFX textures (base pack — giant open-world nature valley streams lazily on demand!)
    this.onLoadProgress?.(28, 'Создание PBR-материалов');
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.maxAniso = maxAniso;
    const roadTex = createRoadPBRTextures(maxAniso);
    const concreteTex = createConcretePBRTextures(maxAniso);
    this.roadTexRef = roadTex;
    this.carbonTex = createCarbonPBRTextures();
    this.carbonTex.albedo.anisotropy = maxAniso;
    this.carbonTex.normal.anisotropy = maxAniso;
    this.carbonTex.roughness.anisotropy = maxAniso;
    const flakeNormal = createCarFlakeNormalTexture();
    flakeNormal.anisotropy = maxAniso;
    const tirePBR = createTirePBRTextures();
    tirePBR.albedo.anisotropy = maxAniso;
    tirePBR.normal.anisotropy = maxAniso;
    tirePBR.roughness.anisotropy = maxAniso;
    const rotorPBR = createBrushedMetalPBRTextures();
    rotorPBR.normal.anisotropy = maxAniso;
    rotorPBR.roughness.anisotropy = maxAniso;
    const bodyPBR = createCarBodyPBRTextures(maxAniso);
    const liveryPBR = createCarLiveryPBRTextures(maxAniso);
    const grilleTex = createGrilleMeshTexture(maxAniso);
    const glassTex = createWindowGlassTexture(maxAniso);
    const mountainTex = createMountainTextures(maxAniso);
    this.mountainTexRef = mountainTex;
    const embankmentTex = createEmbankmentTexture(maxAniso);
    const sakuraTex = createSakuraBlossomTextures(maxAniso);
    this.sakuraTexRef = sakuraTex;
    this.carPBR = {
      flakeNormal,
      tire: tirePBR,
      rotor: rotorPBR,
      body: bodyPBR,
      livery: liveryPBR,
      grille: grilleTex,
      glass: glassTex,
    };
    const facades = createBuildingFacadeSets(maxAniso);
    const signage = createSignageTextures(maxAniso);
    this.shadowTexture = createContactShadowTexture();
    this.headlightPoolTex = createHeadlightPoolTexture();
    const smokeTex = createSoftSmokeTexture();
    const trainTex = createTrainWindowTexture();
    const rainTex = createRainDropTexture();
    this.disposeTextures.push(
      roadTex.dispose,
      concreteTex.dispose,
      this.carbonTex.dispose,
      () => flakeNormal.dispose(),
      tirePBR.dispose,
      rotorPBR.dispose,
      bodyPBR.dispose,
      liveryPBR.dispose,
      () => grilleTex.dispose(),
      () => glassTex.dispose(),
      mountainTex.dispose,
      () => embankmentTex.dispose(),
      sakuraTex.dispose,
      facades.dispose,
      signage.dispose,
      () => this.shadowTexture.dispose(),
      () => this.headlightPoolTex.dispose(),
      () => smokeTex.dispose(),
      () => trainTex.dispose(),
      () => rainTex.dispose()
    );

    this.onLoadProgress?.(54, 'Сборка трассы Токио');
    // Expanded Mega Tokyo Expressway Environment + Mount Fuji & roadside nature
    this.env = createTokyoEnvironment(
      roadTex,
      concreteTex,
      facades,
      signage,
      smokeTex,
      trainTex,
      rainTex,
      this.isSoftwareGl,
      { mountain: mountainTex, embankment: embankmentTex, sakura: sakuraTex }
    );
    this.scene.add(this.env.group);

    this.onLoadProgress?.(74, 'Подготовка гаража и авто');
    // Flagship 3D industrial garage showroom matching reference screenshot
    this.garage = createGarageShowroom(this.activeFinish.accentHex, this.isSoftwareGl);
    this.scene.add(this.garage.group);

    // Park a real glossy violet showcase coupe in the right bay under the magenta DRIFT neon sign
    this.garageShowcaseCar = createHeroCar(
      'r8',
      getFinishById('violet'),
      this.carbonTex,
      this.shadowTexture,
      undefined,
      false,
      this.carPBR
    );
    this.garageShowcaseCar.setVolumetricVisible(false);
    this.garageShowcaseCar.setHeadlightBeamsVisible(false);
    this.garageShowcaseCar.headlightMaterial.color.setHex(0xd8b4fe);
    this.garageShowcaseCar.headlightMaterial.emissive.setHex(0xc084fc);
    this.garageShowcaseCar.headlightMaterial.emissiveIntensity = 1.65;
    this.garage.setShowcaseCar(this.garageShowcaseCar.group);

    // Hidden turntable pad (hero car sits directly on mirror-glossy concrete floor like the reference!)
    this.turntableGroup = new THREE.Group();
    this.turntableGroup.visible = false;
    this.turntableRingMat = new THREE.MeshBasicMaterial({
      color: this.activeFinish.accentHex,
      toneMapped: false,
      transparent: true,
      opacity: 0.88,
    });
    this.scene.add(this.turntableGroup);

    // Hero Car Rig
    this.hero = createHeroCar(
      this.selectedCarId,
      this.activeFinish,
      this.carbonTex,
      this.shadowTexture,
      this.headlightPoolTex,
      true,
      this.carPBR
    );
    this.hero.paintMaterial.envMapIntensity = 1.18;
    this.hero.hullPaintMaterial.envMapIntensity = 1.18;
    this.hero.setHeadlightBeamsVisible(false);
    this.hero.headlightMaterial.color.setHex(0xdbeafe);
    this.hero.headlightMaterial.emissive.setHex(0x38bdf8);
    this.hero.headlightMaterial.emissiveIntensity = 2.6;
    this.hero.group.position.set(0, 0.005, 0);
    this.scene.add(this.hero.group);

    // Pre-allocate pooled realistic Tokyo traffic cars (7 distinct natural silhouettes!)
    const types: TrafficType[] = [
      'sedan', 'taxi', 'suv', 'hatch', 'coupe', 'kei_van', 'truck', 'sedan',
      'hatch', 'taxi', 'coupe', 'suv', 'truck', 'kei_van', 'sedan', 'hatch',
    ];
    for (let i = 0; i < 16; i++) {
      const car = createTrafficCar(types[i % types.length], this.shadowTexture, this.carPBR);
      car.group.visible = false;
      car.active = false;
      this.scene.add(car.group);
      this.trafficPool.push(car);
    }

    // Create 2 Competitive AI Rival Racers (distinct sculpted sports cars with glowing marker strips!)
    this.buildRivals();

    // Post-processing pipeline with WebGL2 MSAA target so edges stay razor-sharp (zero pixel jaggies!)
    if (!this.isSoftwareGl) {
      const initDpr = this.renderer.getPixelRatio();
      const msaaSamples = this.renderer.capabilities.isWebGL2
        ? Math.min(4, this.renderer.capabilities.maxSamples || 0)
        : 0;
      const rt = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(width * initDpr)),
        Math.max(1, Math.floor(height * initDpr)),
        {
          type: THREE.HalfFloatType,
          samples: msaaSamples,
        }
      );
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.setPixelRatio(initDpr);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
        this.graphics.bloomStrength,
        0.42,
        0.8
      );
      this.bloomPass.enabled = this.graphics.bloom;
      this.composer.addPass(this.bloomPass);

      this.colorGradePass = new ShaderPass(ColorGradeShader);
      this.colorGradePass.uniforms.uResolution.value.set(width * initDpr, height * initDpr);
      this.composer.addPass(this.colorGradePass);

      this.composer.addPass(new OutputPass());
    }

    this.applyGraphicsSettings(this.graphics);

    // Bake initial dynamic city reflections from the actual Tokyo skyline (with garage temporarily hidden)
    this.garage.setVisible(false);
    this.env.group.visible = true;
    this.env.update(0.016, 0, 0);
    this.bakeCityReflections();

    // Start cleanly inside the underground 3D garage showroom!
    this.env.group.visible = false;
    this.garage.setVisible(true);

    this.onLoadProgress?.(90, 'Компиляция шейдеров и отражений');
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    if (this.graphics.hdPackInstalled && !this.isSoftwareGl) {
      this.applyHdPackQuality();
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.lastTime = performance.now();
    this.lastFrameTime = this.lastTime;
    this.onLoadProgress?.(100, 'Готово');
    this.pushHud();
    this.tick();
  }

  private applyHdPackQuality(): void {
    if (this.isSoftwareGl) return;
    const maxTex = this.renderer.capabilities.maxTextureSize || 2048;
    const shadowSize = Math.min(4096, maxTex >= 4096 ? 4096 : 2048);
    if (this.keyLight.shadow.mapSize.width !== shadowSize) {
      this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
    this.cubeRenderTarget?.dispose();
    this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(256, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    if (this.cubeCamera) {
      this.scene.remove(this.cubeCamera);
    }
    this.cubeCamera = new THREE.CubeCamera(1.5, 560, this.cubeRenderTarget);
    this.cubeCamera.position.set(0, 2.6, 0);
    this.scene.add(this.cubeCamera);
    this.bakeCityReflections();
  }

  public async installHdPack(onProgress?: (pct: number) => void): Promise<void> {
    if (this.disposed || this.graphics.hdPackInstalled) return;
    onProgress?.(20);
    await new Promise((r) => window.setTimeout(r, 90));
    if (this.disposed) return;
    onProgress?.(55);
    this.applyHdPackQuality();
    await new Promise((r) => window.setTimeout(r, 90));
    if (this.disposed) return;
    onProgress?.(85);
    this.applyGraphicsSettings({
      ...this.graphics,
      ...QUALITY_PRESETS.ultra.settings,
      hdPackInstalled: true,
    });
    await new Promise((r) => window.setTimeout(r, 60));
    onProgress?.(100);
  }

  private ensureNatureLoaded(): Promise<JapaneseNatureEnvironment> {
    if (this.natureEnv) return Promise.resolve(this.natureEnv);
    if (this.natureLoadPromise) return this.natureLoadPromise;

    this.natureLoadPromise = (async () => {
      this.onLoadProgress?.(12, 'Загрузка PBR-текстур Японии');
      await new Promise((r) => window.setTimeout(r, 20));
      const natureTex = createJapaneseNatureTextures(this.maxAniso);
      this.natureTex = natureTex;

      this.onLoadProgress?.(56, 'Построение долины, Фудзи и озера');
      await new Promise((r) => window.setTimeout(r, 20));
      const built = createJapaneseNatureEnvironment(
        this.roadTexRef,
        natureTex,
        this.sakuraTexRef,
        this.mountainTexRef,
        this.isSoftwareGl
      );
      built.applyDials(this.valleyDials);
      built.setVisible(false);
      this.scene.add(built.group);
      this.natureEnv = built;

      this.onLoadProgress?.(88, 'Компиляция окружения');
      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      }
      await new Promise((r) => window.setTimeout(r, 20));
      this.onLoadProgress?.(100, 'Готово');
      return built;
    })();

    return this.natureLoadPromise;
  }

  private buildRivals(): void {
    const rivalConfigs: Array<{ id: CarId; finishId: string; markerHex: number; lane: number; baseSpeed: number }> = [
      { id: 'supra', finishId: 'crimson', markerHex: 0x38bdf8, lane: 0, baseSpeed: 51 },
      { id: 'gt3', finishId: 'solar', markerHex: 0xf59e0b, lane: 3, baseSpeed: 56 },
    ];
    for (const rc of rivalConfigs) {
      const rig = createHeroCar(rc.id, getFinishById(rc.finishId), this.carbonTex, this.shadowTexture, undefined, false, this.carPBR);
      rig.setVolumetricVisible(false); // keep GPU cost crisp on mobile
      rig.paintMaterial.envMapIntensity = 0.95;
      rig.hullPaintMaterial.envMapIntensity = 0.95;

      // Subtle glowing rooftop racer chevron indicator so rivals read clearly at 250+ km/h
      const beaconMat = new THREE.MeshBasicMaterial({ color: rc.markerHex, toneMapped: false });
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), beaconMat);
      marker.position.set(0, 1.92, 0);
      marker.scale.set(1.2, 0.7, 1.2);
      rig.group.add(marker);

      rig.group.visible = false;
      this.scene.add(rig.group);
      this.rivals.push({
        rig,
        lane: rc.lane,
        targetLane: rc.lane,
        x: LANE_CENTERS[rc.lane],
        z: -60,
        speedMs: rc.baseSpeed,
        baseSpeedMs: rc.baseSpeed,
        wasAhead: true,
        aiTimer: 0.4,
        beaconMat,
      });
    }
  }

  // Refreshes the floating-point HDR Equirectangular sky PMREM environment so clearcoat paint,
  // wet asphalt, rims & glass reflect true dynamic-range moonlight and Tokyo horizon neon lobes!
  private bakeCityReflections(): void {
    try {
      const d = TOKYO_DISTRICTS[this.districtIndex] ?? TOKYO_DISTRICTS[0];
      const hdrSkyTex = createTokyoHdrSkyTexture(d.skyTopHex, d.skyHorizonHex, d.skyGlowHex, d.lampWarmHex);
      const nextEnv = this.pmremGenerator.fromEquirectangular(hdrSkyTex);
      hdrSkyTex.dispose();
      if (this.envRenderTarget) this.envRenderTarget.dispose();
      this.envRenderTarget = nextEnv;
      this.scene.environment = nextEnv.texture;
    } catch {
      // keep existing HDR environment on any driver quirk
    }
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
    if (!this.disposed) {
      this.lastTime = performance.now();
      this.tick();
    }
  };

  private seedInitialTraffic(): void {
    const startZ = [-46, -80, -116, -152, -188, -224, -262];
    let idx = 0;
    for (const z of startZ) {
      const blockedLane = Math.floor(Math.random() * LANE_COUNT);
      const count = z < -110 ? 2 : 1;
      for (let c = 0; c < count; c++) {
        const lane = (blockedLane + c * 2) % LANE_COUNT;
        const car = this.trafficPool[idx++];
        if (!car) return;
        this.activateTrafficCar(car, lane, z + c * 11, 22 + Math.random() * 14);
      }
    }
  }

  private activateTrafficCar(car: TrafficCarRig, lane: number, z: number, speedMs: number): void {
    car.active = true;
    car.lane = lane;
    car.targetLane = lane;
    car.signalSide = 0;
    car.laneChangeTimer = 0;
    car.speedMs = speedMs;
    car.nearMissed = false;
    car.group.visible = true;
    car.group.position.set(LANE_CENTERS[lane], 0, z);
    car.group.rotation.set(0, 0, 0);
    car.leftSignalMat.color.setHex(0x3a2605);
    car.rightSignalMat.color.setHex(0x3a2605);
  }

  public selectCar(carId: CarId, applyDefaultFinish = false): void {
    if (carId === this.selectedCarId && !applyDefaultFinish) return;
    this.selectedCarId = carId;
    const spec = getCarSpec(carId);
    if (applyDefaultFinish) {
      this.activeFinish = getFinishById(spec.defaultFinishId);
    }

    this.scene.remove(this.hero.group);
    this.hero.dispose();
    this.hero = createHeroCar(carId, this.activeFinish, this.carbonTex, this.shadowTexture, this.headlightPoolTex, true, this.carPBR);
    this.hero.paintMaterial.envMapIntensity = 1.18;
    this.hero.hullPaintMaterial.envMapIntensity = 1.18;
    this.hero.setVolumetricVisible(this.graphics.volumetricLights && this.phase !== 'lobby');
    this.hero.setHeadlightBeamsVisible(this.phase !== 'lobby');
    if (this.phase === 'lobby') {
      this.hero.headlightMaterial.color.setHex(0xdbeafe);
      this.hero.headlightMaterial.emissive.setHex(0x38bdf8);
      this.hero.headlightMaterial.emissiveIntensity = 2.6;
    }
    this.hero.group.position.set(this.phase === 'lobby' ? 0 : this.playerX, this.phase === 'lobby' ? 0.005 : 0, 0);
    this.scene.add(this.hero.group);

    this.carSwapPop = 1.0;
    this.stats.selectedCarId = carId;
    this.stats.selectedFinishId = this.activeFinish.id;
    savePersistedStats(this.stats);
    this.pushHud();
  }

  public setCarFinish(finish: CarFinish): void {
    this.activeFinish = finish;
    this.hero.setFinish(finish);
    this.garage.setAccentColor(finish.accentHex);
    this.stats.selectedFinishId = finish.id;
    savePersistedStats(this.stats);
    this.pushHud();
  }

  public stepCar(dir: -1 | 1): CarFinish {
    const idx = CAR_CATALOG.findIndex((c) => c.id === this.selectedCarId);
    const nextIdx = (idx + dir + CAR_CATALOG.length) % CAR_CATALOG.length;
    const nextCar = CAR_CATALOG[nextIdx];
    this.selectCar(nextCar.id, true);
    const finish = getFinishById(nextCar.defaultFinishId);
    this.garage.setAccentColor(finish.accentHex);
    return finish;
  }

  public startGame(): void {
    this.audio.unlock();
    const isNature = this.gameMode === 'nature';
    if (isNature && !this.natureEnv) {
      // Lazy-stream the huge open-world valley on demand before entering!
      void this.ensureNatureLoaded().then(() => {
        if (!this.disposed) this.startGame();
      });
      return;
    }
    this.phase = 'playing';
    this.garage.setVisible(false);
    this.env.group.visible = !isNature;
    this.natureEnv?.setVisible(isNature);
    this.turntableGroup.visible = false;
    this.lobbySpotLight.intensity = 0;
    this.hero.setVolumetricVisible(this.graphics.volumetricLights && !isNature);
    this.hero.setHeadlightBeamsVisible(true);
    this.hero.headlightMaterial.color.setHex(0xffffff);
    this.hero.headlightMaterial.emissive.setHex(0xe0f2fe);
    this.hero.headlightMaterial.emissiveIntensity = isNature ? 1.55 : 2.2;

    const fog = this.scene.fog as THREE.FogExp2;
    this.camera.far = isNature ? 1500 : 780;
    this.camera.updateProjectionMatrix();
    if (isNature) {
      const gh = this.valleyDials.goldenHour;
      const fogCol = new THREE.Color(0x9a8fa8).lerp(new THREE.Color(0xefa4a0), gh);
      fog.color.copy(fogCol);
      fog.density = 0.00085 + this.valleyDials.aerial * 0.00055;
      (this.scene.background as THREE.Color).copy(fogCol);
      // Let natureEnv's own golden-hour sunsetDir & giHemi own the lighting
      this.keyLight.intensity = 0.16;
      this.hemiLight.intensity = 0.08;
      this.rimLight.intensity = 0.12;
      this.keyLight.color.setHex(0xffd2a6);
      this.hemiLight.color.setHex(0xf3b8c8);
      this.hemiLight.groundColor.setHex(0x6b5040);
      if (this.bloomPass) {
        this.bloomPass.enabled = this.valleyDials.bloom > 0.02;
        this.bloomPass.strength = 0.06 + this.valleyDials.bloom * 0.46;
      }
    } else {
      fog.density = 0.0042;
      this.keyLight.intensity = this.baseKeyIntensity;
      this.hemiLight.intensity = this.baseHemiIntensity;
      this.rimLight.intensity = this.baseRimIntensity;
      if (this.bloomPass) {
        this.bloomPass.enabled = this.graphics.bloom;
        this.bloomPass.strength = this.graphics.bloomStrength;
      }
    }

    this.playerX = LANE_CENTERS[1];
    this.playerVx = 0;
    this.worldX = 0;
    this.worldZ = isNature ? 112 : 118;
    this.worldYaw = 0;
    this.worldPitch = 0;
    this.worldRoll = 0;
    this.smoothSteer = 0;
    this.swipeTargetX = null;
    this.natureDragStartX = null;
    this.natureDragSteer = 0;
    this.driftAngle = 0;
    this.isDrifting = false;
    this.driftPoints = 0;
    this.speedMs = isNature ? 14 : 34;
    this.targetSpeedMs = isNature ? 20 : 48;
    if (isNature && this.natureEnv) {
      const startY = Math.max(this.natureEnv.getGroundHeight(this.worldX, this.worldZ) + 0.04, -0.3);
      this.hero.group.position.set(this.worldX, startY, this.worldZ);
      this.hero.group.rotation.set(0, 0, 0);
      this.camera.position.set(this.worldX, startY + 3.85, this.worldZ + 9.2);
      this.camera.lookAt(this.worldX, startY + 1.8, this.worldZ - 28);
    }
    this.distanceM = 0;
    this.districtIndex = 0;
    this.score = 0;
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.nearMissCount = 0;
    this.overtakes = 0;
    this.nitro = 0.85;
    this.isNitroActive = false;
    this.isBraking = false;
    this.isGasActive = false;
    this.isPaused = false;
    this.raceTimeSec = 0;
    this.crashReason = '';
    this.victory = false;
    this.lastRewardCredits = 0;
    this.runDriftPoints = 0;
    this.highSpeedDistM = 0;
    this.timeLeftSec = this.gameMode === 'time' ? 75 : 0;
    this.duelTargetM = this.gameMode === 'duel' ? 1500 : 0;
    this.screenShake = 0;
    this.hitstopTimer = 0;
    this.callouts = [];
    this.calloutTimers.clear();
    this.spawnCooldown = 0.45;
    if (this.gameMode === 'storm') {
      this.env.setRainEnabled(true, 1.0);
    } else if (isNature) {
      this.env.setRainEnabled(false, 0);
    } else {
      this.env.setRainEnabled(this.graphics.rain, QUALITY_PRESETS[this.graphics.qualityPreset].rainDensity);
    }

    for (const c of this.trafficPool) {
      c.active = false;
      c.group.visible = false;
    }
    if (!isNature) {
      this.seedInitialTraffic();
    }

    // Place AI Rivals ahead on the expressway (hidden in serene open-world Nature mode!)
    this.rivals.forEach((rv, i) => {
      rv.lane = i === 0 ? 0 : 3;
      rv.targetLane = rv.lane;
      rv.x = LANE_CENTERS[rv.lane];
      rv.z = i === 0 ? -36 : -88;
      rv.speedMs = rv.baseSpeedMs;
      rv.wasAhead = true;
      rv.rig.group.visible = !isNature;
      rv.rig.group.position.set(rv.x, 0, rv.z);
    });

    this.pushHud();
  }

  public returnToLobby(): void {
    this.phase = 'lobby';
    this.garage.setVisible(true);
    this.env.group.visible = false;
    this.natureEnv?.setVisible(false);
    this.camera.far = 780;
    this.camera.updateProjectionMatrix();
    (this.scene.fog as THREE.FogExp2).density = 0.0042;
    this.keyLight.intensity = this.baseKeyIntensity;
    this.hemiLight.intensity = this.baseHemiIntensity;
    this.rimLight.intensity = this.baseRimIntensity;
    if (this.bloomPass) {
      this.bloomPass.enabled = this.graphics.bloom;
      this.bloomPass.strength = this.graphics.bloomStrength;
    }
    if (this.colorGradePass) {
      const grade = COLOR_GRADE_PRESETS[this.graphics.colorGradePreset];
      const u = this.colorGradePass.uniforms;
      u.uShadowTint.value.set(...grade.shadowTint);
      u.uHighlightTint.value.set(...grade.highlightTint);
      u.uVignette.value = grade.vignette;
    }
    this.turntableGroup.visible = false;
    this.lobbySpotLight.intensity = 2.2;
    this.hero.setVolumetricVisible(false);
    this.hero.setHeadlightBeamsVisible(false);
    this.hero.headlightMaterial.color.setHex(0xdbeafe);
    this.hero.headlightMaterial.emissive.setHex(0x38bdf8);
    this.hero.headlightMaterial.emissiveIntensity = 2.6;
    this.playerX = 0;
    this.playerVx = 0;
    this.worldX = 0;
    this.worldZ = 118;
    this.worldYaw = 0;
    this.worldPitch = 0;
    this.worldRoll = 0;
    this.smoothSteer = 0;
    this.driftAngle = 0;
    this.isDrifting = false;
    this.speedMs = 0;
    this.isBraking = false;
    this.isGasActive = false;
    this.isPaused = false;
    this.isNitroActive = false;
    this.lobbyAngle = -2.48;
    this.displayLobbyAngle = -2.48;
    this.lobbyDragVelocity = 0;
    this.swipeTargetX = null;
    this.natureDragStartX = null;
    this.natureDragSteer = 0;
    this.hero.group.position.set(0, 0.005, 0);
    this.hero.group.rotation.set(0, 0, 0);
    this.callouts = [];
    this.calloutTimers.clear();

    for (const c of this.trafficPool) {
      c.active = false;
      c.group.visible = false;
    }
    for (const rv of this.rivals) {
      rv.rig.group.visible = false;
    }
    this.pushHud();
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['close', 'chase', 'far', 'high', 'low', 'hood'];
    const labels: Record<CameraMode, string> = {
      close: 'БЛИЗКО',
      chase: 'СРЕДНИЙ',
      far: 'ДАЛЕКО',
      high: 'СВЕРХУ',
      low: 'НИЗКИЙ',
      hood: 'КАПОТ',
    };
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    if (this.phase === 'playing') {
      this.pushCallout(labels[this.cameraMode], 'КАМЕРА', 'cyan');
    }
    this.pushHud();
    return this.cameraMode;
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.pushHud();
    return next;
  }

  public getStats(): PersistedStats {
    return {
      ...this.stats,
      upgrades: { ...this.stats.upgrades },
      missions: { ...this.stats.missions },
    };
  }

  public setGameMode(mode: GameMode): void {
    this.gameMode = mode;
    this.stats.selectedMode = mode;
    savePersistedStats(this.stats);
    this.pushHud();
  }

  public upgradeCarPart(carId: CarId, key: UpgradeKey): boolean {
    const current: CarUpgrades = getCarUpgrades(this.stats, carId);
    const level = current[key];
    const cost = getUpgradeCost(key, level);
    if (cost === null || this.stats.credits < cost) return false;
    const nextUp: CarUpgrades = { ...current, [key]: level + 1 };
    this.stats = {
      ...this.stats,
      credits: this.stats.credits - cost,
      upgrades: { ...this.stats.upgrades, [carId]: nextUp },
    };
    savePersistedStats(this.stats);
    this.audio.unlock();
    this.audio.playNearMiss(Math.min(6, level + 2));
    this.carSwapPop = 0.85;
    this.pushHud();
    return true;
  }

  public claimMission(missionId: string): boolean {
    const def = MISSION_DEFS.find((m) => m.id === missionId);
    const st = this.stats.missions[missionId];
    if (!def || !st || st.claimed || st.progress < def.target) return false;
    this.stats = {
      ...this.stats,
      credits: this.stats.credits + def.reward,
      gems: this.stats.gems + 25,
      missions: {
        ...this.stats.missions,
        [missionId]: { ...st, claimed: true },
      },
    };
    savePersistedStats(this.stats);
    this.audio.unlock();
    this.audio.playNearMiss(5);
    this.pushHud();
    return true;
  }

  public claimDailyReward(): boolean {
    const today = getTodayKey();
    if (this.stats.lastDailyClaim === today) return false;
    this.stats = {
      ...this.stats,
      credits: this.stats.credits + 1500,
      gems: this.stats.gems + 75,
      lastDailyClaim: today,
    };
    savePersistedStats(this.stats);
    this.audio.unlock();
    this.audio.playNearMiss(6);
    this.pushHud();
    return true;
  }

  public spinDailyWheel(): { label: string; credits: number; gems: number } | null {
    const today = getTodayKey();
    if (this.stats.lastSpinDate === today) return null;
    const prizes = [
      { label: '+800 ¥', credits: 800, gems: 0 },
      { label: '+50 💎', credits: 0, gems: 50 },
      { label: '+1 500 ¥', credits: 1500, gems: 0 },
      { label: '+100 💎', credits: 0, gems: 100 },
      { label: '+2 500 ¥', credits: 2500, gems: 25 },
      { label: '+1 200 ¥', credits: 1200, gems: 15 },
    ];
    const prize = prizes[Math.floor(Math.random() * prizes.length)];
    this.stats = {
      ...this.stats,
      credits: this.stats.credits + prize.credits,
      gems: this.stats.gems + prize.gems,
      lastSpinDate: today,
    };
    savePersistedStats(this.stats);
    this.audio.unlock();
    this.audio.playNearMiss(5);
    this.pushHud();
    return prize;
  }

  public setControlMode(mode: ControlMode): void {
    this.controlMode = mode;
    this.swipeTargetX = null;
    this.stats.controlMode = mode;
    savePersistedStats(this.stats);
  }

  public getControlMode(): ControlMode {
    return this.controlMode;
  }

  public togglePause(): boolean {
    if (this.phase !== 'playing') return false;
    this.isPaused = !this.isPaused;
    this.pushHud();
    return this.isPaused;
  }

  public setPaused(paused: boolean): void {
    if (this.phase !== 'playing') return;
    this.isPaused = paused;
    this.pushHud();
  }

  public setTouchControls(steer: number, nitro: boolean, brake: boolean, gas = false): void {
    this.touchSteer = steer;
    this.touchNitro = nitro;
    this.touchBrake = brake;
    this.touchGas = gas;
  }

  public onCanvasPointerDown(clientX: number): void {
    this.audio.unlock();
    this.pointerLastX = clientX;
    this.natureDragStartX = clientX;
    this.natureDragSteer = 0;
    if (this.phase === 'playing') {
      this.swipeTargetX = this.playerX;
    }
  }

  public onCanvasPointerMove(clientX: number): void {
    if (this.pointerLastX === null) return;
    const dx = clientX - this.pointerLastX;
    this.pointerLastX = clientX;
    if (this.phase === 'lobby') {
      this.lobbyAngle -= dx * 0.0085;
      this.lobbyDragVelocity = -dx * 0.035;
    } else if (this.phase === 'playing') {
      const width = this.container.clientWidth || window.innerWidth;
      if (this.gameMode === 'nature') {
        const startX = this.natureDragStartX ?? clientX;
        // Virtual steering wheel drag: pull left/right & hold to keep turning in 360°!
        this.natureDragSteer = THREE.MathUtils.clamp((clientX - startX) / Math.max(58, width * 0.13), -1, 1);
      } else {
        // Smooth 1:1 relative lane drag on Tokyo expressway
        const sensitivity = (HALF_DRIVE_WIDTH * 2.15) / Math.max(260, width * 0.72);
        const base = this.swipeTargetX ?? this.playerX;
        this.swipeTargetX = THREE.MathUtils.clamp(base + dx * sensitivity, -HALF_DRIVE_WIDTH, HALF_DRIVE_WIDTH);
      }
    }
  }

  public onCanvasPointerUp(): void {
    this.pointerLastX = null;
    this.swipeTargetX = null;
    this.natureDragStartX = null;
    this.natureDragSteer = 0;
  }

  public triggerResize(): void {
    this.handleResize();
  }

  public getGraphicsSettings(): GraphicsSettings {
    return { ...this.graphics };
  }

  public getValleyDials(): ValleyDials {
    return { ...this.valleyDials };
  }

  public setValleyDials(next: ValleyDials): void {
    this.valleyDials = { ...next };
    this.natureEnv?.applyDials(this.valleyDials);
    if (this.gameMode === 'nature' && this.phase === 'playing') {
      const fog = this.scene.fog as THREE.FogExp2;
      fog.density = 0.00085 + this.valleyDials.aerial * 0.00055;
      if (this.bloomPass) {
        this.bloomPass.enabled = this.valleyDials.bloom > 0.02;
        this.bloomPass.strength = 0.06 + this.valleyDials.bloom * 0.46;
      }
      if (this.colorGradePass) {
        const v = this.valleyDials.vignette;
        const u = this.colorGradePass.uniforms;
        u.uVignette.value = 0.08 + v * 0.56;
        u.uGrain.value = 0.08 + v * 0.65;
        u.uShadowTint.value.set(1.0 - v * 0.08, 1.0 - v * 0.02, 1.0 + v * 0.12);
        u.uHighlightTint.value.set(1.0 + v * 0.1, 1.0 + v * 0.02, 1.0 - v * 0.08);
      }
    }
  }

  public applyGraphicsSettings(next: GraphicsSettings): void {
    const presetChanged = next.colorGradePreset !== this.graphics.colorGradePreset;
    const qualityChanged = next.qualityPreset !== this.graphics.qualityPreset;
    if (qualityChanged) {
      this.adaptiveScale = 1.0;
      this.adaptiveTimer = 0;
    }
    const prevDpr = this.renderer.getPixelRatio();
    this.graphics = { ...next };
    saveGraphicsSettings(this.graphics);

    const q = QUALITY_PRESETS[next.qualityPreset];
    if (!this.isSoftwareGl) {
      const mobileCap = detectMobileDevice() ? Math.min(q.pixelRatioCap, 1.85) : q.pixelRatioCap;
      const nextDpr = Math.max(1.0, Math.min(window.devicePixelRatio, mobileCap) * this.adaptiveScale);
      this.renderer.setPixelRatio(nextDpr);
      if (this.composer && Math.abs(nextDpr - prevDpr) > 0.01) {
        this.composer.setPixelRatio(nextDpr);
        this.handleResize();
      }
      this.renderer.shadowMap.enabled = q.shadows;
      this.keyLight.castShadow = q.shadows;
    }
    this.renderer.toneMappingExposure = next.exposure;

    if (this.bloomPass) {
      this.bloomPass.enabled = next.bloom;
      this.bloomPass.strength = next.bloomStrength;
    }

    this.env.setPlanarReflections(next.planarReflections, q.planarScale || 0.5);
    this.env.setVolumetricLights(next.volumetricLights);
    this.hero.setVolumetricVisible(next.volumetricLights && this.phase !== 'lobby');
    this.env.setRainEnabled(next.rain, q.rainDensity);

    const grade = COLOR_GRADE_PRESETS[next.colorGradePreset];
    if (this.colorGradePass) {
      const u = this.colorGradePass.uniforms;
      u.uEnabled.value = next.colorGrading ? 1.0 : 0.0;
      u.uSSR.value = next.ssr ? 1.0 : 0.0;
      u.uAO.value = next.ambientOcclusion ? 1.0 : 0.0;
      u.uMotionBlur.value = next.motionBlur ? 1.0 : 0.0;
      u.uRaindrops.value = next.cameraRaindrops ? 1.0 : 0.0;
      u.uShadowTint.value.set(...grade.shadowTint);
      u.uHighlightTint.value.set(...grade.highlightTint);
      u.uContrast.value = grade.contrast;
      u.uSaturation.value = grade.saturation;
      u.uBrightness.value = grade.brightness;
      u.uVignette.value = grade.vignette;
    }

    (this.scene.background as THREE.Color).setHex(grade.fogHex);
    (this.scene.fog as THREE.FogExp2).color.setHex(grade.fogHex);
    this.env.skyMaterial.uniforms.uTopColor.value.setHex(grade.skyTopHex);
    this.env.skyMaterial.uniforms.uHorizonColor.value.setHex(grade.skyHorizonHex);
    this.env.skyMaterial.uniforms.uGlowColor.value.setHex(
      next.colorGradePreset === 'noir' ? 0x8b2c68 : next.colorGradePreset === 'dusk' ? 0x994a2d : 0x1f3a68
    );
    this.keyLight.color.setHex(grade.keyLightHex);
    this.hemiLight.color.setHex(grade.hemiSkyHex);
    this.hemiLight.groundColor.setHex(grade.hemiGroundHex);

    if (presetChanged) {
      this.bakeCityReflections();
    }
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const dpr = this.renderer.getPixelRatio();
    this.renderer.setSize(width, height);
    if (this.composer) this.composer.setSize(width, height);
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.floor(width * 0.5), Math.floor(height * 0.5));
    }
    if (this.colorGradePass) {
      this.colorGradePass.uniforms.uResolution.value.set(Math.max(1, width * dpr), Math.max(1, height * dpr));
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);

    if (e.code === 'KeyC' && this.phase === 'playing') {
      this.cycleCamera();
    } else if (e.code === 'KeyM') {
      this.toggleMute();
    } else if (e.code === 'Enter') {
      if (this.phase === 'lobby' || this.phase === 'gameover') this.startGame();
    } else if (e.code === 'Space' && this.phase === 'gameover') {
      this.startGame();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private pushCallout(text: string, bonus: string, tone: 'amber' | 'cyan' | 'red'): void {
    const id = this.calloutSeq++;
    this.callouts.push({ id, text, bonus, tone });
    if (this.callouts.length > 3) {
      const removed = this.callouts.shift();
      if (removed) this.calloutTimers.delete(removed.id);
    }
    this.calloutTimers.set(id, 1.05);
  }

  private getGearAndRpm(speedKmh: number): { gear: number; rpmRatio: number } {
    const thresholds = [0, 58, 108, 158, 212, 268, 365];
    let gear = 1;
    for (let i = 1; i < thresholds.length - 1; i++) {
      if (speedKmh >= thresholds[i]) gear = i + 1;
    }
    const low = thresholds[gear - 1];
    const high = thresholds[gear];
    return {
      gear,
      rpmRatio: THREE.MathUtils.clamp((speedKmh - low) / (high - low), 0.14, 0.99),
    };
  }

  private spawnTrafficWave(): void {
    const inactive = this.trafficPool.filter((c) => !c.active);
    if (inactive.length === 0) return;

    const difficulty = Math.min(1, this.distanceM / 4500);
    const farCars = this.trafficPool.filter((c) => c.active && c.group.position.z < -215);
    const occupiedLanes = new Set<number>(farCars.map((c) => c.targetLane));

    const availableLanes: number[] = [];
    for (let l = 0; l < LANE_COUNT; l++) {
      if (!occupiedLanes.has(l)) availableLanes.push(l);
    }
    if (availableLanes.length <= 1) return;

    const carsToSpawn = Math.random() < 0.35 + difficulty * 0.35 && availableLanes.length >= 3 ? 2 : 1;
    for (let i = 0; i < carsToSpawn; i++) {
      const car = inactive[i];
      if (!car) break;
      const pickIdx = Math.floor(Math.random() * availableLanes.length);
      const lane = availableLanes.splice(pickIdx, 1)[0];
      const baseTrafficSpeed = 21 + Math.random() * 14 + (lane === 0 || lane === 1 ? 4 : -2);
      const z = -265 - i * (9 + Math.random() * 14);
      this.activateTrafficCar(car, lane, z, baseTrafficSpeed);
    }

    this.spawnCooldown = THREE.MathUtils.lerp(1.08, 0.42, difficulty) + Math.random() * 0.25;
  }

  private updateOpenWorldGameplay(dt: number): void {
    const baseSpec = getCarSpec(this.selectedCarId).physics;
    const up = getCarUpgrades(this.stats, this.selectedCarId);

    const maxSpeedMs = baseSpec.maxSpeedMs * 0.85 + up.engine * 3.4;
    const nitroBoostMs = baseSpec.nitroBoostMs * 0.88 + up.turbo * 3.2;

    let steerInput = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steerInput -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steerInput += 1;
    if (Math.abs(this.touchSteer) > 0.02) {
      steerInput = this.touchSteer;
    } else if (steerInput === 0 && Math.abs(this.natureDragSteer) > 0.02) {
      steerInput = this.natureDragSteer;
    }

    const gasHeld = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchGas;
    const brakeHeld = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchBrake;
    const nitroHeld = this.keys.has('Space') || this.touchNitro;

    this.isBraking = brakeHeld && !nitroHeld && this.speedMs > 1.5;
    this.isNitroActive = nitroHeld && this.nitro > 0.04;
    this.isGasActive = gasHeld && !brakeHeld;

    const natureEnv = this.natureEnv;
    if (!natureEnv) return;
    const onRoad = natureEnv.isOnRoad(this.worldX, this.worldZ);
    const surfaceGrip = onRoad ? 1.0 : 0.82;

    if (this.isNitroActive) {
      this.targetSpeedMs = nitroBoostMs * (onRoad ? 1.0 : 0.92);
      this.nitro = Math.max(0, this.nitro - dt * Math.max(0.08, baseSpec.nitroDrainRate * 0.85));
    } else if (brakeHeld) {
      this.targetSpeedMs = this.speedMs > 3.5 ? 0 : -14;
    } else if (gasHeld) {
      this.targetSpeedMs = maxSpeedMs * (onRoad ? 1.0 : 0.88);
    } else {
      // Gentle scenic cruise so the player effortlessly glides through the valley
      this.targetSpeedMs = this.speedMs < -1 ? 0 : 14;
    }

    const accelLambda = this.isNitroActive
      ? 2.8
      : brakeHeld
        ? 3.8 + up.brakes * 0.45
        : gasHeld
          ? 2.0 + up.turbo * 0.22
          : 1.25;
    this.speedMs = THREE.MathUtils.damp(this.speedMs, this.targetSpeedMs, accelLambda, dt);
    this.raceTimeSec += dt;

    if (!this.isNitroActive) {
      this.nitro = Math.min(1, this.nitro + dt * 0.045);
    }

    this.smoothSteer = THREE.MathUtils.damp(this.smoothSteer, steerInput, 11.5, dt);
    const absSpd = Math.abs(this.speedMs);
    const turnScale = THREE.MathUtils.clamp(absSpd / 10, 0.45, 1.0) * (this.speedMs >= -0.2 ? 1 : -1);
    const turnRate = (onRoad ? 1.9 : 2.1) + up.tires * 0.08;
    const highSpdDamp = THREE.MathUtils.lerp(1.0, 0.62, THREE.MathUtils.clamp(absSpd / 75, 0, 1));
    this.worldYaw -= this.smoothSteer * turnRate * turnScale * highSpdDamp * dt;

    // Fun drift slide angle (looser off-road!)
    const targetDrift = -this.smoothSteer * (onRoad ? 0.14 : 0.24) * THREE.MathUtils.clamp(absSpd / 28, 0, 1);
    this.driftAngle = THREE.MathUtils.damp(this.driftAngle, targetDrift, 6.5, dt);
    this.isDrifting = Math.abs(this.driftAngle) > 0.085 && absSpd > 14;

    const fwdX = -Math.sin(this.worldYaw);
    const fwdZ = -Math.cos(this.worldYaw);
    let nextX = this.worldX + fwdX * this.speedMs * dt;
    let nextZ = this.worldZ + fwdZ * this.speedMs * dt;

    // Soft outer valley mountain boundary (car never exits terrain mesh!)
    const maxR = OPEN_WORLD_HALF - 16;
    const distFromCenter = Math.hypot(nextX, nextZ);
    if (distFromCenter > maxR) {
      const s = maxR / distFromCenter;
      nextX *= s;
      nextZ *= s;
      this.speedMs *= 0.985;
    }

    // Soft shoreline guard around the central mirror lake (center: 2, -4, rx: 54, rz: 34)
    const lakeCx = 2;
    const lakeCz = -4;
    const lakeRx = 54;
    const lakeRz = 34;
    const lx = (nextX - lakeCx) / lakeRx;
    const lz = (nextZ - lakeCz) / lakeRz;
    const lakeNorm = Math.hypot(lx, lz);
    if (lakeNorm < 0.99 && lakeNorm > 0.0005) {
      const push = 0.99 / lakeNorm;
      nextX = lakeCx + lx * push * lakeRx;
      nextZ = lakeCz + lz * push * lakeRz;
      this.speedMs *= 0.96;
    }

    // Solid landmark collision slide (castle, pagoda, thatched village houses)
    const carRadius = 1.85;
    for (let i = 0; i < natureEnv.solidColliders.length; i++) {
      const c = natureEnv.solidColliders[i];
      const dx = nextX - c.x;
      const dz = nextZ - c.z;
      const d = Math.hypot(dx, dz);
      const minD = c.radius + carRadius;
      if (d < minD && d > 0.001) {
        const push = minD / d;
        nextX = c.x + dx * push;
        nextZ = c.z + dz * push;
        this.speedMs *= 0.85;
      }
    }

    // Dynamic knock-down tree collisions: trees fall away in the impact direction!
    const treeHit = natureEnv.checkTreeCollision(nextX, nextZ, this.speedMs, fwdX, fwdZ);
    if (treeHit.hit) {
      this.speedMs *= treeHit.speedFactor;
      this.screenShake = Math.max(this.screenShake, 0.35);
      this.score += 120;
      this.pushCallout('ДЕРЕВО СБИТО!', '+120', 'amber');
    }

    const stepDist = Math.hypot(nextX - this.worldX, nextZ - this.worldZ);
    this.worldX = nextX;
    this.worldZ = nextZ;
    this.distanceM += stepDist;
    this.score += stepDist * (this.isDrifting ? 1.8 : 0.6) * (onRoad ? 1.0 : 1.15);
    if (this.isDrifting) {
      this.driftPoints += Math.round(dt * 120 * Math.abs(this.driftAngle) * 4);
      this.runDriftPoints += Math.round(dt * 80);
    } else if (this.driftPoints > 0) {
      this.driftPoints = 0;
    }
    this.playerVx = this.smoothSteer * 11 * surfaceGrip;

    // Smooth terrain slope pitch & subtle body roll from height differences around car
    const hAhead = natureEnv.getGroundHeight(this.worldX + fwdX * 2.2, this.worldZ + fwdZ * 2.2);
    const hBehind = natureEnv.getGroundHeight(this.worldX - fwdX * 2.2, this.worldZ - fwdZ * 2.2);
    const targetPitch = Math.atan2(hAhead - hBehind, 4.4);
    const rightX = Math.cos(this.worldYaw);
    const rightZ = -Math.sin(this.worldYaw);
    const hRight = natureEnv.getGroundHeight(this.worldX + rightX * 1.1, this.worldZ + rightZ * 1.1);
    const hLeft = natureEnv.getGroundHeight(this.worldX - rightX * 1.1, this.worldZ - rightZ * 1.1);
    const terrainRoll = Math.atan2(hRight - hLeft, 2.2) * 0.7;
    const cornerRoll = this.smoothSteer * THREE.MathUtils.clamp(absSpd / 55, 0, 1) * 0.045;
    this.worldPitch = THREE.MathUtils.damp(this.worldPitch, targetPitch, 7.5, dt);
    this.worldRoll = THREE.MathUtils.damp(this.worldRoll, terrainRoll + cornerRoll, 7.5, dt);
  }

  private updateGameplay(dt: number): void {
    if (this.gameMode === 'nature') {
      this.updateOpenWorldGameplay(dt);
      return;
    }
    const baseSpec = getCarSpec(this.selectedCarId).physics;
    const up = getCarUpgrades(this.stats, this.selectedCarId);
    const isStorm = this.gameMode === 'storm';

    // Real upgrade bonuses directly affecting driving feel & top speed!
    const spec = {
      ...baseSpec,
      maxSpeedMs: baseSpec.maxSpeedMs + up.engine * 3.8,
      cruiseBonusMs: baseSpec.cruiseBonusMs + up.engine * 2.2,
      accelRate: baseSpec.accelRate + up.turbo * 0.28,
      nitroBoostMs: baseSpec.nitroBoostMs + up.turbo * 3.2 + up.engine * 2.0,
      nitroDrainRate: Math.max(0.08, baseSpec.nitroDrainRate - up.turbo * 0.012),
      lateralAgility: (baseSpec.lateralAgility + up.tires * 1.15) * (isStorm ? 0.94 : 1.0),
    };

    let steerInput = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steerInput -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steerInput += 1;
    if (Math.abs(this.touchSteer) > 0.02) {
      steerInput = this.touchSteer;
      this.swipeTargetX = null; // buttons/keyboard take crisp priority
    } else if (steerInput !== 0) {
      this.swipeTargetX = null;
    }

    const gasHeld = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchGas;
    const brakeHeld = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchBrake;
    const nitroHeld = this.keys.has('Space') || this.touchNitro;

    this.isBraking = brakeHeld && !nitroHeld;
    this.isNitroActive = nitroHeld && this.nitro > 0.04;
    this.isGasActive = gasHeld && !this.isBraking;

    const progression = Math.min(1, this.distanceM / 5500);
    const cruiseBase = 48 + spec.cruiseBonusMs + progression * 28;

    if (this.isNitroActive) {
      this.targetSpeedMs = spec.nitroBoostMs;
      this.nitro = Math.max(0, this.nitro - dt * spec.nitroDrainRate);
    } else if (this.isBraking) {
      this.targetSpeedMs = 22;
    } else if (this.isGasActive) {
      this.targetSpeedMs = Math.min(spec.maxSpeedMs - 2, cruiseBase + 22);
    } else {
      this.targetSpeedMs = Math.max(36, cruiseBase - 6);
    }

    const brakeStrength = 4.8 + up.brakes * 0.65;
    const accelRate = this.isNitroActive
      ? spec.accelRate * 1.95
      : this.isBraking
        ? brakeStrength
        : this.isGasActive
          ? spec.accelRate * 1.25
          : spec.accelRate * 0.72;
    this.speedMs = THREE.MathUtils.damp(this.speedMs, this.targetSpeedMs, accelRate, dt);
    this.raceTimeSec += dt;

    if (!this.isNitroActive) {
      this.nitro = Math.min(1, this.nitro + dt * 0.018);
    }

    // Smoothly ramp steering input so button/key taps carve silky fluid curves instead of snapping
    this.smoothSteer = THREE.MathUtils.damp(this.smoothSteer, steerInput, 9.5, dt);

    // Crisp, silky-smooth lane-weaving physics (zero snappy twitch!)
    if (this.swipeTargetX !== null) {
      // Direct 1:1 smooth thumb tracking
      const nextX = THREE.MathUtils.damp(this.playerX, this.swipeTargetX, 13.5 + up.tires * 0.9, dt);
      const rawVx = THREE.MathUtils.clamp((nextX - this.playerX) / Math.max(0.001, dt), -24, 24);
      this.playerVx = THREE.MathUtils.damp(this.playerVx, rawVx, 12, dt);
      this.playerX = nextX;
    } else {
      const maxLatSpeed = spec.lateralAgility + (this.speedMs / 95) * 3.8 + (this.isBraking ? 1.8 : 0);
      const targetVx = this.smoothSteer * maxLatSpeed;
      const gripScale = isStorm ? 0.84 : 1.0;
      const gripLambda =
        (Math.abs(steerInput) > 0.01
          ? this.isBraking ? 9.5 : 11.5 + up.tires * 0.65
          : this.isBraking ? 10.5 + up.brakes * 0.7 : 13.5) * gripScale;
      this.playerVx = THREE.MathUtils.damp(this.playerVx, targetVx, gripLambda, dt);
      this.playerX += this.playerVx * dt;

      // Subtle lane-center assist when idle so quick weaves land squarely in lane
      if (steerInput === 0 && !this.isBraking && Math.abs(this.playerVx) < 3.0) {
        let nearest = LANE_CENTERS[0];
        let minDist = Math.abs(this.playerX - nearest);
        for (let i = 1; i < LANE_CENTERS.length; i++) {
          const d = Math.abs(this.playerX - LANE_CENTERS[i]);
          if (d < minDist) {
            minDist = d;
            nearest = LANE_CENTERS[i];
          }
        }
        if (minDist < 0.9) {
          this.playerX = THREE.MathUtils.damp(this.playerX, nearest, 2.0, dt);
        }
      }
    }

    // Silky-smooth progressive yaw / slip angle when turning or drifting
    const targetSlip = THREE.MathUtils.clamp(
      -this.playerVx * (this.isBraking ? 0.014 : isStorm ? 0.013 : 0.0095),
      -0.21,
      0.21
    );
    this.driftAngle = THREE.MathUtils.damp(this.driftAngle, targetSlip, 7.2, dt);

    const speedKmh = this.speedMs * 3.6;
    this.isDrifting = Math.abs(this.playerVx) > 8.0 && speedKmh > 110;

    if (this.isDrifting) {
      const earned = Math.round(Math.abs(this.playerVx) * dt * 16);
      this.driftPoints += earned;
      this.runDriftPoints += earned;
      this.score += earned;
      this.nitro = Math.min(1, this.nitro + dt * 0.045);
    } else if (this.driftPoints > 120) {
      this.pushCallout('ДРИФТ!', `+${this.driftPoints}`, 'cyan');
      this.driftPoints = 0;
    } else {
      this.driftPoints = 0;
    }

    if (speedKmh >= 250) {
      this.highSpeedDistM += this.speedMs * dt;
    }

    // Spawn billowing drift tire smoke & persistent dark skidmarks under rear wheels
    if ((this.isDrifting || this.isBraking) && speedKmh > 70) {
      this.driftSmokeAccum += dt;
      this.skidAccum += dt;
      const rearOffsets = [-0.9, 0.9];
      if (this.driftSmokeAccum > 0.032) {
        this.driftSmokeAccum = 0;
        for (const ox of rearOffsets) {
          this.env.spawnSmoke(
            this.playerX + ox,
            0.22,
            1.45,
            -this.playerVx * 0.16,
            1.1,
            this.isDrifting ? 0xe2e8f0 : 0x94a3b8,
            this.isDrifting ? 0.92 : 0.62
          );
        }
      }
      if (this.skidAccum > 0.025) {
        this.skidAccum = 0;
        for (const ox of rearOffsets) {
          this.env.spawnSkidMark(this.playerX + ox, 1.4, this.driftAngle);
        }
      }
    }

    // Wet road water spray plumes behind tires at high speed when rain is active
    if (this.graphics.rain && speedKmh > 135) {
      this.splashAccum += dt;
      if (this.splashAccum > 0.055) {
        this.splashAccum = 0;
        const side = Math.random() < 0.5 ? -0.92 : 0.92;
        this.env.spawnSmoke(this.playerX + side, 0.16, 1.6, side * 1.4, 1.4, 0xbae6fd, 0.56);
      }
    }

    if (Math.abs(this.playerX) > HALF_DRIVE_WIDTH) {
      const side = Math.sign(this.playerX);
      this.playerX = side * HALF_DRIVE_WIDTH;
      this.playerVx = -side * 1.4;
      this.speedMs *= 0.985;
      this.screenShake = Math.max(this.screenShake, 0.22);
      this.env.triggerSparks(this.playerX + side * 0.95, 0.45, 0.5, 0xfbbf24, 6);
    }

    this.distanceM += this.speedMs * dt;
    this.score += Math.round(this.speedMs * dt * 2.2 * (this.isNitroActive ? 1.5 : 1.0));

    // Mode-specific finish triggers (Time Attack countdown / Rival Duel distance)
    if (this.gameMode === 'time') {
      this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
      if (this.timeLeftSec <= 0) {
        this.finishRun('Время вышло', true);
        return;
      }
    } else if (this.gameMode === 'duel' && this.distanceM >= this.duelTargetM) {
      const won = this.getPositionRank() === 1;
      this.finishRun(won ? 'Финиш первым!' : `Финиш · место P${this.getPositionRank()}`, won);
      return;
    }

    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.comboTimer = 0;
      }
    }
  }

  private updateRivals(dt: number): void {
    if (this.phase !== 'playing') return;

    for (const rv of this.rivals) {
      // Smart AI dodging of civilian traffic cars ahead
      rv.aiTimer -= dt;
      if (rv.aiTimer <= 0) {
        rv.aiTimer = 0.28;
        let blocked = false;
        for (const c of this.trafficPool) {
          if (!c.active) continue;
          const sameLane = Math.abs(c.group.position.x - LANE_CENTERS[rv.targetLane]) < 1.8;
          const aheadDist = rv.z - c.group.position.z;
          if (sameLane && aheadDist > 0 && aheadDist < 34) {
            blocked = true;
            break;
          }
        }
        if (blocked) {
          const candidates = [rv.targetLane - 1, rv.targetLane + 1].filter(
            (l) => l >= 0 && l < LANE_COUNT
          );
          for (const cand of candidates) {
            const safe = !this.trafficPool.some(
              (c) =>
                c.active &&
                Math.abs(c.group.position.x - LANE_CENTERS[cand]) < 2.0 &&
                Math.abs(c.group.position.z - rv.z) < 20
            );
            if (safe) {
              rv.targetLane = cand;
              break;
            }
          }
        }
      }

      const targetX = LANE_CENTERS[rv.targetLane];
      const dx = targetX - rv.x;
      rv.x += Math.sign(dx) * Math.min(Math.abs(dx), 8.2 * dt);

      // Keep competitive rubber-band pacing so rivals stay fun to battle
      const rubberBand = rv.z > 40 ? 12 : rv.z < -130 ? -10 : 0;
      const desiredSpeed = rv.baseSpeedMs + Math.min(20, this.distanceM / 320) + rubberBand;
      rv.speedMs = THREE.MathUtils.damp(rv.speedMs, desiredSpeed, 2.5, dt);

      rv.z += (this.speedMs - rv.speedMs) * dt;
      rv.rig.group.position.set(rv.x, 0, rv.z);
      rv.rig.group.rotation.y = THREE.MathUtils.damp(rv.rig.group.rotation.y, -Math.sign(dx) * 0.08, 8, dt);
      rv.rig.updateVisuals(dt, this.elapsed, rv.speedMs, Math.sign(dx) * 0.5, false, rv.z > 20);

      // Detect player overtaking a rival racer!
      const nowAhead = rv.z < -2.0;
      if (rv.wasAhead && !nowAhead && Math.abs(rv.x - this.playerX) < 12) {
        this.overtakes += 1;
        const bonus = 850 + Math.round(this.speedMs * 6);
        this.score += bonus;
        this.nitro = Math.min(1, this.nitro + 0.28);
        this.audio.playNearMiss(this.combo + 2);
        this.pushCallout('ОБГОН СОПЕРНИКА!', `+${bonus}`, 'cyan');
        this.env.triggerSparks(rv.x, 0.7, rv.z, 0x38bdf8, 18);
      }
      rv.wasAhead = nowAhead;

      // Recycle rivals smoothly ahead of player after falling far behind
      if (rv.z > 65) {
        rv.z = -185 - Math.random() * 65;
        rv.wasAhead = true;
      }

      // Solid collision check with rival chassis
      if (Math.abs(rv.x - this.playerX) < 1.65 && Math.abs(rv.z) < 4.0) {
        this.triggerCrashText('Контакт с соперником');
        return;
      }
    }
  }

  private updateTraffic(dt: number): void {
    if (this.phase === 'lobby') return;

    this.spawnCooldown -= dt;
    if (this.spawnCooldown <= 0) this.spawnTrafficWave();

    const difficulty = Math.min(1, this.distanceM / 4500);
    const playerHalfW = 0.88;
    const playerHalfL = 2.1;

    for (const car of this.trafficPool) {
      if (!car.active) continue;

      const relSpeed = this.speedMs - car.speedMs;
      car.group.position.z += relSpeed * dt;

      const spin = (car.speedMs / 0.32) * dt;
      for (const w of car.wheels) w.rotation.x -= spin;

      if (
        this.phase === 'playing' &&
        difficulty > 0.2 &&
        car.lane === car.targetLane &&
        car.group.position.z < -65 &&
        car.group.position.z > -150 &&
        Math.random() < dt * 0.08 * difficulty
      ) {
        const dir: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
        const cand = car.lane + dir;
        if (cand >= 0 && cand < LANE_COUNT) {
          const safe = !this.trafficPool.some(
            (other) =>
              other !== car &&
              other.active &&
              (other.lane === cand || other.targetLane === cand) &&
              Math.abs(other.group.position.z - car.group.position.z) < 22
          );
          if (safe) {
            car.targetLane = cand;
            car.signalSide = dir;
            car.laneChangeTimer = 1.4;
          }
        }
      }

      if (car.lane !== car.targetLane) {
        const tx = LANE_CENTERS[car.targetLane];
        const dx = tx - car.group.position.x;
        car.group.position.x += Math.sign(dx) * Math.min(Math.abs(dx), 2.8 * dt);
        car.group.rotation.y = THREE.MathUtils.damp(car.group.rotation.y, -Math.sign(dx) * 0.09, 8, dt);

        const blink = Math.floor(this.elapsed * 7) % 2 === 0;
        car.leftSignalMat.color.setHex(car.signalSide === -1 && blink ? 0xff9f0a : 0x3a2605);
        car.rightSignalMat.color.setHex(car.signalSide === 1 && blink ? 0xff9f0a : 0x3a2605);

        if (Math.abs(dx) < 0.04) {
          car.group.position.x = tx;
          car.lane = car.targetLane;
          car.signalSide = 0;
          car.leftSignalMat.color.setHex(0x3a2605);
          car.rightSignalMat.color.setHex(0x3a2605);
        }
      } else {
        car.group.rotation.y = THREE.MathUtils.damp(car.group.rotation.y, 0, 8, dt);
      }

      if (this.phase === 'playing') {
        const dx = Math.abs(car.group.position.x - this.playerX);
        const dz = Math.abs(car.group.position.z);
        if (dx < playerHalfW + car.halfWidth - 0.16 && dz < playerHalfL + car.halfLength - 0.25) {
          this.triggerCrashText(car.type === 'taxi' ? 'Столкновение с такси' : 'Авария в потоке');
          return;
        }

        if (
          !car.nearMissed &&
          car.group.position.z > 1.2 &&
          car.group.position.z < 7.5 &&
          dx < playerHalfW + car.halfWidth + 1.55
        ) {
          car.nearMissed = true;
          this.onNearMiss(car);
        }
      }

      if (car.group.position.z > 28) {
        car.active = false;
        car.group.visible = false;
      }
    }
  }

  private onNearMiss(car: TrafficCarRig): void {
    this.nearMissCount += 1;
    const now = this.elapsed;
    const rapidDouble = now - this.lastWeaveTime < 1.35;
    this.lastWeaveTime = now;

    this.combo = Math.min(12, this.combo + 1);
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = this.comboDuration;
    this.nitro = Math.min(1, this.nitro + (this.isNitroActive ? 0.08 : 0.19));

    const speedBonus = Math.round(this.speedMs * 3.6);
    const pts = (rapidDouble ? 420 : 250) * this.combo + speedBonus;
    this.score += pts;

    this.audio.playNearMiss(this.combo);
    this.screenShake = Math.max(this.screenShake, 0.11);
    this.env.triggerSparks(
      (this.playerX + car.group.position.x) * 0.5,
      0.55,
      0.8,
      this.isNitroActive ? 0x38bdf8 : 0xf59e0b,
      16
    );

    if (this.isNitroActive) this.pushCallout('НИТРО-ПРОХОД', `+${pts}`, 'cyan');
    else if (rapidDouble) this.pushCallout(`ДВОЙНАЯ ШАШКА x${this.combo}`, `+${pts}`, 'amber');
    else if (this.combo >= 6) this.pushCallout(`МАСТЕР x${this.combo}`, `+${pts}`, 'cyan');
    else this.pushCallout(`БЛИЗКО x${this.combo}`, `+${pts}`, 'amber');
  }

  private triggerCrashText(reason: string): void {
    this.finishRun(reason, false);
  }

  private finishRun(reason: string, isVictory: boolean): void {
    this.phase = 'gameover';
    this.crashReason = reason;
    this.victory = isVictory;
    this.isNitroActive = false;
    this.isDrifting = false;
    if (isVictory) {
      this.audio.playNearMiss(6);
    } else {
      this.screenShake = 0.72;
      this.hitstopTimer = 0.09;
      this.audio.playCrash();
      this.env.triggerSparks(this.playerX, 0.7, -0.8, 0xff5a22, 46);
    }

    const modeDef = GAME_MODES.find((m) => m.id === this.gameMode) ?? GAME_MODES[0];
    const baseReward = Math.round(
      this.score / 28 +
        this.distanceM / 12 +
        this.nearMissCount * 18 +
        this.overtakes * 45 +
        (isVictory ? 280 : 0)
    );
    const earnedCredits = Math.max(40, Math.round(baseReward * modeDef.rewardMult));
    this.lastRewardCredits = earnedCredits;

    const nextMissions = { ...this.stats.missions };
    const bump = (id: string, delta: number) => {
      const def = MISSION_DEFS.find((m) => m.id === id);
      if (!def) return;
      const cur = nextMissions[id] ?? { progress: 0, claimed: false };
      if (cur.claimed) return;
      nextMissions[id] = {
        ...cur,
        progress: Math.min(def.target, Math.round(cur.progress + delta)),
      };
    };
    bump('weaves_12', this.nearMissCount);
    bump('dist_2500', this.distanceM);
    bump('speed_500', this.highSpeedDistM);
    bump('drift_1000', this.runDriftPoints);
    if (this.gameMode === 'duel' && isVictory) bump('win_duel', 1);
    if (this.gameMode === 'storm') bump('storm_1200', this.distanceM);

    const nextStats: PersistedStats = {
      ...this.stats,
      bestScore: Math.max(this.stats.bestScore, Math.round(this.score)),
      bestDistanceM: Math.max(this.stats.bestDistanceM, Math.round(this.distanceM)),
      bestCombo: Math.max(this.stats.bestCombo, this.maxCombo),
      totalWeaves: this.stats.totalWeaves + this.nearMissCount,
      credits: this.stats.credits + earnedCredits,
      missions: nextMissions,
    };
    this.stats = nextStats;
    savePersistedStats(nextStats);
    this.pushHud();
  }

  private updateCamera(dt: number): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const portrait = width / height < 0.80;

    if (this.phase === 'lobby') {
      if (this.pointerLastX === null) {
        this.lobbyAngle += this.lobbyDragVelocity * dt;
        this.lobbyDragVelocity = THREE.MathUtils.damp(this.lobbyDragVelocity, 0, 5.5, dt);
      }
      // Subtle heroic showroom breathing sway around the locked reference angle (drag freely 360°!)
      const sway = this.pointerLastX === null ? Math.sin(this.elapsed * 0.45) * 0.032 : 0;
      this.displayLobbyAngle = THREE.MathUtils.damp(this.displayLobbyAngle, this.lobbyAngle + sway, 6.2, dt);
      const radius = portrait ? 6.65 : 5.55;
      const camY = portrait ? 1.72 : 1.44;
      const lookY = portrait ? 0.56 : 0.72;
      const targetFov = portrait ? 52 : 44;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.set(
        Math.sin(this.displayLobbyAngle) * radius,
        camY,
        Math.cos(this.displayLobbyAngle) * radius
      );
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(portrait ? 0 : -0.15, lookY, 0.25);
      if (this.colorGradePass) {
        this.colorGradePass.uniforms.uTime.value = this.elapsed;
        this.colorGradePass.uniforms.uTunnelFade.value = 0.0;
        this.colorGradePass.uniforms.uSSR.value = 0.0;
        this.colorGradePass.uniforms.uGrain.value = 0.0;
        this.colorGradePass.uniforms.uSpeedBlur.value = 0.0;
        this.colorGradePass.uniforms.uHeat.value = 0.0;
        this.colorGradePass.uniforms.uFlare.value = 0.28;
        this.colorGradePass.uniforms.uDof.value = 0.0;
      }
      return;
    }

    const speedRatio = THREE.MathUtils.clamp((Math.abs(this.speedMs) - 18) / 55, 0, 1);

    if (this.gameMode === 'nature' && this.natureEnv) {
      const groundY = this.natureEnv.getGroundHeight(this.worldX, this.worldZ);
      let camDist = portrait ? 10.6 : 9.1;
      let camH = portrait ? 4.35 : 3.55;
      let lookAhead = 22;
      let lookH = 1.45;
      let baseFov = portrait ? 62 : 56;

      if (this.cameraMode === 'close') {
        camDist = portrait ? 7.7 : 6.75;
        camH = portrait ? 3.2 : 2.6;
        lookAhead = 18;
        baseFov += 4;
      } else if (this.cameraMode === 'far') {
        camDist = portrait ? 14.0 : 12.2;
        camH = portrait ? 5.8 : 4.85;
        lookAhead = 26;
        baseFov -= 2;
      } else if (this.cameraMode === 'high') {
        camDist = portrait ? 14.2 : 12.2;
        camH = portrait ? 9.0 : 7.8;
        lookAhead = 20;
        baseFov -= 4;
      } else if (this.cameraMode === 'low') {
        camDist = 6.9;
        camH = 1.95;
        baseFov += 6;
      } else if (this.cameraMode === 'hood') {
        camDist = -0.35;
        camH = 1.52;
        lookAhead = 30;
        lookH = 1.25;
        baseFov += 8;
      }

      const sinY = Math.sin(this.worldYaw);
      const cosY = Math.cos(this.worldYaw);
      const targetX = this.worldX + sinY * camDist;
      const targetZ = this.worldZ + cosY * camDist;
      const camGround = this.natureEnv.getGroundHeight(targetX, targetZ);
      const midGround = this.natureEnv.getGroundHeight(
        (this.worldX + targetX) * 0.5,
        (this.worldZ + targetZ) * 0.5
      );
      const targetY = Math.max(groundY + camH, camGround + 1.85, midGround + 1.45);

      const targetFov = baseFov + speedRatio * 12 + (this.isNitroActive ? 9 : 0);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }

      const followRate = this.cameraMode === 'hood' ? 18 : 6.4;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetX, followRate, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetY, 6.2, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetZ, followRate, dt);

      if (this.screenShake > 0.005) {
        this.camera.position.x += (Math.random() - 0.5) * this.screenShake;
        this.camera.position.y += (Math.random() - 0.5) * this.screenShake * 0.65;
        this.screenShake = THREE.MathUtils.damp(this.screenShake, 0, 8, dt);
      }

      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(
        this.worldX - sinY * lookAhead,
        groundY + lookH + Math.sin(this.worldPitch) * 3.5,
        this.worldZ - cosY * lookAhead
      );
    } else {
      let targetX = this.playerX * 0.86;
      let targetY = portrait ? 4.4 : 3.6;
      let targetZ = portrait ? 10.6 : 9.1;
      let lookY = 1.25;
      let lookZ = -26;
      let baseFov = portrait ? 62 : 56;

      if (this.cameraMode === 'close') {
        targetY = portrait ? 3.25 : 2.65;
        targetZ = portrait ? 7.65 : 6.75;
        lookY = 1.1;
        lookZ = -24;
        baseFov += 4;
      } else if (this.cameraMode === 'far') {
        targetY = portrait ? 5.6 : 4.75;
        targetZ = portrait ? 13.8 : 11.9;
        lookY = 1.4;
        lookZ = -32;
        baseFov -= 2;
      } else if (this.cameraMode === 'high') {
        targetY = portrait ? 8.6 : 7.4;
        targetZ = portrait ? 13.2 : 11.2;
        lookY = 0.9;
        lookZ = -28;
        baseFov -= 4;
      } else if (this.cameraMode === 'low') {
        targetY = 1.95;
        targetZ = 6.7;
        lookY = 1.05;
        baseFov += 6;
      } else if (this.cameraMode === 'hood') {
        targetX = this.playerX;
        targetY = 1.48;
        targetZ = -0.35;
        lookY = 1.15;
        lookZ = -34;
        baseFov += 8;
      }

      if (this.phase === 'gameover') {
        targetY = 5.4;
        targetZ = 12.0;
        targetX = this.playerX * 0.7 + Math.sin(this.elapsed * 0.8) * 2.2;
      }

      const targetFov = baseFov + speedRatio * 14 + (this.isNitroActive ? 9 : 0);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetX, 6.2, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetY, 6.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetZ, 6.0, dt);

      if (this.screenShake > 0.005) {
        this.camera.position.x += (Math.random() - 0.5) * this.screenShake;
        this.camera.position.y += (Math.random() - 0.5) * this.screenShake * 0.65;
        this.screenShake = THREE.MathUtils.damp(this.screenShake, 0, 8, dt);
      }

      this.camera.lookAt(this.playerX * 0.92, lookY, lookZ);
      this.camera.rotation.z = THREE.MathUtils.damp(
        this.camera.rotation.z,
        -this.playerVx * (this.cameraMode === 'hood' ? 0.0044 : 0.0032),
        5.5,
        dt
      );
    }

    if (this.colorGradePass) {
      const isNature = this.gameMode === 'nature';
      const u = this.colorGradePass.uniforms;
      u.uTime.value = this.elapsed;
      u.uTunnelFade.value = isNature ? 0.0 : this.env.getTunnelFactor();
      u.uSSR.value = !isNature && this.graphics.ssr ? 1.0 : 0.0;
      if (isNature) {
        const v = this.valleyDials.vignette;
        u.uVignette.value = 0.08 + v * 0.56;
        u.uGrain.value = 0.08 + v * 0.65;
        u.uFlare.value = 0.14 + this.valleyDials.bloom * 0.62;
        u.uShadowTint.value.set(1.0 - v * 0.08, 1.0 - v * 0.02, 1.0 + v * 0.12);
        u.uHighlightTint.value.set(1.0 + v * 0.1, 1.0 + v * 0.02, 1.0 - v * 0.08);
      } else {
        u.uGrain.value = 1.0;
        u.uFlare.value = this.graphics.bloom ? 0.9 : 0.25;
      }
      u.uDof.value = this.graphics.ambientOcclusion ? 0.12 : 0.0;
      u.uHeat.value = THREE.MathUtils.damp(
        u.uHeat.value,
        this.isNitroActive ? 1.0 : speedRatio > 0.72 ? 0.35 : 0.0,
        8,
        dt
      );
      this.colorGradePass.uniforms.uSpeedBlur.value = THREE.MathUtils.damp(
        this.colorGradePass.uniforms.uSpeedBlur.value,
        speedRatio * (this.isNitroActive ? 1.55 : 0.85),
        6,
        dt
      );
    }
  }

  private getPositionRank(): number {
    let ahead = 0;
    for (const rv of this.rivals) {
      if (rv.z < 0) ahead += 1;
    }
    return 1 + ahead;
  }

  private pushHud(): void {
    const isNature = this.gameMode === 'nature';
    const speedKmh = Math.round(Math.abs(this.speedMs) * 3.6);
    const { gear, rpmRatio } = this.getGearAndRpm(speedKmh);
    const natureZone = isNature && this.natureEnv ? this.natureEnv.getNearestZoneName(this.worldX, this.worldZ) : null;
    const minimapBlips = this.phase === 'playing' && !isNature
      ? [
          ...this.rivals
            .filter((rv) => rv.z > -150 && rv.z < 18)
            .map((rv) => ({
              xNorm: THREE.MathUtils.clamp(rv.x / HALF_DRIVE_WIDTH, -1, 1),
              zNorm: THREE.MathUtils.clamp(-rv.z / 150, -0.1, 1),
              kind: 'rival' as const,
            })),
          ...this.trafficPool
            .filter((c) => c.active && c.group.position.z > -150 && c.group.position.z < 16)
            .slice(0, 10)
            .map((c) => ({
              xNorm: THREE.MathUtils.clamp(c.group.position.x / HALF_DRIVE_WIDTH, -1, 1),
              zNorm: THREE.MathUtils.clamp(-c.group.position.z / 150, -0.1, 1),
              kind: 'traffic' as const,
            })),
        ]
      : [];

    this.onHudUpdate({
      phase: this.phase,
      isPaused: this.isPaused,
      selectedCarId: this.selectedCarId,
      gameMode: this.gameMode,
      timeLeftSec: Math.ceil(this.timeLeftSec),
      raceTimeSec: this.raceTimeSec,
      duelTargetM: this.duelTargetM,
      victory: this.victory,
      lastRewardCredits: this.lastRewardCredits,
      credits: this.stats.credits,
      gems: this.stats.gems,
      ...(() => {
        const p = getPlayerProgress(this.stats);
        return { playerLevel: p.level, playerXpPct: p.xpPct };
      })(),
      dailyClaimAvailable: this.stats.lastDailyClaim !== getTodayKey(),
      spinAvailable: this.stats.lastSpinDate !== getTodayKey(),
      claimableMissions: countClaimableMissions(this.stats),
      speedKmh,
      gear: this.speedMs < -0.5 ? 0 : gear,
      rpmRatio,
      score: Math.round(this.score),
      bestScore: Math.max(this.stats.bestScore, Math.round(this.score)),
      distanceM: Math.round(this.distanceM),
      bestDistanceM: Math.max(this.stats.bestDistanceM, Math.round(this.distanceM)),
      combo: this.combo,
      maxCombo: Math.max(this.maxCombo, this.combo),
      comboTimer: this.combo > 1 ? THREE.MathUtils.clamp(this.comboTimer / this.comboDuration, 0, 1) : 0,
      nearMissCount: this.nearMissCount,
      totalWeaves: this.stats.totalWeaves + (this.phase === 'playing' ? this.nearMissCount : 0),
      nitro: this.nitro,
      isNitroActive: this.isNitroActive,
      isBraking: this.isBraking,
      isGasActive: this.isGasActive,
      isDrifting: this.isDrifting,
      driftPoints: this.driftPoints,
      position: this.getPositionRank(),
      totalRacers: this.rivals.length + 1,
      overtakes: this.overtakes,
      districtName: natureZone ? natureZone.name : TOKYO_DISTRICTS[this.districtIndex].name,
      nextDistrictName: natureZone ? natureZone.nextName : TOKYO_DISTRICTS[(this.districtIndex + 1) % TOKYO_DISTRICTS.length].name,
      districtIndex: natureZone ? natureZone.zoneIdx : this.districtIndex,
      districtProgress: natureZone ? natureZone.progress : (this.distanceM % 280) / 280,
      fps: Math.round(this.fpsSamples),
      crashReason: this.crashReason,
      cameraMode: this.cameraMode,
      muted: this.audio.isMuted(),
      isSoftwareGl: this.isSoftwareGl,
      playerXNorm: THREE.MathUtils.clamp(this.playerX / HALF_DRIVE_WIDTH, -1, 1),
      minimapBlips,
      openWorld: isNature
        ? {
            xNorm: THREE.MathUtils.clamp(this.worldX / (OPEN_WORLD_HALF - 16), -1, 1),
            zNorm: THREE.MathUtils.clamp(this.worldZ / (OPEN_WORLD_HALF - 16), -1, 1),
            headingRad: this.worldYaw,
          }
        : undefined,
      callouts: [...this.callouts],
    });
  }

  private updateDistrictAtmosphere(dt: number): void {
    const districtLength = 280;
    if (this.gameMode === 'nature' && this.natureEnv) {
      const zone = this.natureEnv.getNearestZoneName(this.worldX, this.worldZ);
      if (zone.zoneIdx !== this.districtIndex) {
        this.districtIndex = zone.zoneIdx;
        this.pushCallout(NATURE_ZONES[zone.zoneIdx].toUpperCase(), 'ОТКРЫТЫЙ МИР', 'amber');
      }
      // Golden-hour pink sunset sky driven smoothly by valleyDials.goldenHour
      const gh = this.valleyDials.goldenHour;
      const k = Math.min(1, dt * 1.4);
      this.tmpColor.setHex(0x6d7fa8).lerp(this.tmpColorB.setHex(0x4b4e7c), gh);
      this.natureEnv.skyMaterial.uniforms.uTopColor.value.lerp(this.tmpColor, k);

      this.tmpColor.setHex(0xc4b8c8).lerp(this.tmpColorB.setHex(0xf1a8a4), gh);
      this.natureEnv.skyMaterial.uniforms.uHorizonColor.value.lerp(this.tmpColor, k);

      this.tmpColor.setHex(0x9a8fa8).lerp(this.tmpColorB.setHex(0xefa4a0), gh);
      (this.scene.fog as THREE.FogExp2).color.lerp(this.tmpColor, k * 0.65);
      (this.scene.background as THREE.Color).lerp(this.tmpColor, k * 0.65);

      this.tmpColor.setHex(0xf0dfd0).lerp(this.tmpColorB.setHex(0xffd0a1), gh);
      this.natureEnv.skyMaterial.uniforms.uGlowColor.value.lerp(this.tmpColor, k);
      return;
    }

    const nextIdx = Math.floor(this.distanceM / districtLength) % TOKYO_DISTRICTS.length;
    if (nextIdx !== this.districtIndex) {
      this.districtIndex = nextIdx;
      this.bakeCityReflections();
      this.pushCallout(TOKYO_DISTRICTS[nextIdx].name.toUpperCase(), 'НОВЫЙ РАЙОН', 'cyan');
    }
    const d = TOKYO_DISTRICTS[this.districtIndex];
    const k = Math.min(1, dt * 0.85);
    const fog = this.scene.fog as THREE.FogExp2;
    this.tmpColor.setHex(d.fogHex);
    fog.color.lerp(this.tmpColor, k);
    (this.scene.background as THREE.Color).lerp(this.tmpColor, k);

    this.tmpColor.setHex(d.skyTopHex);
    this.env.skyMaterial.uniforms.uTopColor.value.lerp(this.tmpColor, k);
    this.tmpColor.setHex(d.skyHorizonHex);
    this.env.skyMaterial.uniforms.uHorizonColor.value.lerp(this.tmpColor, k);
    this.tmpColor.setHex(d.skyGlowHex);
    this.env.skyMaterial.uniforms.uGlowColor.value.lerp(this.tmpColor, k);

    this.tmpColor.setHex(d.keyLightHex);
    this.keyLight.color.lerp(this.tmpColor, k);
    this.tmpColor.setHex(d.hemiSkyHex);
    this.hemiLight.color.lerp(this.tmpColor, k);
    this.tmpColor.setHex(d.hemiGroundHex);
    this.hemiLight.groundColor.lerp(this.tmpColor, k);

    this.env.setDistrictTint(d.lampWarmHex, d.lampCoolHex, k, this.districtIndex);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    // Real FPS cap (30 / 60 / 90 FPS) for smooth Android battery & thermal pacing
    const minFrameMs = 1000 / Math.max(30, this.graphics.targetFps || 60);
    if (!this.isSoftwareGl && this.graphics.targetFps < 90 && now - this.lastFrameTime < minFrameMs - 1.5) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }
    this.lastFrameTime = now;
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += rawDt;

    // Smooth FPS estimator + gentle adaptive resolution guard on GPU devices
    const instFps = Math.min(144, 1 / rawDt);
    this.fpsSamples = this.fpsSamples * 0.92 + instFps * 0.08;
    if (!this.isSoftwareGl && this.phase === 'playing') {
      this.adaptiveTimer += rawDt;
      if (this.adaptiveTimer > 1.3) {
        this.adaptiveTimer = 0;
        const q = QUALITY_PRESETS[this.graphics.qualityPreset];
        let nextScale = this.adaptiveScale;
        if (this.fpsSamples < 34 && nextScale > 0.85) {
          nextScale = Math.max(0.85, nextScale - 0.06);
        } else if (this.fpsSamples > 52 && nextScale < 1.0) {
          nextScale = Math.min(1.0, nextScale + 0.05);
        }
        if (Math.abs(nextScale - this.adaptiveScale) > 0.01) {
          this.adaptiveScale = nextScale;
          const mobileCap = detectMobileDevice() ? Math.min(q.pixelRatioCap, 1.85) : q.pixelRatioCap;
          const nextDpr = Math.max(1.0, Math.min(window.devicePixelRatio, mobileCap) * this.adaptiveScale);
          this.renderer.setPixelRatio(nextDpr);
          if (this.composer) {
            this.composer.setPixelRatio(nextDpr);
            this.handleResize();
          }
        }
      }
    }

    const dt = this.hitstopTimer > 0 ? rawDt * 0.2 : rawDt;
    if (this.hitstopTimer > 0) this.hitstopTimer -= rawDt;

    if (this.callouts.length > 0) {
      let changed = false;
      this.callouts = this.callouts.filter((item) => {
        const rem = (this.calloutTimers.get(item.id) ?? 0) - rawDt;
        if (rem <= 0) {
          this.calloutTimers.delete(item.id);
          changed = true;
          return false;
        }
        this.calloutTimers.set(item.id, rem);
        return true;
      });
      if (changed) this.pushHud();
    }

    if (this.carSwapPop > 0.005) {
      this.carSwapPop = THREE.MathUtils.damp(this.carSwapPop, 0, 12, rawDt);
      const s = 1 + Math.sin(this.carSwapPop * Math.PI) * 0.045;
      this.hero.group.scale.set(s, s, s);
    } else {
      this.hero.group.scale.set(1, 1, 1);
    }

    if (this.phase === 'lobby') {
      this.hero.group.position.set(0, 0.005, 0);
      this.hero.group.rotation.set(0, 0, 0);
      this.hero.updateVisuals(dt, this.elapsed, 0, 0, false, false);
      this.turntableRingMat.color.setHex(this.activeFinish.accentHex);
    } else if (this.phase === 'playing') {
      if (!this.isPaused) {
        this.updateGameplay(dt);
        this.updateDistrictAtmosphere(dt);
        const steerNorm = THREE.MathUtils.clamp(this.playerVx / 14, -1, 1);
        if (this.gameMode === 'nature' && this.natureEnv) {
          const groundY = Math.max(this.natureEnv.getGroundHeight(this.worldX, this.worldZ) + 0.04, -0.3);
          this.hero.group.position.set(this.worldX, groundY, this.worldZ);
          this.hero.group.rotation.order = 'YXZ';
          this.hero.group.rotation.set(this.worldPitch, this.worldYaw + this.driftAngle, this.worldRoll);
          this.hero.updateVisuals(dt, this.elapsed, Math.abs(this.speedMs), steerNorm, this.isBraking, this.isNitroActive, this.isGasActive);
          this.natureEnv.update(dt, this.elapsed, this.worldX, this.worldZ);
        } else {
          this.hero.group.position.set(this.playerX, 0, 0);
          this.hero.group.rotation.set(0, this.driftAngle, 0);
          this.hero.updateVisuals(dt, this.elapsed, this.speedMs, steerNorm, this.isBraking, this.isNitroActive, this.isGasActive);
          this.env.update(dt, this.elapsed, this.speedMs);
          this.updateTraffic(dt);
          this.updateRivals(dt);
        }
      }
    } else {
      this.speedMs = THREE.MathUtils.damp(this.speedMs, 0, 2.2, dt);
      this.playerVx = THREE.MathUtils.damp(this.playerVx, 0, 6, dt);
      this.hero.group.position.x = this.playerX;
      this.hero.updateVisuals(dt, this.elapsed, this.speedMs, 0, true, false);
      this.env.update(dt, this.elapsed, this.speedMs);
      this.updateTraffic(dt);
    }

    this.updateCamera(rawDt);

    const speedKmh = this.speedMs * 3.6;
    const { gear, rpmRatio } = this.getGearAndRpm(speedKmh);
    this.audio.update(
      speedKmh,
      rpmRatio,
      gear,
      this.phase === 'playing',
      this.isNitroActive,
      this.graphics.rain,
      getCarSpec(this.selectedCarId).physics.enginePitch
    );

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (now - this.lastHudPush > 60) {
      this.lastHudPush = now;
      this.pushHud();
    }

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.calloutTimers.clear();
    this.audio.dispose();
    this.garage.dispose();
    this.garageShowcaseCar?.dispose();
    this.env.dispose();
    this.natureEnv?.dispose();
    this.natureTex?.dispose();
    this.hero.dispose();
    this.rivals.forEach((rv) => rv.rig.dispose());
    this.trafficPool.forEach((c) => {
      c.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material.dispose();
        }
      });
    });
    this.disposeTextures.forEach((fn) => fn());
    this.envRenderTarget?.dispose();
    this.cubeRenderTarget?.dispose();
    this.pmremGenerator.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
