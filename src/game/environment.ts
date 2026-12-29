import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  BuildingFacadeSet,
  ConcretePBRTextures,
  RoadPBRTextures,
  SakuraTextureSet,
  SignageTextures,
  SurfacePBRTextures,
} from './textures';
import { createRainShaderMaterial, createSkyDomeMaterial, createVolumetricConeMaterial } from './shaders';
import { ROAD_LENGTH, ROAD_WIDTH, SHOULDER_WIDTH } from './types';

export interface TokyoEnvironment {
  group: THREE.Group;
  skyDome: THREE.Mesh;
  skyMaterial: THREE.ShaderMaterial;
  reflector: Reflector | null;
  roadMesh: THREE.Mesh;
  roadMaterial: THREE.MeshStandardMaterial;
  lampVolumetricMats: THREE.ShaderMaterial[];
  rainLines: THREE.Mesh;
  getTunnelFactor: () => number; // 1 = outside tunnel (rainy), 0 = inside tunnel (dry)
  setDistrictTint: (warmHex: number, coolHex: number, lerpFactor: number, districtIdx?: number) => void;
  triggerSparks: (x: number, y: number, z: number, colorHex: number, count?: number) => void;
  spawnSmoke: (x: number, y: number, z: number, vx: number, vy: number, colorHex: number, scale: number) => void;
  spawnSkidMark: (x: number, z: number, yaw: number) => void;
  setPlanarReflections: (enabled: boolean, scale?: number) => void;
  setVolumetricLights: (enabled: boolean) => void;
  setRainEnabled: (enabled: boolean, density?: number) => void;
  update: (dt: number, time: number, speedMs: number) => void;
  dispose: () => void;
}

interface BuildingInstanceData {
  mesh: THREE.InstancedMesh;
  index: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

interface ScrollObjectData {
  mesh: THREE.Object3D;
  z: number;
  span: number;
}

interface SparkParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface SmokeParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale: number;
  color: THREE.Color;
}

interface SkidMark {
  active: boolean;
  x: number;
  z: number;
  yaw: number;
  alpha: number;
}

const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

