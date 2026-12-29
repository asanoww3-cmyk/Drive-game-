import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createSkyDomeMaterial } from './shaders';
import {
  JapaneseNatureTextureSet,
  RoadPBRTextures,
  SakuraTextureSet,
  SurfacePBRTextures,
} from './textures';
import { DEFAULT_VALLEY_DIALS, ValleyDials } from './valleyTypes';
import { createValleyMaterialTextures } from './valleyTextures';

export interface OpenWorldLandmark {
  name: string;
  x: number;
  z: number;
  radius: number;
}

export interface TreeCollisionResult {
  hit: boolean;
  speedFactor: number;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export interface SolidCollider {
  x: number;
  z: number;
  radius: number;
}

export interface JapaneseNatureEnvironment {
  group: THREE.Group;
  skyMaterial: THREE.ShaderMaterial;
  worldHalfSize: number;
  landmarks: OpenWorldLandmark[];
  solidColliders: SolidCollider[];
  getGroundHeight: (x: number, z: number) => number;
  getNearestZoneName: (x: number, z: number) => { name: string; nextName: string; progress: number; zoneIdx: number };
  isOnRoad: (x: number, z: number) => boolean;
  isInLake: (x: number, z: number) => boolean;
  checkTreeCollision: (x: number, z: number, speedMs: number, fwdX: number, fwdZ: number) => TreeCollisionResult;
  applyDials: (dials: ValleyDials) => void;
  update: (dt: number, time: number, playerX: number, playerZ: number) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

export const NATURE_ZONES = [
  'Долина сакуры',
  'Деревня у озера',
  'Замок Химеджи',
  'Пагода и Фудзи',
  'Водопад скал',
];

export const OPEN_WORLD_HALF = 320; // 640m × 640m drivable Japanese valley + vast outer horizon!
const GRID_SIZE = 128; // 128x128 heightfield shared identically by mesh, erosion & physics!
const TERRAIN_SPAN = 720; // covers -360..+360

const LAKE_CENTER_X = 2;
const LAKE_CENTER_Z = -4;
const LAKE_RX = 54;
const LAKE_RZ = 34;
const WATER_Y = -0.35;

export function getRoadCenterDist(x: number, z: number): number {
  const rx = 136;
  const rz = 112;
  const theta = Math.atan2(z, x);
  const wobble = Math.sin(theta * 3) * 14 + Math.cos(theta * 2) * 10;
  const targetR = Math.hypot(Math.cos(theta) * rx, Math.sin(theta) * rz) + wobble;
  const dist = Math.hypot(x, z);
  return Math.abs(dist - targetR);
}

export function getLakeEllipseDist(x: number, z: number): number {
  return Math.hypot((x - LAKE_CENTER_X) / LAKE_RX, (z - LAKE_CENTER_Z) / LAKE_RZ);
}

/**
 * Generates the base terrain elevation including steep castle/pagoda cliffs,
 * flat building plots, clear raised stone banks around the lake, and flat scenic road!
 */
function baseTerrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const lakeD = getLakeEllipseDist(x, z);
  const roadDist = getRoadCenterDist(x, z);

  // Rolling meadow valley floor
  const rolling =
    Math.sin(x * 0.015) * Math.cos(z * 0.017) * 2.4 +
    Math.sin(x * 0.031 + z * 0.024) * 1.1 +
    Math.cos(x * 0.012 - z * 0.015) * 1.4;

  // Dramatic cliff wall rising behind the lake (north side -Z) between pagoda & castle
  const backRidge =
    z < -30
      ? THREE.MathUtils.clamp((-30 - z) / 56, 0, 1.3) *
        (22 + Math.sin(x * 0.06) * 4.5 + Math.cos(x * 0.11 + z * 0.05) * 2.8)
      : 0;

  // Outer amphitheater mountain rim near world border so terrain never drops off into void
  const rim = r > 225 ? Math.pow((r - 225) / 135, 1.7) * 32 : 0;

  // Lake basin depression with clear stone banks rising above WATER_Y
  let h = 1.6 + rolling * 0.65 + backRidge + rim;
  if (lakeD < 1.18) {
    const bankT = THREE.MathUtils.clamp((lakeD - 0.88) / 0.30, 0, 1);
    const smoothBank = bankT * bankT * (3 - 2 * bankT);
    h = THREE.MathUtils.lerp(-2.8, Math.max(1.4, h), smoothBank);
  }

  // Keep scenic paved road smoothly contoured
  const roadFlatten = THREE.MathUtils.clamp(roadDist / 16, 0, 1);
  if (lakeD > 1.15) {
    h = THREE.MathUtils.lerp(1.75 + Math.max(0, rim * 0.25), h, roadFlatten);
  }

  // Carve flat waterfall gully right between pagoda (-68, -48) and castle (+76, -54)
  const wfDistX = Math.abs(x - 4);
  if (z < -32 && z > -108 && wfDistX < 18) {
    const wfBlend = 1 - wfDistX / 18;
    const stepH = THREE.MathUtils.clamp((-32 - z) / 52, 0, 1) * 20;
    h = THREE.MathUtils.lerp(h, stepH + 0.5, wfBlend * 0.68);
  }

  // Flat elevated rocky hill plot for 5-tier Castle (+76, -54)
  const castleD = Math.hypot((x - 76) / 34, (z + 54) / 28);
  if (castleD < 1.55) {
    const t = THREE.MathUtils.clamp((castleD - 0.65) / 0.9, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    h = THREE.MathUtils.lerp(18.5, h, smooth);
  }

  // Flat stone terrace plot for 5-story Red Pagoda (-68, -48)
  const pagodaD = Math.hypot((x + 68) / 26, (z + 48) / 24);
  if (pagodaD < 1.5) {
    const t = THREE.MathUtils.clamp((pagodaD - 0.62) / 0.88, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    h = THREE.MathUtils.lerp(9.8, h, smooth);
  }

  // Flat raised stone terraces for thatched village houses (foreground left & right banks)
  const housePlots = [
    { x: -46, z: 22, r: 16, y: 2.2 },
    { x: -64, z: 4, r: 15, y: 2.8 },
    { x: 54, z: 20, r: 16, y: 2.3 },
    { x: 68, z: -2, r: 15, y: 3.1 },
    { x: -14, z: 36, r: 12, y: 1.5 }, // torii platform plot cleanly above water
  ];
  for (const p of housePlots) {
    const d = Math.hypot(x - p.x, z - p.z) / p.r;
    if (d < 1.45) {
      const t = THREE.MathUtils.clamp((d - 0.72) / 0.73, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      h = THREE.MathUtils.lerp(p.y, h, smooth);
    }
  }

  return h;
}

/**
 * Real droplet hydraulic erosion simulation carving natural gullies into the steep
 * cliffs under the castle & behind the lake while preserving flat building plots!
 */
function runHydraulicErosion(height: Float32Array, size: number, droplets = 2200): void {
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const sampleBilinear = (px: number, pz: number) => {
    const x0 = Math.floor(px);
    const z0 = Math.floor(pz);
    const fx = px - x0;
    const fz = pz - z0;
    const i00 = z0 * size + x0;
    const h00 = height[i00];
    const h10 = height[i00 + 1];
    const h01 = height[i00 + size];
    const h11 = height[i00 + size + 1];
    const gx = (h10 - h00) * (1 - fz) + (h11 - h01) * fz;
    const gz = (h01 - h00) * (1 - fx) + (h11 - h10) * fx;
    const h = h00 * (1 - fx) * (1 - fz) + h10 * fx * (1 - fz) + h01 * (1 - fx) * fz + h11 * fx * fz;
    return { h, gx, gz };
  };

  const protectMask = (wx: number, wz: number): number => {
    // Keep castle top, pagoda terrace, torii platform, village houses & lake flat!
    if (Math.hypot((wx - 76) / 20, (wz + 54) / 17) < 1) return 0;
    if (Math.hypot((wx + 68) / 16, (wz + 48) / 15) < 1) return 0;
    if (Math.hypot(wx + 14, wz - 36) < 10) return 0;
    if (getRoadCenterDist(wx, wz) < 11) return 0;
    if (getLakeEllipseDist(wx, wz) < 0.95) return 0;
    return 1;
  };

  for (let d = 0; d < droplets; d++) {
    // Bias droplets heavily onto the steep cliffs behind the lake & under the castle!
    let px = (d % 3 === 0 ? 0.56 + rnd() * 0.28 : 0.2 + rnd() * 0.6) * (size - 4) + 2;
    let pz = (d % 2 === 0 ? 0.20 + rnd() * 0.25 : 0.12 + rnd() * 0.42) * (size - 4) + 2;
    let dirX = 0;
    let dirZ = 0;
    let speed = 1;
    let water = 1;
    let sediment = 0;

    for (let step = 0; step < 26; step++) {
      if (px < 2 || px >= size - 3 || pz < 2 || pz >= size - 3) break;
      const wx = (px / (size - 1) - 0.5) * TERRAIN_SPAN;
      const wz = (pz / (size - 1) - 0.5) * TERRAIN_SPAN;
      const mask = protectMask(wx, wz);

      const { h, gx, gz } = sampleBilinear(px, pz);
      dirX = dirX * 0.35 - gx * 0.65;
      dirZ = dirZ * 0.35 - gz * 0.65;
      const len = Math.hypot(dirX, dirZ);
      if (len < 0.0001) break;
      dirX /= len;
      dirZ /= len;

      const nx = px + dirX;
      const nz = pz + dirZ;
      if (nx < 2 || nx >= size - 3 || nz < 2 || nz >= size - 3) break;
      const nh = sampleBilinear(nx, nz).h;
      const diff = nh - h;

      const capacity = Math.max(-diff * speed * water * 2.4, 0.02);
      const cellX = Math.floor(px);
      const cellZ = Math.floor(pz);
      const idx = cellZ * size + cellX;

      if (sediment > capacity || diff > 0) {
        const deposit = (diff > 0 ? Math.min(diff, sediment) : (sediment - capacity) * 0.28) * mask;
        sediment -= deposit;
        height[idx] += deposit * 0.5;
        height[idx + 1] += deposit * 0.25;
        height[idx + size] += deposit * 0.25;
      } else {
        const erode = Math.min((capacity - sediment) * 0.22, -diff * 0.85) * mask;
        height[idx] -= erode * 0.55;
        height[idx + 1] -= erode * 0.15;
        height[idx - 1] -= erode * 0.15;
        height[idx + size] -= erode * 0.15;
        sediment += erode;
      }

      speed = Math.sqrt(Math.max(0.01, speed * speed - diff));
      water *= 0.96;
      px = nx;
      pz = nz;
    }
  }
}

interface CollidableTree {
  x: number;
  z: number;
  radius: number;
  group: THREE.Group;
  fallen: boolean;
  fallAngle: number;
  fallVel: number;
  fallAxisX: number;
  fallAxisZ: number;
  baseRotZ: number;
}

export function createJapaneseNatureEnvironment(
  _roadTextures: RoadPBRTextures,
  natureTex: JapaneseNatureTextureSet,
  sakuraTex: SakuraTextureSet,
  mountainTex: SurfacePBRTextures,
  isSoftwareGl = false
): JapaneseNatureEnvironment {
  const group = new THREE.Group();
  const valleyTex = createValleyMaterialTextures(4);
  const currentDials: ValleyDials = { ...DEFAULT_VALLEY_DIALS };
  const solidColliders: SolidCollider[] = [];
  const collidableTrees: CollidableTree[] = [];

  let seed = 2026;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // --- 1. Build & Hydraulically Erode Shared Heightfield (EXACT match for physics & mesh!) ---
  const baseHeights = new Float32Array(GRID_SIZE * GRID_SIZE);
  const erodedHeights = new Float32Array(GRID_SIZE * GRID_SIZE);
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    const wz = (gz / (GRID_SIZE - 1) - 0.5) * TERRAIN_SPAN;
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const wx = (gx / (GRID_SIZE - 1) - 0.5) * TERRAIN_SPAN;
      const h = baseTerrainHeight(wx, wz);
      baseHeights[gz * GRID_SIZE + gx] = h;
      erodedHeights[gz * GRID_SIZE + gx] = h;
    }
  }
  runHydraulicErosion(erodedHeights, GRID_SIZE, 2400);

  // Exact bilinear heightfield lookup so the car wheels ALWAYS sit flush on the rendered triangles!
  const getGroundHeight = (x: number, z: number): number => {
    const u = THREE.MathUtils.clamp((x / TERRAIN_SPAN + 0.5) * (GRID_SIZE - 1), 0, GRID_SIZE - 1.001);
    const v = THREE.MathUtils.clamp((z / TERRAIN_SPAN + 0.5) * (GRID_SIZE - 1), 0, GRID_SIZE - 1.001);
    const x0 = Math.floor(u);
    const z0 = Math.floor(v);
    const fx = u - x0;
    const fz = v - z0;
    const e = currentDials.erosion;
    const sample = (ix: number, iz: number) => {
      const i = iz * GRID_SIZE + ix;
      return baseHeights[i] * (1 - e) + erodedHeights[i] * e;
    };
    const h00 = sample(x0, z0);
    const h10 = sample(x0 + 1, z0);
    const h01 = sample(x0, z0 + 1);
    const h11 = sample(x0 + 1, z0 + 1);
    return h00 * (1 - fx) * (1 - fz) + h10 * fx * (1 - fz) + h01 * (1 - fx) * fz + h11 * fx * fz;
  };

  const landmarks: OpenWorldLandmark[] = [
    { name: 'Долина сакуры', x: 0, z: 98, radius: 75 },
    { name: 'Деревня у озера', x: -14, z: 36, radius: 60 },
    { name: 'Замок Химеджи', x: 76, z: -54, radius: 75 },
    { name: 'Пагода и Фудзи', x: -68, z: -48, radius: 75 },
    { name: 'Водопад скал', x: 4, z: -54, radius: 65 },
  ];

  // --- 2. Open Pink Golden-Hour Sky Dome + Soft Drifting Clouds (Top third open sky!) ---
  const skyMaterial = createSkyDomeMaterial();
  skyMaterial.uniforms.uTopColor.value.setHex(0x4b4e7c);
  skyMaterial.uniforms.uHorizonColor.value.setHex(0xf1a8a4);
  skyMaterial.uniforms.uGlowColor.value.setHex(0xffd0a1);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1180, 32, 20), skyMaterial);
  group.add(skyDome);