export function createTokyoEnvironment(
  roadTextures: RoadPBRTextures,
  concreteTextures: ConcretePBRTextures,
  facades: BuildingFacadeSet,
  signage: SignageTextures,
  smokeTexture: THREE.CanvasTexture,
  trainTexture: THREE.CanvasTexture,
  rainTexture: THREE.CanvasTexture,
  isSoftwareGl: boolean,
  natureAssets?: {
    mountain: SurfacePBRTextures;
    embankment: THREE.CanvasTexture;
    sakura?: SakuraTextureSet;
  }
): TokyoEnvironment {
  const group = new THREE.Group();
  const totalDeckWidth = ROAD_WIDTH + SHOULDER_WIDTH * 2;
  const scrollMinZ = -420;
  const scrollMaxZ = 75;
  const scrollSpan = scrollMaxZ - scrollMinZ; // 495m seamless loop

  // 1. Atmospheric Sky Dome
  const skyMaterial = createSkyDomeMaterial();
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(640, 32, 20), skyMaterial);
  group.add(skyDome);

  // 2. Distant Iconic Tokyo Tower Silhouette Spire on the Horizon
  const towerGroup = new THREE.Group();
  const towerMat = new THREE.MeshStandardMaterial({
    color: 0xff6229,
    emissive: 0xff4914,
    emissiveIntensity: 2.35,
    roughness: 0.4,
    metalness: 0.6,
    toneMapped: false,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xffe4d6,
    emissiveIntensity: 1.1,
    roughness: 0.45,
  });
  const tSeg1 = new THREE.Mesh(new THREE.CylinderGeometry(7, 16, 42, 4), towerMat);
  tSeg1.position.y = 21;
  const tSeg2 = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 7.2, 34, 4), whiteMat);
  tSeg2.position.y = 59;
  const tSeg3 = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 4.6, 54, 4), towerMat);
  tSeg3.position.y = 103;
  const tSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.3, 38, 6), whiteMat);
  tSpire.position.y = 148;
  const tDeck = new THREE.Mesh(new THREE.BoxGeometry(17, 5, 17), whiteMat);
  tDeck.position.y = 44;
  towerGroup.add(tSeg1, tSeg2, tSeg3, tSpire, tDeck);
  towerGroup.position.set(28, -10, -405);
  towerGroup.rotation.y = Math.PI / 4;
  group.add(towerGroup);

  // 2B. Majestic Snow-Capped Mount Fuji & Surrounding Alpine Mountain Range
  const mountainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: natureAssets?.mountain.albedo ?? null,
    normalMap: natureAssets?.mountain.normal ?? null,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: natureAssets?.mountain.roughness ?? null,
    roughness: 0.9,
    metalness: 0.08,
    emissive: 0x162442,
    emissiveIntensity: 0.34,
  });

  // Authentic concave volcanic cone profile for Mount Fuji
  const fujiPoints = [
    new THREE.Vector2(152, 0),
    new THREE.Vector2(110, 26),
    new THREE.Vector2(76, 62),
    new THREE.Vector2(49, 102),
    new THREE.Vector2(30, 140),
    new THREE.Vector2(18, 170),
    new THREE.Vector2(13, 178),
    new THREE.Vector2(0, 174),
  ];
  const fujiGeo = new THREE.LatheGeometry(fujiPoints, 40);
  const fujiMesh = new THREE.Mesh(fujiGeo, mountainMat);
  fujiMesh.position.set(-46, -18, -395);
  group.add(fujiMesh);

  // Surrounding distant dark alpine peaks flanking left, right & far horizon
  const peakMat = new THREE.MeshStandardMaterial({
    color: 0x99afc9,
    map: natureAssets?.mountain.albedo ?? null,
    normalMap: natureAssets?.mountain.normal ?? null,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.95,
    metalness: 0.05,
    emissive: 0x0e1930,
    emissiveIntensity: 0.25,
  });
  const peakConfigs: Array<[number, number, number, number, number]> = [
    [-210, -18, -430, 105, 118],
    [-245, -18, -320, 92, 96],
    [-255, -18, -210, 88, 82],
    [-240, -18, -100, 90, 74],
    [-150, -18, -455, 84, 88],
    [135, -18, -450, 98, 108],
    [225, -18, -410, 112, 122],
    [255, -18, -300, 95, 92],
    [248, -18, -190, 88, 78],
    [235, -18, -85, 94, 72],
    [60, -18, -468, 92, 86],
    [-165, -18, -355, 76, 68],
    [172, -18, -335, 80, 72],
    [185, -18, -230, 74, 64],
  ];
  const peakGeo = new THREE.ConeGeometry(1, 1, 9, 2);
  peakGeo.translate(0, 0.5, 0);
  const peakInst = new THREE.InstancedMesh(peakGeo, peakMat, peakConfigs.length);
  for (let i = 0; i < peakConfigs.length; i++) {
    const [px, py, pz, rad, h] = peakConfigs[i];
    _pos.set(px, py, pz);
    _euler.set(0, i * 1.13, 0);
    _quat.setFromEuler(_euler);
    _scale.set(rad, h, rad * (0.85 + (i % 3) * 0.14));
    _mat4.compose(_pos, _quat, _scale);
    peakInst.setMatrixAt(i, _mat4);
  }
  peakInst.instanceMatrix.needsUpdate = true;
  peakInst.computeBoundingSphere();
  group.add(peakInst);

  // 3. PLANAR REFLECTIONS (Real Three.js Reflector beneath puddle-masked PBR asphalt!)
  let reflector: Reflector | null = null;
  if (!isSoftwareGl) {
    const reflGeo = new THREE.PlaneGeometry(totalDeckWidth, ROAD_LENGTH);
    reflector = new Reflector(reflGeo, {
      clipBias: 0.004,
      textureWidth: Math.min(512, Math.floor(window.innerWidth * 0.5)),
      textureHeight: Math.min(512, Math.floor(window.innerHeight * 0.5)),
      color: 0x5c7294,
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.set(0, -0.02, -190);
    group.add(reflector);
  } else {
    const baseUnder = new THREE.Mesh(
      new THREE.PlaneGeometry(totalDeckWidth, ROAD_LENGTH),
      new THREE.MeshBasicMaterial({ color: 0x09101f })
    );
    baseUnder.rotation.x = -Math.PI / 2;
    baseUnder.position.set(0, -0.02, -190);
    group.add(baseUnder);
  }

  // 4. Wet Tokyo Asphalt PBR Surface
  const repeatZ = ROAD_LENGTH / 22;
  roadTextures.albedo.repeat.set(1, repeatZ);
  roadTextures.normal.repeat.set(1, repeatZ);
  roadTextures.roughness.repeat.set(1, repeatZ);
  roadTextures.puddleAlpha.repeat.set(1, repeatZ);

  const roadMaterial = new THREE.MeshStandardMaterial({
    color: 0x9aa4b4,
    map: roadTextures.albedo,
    normalMap: roadTextures.normal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: roadTextures.roughness,
    roughness: 0.76,
    metalness: 0.22,
    alphaMap: roadTextures.puddleAlpha,
    transparent: !isSoftwareGl,
    opacity: 1.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(totalDeckWidth, ROAD_LENGTH), roadMaterial);
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.position.set(0, 0.0, -190);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Dark deep Tokyo ground far below the elevated viaduct
  const cityGround = new THREE.Mesh(
    new THREE.PlaneGeometry(660, 820),
    new THREE.MeshStandardMaterial({ color: 0x050812, roughness: 0.92, metalness: 0.12 })
  );
  cityGround.rotation.x = -Math.PI / 2;
  cityGround.position.set(0, -12, -200);
  group.add(cityGround);

  // 4B. Lush Japanese Mossy Embankments flanking the elevated expressway
  const embankmentMat = new THREE.MeshStandardMaterial({
    color: natureAssets?.embankment ? 0xffffff : 0x102418,
    map: natureAssets?.embankment ?? null,
    roughness: 0.94,
    metalness: 0.04,
  });
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(side === -1 ? 14 : 13, scrollSpan + 60), embankmentMat);
    bank.rotation.x = -Math.PI / 2;
    bank.rotation.y = side * -0.14;
    bank.position.set(side * (ROAD_WIDTH / 2 + (side === -1 ? 11.4 : 7.8)), -1.45, (scrollMinZ + scrollMaxZ) * 0.5);
    group.add(bank);
  }

  // 5. Elevated Concrete Viaduct Side Barriers with PBR maps
  const barrierMat = new THREE.MeshStandardMaterial({
    map: concreteTextures.albedo,
    normalMap: concreteTextures.normal,
    roughnessMap: concreteTextures.roughness,
    roughness: 0.82,
    metalness: 0.14,
  });
  const barrierGeo = new THREE.BoxGeometry(0.85, 1.15, ROAD_LENGTH);
  const parapetGeo = new THREE.BoxGeometry(1.15, 0.65, ROAD_LENGTH);
  for (const side of [-1, 1]) {
    const barrierX = side * (ROAD_WIDTH / 2 + SHOULDER_WIDTH * 0.55);
    const barrier = new THREE.Mesh(barrierGeo, barrierMat);
    barrier.position.set(barrierX, 0.57, -190);
    barrier.castShadow = false;
    barrier.receiveShadow = true;
    group.add(barrier);

    const skirt = new THREE.Mesh(parapetGeo, barrierMat);
    skirt.position.set(barrierX + side * 0.25, -0.35, -190);
    group.add(skirt);
  }

  // 6. Parallel Elevated Rail Viaduct + Moving Illuminated Tokyo Trains!
  const railViaduct = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 0.9, ROAD_LENGTH),
    new THREE.MeshStandardMaterial({ color: 0x1a2232, roughness: 0.85, metalness: 0.3 })
  );
  railViaduct.position.set(-(ROAD_WIDTH / 2 + 5.6), 4.6, -190);
  group.add(railViaduct);

  const railTrackGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.12, ROAD_LENGTH),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  railTrackGlow.position.set(-(ROAD_WIDTH / 2 + 3.45), 5.05, -190);
  group.add(railTrackGlow);

  // Sleek 4-car illuminated Shuto/Yamanote train gliding along the elevated viaduct
  const trainGroup = new THREE.Group();
  const trainSideMat = new THREE.MeshStandardMaterial({
    map: trainTexture,
    emissive: 0xffffff,
    emissiveMap: trainTexture,
    emissiveIntensity: 0.95,
    roughness: 0.25,
    metalness: 0.5,
  });
  const trainRoofMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.7 });
  for (let c = 0; c < 4; c++) {
    const car = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.8, 16.5), [
      trainSideMat, trainSideMat, trainRoofMat, trainRoofMat, trainSideMat, trainSideMat,
    ]);
    car.position.set(0, 0, c * 17.4);
    trainGroup.add(car);
  }
  const trainHeadLight = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.4, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, toneMapped: false })
  );
  trainHeadLight.position.set(0, -0.4, -8.3);
  trainGroup.add(trainHeadLight);

  const trainTailLight = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.4, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xff2233, toneMapped: false })
  );
  trainTailLight.position.set(0, -0.4, 3 * 17.4 + 8.3);
  trainGroup.add(trainTailLight);

  let trainZ = -260;
  trainGroup.position.set(-(ROAD_WIDTH / 2 + 5.6), 6.55, trainZ);
  group.add(trainGroup);

  // 7. INSTANCING: Guardrail Hazard Reflector Chevrons (160 instances)
  const chevronCount = 160;
  const chevronInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.08, 0.22, 0.55),
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.2,
      toneMapped: false,
    }),
    chevronCount
  );
  chevronInst.frustumCulled = false;
  const chevronZ: number[] = [];
  for (let i = 0; i < chevronCount; i++) {
    const row = Math.floor(i / 2);
    chevronZ.push(scrollMaxZ - (row / (chevronCount / 2)) * scrollSpan);
    chevronInst.setColorAt(i, _color.setHex(row % 5 === 0 ? 0xff4555 : 0xfbbf24));
  }
  if (chevronInst.instanceColor) chevronInst.instanceColor.needsUpdate = true;
  group.add(chevronInst);

  // 8. INSTANCING: Highway Streetlamps + Volumetric God-Ray Cones
  const lampPairs = 14;
  const lampCount = lampPairs * 2;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.85 });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d1,
    emissive: 0xffd08a,
    emissiveIntensity: 2.6,
    toneMapped: false,
  });
  const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.16, 8.8, 8), poleMat, lampCount);
  const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 0.14, 0.16), poleMat, lampCount);
  const headInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.12, 0.42), lampHeadMat, lampCount);
  poleInst.frustumCulled = false;
  armInst.frustumCulled = false;
  headInst.frustumCulled = false;

  const lampZ: number[] = [];
  const lampSides: number[] = [];
  const lampCones: THREE.Mesh[] = [];
  const lampVolumetricMats: THREE.ShaderMaterial[] = [];
  const coneGeo = new THREE.ConeGeometry(4.8, 10.0, 14, 1, true);
  coneGeo.translate(0, -5.0, 0);
  const warmConeMat = createVolumetricConeMaterial(0xffb86c, 0.055, 2.45);
  const coolConeMat = createVolumetricConeMaterial(0x7dd3fc, 0.048, 2.45);
  lampVolumetricMats.push(warmConeMat, coolConeMat);

  for (let i = 0; i < lampPairs; i++) {
    const z = scrollMaxZ - (i / lampPairs) * scrollSpan;
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1;
      lampZ.push(z);
      lampSides.push(side);
      const cone = new THREE.Mesh(coneGeo, i % 3 === 0 ? coolConeMat : warmConeMat);
      cone.position.set(side * (ROAD_WIDTH / 2 - 1.15), 8.5, z);
      group.add(cone);
      lampCones.push(cone);
    }
  }
  group.add(poleInst, armInst, headInst);

  // 9. INSTANCING: Varied Tokyo Skyscrapers (6 PBR facade variants, mixed silhouettes + rooftop crowns!)
  const facadeCount = facades.maps.length; // 6 distinct facade sets
  const buildingsPerVariant = 34; // 204 varied towers total (crisp instanced draw calls)
  const buildingData: BuildingInstanceData[] = [];
  const buildingMeshes: THREE.InstancedMesh[] = [];
  const beaconPositions: Array<{ x: number; y: number; z: number }> = [];

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const octGeo = new THREE.CylinderGeometry(0.46, 0.52, 1, 10);
  const taperGeo = new THREE.CylinderGeometry(0.36, 0.54, 1, 4);
  taperGeo.rotateY(Math.PI / 4);
  const variantGeos = [boxGeo, octGeo, boxGeo, taperGeo, boxGeo, octGeo];

  const capMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
  const warmCapMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, toneMapped: false });
  const pinkCapMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, toneMapped: false });
  const capMats = [warmCapMat, capMat, pinkCapMat];

  // Warm street-level city glow strips flanking beneath the viaduct for dense urban depth
  const streetGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffa852,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const side of [-1, 1]) {
    const glowStrip = new THREE.Mesh(new THREE.PlaneGeometry(18, scrollSpan + 60), streetGlowMat);
    glowStrip.rotation.x = -Math.PI / 2;
    glowStrip.position.set(side * (ROAD_WIDTH / 2 + 17.5), -2.4, (scrollMinZ + scrollMaxZ) * 0.5);
    group.add(glowStrip);
  }

  const buildingMats: THREE.MeshStandardMaterial[] = [];

  for (let v = 0; v < facadeCount; v++) {
    const mat = new THREE.MeshStandardMaterial({
      map: facades.maps[v],
      emissive: 0xffffff,
      emissiveMap: facades.emissiveMaps[v],
      emissiveIntensity: v === 1 || v === 3 ? 1.68 : 1.38,
      roughnessMap: facades.roughnessMaps[v],
      roughness: v === 1 ? 0.36 : 0.68,
      metalness: v === 1 ? 0.72 : 0.45,
    });
    buildingMats.push(mat);
    const inst = new THREE.InstancedMesh(variantGeos[v % variantGeos.length], mat, buildingsPerVariant);
    inst.frustumCulled = false;
    buildingMeshes.push(inst);

    // Secondary setback upper-tier / mechanical penthouse mesh per variant (cheap instanced depth!)
    const crownInst = new THREE.InstancedMesh(boxGeo, capMats[v % capMats.length], Math.floor(buildingsPerVariant / 3));
    crownInst.frustumCulled = false;
    buildingMeshes.push(crownInst);
    let crownIdx = 0;

    for (let i = 0; i < buildingsPerVariant; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const layer = Math.floor(i / 2) % 3 === 0 ? 1 : 0;
      const bw = 10 + Math.random() * 16 + layer * 11;
      const bd = 11 + Math.random() * 18 + layer * 9;
      const bh = 38 + Math.random() * 115 + layer * 52;
      const extraLeftMargin = side === -1 ? 4.5 : 0; // room for elevated rail viaduct
      const x = side * (ROAD_WIDTH / 2 + 12.2 + extraLeftMargin + bw * 0.5 + layer * 24 + Math.random() * 11);
      const z = scrollMaxZ - Math.random() * scrollSpan;
      const y = bh * 0.5 - 12;

      buildingData.push({ mesh: inst, index: i, x, y, z, sx: bw, sy: bh, sz: bd });
      const shade = 0.76 + Math.random() * 0.32;
      inst.setColorAt(i, _color.setRGB(shade * (0.94 + Math.random() * 0.14), shade, shade * (0.98 + Math.random() * 0.14)));

      if (i % 3 === 0 && crownIdx < crownInst.count) {
        buildingData.push({
          mesh: crownInst,
          index: crownIdx,
          x,
          y: y + bh * 0.5 + 0.65,
          z,
          sx: bw * 0.76,
          sy: 0.65,
          sz: bd * 0.76,
        });
        crownIdx++;
      }

      if (bh > 86 && beaconPositions.length < 62) {
        beaconPositions.push({ x, y: y + bh * 0.5 + 1.1, z });
      }
    }
    crownInst.count = crownIdx;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
    group.add(crownInst);
  }

  const beaconCount = beaconPositions.length;
  const beaconMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.5, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2244, toneMapped: false }),
    beaconCount
  );
  beaconMesh.frustumCulled = false;
  group.add(beaconMesh);

  // 10. Architectural Landmarks: Tunnel Vault, Cable Suspension Bridge, Cross-Overpasses & Gantries
  const scrollLandmarks: ScrollObjectData[] = [];
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b485e, roughness: 0.42, metalness: 0.84 });

  // 10A. Authentic Tokyo Shuto Expressway Concrete Box Tunnel (solid portals, lighting & jet fans!)
  const tunnelLength = 76;
  const tunnelHalfLen = tunnelLength * 0.5;
  const tunnelInnerHalfW = ROAD_WIDTH / 2 + 0.38; // sits flush inside viaduct barriers (±7.48m)
  const tunnelWallThick = 1.35;
  const tunnelInnerH = 6.25; // realistic clearance below cross-overpasses (10.6m)
  const tunnelRoofThick = 1.15;

  const tunnelGroup = new THREE.Group();
  const tunnelExtMat = new THREE.MeshStandardMaterial({
    map: concreteTextures.albedo,
    normalMap: concreteTextures.normal,
    roughnessMap: concreteTextures.roughness,
    color: 0x3b4454,
    roughness: 0.86,
    metalness: 0.14,
  });
  const tunnelWallMat = new THREE.MeshStandardMaterial({
    map: concreteTextures.albedo,
    normalMap: concreteTextures.normal,
    color: 0x647082,
    roughness: 0.78,
    metalness: 0.12,
  });
  const tunnelCeilingMat = new THREE.MeshStandardMaterial({
    color: 0x1a202c,
    roughness: 0.88,
    metalness: 0.2,
  });
  const tunnelKerbMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0x92400e,
    emissiveIntensity: 0.35,
    roughness: 0.65,
  });
  const stripAmberMat = new THREE.MeshBasicMaterial({ color: 0xffc26b, toneMapped: false });
  const stripCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
  const hazardRedMat = new THREE.MeshBasicMaterial({ color: 0xff3b4e, toneMapped: false });
  const fanHousingMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.45, metalness: 0.75 });

  // Solid left/right structural walls (opaque both inside & outside!)
  const tWallGeo = new THREE.BoxGeometry(tunnelWallThick, tunnelInnerH + tunnelRoofThick, tunnelLength);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(tWallGeo, tunnelWallMat);
    wall.position.set(side * (tunnelInnerHalfW + tunnelWallThick * 0.5), (tunnelInnerH + tunnelRoofThick) * 0.5, 0);
    tunnelGroup.add(wall);

    // Subtle reflective lower hazard stripe along tunnel floor kerb
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, tunnelLength), tunnelKerbMat);
    kerb.position.set(side * (tunnelInnerHalfW - 0.04), 1.18, 0);
    tunnelGroup.add(kerb);
  }

  // Solid roof slab (outer deck + dark ribbed ceiling)
  const roofW = (tunnelInnerHalfW + tunnelWallThick) * 2;
  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(roofW, tunnelRoofThick, tunnelLength), tunnelExtMat);
  roofSlab.position.set(0, tunnelInnerH + tunnelRoofThick * 0.5, 0);
  tunnelGroup.add(roofSlab);

  const ceilingSoffit = new THREE.Mesh(new THREE.BoxGeometry(tunnelInnerHalfW * 2, 0.14, tunnelLength), tunnelCeilingMat);
  ceilingSoffit.position.set(0, tunnelInnerH - 0.04, 0);
  tunnelGroup.add(ceilingSoffit);

  // Subtle dark chamfer fillets where walls meet ceiling (realistic Yamate Tunnel profile)
  const chamferGeo = new THREE.BoxGeometry(1.15, 1.15, tunnelLength);
  for (const side of [-1, 1]) {
    const chamfer = new THREE.Mesh(chamferGeo, tunnelCeilingMat);
    chamfer.position.set(side * (tunnelInnerHalfW - 0.12), tunnelInnerH - 0.12, 0);
    chamfer.rotation.z = Math.PI / 4;
    tunnelGroup.add(chamfer);
  }

  // Solid Front & Rear Concrete Portal Frames + Clearance Bars + Approach Beacons
  const portalLintelGeo = new THREE.BoxGeometry(roofW + 0.8, 2.35, 1.55);
  const portalPillarGeo = new THREE.BoxGeometry(1.5, tunnelInnerH + 2.35, 1.65);
  for (const endSide of [-1, 1]) {
    const pz = endSide * tunnelHalfLen;
    const lintel = new THREE.Mesh(portalLintelGeo, tunnelExtMat);
    lintel.position.set(0, tunnelInnerH + 1.15, pz);
    tunnelGroup.add(lintel);

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(portalPillarGeo, tunnelExtMat);
      pillar.position.set(side * (tunnelInnerHalfW + tunnelWallThick * 0.5 + 0.25), (tunnelInnerH + 2.35) * 0.5, pz);
      tunnelGroup.add(pillar);

      // Vertical clearance marker lamps flanking tunnel portal
      const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.22), hazardRedMat);
      beacon.position.set(side * (tunnelInnerHalfW + 0.3), 3.4, pz + endSide * 0.84);
      tunnelGroup.add(beacon);
    }

    // Crisp horizontal cyan portal edge glow strip
    const portalBar = new THREE.Mesh(new THREE.BoxGeometry(tunnelInnerHalfW * 2, 0.14, 0.2), stripCyanMat);
    portalBar.position.set(0, tunnelInnerH + 0.12, pz + endSide * 0.8);
    tunnelGroup.add(portalBar);
  }

  // Authentic paired sodium wall-wash lamps & longitudinal ceiling light rails
  const sideLampGeo = new THREE.BoxGeometry(0.14, 0.22, 3.8);
  const ceilRailGeo = new THREE.BoxGeometry(0.32, 0.12, 5.2);
  for (let zOff = -tunnelHalfLen + 7; zOff <= tunnelHalfLen - 7; zOff += 10) {
    const mat = Math.abs(zOff) > tunnelHalfLen - 16 ? stripCyanMat : stripAmberMat;
    for (const side of [-1, 1]) {
      const wallLamp = new THREE.Mesh(sideLampGeo, mat);
      wallLamp.position.set(side * (tunnelInnerHalfW - 0.14), 4.75, zOff);
      tunnelGroup.add(wallLamp);
    }
    const ceilLamp = new THREE.Mesh(ceilRailGeo, mat);
    ceilLamp.position.set(0, tunnelInnerH - 0.18, zOff);
    tunnelGroup.add(ceilLamp);
  }

  // Overhead twin cylindrical jet-fan ventilation turbines inside tunnel
  const fanGeo = new THREE.CylinderGeometry(0.46, 0.46, 2.8, 12);
  fanGeo.rotateX(Math.PI / 2);
  for (const fz of [-16, 16]) {
    for (const fx of [-2.8, 2.8]) {
      const fan = new THREE.Mesh(fanGeo, fanHousingMat);
      fan.position.set(fx, tunnelInnerH - 0.65, fz);
      tunnelGroup.add(fan);
    }
  }

  let tunnelZ = -180;
  tunnelGroup.position.z = tunnelZ;
  group.add(tunnelGroup);
  const tunnelLandmark: ScrollObjectData = { mesh: tunnelGroup, z: tunnelZ, span: scrollSpan };
  scrollLandmarks.push(tunnelLandmark);

  // 10B. Rainbow-style Suspension Cable Bridge Pylon & Stays
  const bridgeGroup = new THREE.Group();
  const pylonGeo = new THREE.BoxGeometry(1.5, 38, 1.8);
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.78 });
  for (const side of [-1, 1]) {
    const px = side * (ROAD_WIDTH / 2 + 2.2);
    const pylon = new THREE.Mesh(pylonGeo, pylonMat);
    pylon.position.set(px, 18, 0);
    bridgeGroup.add(pylon);

    // Diagonal tension cables anchoring down along viaduct deck
    for (let k = 1; k <= 4; k++) {
      const cableLen = Math.hypot(16 + k * 6, 12 + k * 4);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, cableLen, 6), pylonMat);
      cable.position.set(px, 15 + k * 2.2, -(8 + k * 3.8));
      cable.rotation.x = 0.72;
      bridgeGroup.add(cable);

      const cableBack = cable.clone();
      cableBack.position.z = 8 + k * 3.8;
      cableBack.rotation.x = -0.72;
      bridgeGroup.add(cableBack);
    }
  }
  const crossTop = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 6.0, 1.6, 1.6), pylonMat);
  crossTop.position.set(0, 32, 0);
  bridgeGroup.add(crossTop);
  const crossMid = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 6.0, 1.0, 1.2), pylonMat);
  crossMid.position.set(0, 14, 0);
  bridgeGroup.add(crossMid);
  bridgeGroup.position.z = -315;
  group.add(bridgeGroup);
  scrollLandmarks.push({ mesh: bridgeGroup, z: -315, span: scrollSpan });

  // 10C. Perpendicular Cross-Overpass Bridges (living multi-level highway interchanges)
  for (const oz of [-95, -245]) {
    const overpass = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(110, 1.4, 11), barrierMat);
    deck.position.set(0, 10.6, 0);
    overpass.add(deck);
    const underStrip = new THREE.Mesh(
      new THREE.BoxGeometry(totalDeckWidth + 6, 0.16, 0.45),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false })
    );
    underStrip.position.set(0, 9.85, 0);
    overpass.add(underStrip);
    overpass.position.z = oz;
    group.add(overpass);
    scrollLandmarks.push({ mesh: overpass, z: oz, span: scrollSpan });
  }

  // 10D. Authentic Shuto C1 Green Highway Sign Gantries
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const z = scrollMaxZ - 75 - i * 165;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(totalDeckWidth + 2.4, 0.72, 0.65), steelMat);
    beam.position.set(0, 7.6, 0);
    g.add(beam);
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.6, 0.6), steelMat);
      col.position.set(side * (ROAD_WIDTH / 2 + 1.25), 3.7, 0);
      g.add(col);
    }
    const signTex = signage.gantrySigns[i % signage.gantrySigns.length];
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 2.85, 0.22),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: 0.85,
        roughness: 0.35,
      })
    );
    signBoard.position.set(0, 8.2, 0.45);
    g.add(signBoard);
    g.position.z = z;
    group.add(g);
    scrollLandmarks.push({ mesh: g, z, span: scrollSpan });
  }

  // 10E. Vertical Neon Tokyo Advertising Billboards & LED Screens (18 screens across 8 designs!)
  const billboardCount = 18;
  for (let i = 0; i < billboardCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tex = signage.neonBillboards[i % signage.neonBillboards.length];
    const bh = 12 + (i % 4) * 2.8;
    const bw = 5.4 + (i % 3) * 1.3;
    const bb = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, bh, bw),
      new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 1.9,
        roughness: 0.2,
        toneMapped: false,
      })
    );
    const z = scrollMaxZ - (i / billboardCount) * scrollSpan - 14;
    const extraLeft = side === -1 ? 4.2 : 0;
    bb.position.set(side * (ROAD_WIDTH / 2 + 10.6 + extraLeft + (i % 2) * 1.2), 14 + (i % 4) * 5.8, z);
    bb.rotation.y = side * -(0.14 + (i % 3) * 0.05);
    group.add(bb);
    scrollLandmarks.push({ mesh: bb, z, span: scrollSpan });
  }

  // Wide Electric-Blue "TOKYO 東京" Horizontal LED Screens flanking the right skyline
  const tokyoCanvas = document.createElement('canvas');
  tokyoCanvas.width = 512;
  tokyoCanvas.height = 256;
  const tCtx = tokyoCanvas.getContext('2d')!;
  const tGrad = tCtx.createLinearGradient(0, 0, 512, 256);
  tGrad.addColorStop(0, '#072285');
  tGrad.addColorStop(0.5, '#1d4ed8');
  tGrad.addColorStop(1, '#0284c7');
  tCtx.fillStyle = tGrad;
  tCtx.fillRect(0, 0, 512, 256);
  tCtx.strokeStyle = '#7dd3fc';
  tCtx.lineWidth = 8;
  tCtx.strokeRect(8, 8, 496, 240);
  tCtx.fillStyle = '#ffffff';
  tCtx.shadowColor = '#38bdf8';
  tCtx.shadowBlur = 24;
  tCtx.font = 'bold 104px sans-serif';
  tCtx.textAlign = 'center';
  tCtx.textBaseline = 'middle';
  tCtx.fillText('TOKYO', 256, 102);
  tCtx.font = 'bold 60px sans-serif';
  tCtx.fillStyle = '#e0f2fe';
  tCtx.fillText('東京', 256, 184);
  const tokyoLedTex = new THREE.CanvasTexture(tokyoCanvas);
  tokyoLedTex.colorSpace = THREE.SRGBColorSpace;
  const tokyoLedMat = new THREE.MeshStandardMaterial({
    map: tokyoLedTex,
    emissive: 0xffffff,
    emissiveMap: tokyoLedTex,
    emissiveIntensity: 2.15,
    roughness: 0.18,
    toneMapped: false,
  });
  for (let i = 0; i < 3; i++) {
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.35, 8.2, 16.5), tokyoLedMat);
    const z = scrollMaxZ - 55 - i * 165;
    led.position.set(ROAD_WIDTH / 2 + 12.2, 9.8, z);
    led.rotation.y = -0.06;
    group.add(led);
    scrollLandmarks.push({ mesh: led, z, span: scrollSpan });
  }

  // 10F. GPU-Instanced Japanese Black Pine & Fully Textured Moonlit Sakura Cherry Blossom Groves
  const pineCount = 72;
  const sakuraCount = 38;
  const sakuraAssets = natureAssets?.sakura;
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2a1f18, roughness: 0.94, metalness: 0.04 });
  const sakuraBarkMat = new THREE.MeshStandardMaterial({
    color: sakuraAssets ? 0xffffff : 0x2d1f1d,
    map: sakuraAssets?.bark.albedo ?? null,
    normalMap: sakuraAssets?.bark.normal ?? null,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: sakuraAssets?.bark.roughness ?? null,
    roughness: sakuraAssets ? 1.0 : 0.92,
    metalness: 0.05,
  });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.04, emissive: 0x081a12, emissiveIntensity: 0.25 });
  const sakuraLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: sakuraAssets?.canopy.albedo ?? null,
    normalMap: sakuraAssets?.canopy.normal ?? null,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: sakuraAssets?.canopy.roughness ?? null,
    roughness: sakuraAssets ? 0.9 : 0.78,
    metalness: 0.02,
    emissive: 0x6b2144,
    emissiveMap: sakuraAssets?.canopy.albedo ?? null,
    emissiveIntensity: sakuraAssets ? 0.52 : 0.65,
  });
  const sakuraCardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: sakuraAssets?.clusterCard ?? null,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.76,
    metalness: 0.02,
    emissive: 0x8f345d,
    emissiveMap: sakuraAssets?.clusterCard ?? null,
    emissiveIntensity: 0.42,
  });

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.2, 7);
  const branchGeo = new THREE.CylinderGeometry(0.08, 0.14, 2.0, 6);
  const pineConeGeo = new THREE.ConeGeometry(1.75, 4.2, 7);
  const sakuraCanopyGeo = new THREE.SphereGeometry(1.68, 12, 10);
  const sakuraCardGeo = new THREE.PlaneGeometry(4.2, 3.8);

  const pineTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, pineCount);
  const pineLowInst = new THREE.InstancedMesh(pineConeGeo, pineLeafMat, pineCount);
  const pineHighInst = new THREE.InstancedMesh(pineConeGeo, pineLeafMat, pineCount);
  pineTrunkInst.frustumCulled = false;
  pineLowInst.frustumCulled = false;
  pineHighInst.frustumCulled = false;

  const pineX = new Float32Array(pineCount);
  const pineZ = new Float32Array(pineCount);
  const pineScale = new Float32Array(pineCount);
  for (let i = 0; i < pineCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const baseDist = side === -1 ? 10.6 : 4.8;
    pineX[i] = side * (ROAD_WIDTH / 2 + baseDist + Math.random() * 5.2);
    pineZ[i] = scrollMaxZ - (i / pineCount) * scrollSpan + (Math.random() - 0.5) * 4.0;
    pineScale[i] = 0.82 + Math.random() * 0.65;
    const shade = 0.72 + Math.random() * 0.38;
    _color.setRGB(0.08 * shade, 0.28 * shade, 0.16 * shade);
    pineLowInst.setColorAt(i, _color);
    _color.setRGB(0.11 * shade, 0.35 * shade, 0.20 * shade);
    pineHighInst.setColorAt(i, _color);
  }
  if (pineLowInst.instanceColor) pineLowInst.instanceColor.needsUpdate = true;
  if (pineHighInst.instanceColor) pineHighInst.instanceColor.needsUpdate = true;
  group.add(pineTrunkInst, pineLowInst, pineHighInst);

  const sakuraTrunkInst = new THREE.InstancedMesh(trunkGeo, sakuraBarkMat, sakuraCount);
  const sakuraBranchInst = new THREE.InstancedMesh(branchGeo, sakuraBarkMat, sakuraCount);
  const sakuraCrownAInst = new THREE.InstancedMesh(sakuraCanopyGeo, sakuraLeafMat, sakuraCount);
  const sakuraCrownBInst = new THREE.InstancedMesh(sakuraCanopyGeo, sakuraLeafMat, sakuraCount);
  const sakuraCardAInst = new THREE.InstancedMesh(sakuraCardGeo, sakuraCardMat, sakuraCount);
  const sakuraCardBInst = new THREE.InstancedMesh(sakuraCardGeo, sakuraCardMat, sakuraCount);
  sakuraTrunkInst.frustumCulled = false;
  sakuraBranchInst.frustumCulled = false;
  sakuraCrownAInst.frustumCulled = false;
  sakuraCrownBInst.frustumCulled = false;
  sakuraCardAInst.frustumCulled = false;
  sakuraCardBInst.frustumCulled = false;
  sakuraCardAInst.visible = Boolean(sakuraAssets);
  sakuraCardBInst.visible = Boolean(sakuraAssets);

  const sakuraX = new Float32Array(sakuraCount);
  const sakuraZ = new Float32Array(sakuraCount);
  const sakuraScale = new Float32Array(sakuraCount);
  const sakuraYaw = new Float32Array(sakuraCount);
  for (let i = 0; i < sakuraCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const baseDist = side === -1 ? 10.8 : 4.9;
    sakuraX[i] = side * (ROAD_WIDTH / 2 + baseDist + Math.random() * 4.2);
    sakuraZ[i] = scrollMaxZ - (i / sakuraCount) * scrollSpan - 6.0;
    sakuraScale[i] = 0.8 + Math.random() * 0.55;
    sakuraYaw[i] = Math.random() * Math.PI * 2;
    const tint = 0.88 + Math.random() * 0.24;
    _color.setRGB(1.0 * tint, 0.84 * tint, 0.92 * tint);
    sakuraCrownAInst.setColorAt(i, _color);
    sakuraCardAInst.setColorAt(i, _color);
    _color.setRGB(1.0 * tint, 0.9 * tint, 0.95 * tint);
    sakuraCrownBInst.setColorAt(i, _color);
    sakuraCardBInst.setColorAt(i, _color);
  }
  if (sakuraCrownAInst.instanceColor) sakuraCrownAInst.instanceColor.needsUpdate = true;
  if (sakuraCrownBInst.instanceColor) sakuraCrownBInst.instanceColor.needsUpdate = true;
  if (sakuraCardAInst.instanceColor) sakuraCardAInst.instanceColor.needsUpdate = true;
  if (sakuraCardBInst.instanceColor) sakuraCardBInst.instanceColor.needsUpdate = true;
  group.add(sakuraTrunkInst, sakuraBranchInst, sakuraCrownAInst, sakuraCrownBInst, sakuraCardAInst, sakuraCardBInst);

  // Textured notched floating moonlit sakura petals drifting past the highway embankments
  const petalCount = 64;
  const petalGeo = new THREE.PlaneGeometry(0.24, 0.24);
  const petalMat = new THREE.MeshBasicMaterial({
    color: sakuraAssets ? 0xffffff : 0xffc6dc,
    map: sakuraAssets?.petal ?? null,
    transparent: true,
    opacity: sakuraAssets ? 0.86 : 0.62,
    alphaTest: sakuraAssets ? 0.12 : 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const petalInst = new THREE.InstancedMesh(petalGeo, petalMat, petalCount);
  petalInst.frustumCulled = false;
  const petalBaseX = new Float32Array(petalCount);
  const petalBaseY = new Float32Array(petalCount);
  const petalZ = new Float32Array(petalCount);
  const petalPhase = new Float32Array(petalCount);
  for (let i = 0; i < petalCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    petalBaseX[i] = side * (ROAD_WIDTH / 2 + 1.2 + Math.random() * 9.5);
    petalBaseY[i] = 1.4 + Math.random() * 8.5;
    petalZ[i] = -75 + Math.random() * 95;
    petalPhase[i] = Math.random() * Math.PI * 2;
  }
  group.add(petalInst);

  // 11. GPU-DRIVEN TINY TRANSPARENT TEXTURED RAIN (1 draw call, gossamer soft droplet sprites!)
  const maxRainDrops = 520;
  const baseQuad = new THREE.PlaneGeometry(0.036, 0.30);
  const rainGeo = new THREE.InstancedBufferGeometry();
  rainGeo.index = baseQuad.index;
  rainGeo.attributes.position = baseQuad.attributes.position;
  rainGeo.attributes.uv = baseQuad.attributes.uv;
  baseQuad.dispose();

  const rainOffsets = new Float32Array(maxRainDrops * 3);
  const rainSeeds = new Float32Array(maxRainDrops * 3);
  for (let i = 0; i < maxRainDrops; i++) {
    rainOffsets[i * 3] = (Math.random() - 0.5) * 28;
    rainOffsets[i * 3 + 1] = Math.random() * 18.0;
    rainOffsets[i * 3 + 2] = -68 + Math.random() * 82;
    rainSeeds[i * 3] = Math.random();
    rainSeeds[i * 3 + 1] = Math.random();
    rainSeeds[i * 3 + 2] = Math.random();
  }
  rainGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(rainOffsets, 3));
  rainGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(rainSeeds, 3));
  rainGeo.instanceCount = maxRainDrops;

  const rainMat = createRainShaderMaterial(rainTexture);
  const rainLines = new THREE.Mesh(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  group.add(rainLines);

  // 12. INSTANCING: Sparks / Collision / Weave Bursts
  const sparkCount = 96;
  const sparksMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.085, 0.085, 0.44),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
    sparkCount
  );
  sparksMesh.frustumCulled = false;
  const sparks: SparkParticle[] = Array.from({ length: sparkCount }, () => ({
    active: false,
    pos: new THREE.Vector3(0, -100, 0),
    vel: new THREE.Vector3(),
    life: 0,
    maxLife: 0.4,
    color: new THREE.Color(0xfbbf24),
  }));
  group.add(sparksMesh);

  // 13. INSTANCING: Drift Smoke & Puddle Water Spray Plumes
  const smokeCount = 120;
  const smokeGeo = new THREE.PlaneGeometry(1.1, 1.1);
  const smokeMat = new THREE.MeshBasicMaterial({
    map: smokeTexture,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    color: 0xffffff,
  });
  const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
  smokeMesh.frustumCulled = false;
  const smokePool: SmokeParticle[] = Array.from({ length: smokeCount }, () => ({
    active: false,
    pos: new THREE.Vector3(0, -100, 0),
    vel: new THREE.Vector3(),
    life: 0,
    maxLife: 0.55,
    baseScale: 0.8,
    color: new THREE.Color(0xdbeafe),
  }));
  let smokeCursor = 0;
  group.add(smokeMesh);

  // 14. INSTANCING: Persistent Tire Skidmarks on Wet Asphalt
  const skidCount = 140;
  const skidGeo = new THREE.PlaneGeometry(0.28, 1.25);
  skidGeo.rotateX(-Math.PI / 2);
  const skidMat = new THREE.MeshBasicMaterial({
    color: 0x05070a,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, skidCount);
  skidMesh.frustumCulled = false;
  const skids: SkidMark[] = Array.from({ length: skidCount }, () => ({
    active: false,
    x: 0,
    z: -1000,
    yaw: 0,
    alpha: 0,
  }));
  let skidCursor = 0;
  group.add(skidMesh);

  let rainEnabled = true;
  let rainScrollZ = 0;
  let volumetricEnabled = true;
  let sparksDirty = false;
  let smokeDirty = false;
  let skidDirty = false;

  // Skip duplicate shadow map rendering + heavy transparent VFX/cones/tiny chevrons inside planar Reflector pass!
  if (reflector) {
    const prevCones = new Array<boolean>(lampCones.length);
    const origBeforeRender = reflector.onBeforeRender.bind(reflector);
    reflector.onBeforeRender = (renderer, scene, camera, geometry, material, groupObj) => {
      const prevAutoShadow = renderer.shadowMap.autoUpdate;
      const prevRain = rainLines.visible;
      const prevSmoke = smokeMesh.visible;
      const prevSparks = sparksMesh.visible;
      const prevSkid = skidMesh.visible;
      const prevBeacon = beaconMesh.visible;
      const prevChevrons = chevronInst.visible;

      renderer.shadowMap.autoUpdate = false;
      rainLines.visible = false;
      smokeMesh.visible = false;
      sparksMesh.visible = false;
      skidMesh.visible = false;
      beaconMesh.visible = false;
      chevronInst.visible = false;
      for (let i = 0; i < lampCones.length; i++) {
        prevCones[i] = lampCones[i].visible;
        lampCones[i].visible = false;
      }

      origBeforeRender(renderer, scene, camera, geometry, material, groupObj);

      renderer.shadowMap.autoUpdate = prevAutoShadow;
      rainLines.visible = prevRain;
      smokeMesh.visible = prevSmoke;
      sparksMesh.visible = prevSparks;
      skidMesh.visible = prevSkid;
      beaconMesh.visible = prevBeacon;
      chevronInst.visible = prevChevrons;
      for (let i = 0; i < lampCones.length; i++) {
        lampCones[i].visible = prevCones[i];
      }
    };
  }

  const triggerSparks = (x: number, y: number, z: number, colorHex: number, count = 24) => {
    let spawned = 0;
    for (let i = 0; i < sparkCount && spawned < count; i++) {
      const p = sparks[i];
      if (!p.active) {
        p.active = true;
        p.pos.set(x + (Math.random() - 0.5) * 0.6, y + Math.random() * 0.35, z);
        p.vel.set((Math.random() - 0.5) * 14, 2.5 + Math.random() * 8.5, 6 + Math.random() * 18);
        p.maxLife = 0.25 + Math.random() * 0.35;
        p.life = p.maxLife;
        p.color.setHex(colorHex);
        spawned++;
      }
    }
    if (spawned > 0) sparksDirty = true;
  };

  const spawnSmoke = (x: number, y: number, z: number, vx: number, vy: number, colorHex: number, scale: number) => {
    const p = smokePool[smokeCursor];
    smokeCursor = (smokeCursor + 1) % smokeCount;
    p.active = true;
    p.pos.set(x + (Math.random() - 0.5) * 0.22, y, z + (Math.random() - 0.5) * 0.2);
    p.vel.set(vx + (Math.random() - 0.5) * 1.4, vy + Math.random() * 1.1, 4.5 + Math.random() * 3.0);
    p.maxLife = 0.42 + Math.random() * 0.28;
    p.life = p.maxLife;
    p.baseScale = scale;
    p.color.setHex(colorHex);
    smokeDirty = true;
  };

  const spawnSkidMark = (x: number, z: number, yaw: number) => {
    const s = skids[skidCursor];
    skidCursor = (skidCursor + 1) % skidCount;
    s.active = true;
    s.x = x;
    s.z = z;
    s.yaw = yaw;
    s.alpha = 1.0;
    skidDirty = true;
  };

  // Initialize hidden matrices once so idle pools never upload to GPU every frame
  _quat.identity();
  _pos.set(0, -100, 0);
  _scale.setScalar(0.001);
  _mat4.compose(_pos, _quat, _scale);
  for (let i = 0; i < sparkCount; i++) sparksMesh.setMatrixAt(i, _mat4);
  for (let i = 0; i < smokeCount; i++) smokeMesh.setMatrixAt(i, _mat4);
  for (let i = 0; i < skidCount; i++) skidMesh.setMatrixAt(i, _mat4);
  sparksMesh.instanceMatrix.needsUpdate = true;
  smokeMesh.instanceMatrix.needsUpdate = true;
  skidMesh.instanceMatrix.needsUpdate = true;

  const getTunnelFactor = () => {
    // 1 outside tunnel, smoothly fades to 0 inside concrete box tunnel
    const dist = Math.abs(tunnelZ) - (tunnelHalfLen - 1.5);
    return Math.max(0, Math.min(1, dist / 6.0));
  };

  return {
    group,
    skyDome,
    skyMaterial,
    reflector,
    roadMesh,
    roadMaterial,
    lampVolumetricMats,
    rainLines,
    getTunnelFactor,
    setDistrictTint: (warmHex: number, coolHex: number, lerpFactor: number, districtIdx = 0) => {
      const districtPalettes = [
        // 0: Синдзюку — electric blue & amber corporate towers
        { street: 0xffa852, rail: 0x38bdf8, bA: 0xdbeafe, bB: 0xfde68a, caps: [0xfbbf24, 0x38bdf8, 0xf43f5e], sak: 0x6b2144 },
        // 1: Сибуя — vivid neon magenta, violet & cyan
        { street: 0xec4899, rail: 0xe879f9, bA: 0xf5d0fe, bB: 0xa5f3fc, caps: [0xf43f5e, 0xa855f7, 0x22d3ee], sak: 0x86198f },
        // 2: Одайба — crisp coastal bay teal & ice white
        { street: 0x06b6d4, rail: 0x2dd4bf, bA: 0xccfbf1, bB: 0xbae6fd, caps: [0x2dd4bf, 0x38bdf8, 0xf8fafc], sak: 0x0f766e },
        // 3: Гиндза — luxury champagne gold & rose sunset
        { street: 0xf59e0b, rail: 0xfb923c, bA: 0xffedd5, bB: 0xfecdd3, caps: [0xfbbf24, 0xfb7185, 0x93c5fd], sak: 0x9f1239 },
      ];
      const pal = districtPalettes[districtIdx % districtPalettes.length];

      _color.setHex(warmHex);
      warmConeMat.uniforms.uColor.value.lerp(_color, lerpFactor);
      _color.setHex(coolHex);
      coolConeMat.uniforms.uColor.value.lerp(_color, lerpFactor);

      _color.setHex(pal.street);
      streetGlowMat.color.lerp(_color, lerpFactor);

      _color.setHex(pal.rail);
      (railTrackGlow.material as THREE.MeshBasicMaterial).color.lerp(_color, lerpFactor);

      buildingMats.forEach((bm, idx) => {
        _color.setHex(idx % 2 === 0 ? pal.bA : pal.bB);
        bm.emissive.lerp(_color, lerpFactor * 0.9);
      });
      capMats.forEach((cm, idx) => {
        _color.setHex(pal.caps[idx % pal.caps.length]);
        cm.color.lerp(_color, lerpFactor);
      });
      _color.setHex(pal.sak);
      sakuraLeafMat.emissive.lerp(_color, lerpFactor * 0.7);
    },
    triggerSparks,
    spawnSmoke,
    spawnSkidMark,
    setPlanarReflections: (enabled: boolean, scale = 0.42) => {
      if (reflector) {
        reflector.visible = enabled;
        if (enabled && scale > 0) {
          const rt = reflector.getRenderTarget();
          const w = Math.max(128, Math.min(400, Math.floor(window.innerWidth * scale)));
          const h = Math.max(128, Math.min(400, Math.floor(window.innerHeight * scale)));
          if (rt.width !== w || rt.height !== h) {
            rt.setSize(w, h);
          }
        }
      }
      roadMaterial.transparent = !isSoftwareGl && enabled;
      roadMaterial.needsUpdate = true;
    },
    setVolumetricLights: (enabled: boolean) => {
      volumetricEnabled = enabled;
      lampCones.forEach((c, i) => {
        const inTunnel = Math.abs(lampZ[i] - tunnelZ) < tunnelHalfLen + 2.5;
        c.visible = enabled && !inTunnel;
      });
    },
    setRainEnabled: (enabled: boolean, density = 1.0) => {
      rainEnabled = enabled;
      rainLines.visible = enabled;
      const activeCount = Math.max(0, Math.min(maxRainDrops, Math.round(maxRainDrops * density)));
      rainGeo.instanceCount = activeCount;
    },
    update: (dt: number, time: number, speedMs: number) => {
      const moveZ = speedMs * dt;
      skyMaterial.uniforms.uTime.value = time;

      // Scroll wet PBR asphalt & barrier maps
      const uvScroll = moveZ / 22;
      roadTextures.albedo.offset.y += uvScroll;
      roadTextures.normal.offset.y += uvScroll;
      roadTextures.roughness.offset.y += uvScroll;
      roadTextures.puddleAlpha.offset.y += uvScroll;
      concreteTextures.albedo.offset.x += moveZ / 25;
      concreteTextures.normal.offset.x += moveZ / 25;
      concreteTextures.roughness.offset.x += moveZ / 25;
      if (natureAssets?.embankment) {
        natureAssets.embankment.offset.y += moveZ / 24;
      }

      // Moving elevated Tokyo train gliding along parallel track!
      trainZ += (speedMs + 34) * dt;
      if (trainZ > 110) trainZ = -420;
      trainGroup.position.z = trainZ;

      // Reset reusable quaternion/scale cleanly before each instanced batch
      _quat.identity();
      _scale.set(1, 1, 1);

      for (let i = 0; i < chevronCount; i++) {
        chevronZ[i] += moveZ;
        if (chevronZ[i] > scrollMaxZ) chevronZ[i] -= scrollSpan;
        const side = i % 2 === 0 ? -1 : 1;
        _pos.set(side * (ROAD_WIDTH / 2 + 0.34), 0.72, chevronZ[i]);
        _mat4.compose(_pos, _quat, _scale);
        chevronInst.setMatrixAt(i, _mat4);
      }
      chevronInst.instanceMatrix.needsUpdate = true;

      for (const item of scrollLandmarks) {
        item.z += moveZ;
        if (item.z > scrollMaxZ) item.z -= item.span;
        item.mesh.position.z = item.z;
      }
      tunnelZ = tunnelLandmark.z;

      // Scroll roadside Japanese Black Pine groves
      for (let i = 0; i < pineCount; i++) {
        pineZ[i] += moveZ;
        if (pineZ[i] > scrollMaxZ) pineZ[i] -= scrollSpan;
        const s = pineScale[i];
        _scale.set(s, s, s);
        _pos.set(pineX[i], 0.1 + (s - 1) * 0.6, pineZ[i]);
        _mat4.compose(_pos, _quat, _scale);
        pineTrunkInst.setMatrixAt(i, _mat4);
        _pos.set(pineX[i], 2.9 * s, pineZ[i]);
        _mat4.compose(_pos, _quat, _scale);
        pineLowInst.setMatrixAt(i, _mat4);
        _scale.set(s * 0.72, s * 0.78, s * 0.72);
        _pos.set(pineX[i], 5.1 * s, pineZ[i]);
        _mat4.compose(_pos, _quat, _scale);
        pineHighInst.setMatrixAt(i, _mat4);
      }
      pineTrunkInst.instanceMatrix.needsUpdate = true;
      pineLowInst.instanceMatrix.needsUpdate = true;
      pineHighInst.instanceMatrix.needsUpdate = true;

      // Scroll textured Sakura cherry blossom trees with forked limb & crossed foliage cards
      for (let i = 0; i < sakuraCount; i++) {
        sakuraZ[i] += moveZ;
        if (sakuraZ[i] > scrollMaxZ) sakuraZ[i] -= scrollSpan;
        const s = sakuraScale[i];
        const yaw = sakuraYaw[i];
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(s, s * 0.96, s);
        _pos.set(sakuraX[i], 0.05 + (s - 1) * 0.5, sakuraZ[i]);
        _mat4.compose(_pos, _quat, _scale);
        sakuraTrunkInst.setMatrixAt(i, _mat4);

        // Angled secondary sakura limb
        _euler.set(0.28, yaw + 0.6, -0.58);
        _quat.setFromEuler(_euler);
        _scale.set(s, s, s);
        _pos.set(sakuraX[i] + 0.62 * s, 2.05 * s, sakuraZ[i] - 0.15 * s);
        _mat4.compose(_pos, _quat, _scale);
        sakuraBranchInst.setMatrixAt(i, _mat4);

        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(s * 1.18, s * 0.78, s * 1.08);
        _pos.set(sakuraX[i], 2.9 * s, sakuraZ[i]);
        _mat4.compose(_pos, _quat, _scale);
        sakuraCrownAInst.setMatrixAt(i, _mat4);

        _scale.set(s * 0.88, s * 0.66, s * 0.9);
        _pos.set(sakuraX[i] + 0.9 * s, 3.45 * s, sakuraZ[i] - 0.52 * s);
        _mat4.compose(_pos, _quat, _scale);
        sakuraCrownBInst.setMatrixAt(i, _mat4);

        // Crossed airy alpha-cutout blossom cluster sprite cards framing each crown
        _scale.set(s, s, s);
        _euler.set(0.08, yaw + 0.35, 0.05);
        _quat.setFromEuler(_euler);
        _pos.set(sakuraX[i] + 0.15 * s, 3.15 * s, sakuraZ[i]);
        _mat4.compose(_pos, _quat, _scale);
        sakuraCardAInst.setMatrixAt(i, _mat4);

        _euler.set(-0.08, yaw + 1.92, -0.05);
        _quat.setFromEuler(_euler);
        _pos.set(sakuraX[i] + 0.35 * s, 3.28 * s, sakuraZ[i] - 0.25 * s);
        _mat4.compose(_pos, _quat, _scale);
        sakuraCardBInst.setMatrixAt(i, _mat4);
      }
      sakuraTrunkInst.instanceMatrix.needsUpdate = true;
      sakuraBranchInst.instanceMatrix.needsUpdate = true;
      sakuraCrownAInst.instanceMatrix.needsUpdate = true;
      sakuraCrownBInst.instanceMatrix.needsUpdate = true;
      sakuraCardAInst.instanceMatrix.needsUpdate = true;
      sakuraCardBInst.instanceMatrix.needsUpdate = true;
      _quat.identity();

      // Drift tiny moonlit sakura petals past highway
      for (let i = 0; i < petalCount; i++) {
        petalZ[i] += (speedMs * 0.72 + 4.5) * dt;
        if (petalZ[i] > 20) petalZ[i] -= 95;
        const ph = petalPhase[i] + time * 1.6;
        _pos.set(
          petalBaseX[i] + Math.sin(ph) * 1.4,
          ((petalBaseY[i] - time * 0.75) % 8.5 + 8.5) % 8.5 + 0.6,
          petalZ[i]
        );
        _euler.set(ph * 1.2, ph * 0.9, ph * 1.5);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        petalInst.setMatrixAt(i, _mat4);
      }
      petalInst.instanceMatrix.needsUpdate = true;
      _quat.identity();

      for (let i = 0; i < lampCount; i++) {
        lampZ[i] += moveZ;
        if (lampZ[i] > scrollMaxZ) lampZ[i] -= scrollSpan;
        const side = lampSides[i];
        const z = lampZ[i];
        const inTunnel = Math.abs(z - tunnelZ) < tunnelHalfLen + 2.5;
        if (inTunnel) {
          _pos.set(0, -100, z);
          _scale.setScalar(0.001);
          _mat4.compose(_pos, _quat, _scale);
          poleInst.setMatrixAt(i, _mat4);
          armInst.setMatrixAt(i, _mat4);
          headInst.setMatrixAt(i, _mat4);
          lampCones[i].visible = false;
        } else {
          _scale.set(1, 1, 1);
          _pos.set(side * (ROAD_WIDTH / 2 + 1.0), 4.4, z);
          _mat4.compose(_pos, _quat, _scale);
          poleInst.setMatrixAt(i, _mat4);
          _pos.set(side * (ROAD_WIDTH / 2 - 0.55), 8.65, z);
          _mat4.compose(_pos, _quat, _scale);
          armInst.setMatrixAt(i, _mat4);
          _pos.set(side * (ROAD_WIDTH / 2 - 1.15), 8.52, z);
          _mat4.compose(_pos, _quat, _scale);
          headInst.setMatrixAt(i, _mat4);
          lampCones[i].position.z = z;
          lampCones[i].visible = volumetricEnabled;
        }
      }
      poleInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      for (const vm of lampVolumetricMats) vm.uniforms.uTime.value = time;

      for (let i = 0; i < buildingData.length; i++) {
        const b = buildingData[i];
        b.z += moveZ;
        if (b.z > scrollMaxZ) b.z -= scrollSpan;
        _pos.set(b.x, b.y, b.z);
        _scale.set(b.sx, b.sy, b.sz);
        _mat4.compose(_pos, _quat, _scale);
        b.mesh.setMatrixAt(b.index, _mat4);
      }
      for (let v = 0; v < buildingMeshes.length; v++) {
        buildingMeshes[v].instanceMatrix.needsUpdate = true;
      }

      for (let i = 0; i < beaconCount; i++) {
        const bp = beaconPositions[i];
        bp.z += moveZ;
        if (bp.z > scrollMaxZ) bp.z -= scrollSpan;
        const pulse = Math.sin(time * 2.5 + i * 1.4) > 0.25 ? 1.0 : 0.35;
        _pos.set(bp.x, bp.y, bp.z);
        _scale.setScalar(pulse);
        _mat4.compose(_pos, _quat, _scale);
        beaconMesh.setMatrixAt(i, _mat4);
      }
      beaconMesh.instanceMatrix.needsUpdate = true;

      // Single-uniform GPU rain update (zero CPU loops, smooth accumulated scroll!)
      if (rainEnabled) {
        rainScrollZ += (speedMs * 1.15 + 4.0) * dt;
        rainMat.uniforms.uTime.value = time;
        rainMat.uniforms.uScrollZ.value = rainScrollZ;
        rainMat.uniforms.uSpeedMs.value = speedMs;
        rainMat.uniforms.uTunnelZ.value = tunnelZ;
        rainMat.uniforms.uTunnelHalfLen.value = tunnelHalfLen;
      }

      // Sparks (only upload GPU buffers when at least one spark is active!)
      if (sparksDirty) {
        let anyActive = false;
        _quat.identity();
        for (let i = 0; i < sparkCount; i++) {
          const p = sparks[i];
          if (!p.active) continue;
          p.life -= dt;
          if (p.life <= 0) {
            p.active = false;
            _pos.set(0, -100, 0);
            _scale.setScalar(0.001);
          } else {
            anyActive = true;
            p.vel.y -= 22 * dt;
            p.pos.addScaledVector(p.vel, dt);
            if (p.pos.y < 0.08) {
              p.pos.y = 0.08;
              p.vel.y *= -0.45;
            }
            const t = p.life / p.maxLife;
            _pos.copy(p.pos);
            _scale.set(t, t, t * (1 + speedMs * 0.02));
            sparksMesh.setColorAt(i, p.color);
          }
          _mat4.compose(_pos, _quat, _scale);
          sparksMesh.setMatrixAt(i, _mat4);
        }
        sparksMesh.instanceMatrix.needsUpdate = true;
        if (sparksMesh.instanceColor) sparksMesh.instanceColor.needsUpdate = true;
        sparksDirty = anyActive;
      }

      // Billowing Drift Smoke & Water Splash Plumes
      if (smokeDirty) {
        let anyActive = false;
        _quat.identity();
        for (let i = 0; i < smokeCount; i++) {
          const p = smokePool[i];
          if (!p.active) continue;
          p.life -= dt;
          if (p.life <= 0) {
            p.active = false;
            _pos.set(0, -100, 0);
            _scale.setScalar(0.001);
          } else {
            anyActive = true;
            p.pos.x += p.vel.x * dt;
            p.pos.y += p.vel.y * dt;
            p.pos.z += (p.vel.z + moveZ * 0.6) * dt;
            const prog = 1 - p.life / p.maxLife;
            const sz = p.baseScale * (0.45 + prog * 1.9);
            _pos.copy(p.pos);
            _scale.set(sz, sz, 1);
            smokeMesh.setColorAt(i, p.color);
          }
          _mat4.compose(_pos, _quat, _scale);
          smokeMesh.setMatrixAt(i, _mat4);
        }
        smokeMesh.instanceMatrix.needsUpdate = true;
        if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
        smokeDirty = anyActive;
      }

      // Persistent scrolling wet tire skidmarks
      if (skidDirty) {
        let anyActive = false;
        for (let i = 0; i < skidCount; i++) {
          const s = skids[i];
          if (!s.active) continue;
          s.z += moveZ;
          if (s.z > 24) {
            s.active = false;
            _pos.set(0, -100, 0);
            _scale.setScalar(0.001);
            _quat.identity();
          } else {
            anyActive = true;
            _euler.set(0, s.yaw, 0);
            _quat.setFromEuler(_euler);
            _pos.set(s.x, 0.02, s.z);
            _scale.set(1, 1, 1 + speedMs * 0.015);
          }
          _mat4.compose(_pos, _quat, _scale);
          skidMesh.setMatrixAt(i, _mat4);
        }
        skidMesh.instanceMatrix.needsUpdate = true;
        skidDirty = anyActive;
      }
    },
    dispose: () => {
      if (reflector) {
        reflector.getRenderTarget().dispose();
      }
      rainGeo.dispose();
      rainMat.dispose();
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