  // Low Warm Golden-Hour Sun Disc peeking cleanly above the valley horizon
  const sunGroup = new THREE.Group();
  sunGroup.position.set(165, 92, -620);
  sunGroup.add(
    new THREE.Mesh(
      new THREE.CircleGeometry(32, 32),
      new THREE.MeshBasicMaterial({ color: 0xffe8c2, fog: false, toneMapped: false })
    )
  );
  const sunHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffa67a,
    transparent: true,
    opacity: 0.32,
    fog: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sunHalo = new THREE.Mesh(new THREE.CircleGeometry(130, 32), sunHaloMat);
  sunHalo.position.z = -1;
  sunGroup.add(sunHalo);
  group.add(sunGroup);

  const cloudMat = new THREE.MeshBasicMaterial({
    map: valleyTex.cloudSoft,
    transparent: true,
    opacity: 0.72,
    fog: false,
    depthWrite: false,
  });
  const cloudGeo = new THREE.PlaneGeometry(190, 62);
  const clouds: THREE.Mesh[] = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const c = new THREE.Mesh(cloudGeo, cloudMat);
    const rad = 540 + (i % 3) * 80;
    c.position.set(Math.sin(a) * rad, 130 + (i % 4) * 28, Math.cos(a) * rad);
    c.lookAt(0, c.position.y, 0);
    c.scale.set(0.85 + rnd() * 0.9, 0.75 + rnd() * 0.65, 1);
    group.add(c);
    clouds.push(c);
  }

  // --- 3. Aerial Perspective Monumental Mount Fuji (behind Pagoda on the LEFT!) + Hazy Hills ---
  const fujiMat = new THREE.MeshStandardMaterial({
    map: natureTex.fujiSlope.albedo,
    normalMap: natureTex.fujiSlope.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.92,
    metalness: 0.02,
    color: 0xf4dce0,
    fog: true,
  });
  const fujiGeo = new THREE.ConeGeometry(240, 178, 60, 12, false);
  const fp = fujiGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i);
    const y = fp.getY(i);
    const z = fp.getZ(i);
    const t = (y + 89) / 178;
    const flare = 1 + (1 - t) * (1 - t) * 0.52;
    const ridge = Math.sin(Math.atan2(z, x) * 11) * 6.5 * (1 - t * 0.6);
    const flatTop = Math.min(y, 72);
    fp.setXYZ(i, x * flare + Math.cos(Math.atan2(z, x)) * ridge, flatTop, z * flare + Math.sin(Math.atan2(z, x)) * ridge);
  }
  fujiGeo.computeVertexNormals();
  const fuji = new THREE.Mesh(fujiGeo, fujiMat);
  fuji.position.set(-140, 68, -560);
  group.add(fuji);

  // Soft hazy pink-blue mountain mist skirt at Fuji's foot for deep aerial perspective
  const fujiHazeMat = new THREE.MeshBasicMaterial({
    color: 0xf1b7bc,
    transparent: true,
    opacity: 0.34,
    fog: false,
    depthWrite: false,
  });
  const fujiHaze = new THREE.Mesh(new THREE.PlaneGeometry(580, 130), fujiHazeMat);
  fujiHaze.position.set(-125, 32, -410);
  group.add(fujiHaze);

  // Layered misty hills encircling ALL 360° (vast seamless Japan horizon!)
  const distantMtnMat = new THREE.MeshStandardMaterial({
    map: mountainTex.albedo,
    normalMap: mountainTex.normal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    color: 0x5c687a,
    roughness: 0.94,
    metalness: 0.02,
  });
  const mtnGeo = new THREE.ConeGeometry(120, 96, 14);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const dist = 420 + (i % 3) * 75 + rnd() * 50;
    const m = new THREE.Mesh(mtnGeo, distantMtnMat);
    const sc = 0.95 + rnd() * 1.15;
    m.scale.set(sc * 1.65, sc * 0.85, sc * 1.35);
    m.position.set(Math.sin(a) * dist, 18 * sc - 14, Math.cos(a) * dist);
    m.rotation.y = rnd() * Math.PI;
    group.add(m);
  }

  // Huge endless ground skirt extending out to 1400m so the player NEVER sees a world edge or void!
  const outerSkirt = new THREE.Mesh(
    new THREE.RingGeometry(330, 1100, 48),
    new THREE.MeshBasicMaterial({ color: 0x62735c })
  );
  outerSkirt.rotation.x = -Math.PI / 2;
  outerSkirt.position.y = 4.2;
  group.add(outerSkirt);

  // --- 4. Eroded Terrain Mesh (Exact 128×128 Heightfield + Multi-Biome PBR + Stone Cliff Face!) ---
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SPAN, TERRAIN_SPAN, GRID_SIZE - 1, GRID_SIZE - 1);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const tColors = new Float32Array(tPos.count * 3);
  const tmpCol = new THREE.Color();

  const updateTerrainGeometry = () => {
    const e = currentDials.erosion;
    for (let i = 0; i < tPos.count; i++) {
      const h = baseHeights[i] * (1 - e) + erodedHeights[i] * e;
      tPos.setY(i, h);
    }
    tPos.needsUpdate = true;
    terrainGeo.computeVertexNormals();
    const norm = terrainGeo.attributes.normal;
    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vy = tPos.getY(i);
      const vz = tPos.getZ(i);
      const ny = norm.getY(i); // slope indicator: < 0.82 = steep cliff!
      const lakeD = getLakeEllipseDist(vx, vz);
      const patch = Math.sin(vx * 0.048) * Math.cos(vz * 0.044) * 0.5 + 0.5;
      if (lakeD < 0.96) {
        tmpCol.setHex(0x526b6e); // deep wet riverbed stones
      } else if (lakeD < 1.18) {
        tmpCol.setHex(0xb8afa0); // crisp pale stone banks above water
      } else if (ny < 0.82 || (vz < -26 && vy > 6.5)) {
        // Eroded grey rocky cliffside under the castle & behind waterfall
        tmpCol.setHex(patch > 0.5 ? 0x8a8e8a : 0x6f756a);
      } else if (vx > 45 && vz > 25) {
        tmpCol.setHex(patch > 0.5 ? 0xd9a078 : 0xc08a66); // warm fallen autumn maple carpet
      } else if (Math.abs(vx) < 75 && vz > 50) {
        tmpCol.setHex(patch > 0.55 ? 0xdcc4ce : 0xb5cf9d); // sakura petal-dusted spring meadow
      } else {
        tmpCol.setHex(patch > 0.5 ? 0xaed28f : 0x8cb47a); // sunlit mossy valley meadow
      }
      tColors[i * 3] = tmpCol.r;
      tColors[i * 3 + 1] = tmpCol.g;
      tColors[i * 3 + 2] = tmpCol.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
  };
  updateTerrainGeometry();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: natureTex.forestGround.albedo,
    normalMap: natureTex.forestGround.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: natureTex.forestGround.roughness,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // --- 5. Fresnel Mirror-Reflective Lake Kawaguchiko (Real Reflector + Moving Ripple Overlay!) ---
  const lakeGeo = new THREE.CircleGeometry(1, 56);
  lakeGeo.rotateX(-Math.PI / 2);
  let lakeReflector: Reflector | null = null;
  if (!isSoftwareGl) {
    lakeReflector = new Reflector(lakeGeo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x8aa8b8,
    });
    lakeReflector.position.set(LAKE_CENTER_X, WATER_Y - 0.04, LAKE_CENTER_Z);
    lakeReflector.scale.set(LAKE_RX, 1, LAKE_RZ);
    group.add(lakeReflector);
  }
  const lakeMat = new THREE.MeshStandardMaterial({
    color: 0x165a6e,
    normalMap: natureTex.waterNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    emissive: 0x0b354c,
    emissiveIntensity: 0.28,
    roughness: 0.09,
    metalness: 0.9,
    transparent: true,
    opacity: isSoftwareGl ? 0.92 : 0.42, // lets live Fresnel Reflector mirror gate, castle & lanterns!
  });
  const lakeSurface = new THREE.Mesh(lakeGeo, lakeMat);
  lakeSurface.position.set(LAKE_CENTER_X, WATER_Y, LAKE_CENTER_Z);
  lakeSurface.scale.set(LAKE_RX, 1, LAKE_RZ);
  group.add(lakeSurface);

  // --- 6. Smooth, Dark, Glare-Free Winding Scenic Asphalt Loop Road ---
  const roadSegs = 148;
  const roadHalfW = 7.2;
  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];
  const dashVerts: number[] = [];
  const dashIndices: number[] = [];

  const getRoadPoint = (i: number) => {
    const theta = (i / roadSegs) * Math.PI * 2;
    const rx = 136;
    const rz = 112;
    const wobble = Math.sin(theta * 3) * 14 + Math.cos(theta * 2) * 10;
    const r = Math.hypot(Math.cos(theta) * rx, Math.sin(theta) * rz) + wobble;
    const px = Math.cos(theta) * r;
    const pz = Math.sin(theta) * r;
    return { x: px, y: getGroundHeight(px, pz) + 0.1, z: pz };
  };
  for (let i = 0; i <= roadSegs; i++) {
    const p = getRoadPoint(i % roadSegs);
    const pNext = getRoadPoint((i + 1) % roadSegs);
    const tx = pNext.x - p.x;
    const tz = pNext.z - p.z;
    const len = Math.max(0.001, Math.hypot(tx, tz));
    const nx = -tz / len;
    const nz = tx / len;
    const lx = p.x - nx * roadHalfW;
    const lz = p.z - nz * roadHalfW;
    const rxp = p.x + nx * roadHalfW;
    const rzp = p.z + nz * roadHalfW;
    const ly = getGroundHeight(lx, lz) + 0.08;
    const ry = getGroundHeight(rxp, rzp) + 0.08;
    roadVerts.push(lx, Math.max(p.y, ly), lz);
    roadVerts.push(rxp, Math.max(p.y, ry), rzp);
    roadUvs.push(0, i * 0.45);
    roadUvs.push(1, i * 0.45);
    if (i % 2 === 0 && i < roadSegs) {
      const b = dashVerts.length / 3;
      const my = Math.max(p.y, ly, ry) + 0.03;
      const mny = pNext.y + 0.03;
      dashVerts.push(p.x - nx * 0.13, my, p.z - nz * 0.13);
      dashVerts.push(p.x + nx * 0.13, my, p.z + nz * 0.13);
      dashVerts.push(pNext.x - nx * 0.13, mny, pNext.z - nz * 0.13);
      dashVerts.push(pNext.x + nx * 0.13, mny, pNext.z + nz * 0.13);
      dashIndices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    if (i < roadSegs) {
      const a = i * 2;
      roadIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();
  const darkRoadMat = new THREE.MeshStandardMaterial({
    color: 0x9aa2b0,
    map: natureTex.darkAsphalt.albedo,
    normalMap: natureTex.darkAsphalt.normal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: natureTex.darkAsphalt.roughness,
    roughness: 0.84,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const roadMesh = new THREE.Mesh(roadGeo, darkRoadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const dashGeo = new THREE.BufferGeometry();
  dashGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashVerts, 3));
  dashGeo.setIndex(dashIndices);
  dashGeo.computeVertexNormals();
  group.add(new THREE.Mesh(dashGeo, new THREE.MeshBasicMaterial({ color: 0xceb88a, transparent: true, opacity: 0.62 })));

  // --- 7. Shared Realistic PBR Materials (with Surface Imperfections!) ---
  const stoneWallMat = new THREE.MeshStandardMaterial({
    map: valleyTex.stoneWall.albedo,
    normalMap: valleyTex.stoneWall.normal,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: valleyTex.stoneWall.roughness,
    roughness: 0.92,
    metalness: 0.04,
  });
  const copperTileMat = new THREE.MeshStandardMaterial({
    map: valleyTex.copperTile.albedo,
    normalMap: valleyTex.copperTile.normal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: valleyTex.copperTile.roughness,
    roughness: 0.62,
    metalness: 0.34,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    map: valleyTex.plaster.albedo,
    normalMap: valleyTex.plaster.normal,
    roughnessMap: valleyTex.plaster.roughness,
    roughness: 0.88,
    metalness: 0.02,
  });
  const thatchMat = new THREE.MeshStandardMaterial({
    map: valleyTex.thatch.albedo,
    normalMap: valleyTex.thatch.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: valleyTex.thatch.roughness,
    roughness: 0.96,
  });
  const toriiMat = new THREE.MeshStandardMaterial({
    map: natureTex.toriiLacquer.albedo,
    normalMap: natureTex.toriiLacquer.normal,
    roughnessMap: natureTex.toriiLacquer.roughness,
    roughness: 0.48,
    metalness: 0.14,
  });
  const cedarMat = new THREE.MeshStandardMaterial({
    map: natureTex.woodDeck.albedo,
    normalMap: natureTex.woodDeck.normal,
    roughnessMap: natureTex.woodDeck.roughness,
    color: 0x5c4230,
    roughness: 0.84,
  });
  const blackLacquerMat = new THREE.MeshStandardMaterial({ color: 0x16171c, roughness: 0.46, metalness: 0.18 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf7c948,
    roughness: 0.22,
    metalness: 0.95,
    emissive: 0x6b4208,
    emissiveIntensity: 0.22,
  });
  const lanternGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd27d, toneMapped: false });
  const stoneStepMat = new THREE.MeshStandardMaterial({
    map: natureTex.shrineStone.albedo,
    normalMap: natureTex.shrineStone.normal,
    roughnessMap: natureTex.shrineStone.roughness,
    roughness: 0.9,
  });

  // --- 8. FIVE-TIER JAPANESE CASTLE (Right Hilltop +76, -54) ---
  const castle = new THREE.Group();
  const cY = getGroundHeight(76, -54);
  castle.position.set(76, cY - 0.5, -54);
  castle.rotation.y = -0.35;

  // Battered stone base (ishigaki — wider at bottom, sloping inward upward!)
  const ishigaki = new THREE.Mesh(new THREE.CylinderGeometry(11.8, 16.5, 9.5, 4), stoneWallMat);
  ishigaki.rotation.y = Math.PI / 4;
  ishigaki.position.y = 4.6;
  ishigaki.castShadow = true;
  ishigaki.receiveShadow = true;
  castle.add(ishigaki);

  // Soft AO collar beneath base
  const buildCurvedRoof = (w: number, d: number, h: number, mat: THREE.Material): THREE.Group => {
    const r = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h, 4), mat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    roof.castShadow = true;
    r.add(roof);
    // Upturned corner eaves accent strips
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 1.1), mat);
        corner.position.set(sx * w * 0.5, -h * 0.42, sz * d * 0.5);
        corner.rotation.set(sz * -0.22, 0, sx * 0.22);
        r.add(corner);
      }
    }
    return r;
  };

  for (let tier = 0; tier < 5; tier++) {
    const isTop = tier === 4;
    const sc = 1 - tier * 0.145;
    const w = 13.8 * sc;
    const d = 12.2 * sc;
    const ty = 9.4 + tier * 5.0;
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(w, isTop ? 4.4 : 3.8, d),
      isTop ? blackLacquerMat : plasterMat
    );
    wall.position.y = ty + 1.9;
    wall.castShadow = true;
    wall.receiveShadow = true;
    castle.add(wall);

    // Warm lit castle windows
    const win = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 1.1, d * 0.42), lanternGlowMat);
    win.position.y = ty + 2.0;
    castle.add(win);
    const win2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 1.1, d + 0.16), lanternGlowMat);
    win2.position.y = ty + 2.0;
    castle.add(win2);

    // Wooden balcony on the black top storey!
    if (isTop) {
      const balc = new THREE.Mesh(new THREE.BoxGeometry(w + 2.1, 0.45, d + 2.1), cedarMat);
      balc.position.y = ty + 0.4;
      castle.add(balc);
    }

    // Curved aged copper-green tile roof with upturned corners
    const roof = buildCurvedRoof(w + 4.4, d + 4.4, isTop ? 3.5 : 2.5, copperTileMat);
    roof.position.y = ty + (isTop ? 5.2 : 4.3);
    castle.add(roof);

    // Triangular chidori-hafu gable on lower/mid tiers
    if (tier === 1 || tier === 2) {
      const gable = new THREE.Mesh(new THREE.ConeGeometry(w * 0.36, 2.2, 3), plasterMat);
      gable.position.set(0, ty + 4.3, d * 0.56);
      gable.rotation.x = Math.PI / 6;
      castle.add(gable);
    }
  }
  // Gleaming metallic gold shachihoko roof ornaments on the crest!
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.55, 0.65), goldMat);
  ridge.position.y = 36.2;
  castle.add(ridge);
  for (const sx of [-2.8, 2.8]) {
    const shachi = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.2, 6), goldMat);
    shachi.position.set(sx, 37.3, 0);
    shachi.rotation.z = sx > 0 ? -0.32 : 0.32;
    castle.add(shachi);
  }
  group.add(castle);
  solidColliders.push({ x: 76, z: -54, radius: 13.5 });

  // --- 9. FIVE-STORY RED PAGODA (Left Terrace -68, -48) ---
  const pagoda = new THREE.Group();
  const pY = getGroundHeight(-68, -48);
  pagoda.position.set(-68, pY - 0.2, -48);
  const pPlaza = new THREE.Mesh(new THREE.CylinderGeometry(14, 16, 1.4, 16), stoneStepMat);
  pPlaza.position.y = 0.5;
  pPlaza.receiveShadow = true;
  pagoda.add(pPlaza);
  for (let tier = 0; tier < 5; tier++) {
    const s = 1 - tier * 0.135;
    const ty = 1.2 + tier * 5.0;
    const body = new THREE.Mesh(new THREE.BoxGeometry(8.4 * s, 3.6, 8.4 * s), toriiMat);
    body.position.y = ty + 1.8;
    body.castShadow = true;
    pagoda.add(body);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(8.6 * s, 1.3, 3.2 * s), lanternGlowMat);
    glow.position.y = ty + 1.8;
    pagoda.add(glow);
    const glow2 = new THREE.Mesh(new THREE.BoxGeometry(3.2 * s, 1.3, 8.6 * s), lanternGlowMat);
    glow2.position.y = ty + 1.8;
    pagoda.add(glow2);
    const roof = buildCurvedRoof(11.4 * s, 11.4 * s, 2.2, blackLacquerMat);
    roof.position.y = ty + 4.3;
    pagoda.add(roof);
  }
  const sorin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 8.5, 10), goldMat);
  sorin.position.y = 30.8;
  pagoda.add(sorin);
  group.add(pagoda);
  solidColliders.push({ x: -68, z: -48, radius: 9.5 });

  // --- 10. THATCED VILLAGE HOUSES (Minka) on Raised Stone Terraces ---
  const buildMinkaHouse = (x: number, z: number, rotY: number, scale = 1): void => {
    const h = getGroundHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, h - 0.15, z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    // Raised stone terrace plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.6, 8.5), stoneWallMat);
    plinth.position.y = 0.7;
    plinth.receiveShadow = true;
    g.add(plinth);
    // Wooden body + timber frame + warm shoji doors
    const body = new THREE.Mesh(new THREE.BoxGeometry(8.6, 3.6, 6.4), plasterMat);
    body.position.y = 3.3;
    body.castShadow = true;
    g.add(body);
    const door = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.16), lanternGlowMat);
    door.position.set(0, 2.6, 3.24);
    g.add(door);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.38, 6.8), cedarMat);
    beam.position.y = 4.9;
    g.add(beam);
    // Steep woven thatch gassho roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 4.6, 4), thatchMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.18, 1, 0.92);
    roof.position.y = 7.2;
    roof.castShadow = true;
    g.add(roof);
    group.add(g);
    solidColliders.push({ x, z, radius: 5.2 * scale });
  };
  buildMinkaHouse(-46, 22, 0.35, 1.0);
  buildMinkaHouse(-64, 4, 0.6, 0.88);
  buildMinkaHouse(54, 20, -0.4, 1.02);
  buildMinkaHouse(68, -2, -0.7, 0.86);

  // --- 11. FOREGROUND LAKESIDE: Red Torii Gate on Stone Platform + Arched Bridge w/ Gold Caps + Lanterns + Boat ---
  const torii = new THREE.Group();
  const tx = -14;
  const tz = 36;
  const ty = getGroundHeight(tx, tz);
  torii.position.set(tx, ty - 0.15, tz);
  torii.rotation.y = 0.22;
  const tPlatform = new THREE.Mesh(new THREE.BoxGeometry(15, 1.8, 11), stoneWallMat);
  tPlatform.position.y = 0.6;
  tPlatform.receiveShadow = true;
  torii.add(tPlatform);
  // Stone steps leading down toward foreground
  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.32, 0.85), stoneStepMat);
    step.position.set(0, -0.1 + s * 0.32, 6.2 - s * 0.65);
    torii.add(step);
  }
  const tPillarGeo = new THREE.CylinderGeometry(0.45, 0.56, 8.8, 14);
  for (const sx of [-4.2, 4.2]) {
    const pil = new THREE.Mesh(tPillarGeo, toriiMat);
    pil.position.set(sx, 5.6, 0);
    pil.castShadow = true;
    torii.add(pil);
  }
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.58, 0.48), toriiMat);
  nuki.position.set(0, 8.2, 0);
  torii.add(nuki);
  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.78, 0.86), toriiMat);
  kasagi.position.set(0, 10.1, 0);
  torii.add(kasagi);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.28, 1.05), blackLacquerMat);
  cap.position.set(0, 10.55, 0);
  torii.add(cap);
  group.add(torii);

  // Arched Red Bridge (taiko-bashi) with metallic GOLD post caps!
  const bridge = new THREE.Group();
  bridge.position.set(22, WATER_Y + 0.3, 28);
  bridge.rotation.y = -0.32;
  for (let bi = -5; bi <= 5; bi++) {
    const u = bi / 5.2;
    const archY = Math.cos(u * (Math.PI / 2)) * 2.5;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.34, 1.45), cedarMat);
    deck.position.set(0, archY, bi * 1.38);
    deck.rotation.x = Math.sin(u * (Math.PI / 2)) * 0.32;
    bridge.add(deck);
    for (const sx of [-1.95, 1.95]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.25, 0.26), toriiMat);
      post.position.set(sx, archY + 0.7, bi * 1.38);
      bridge.add(post);
      // Real metallic gold giboshi post cap!
      const giboshi = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), goldMat);
      giboshi.position.set(sx, archY + 1.4, bi * 1.38);
      bridge.add(giboshi);
    }
  }
  group.add(bridge);

  // Glowing Paper Lanterns on wooden posts along stone lake banks!
  const lanternLights: THREE.PointLight[] = [];
  const lanternCoords = [
    [-22, 42], [-6, 42], [-34, 28], [10, 34], [32, 34], [46, 26], [-52, 12], [58, 8],
  ];
  lanternCoords.forEach(([lx, lz], i) => {
    const ly = getGroundHeight(lx, lz);
    const l = new THREE.Group();
    l.position.set(lx, ly, lz);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.3, 8), cedarMat);
    post.position.y = 1.15;
    l.add(post);
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.65, 10), lanternGlowMat);
    paper.position.y = 2.45;
    l.add(paper);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.28, 6), blackLacquerMat);
    roof.position.y = 2.9;
    l.add(roof);
    group.add(l);
    if (i < 3) {
      const pl = new THREE.PointLight(0xffb866, 10, 22, 1.8);
      pl.position.set(lx, ly + 2.6, lz);
      group.add(pl);
      lanternLights.push(pl);
    }
  });

  // Small Covered Wooden Japanese Boat (yakatabune) gently rocking on the lake!
  const boat = new THREE.Group();
  boat.position.set(-4, WATER_Y + 0.18, -2);
  boat.rotation.y = 0.55;
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.72, 7.6), cedarMat);
  hull.position.y = 0.25;
  boat.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.2, 4), cedarMat);
  bow.rotation.set(Math.PI / 2, Math.PI / 4, 0);
  bow.position.set(0, 0.35, -4.6);
  boat.add(bow);
  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.26, 4.4), blackLacquerMat);
  cabinRoof.position.y = 1.65;
  boat.add(cabinRoof);
  for (const sx of [-1.0, 1.0]) {
    for (const sz of [-1.8, 1.8]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 0.14), cedarMat);
      st.position.set(sx, 1.05, sz);
      boat.add(st);
    }
  }
  const boatLantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), lanternGlowMat);
  boatLantern.position.set(0, 1.35, -2.5);
  boat.add(boatLantern);
  group.add(boat);

  // --- 12. CASCADING WATERFALL between Pagoda & Castle ---
  const wfMat = new THREE.MeshBasicMaterial({
    map: valleyTex.waterfall,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const waterfall = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 22), wfMat);
  waterfall.position.set(4, 9.2, -38);
  waterfall.rotation.x = -0.32;
  group.add(waterfall);

  // Warm low mist clouds floating over the lake & waterfall splash pool
  const mistMat = new THREE.MeshBasicMaterial({
    map: valleyTex.cloudSoft,
    color: 0xffe4da,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const mistPlanes: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const mp = new THREE.Mesh(new THREE.PlaneGeometry(42 + rnd() * 26, 12 + rnd() * 8), mistMat);
    mp.position.set(-28 + i * 10 + (rnd() - 0.5) * 8, WATER_Y + 1.8 + (i % 3) * 1.1, -24 + (rnd() - 0.5) * 24);
    mp.rotation.y = (rnd() - 0.5) * 0.4;
    group.add(mp);
    mistPlanes.push(mp);
  }

  // Subtle Volumetric Golden Sunbeams slanting between the hills & trees!
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd199,
    transparent: true,
    opacity: 0.08,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sunBeams: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(24, 150), beamMat);
    beam.position.set(-55 + i * 34, 48, -95 - (i % 2) * 35);
    beam.rotation.z = 0.42;
    beam.rotation.y = 0.15;
    group.add(beam);
    sunBeams.push(beam);
  }

  // --- 13. Branching Trunks + Tens of Thousands of Small Instanced Leaf/Petal Blades (ZERO smooth blobs!) ---
  const barkMat = new THREE.MeshStandardMaterial({
    map: sakuraTex.bark.albedo,
    normalMap: sakuraTex.bark.normal,
    roughnessMap: sakuraTex.bark.roughness,
    roughness: 0.94,
  });
  const sakuraPaleMat = new THREE.MeshStandardMaterial({
    map: valleyTex.petalDisc,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    color: 0xfdc5da,
    emissive: 0xd9739c,
    emissiveIntensity: 0.22,
    roughness: 0.72,
  });
  const sakuraDeepMat = new THREE.MeshStandardMaterial({
    map: valleyTex.petalDisc,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    color: 0xf472a4,
    emissive: 0xbe3c6f,
    emissiveIntensity: 0.24,
    roughness: 0.72,
  });
  const mapleMat = new THREE.MeshStandardMaterial({
    map: valleyTex.leafCluster,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    color: 0xe23b26,
    emissive: 0x9b2212,
    emissiveIntensity: 0.2,
    roughness: 0.74,
  });
  const pineMat = new THREE.MeshStandardMaterial({
    map: valleyTex.leafCluster,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    color: 0x264830,
    roughness: 0.86,
  });

  const foliageCardGeo = new THREE.PlaneGeometry(1.15, 1.15);
  const foliageMaterials = [sakuraPaleMat, sakuraDeepMat, mapleMat, pineMat];
  const makeBranchingTree = (
    x: number,
    z: number,
    kind: 0 | 1 | 2 | 3, // 0=pale sakura, 1=deep sakura, 2=red maple, 3=dark pine
    scale: number,
    collidable: boolean
  ): THREE.Group => {
    const t = new THREE.Group();
    const gy = getGroundHeight(x, z);
    t.position.set(x, gy - 0.14, z);
    const trunkH = kind === 3 ? 6.8 * scale : 4.8 * scale;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 * scale, 0.36 * scale, trunkH, 7),
      barkMat
    );
    trunk.position.y = trunkH * 0.5;
    const tilt = (rnd() - 0.5) * 0.12;
    trunk.rotation.z = tilt;
    trunk.castShadow = true;
    t.add(trunk);

    const cardCount = kind === 3 ? 34 : 38;
    const inst = new THREE.InstancedMesh(foliageCardGeo, foliageMaterials[kind], cardCount);
    const dm = new THREE.Object3D();
    for (let i = 0; i < cardCount; i++) {
      const a = rnd() * Math.PI * 2;
      const rad = (kind === 3 ? 1.8 * (1 - i / cardCount * 0.55) : 2.5 * Math.pow(rnd(), 0.55)) * scale;
      const ly =
        kind === 3
          ? trunkH * (0.45 + (i / cardCount) * 0.62)
          : trunkH * 0.78 + rnd() * 2.9 * scale;
      dm.position.set(Math.cos(a) * rad, ly, Math.sin(a) * rad);
      dm.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI);
      dm.scale.setScalar((0.75 + rnd() * 0.65) * scale);
      dm.updateMatrix();
      inst.setMatrixAt(i, dm.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    foliageMeshes.push(inst);
    t.add(inst);
    group.add(t);

    if (collidable) {
      collidableTrees.push({
        x,
        z,
        radius: 0.75 * scale,
        group: t,
        fallen: false,
        fallAngle: 0,
        fallVel: 0,
        fallAxisX: 1,
        fallAxisZ: 0,
        baseRotZ: tilt,
      });
    }
    return t;
  };

  const canPlaceTree = (x: number, z: number) => {
    if (getRoadCenterDist(x, z) < 9.5) return false;
    if (getLakeEllipseDist(x, z) < 1.15) return false;
    if (Math.hypot(x - 76, z + 54) < 18) return false;
    if (Math.hypot(x + 68, z + 48) < 16) return false;
    if (Math.hypot(x + 14, z - 36) < 12) return false;
    if (Math.hypot(x - 4, z + 48) < 14) return false;
    if (Math.hypot(x - 0, z - 112) < 12) return false; // keep player spawn vista wide open!
    return true;
  };

  // Foreground & Valley Pink Cherry Blossoms (pale & deep!) + Red Maples (all knock-down collidable!)
  const swayGroups: THREE.Group[] = [];
  const foliageMeshes: THREE.InstancedMesh[] = [];
  for (let i = 0; i < 68; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 44 + rnd() * 195;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (!canPlaceTree(x, z)) continue;
    const kind: 0 | 1 | 2 | 3 =
      z < -30 ? 3 : i % 6 === 0 ? 2 : i % 2 === 0 ? 0 : 1;
    swayGroups.push(makeBranchingTree(x, z, kind, 0.9 + rnd() * 0.65, true));
  }
  // Dark evergreen pines climbing the cliffs behind the pagoda & flanking the castle!
  for (let i = 0; i < 42; i++) {
    const x = -115 + rnd() * 240;
    const z = -68 - rnd() * 90;
    if (!canPlaceTree(x, z)) continue;
    swayGroups.push(makeBranchingTree(x, z, 3, 1.05 + rnd() * 0.75, true));
  }

  // Instanced Lush Grass & Wildflower Tufts along stone lake banks & meadows!
  const tuftGeo = new THREE.PlaneGeometry(1.6, 1.35);
  tuftGeo.translate(0, 0.65, 0);
  const tuftMat = new THREE.MeshStandardMaterial({
    map: natureTex.wildflowerCard,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.88,
  });
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, 280);
  const td = new THREE.Object3D();
  let tIdx = 0;
  for (let attempt = 0; attempt < 900 && tIdx < 280; attempt++) {
    const a = rnd() * Math.PI * 2;
    const d = 24 + rnd() * 210;
    const gx = Math.cos(a) * d;
    const gz = Math.sin(a) * d;
    if (getRoadCenterDist(gx, gz) < 8.4 || getLakeEllipseDist(gx, gz) < 1.08) continue;
    const gy = getGroundHeight(gx, gz) - 0.08;
    const sc = 0.7 + rnd() * 0.85;
    td.position.set(gx, gy, gz);
    td.rotation.set(0, rnd() * Math.PI, 0);
    td.scale.setScalar(sc);
    td.updateMatrix();
    tuftMesh.setMatrixAt(tIdx++, td.matrix);
  }
  tuftMesh.count = tIdx;
  tuftMesh.instanceMatrix.needsUpdate = true;
  group.add(tuftMesh);

  // --- 14. Tumbling Sakura Petals + Flock of Soaring Birds across the open pink sky! ---
  const petalCount = 190;
  const petalMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.3, 0.3),
    new THREE.MeshBasicMaterial({
      map: sakuraTex.petal,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    petalCount
  );
  const petalData = Array.from({ length: petalCount }, () => ({
    ox: (rnd() - 0.5) * 78,
    y: 0.6 + rnd() * 16,
    oz: (rnd() - 0.5) * 78,
    rx: rnd() * Math.PI,
    ry: rnd() * Math.PI,
    s: 0.8 + rnd() * 0.9,
    sp: 0.5 + rnd() * 1.1,
  }));
  group.add(petalMesh);

  // Small graceful flock of birds gliding across the open pink upper sky!
  const birds: THREE.Group[] = [];
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x261f29, side: THREE.DoubleSide });
  for (let b = 0; b < 7; b++) {
    const bird = new THREE.Group();
    const lw = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.36), birdMat);
    lw.position.x = -0.7;
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.36), birdMat);
    rw.position.x = 0.7;
    bird.add(lw, rw);
    bird.position.set(-140 + b * 12, 82 + (b % 3) * 8, -195 - b * 9);
    bird.userData = { lw, rw, phase: b * 0.9, speed: 7 + rnd() * 3 };
    group.add(bird);
    birds.push(bird);
  }

  // --- 15. Golden-Hour + Global Illumination Balanced Lighting ---
  const sunsetDir = new THREE.DirectionalLight(0xffcb96, 1.85);
  sunsetDir.position.set(110, 62, -190);
  sunsetDir.castShadow = !isSoftwareGl;
  group.add(sunsetDir);

  const giHemi = new THREE.HemisphereLight(0xf3b8c8, 0x6b5040, 1.05);
  group.add(giHemi);

  const dummy = new THREE.Object3D();

  const applyDials = (dials: ValleyDials) => {
    const erosionChanged = Math.abs(dials.erosion - currentDials.erosion) > 0.02;
    Object.assign(currentDials, dials);
    if (erosionChanged) updateTerrainGeometry();

    // Golden-hour sun & pink sky
    sunsetDir.intensity = 0.7 + dials.goldenHour * 1.45;
    sunHaloMat.opacity = 0.1 + dials.goldenHour * 0.28;
    cloudMat.opacity = 0.25 + dials.goldenHour * 0.55;

    // Instanced foliage lushness (cherry petals, maples, pines, meadow grass)
    const folScale = 0.72 + dials.foliage * 0.30;
    for (let i = 0; i < foliageMeshes.length; i++) {
      foliageMeshes[i].visible = dials.foliage > 0.04;
      foliageMeshes[i].scale.setScalar(folScale);
    }
    tuftMesh.visible = dials.foliage > 0.08;

    // Global Illumination pink sky / warm bounce fill + soft AO grounding contrast
    giHemi.intensity = (0.45 + dials.gi * 0.85) * (1.0 - dials.ao * 0.24);
    giHemi.groundColor.setRGB(
      (0x6b / 255) * (1.0 - dials.ao * 0.35),
      (0x50 / 255) * (1.0 - dials.ao * 0.35),
      (0x40 / 255) * (1.0 - dials.ao * 0.35)
    );

    // Surface imperfections (stone/tile/plaster bump contrast)
    stoneWallMat.normalScale.setScalar(0.35 + dials.imperfections * 1.25);
    copperTileMat.normalScale.setScalar(0.35 + dials.imperfections * 1.1);
    thatchMat.normalScale.setScalar(0.35 + dials.imperfections * 1.2);

    // Subsurface scattering backlit glow + warm lantern spill
    sakuraPaleMat.emissiveIntensity = 0.05 + dials.sss * 0.34;
    sakuraDeepMat.emissiveIntensity = 0.05 + dials.sss * 0.36;
    mapleMat.emissiveIntensity = 0.05 + dials.sss * 0.3;
    for (const pl of lanternLights) pl.intensity = 2 + dials.sss * 12;

    // Fresnel lake reflections
    lakeMat.opacity = isSoftwareGl ? 0.92 : THREE.MathUtils.lerp(0.88, 0.32, dials.reflections);
    if (lakeReflector) lakeReflector.visible = dials.reflections > 0.05;

    // Volumetric sunbeams & low lake mist
    beamMat.opacity = dials.volumetric * 0.11;
    mistMat.opacity = dials.volumetric * 0.42;

    // Aerial perspective haze on Mt. Fuji
    fujiHazeMat.opacity = dials.aerial * 0.42;
  };
  applyDials(currentDials);

  return {
    group,
    skyMaterial,
    worldHalfSize: OPEN_WORLD_HALF,
    landmarks,
    solidColliders,
    getGroundHeight,
    isOnRoad: (x, z) => getRoadCenterDist(x, z) < roadHalfW + 0.9,
    isInLake: (x, z) => getLakeEllipseDist(x, z) < 0.98,
    getNearestZoneName: (x, z) => {
      let bestIdx = 0;
      let bestD = Infinity;
      let secondIdx = 1;
      for (let i = 0; i < landmarks.length; i++) {
        const d = Math.hypot(x - landmarks[i].x, z - landmarks[i].z);
        if (d < bestD) {
          secondIdx = bestIdx;
          bestD = d;
          bestIdx = i;
        }
      }
      return {
        name: landmarks[bestIdx].name,
        nextName: landmarks[secondIdx !== bestIdx ? secondIdx : (bestIdx + 1) % landmarks.length].name,
        progress: THREE.MathUtils.clamp(1 - bestD / 180, 0.08, 0.98),
        zoneIdx: bestIdx,
      };
    },
    checkTreeCollision: (x, z, speedMs, fwdX, fwdZ) => {
      const carR = 1.65;
      for (let i = 0; i < collidableTrees.length; i++) {
        const tr = collidableTrees[i];
        if (tr.fallen) continue;
        const dx = x - tr.x;
        const dz = z - tr.z;
        const dist = Math.hypot(dx, dz);
        if (dist < carR + tr.radius) {
          tr.fallen = true;
          tr.fallVel = Math.max(2.4, Math.abs(speedMs) * 0.14);
          // Tip tree away in the car's driving direction!
          const len = Math.max(0.01, Math.hypot(fwdX, fwdZ));
          const dirX = fwdX / len;
          const dirZ = fwdZ / len;
          tr.fallAxisX = dirZ;
          tr.fallAxisZ = -dirX;
          return {
            hit: true,
            speedFactor: 0.72,
            hitX: tr.x,
            hitY: getGroundHeight(tr.x, tr.z) + 2.5,
            hitZ: tr.z,
          };
        }
      }
      return { hit: false, speedFactor: 1, hitX: 0, hitY: 0, hitZ: 0 };
    },
    applyDials,
    setVisible: (visible) => {
      group.visible = visible;
    },
    update: (dt, time, playerX, playerZ) => {
      if (!group.visible) return;
      const wind = currentDials.wind;

      // Rippling lake normal & cascading waterfall scroll
      natureTex.waterNormal.offset.x = (time * 0.036 * Math.max(0.2, wind)) % 1;
      natureTex.waterNormal.offset.y = (time * 0.024 * Math.max(0.2, wind)) % 1;
      valleyTex.waterfall.offset.y = (time * 0.95 * Math.max(0.25, wind)) % 1;

      // Gently rock covered wooden boat on the lake ripples
      boat.rotation.z = Math.sin(time * 1.4) * 0.045 * wind;
      boat.rotation.x = Math.cos(time * 1.1) * 0.025 * wind;
      boat.position.y = WATER_Y + 0.18 + Math.sin(time * 1.6) * 0.05;

      // Soft clouds & lake mist drifting
      for (let i = 0; i < clouds.length; i++) {
        clouds[i].position.x += Math.sin(time * 0.018 + i) * dt * 0.65 * wind;
      }
      for (let i = 0; i < mistPlanes.length; i++) {
        mistPlanes[i].position.x += Math.sin(time * 0.15 + i * 1.4) * dt * 0.9 * wind;
      }

      // Soaring flock of silhouetted birds crossing the open pink sky!
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const ud = b.userData as { lw: THREE.Mesh; rw: THREE.Mesh; phase: number; speed: number };
        b.position.x += ud.speed * dt * Math.max(0.25, wind);
        if (b.position.x > 210) b.position.x = -210;
        const flap = Math.sin(time * 6.5 + ud.phase) * 0.55;
        ud.lw.rotation.z = flap;
        ud.rw.rotation.z = -flap;
      }

      // Slow wind sway on standing trees + realistic gravity topple on knocked-down trees!
      for (let i = 0; i < collidableTrees.length; i++) {
        const tr = collidableTrees[i];
        if (tr.fallen) {
          if (tr.fallAngle < 1.44) {
            tr.fallVel += dt * 4.8;
            tr.fallAngle = Math.min(1.44, tr.fallAngle + tr.fallVel * dt);
            tr.group.quaternion.setFromAxisAngle(new THREE.Vector3(tr.fallAxisX, 0, tr.fallAxisZ).normalize(), tr.fallAngle);
          }
        } else if (i % 2 === 0 && wind > 0.05) {
          tr.group.rotation.z = tr.baseRotZ + Math.sin(time * 1.2 + i) * 0.018 * wind;
        }
      }

      // Tumbling sakura petals surrounding the player everywhere!
      for (let i = 0; i < petalData.length; i++) {
        const p = petalData[i];
        p.y -= dt * (0.7 + p.sp * 0.45);
        p.rx += dt * (1.8 + wind);
        p.ry += dt * 1.2;
        if (p.y < 0.2) p.y = 14 + (i % 5);
        const wx = playerX + p.ox + Math.sin(time * 1.0 + i) * (1.5 + wind * 2.2);
        const wz = playerZ + p.oz + Math.cos(time * 0.85 + i * 0.7) * 2.0;
        dummy.position.set(wx, getGroundHeight(wx, wz) + p.y, wz);
        dummy.rotation.set(p.rx, p.ry, 0);
        dummy.scale.setScalar(p.s);
        dummy.updateMatrix();
        petalMesh.setMatrixAt(i, dummy.matrix);
      }
      petalMesh.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      valleyTex.dispose();
      if (lakeReflector) {
        lakeReflector.getRenderTarget().dispose();
      }
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
    },
  };
}
