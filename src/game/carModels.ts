import * as THREE from 'three';
import { CarbonPBRTextures, createCarBrandBadgeTexture, SurfacePBRTextures } from './textures';
import { createVolumetricConeMaterial } from './shaders';
import { CarFinish, CarId, getCarSpec } from './types';

export interface CarPBRAssets {
  flakeNormal: THREE.CanvasTexture;
  tire: SurfacePBRTextures;
  rotor: { normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture };
  body?: SurfacePBRTextures;
  livery?: SurfacePBRTextures;
  grille?: THREE.CanvasTexture;
  glass?: THREE.CanvasTexture;
}

export interface HeroCarRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  carId: CarId;
  paintMaterial: THREE.MeshPhysicalMaterial;
  hullPaintMaterial: THREE.MeshPhysicalMaterial;
  tailLightMaterial: THREE.MeshStandardMaterial;
  brakeStripMaterial: THREE.MeshStandardMaterial;
  headlightMaterial: THREE.MeshStandardMaterial;
  volumetricMaterials: THREE.ShaderMaterial[];
  volumetricGroup: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Group[];
  flames: THREE.Mesh[];
  flameMaterial: THREE.MeshBasicMaterial;
  underglowLight: THREE.PointLight;
  setFinish: (finish: CarFinish) => void;
  setVolumetricVisible: (visible: boolean) => void;
  setHeadlightBeamsVisible: (visible: boolean) => void;
  updateVisuals: (
    dt: number,
    time: number,
    speedMs: number,
    steer: number,
    isBraking: boolean,
    isNitro: boolean,
    isGas?: boolean
  ) => void;
  dispose: () => void;
}

export type TrafficType = 'sedan' | 'taxi' | 'suv' | 'kei_van' | 'coupe' | 'hatch' | 'truck';

export interface TrafficCarRig {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  leftSignalMat: THREE.MeshBasicMaterial;
  rightSignalMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshStandardMaterial;
  halfWidth: number;
  halfLength: number;
  type: TrafficType;
  lane: number;
  targetLane: number;
  laneChangeTimer: number;
  signalSide: -1 | 0 | 1;
  speedMs: number;
  nearMissed: boolean;
  active: boolean;
}

interface LoftStation {
  z: number;       // longitudinal position (-Z is front, +Z is rear)
  bottomY: number; // rocker/bumper bottom height
  midY: number;    // widest fender waist height
  topY: number;    // hood / beltline / deck height
  bottomW: number; // half-width at bottom
  midW: number;    // half-width at widest waist / fender flare
  topW: number;    // half-width at upper shoulder edge
  crown: number;   // center hood/deck arch height above topY
}

/**
 * Generates a closed, smoothly shaded lofted automotive hull or greenhouse BufferGeometry.
 * Cross-sections have realistic tumblehome curvature (sides bow outward at the waist
 * and taper inward at the top and bottom) with clean UV mapping and outward normals.
 */
function buildLoftedHull(stations: LoftStation[], closeCaps = true): THREE.BufferGeometry {
  const segsPerRing = 14; // points around full loop (counter-clockwise looking toward -Z)
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const minZ = stations[0].z;
  const maxZ = stations[stations.length - 1].z;
  const zSpan = Math.max(0.001, maxZ - minZ);

  const sampleRing = (s: LoftStation): Array<[number, number]> => {
    const bW = s.bottomW;
    const mW = s.midW;
    const tW = s.topW;
    const bY = s.bottomY;
    const mY = s.midY;
    const tY = s.topY;
    const cY = tY + s.crown;

    // 14-point smooth symmetrical cross-section loop:
    // Start bottom-center -> right side up -> top center -> left side down
    return [
      [0, bY],
      [bW * 0.65, bY],
      [bW, bY + (mY - bY) * 0.16],
      [mW * 0.99, bY + (mY - bY) * 0.58],
      [mW, mY],
      [tW + (mW - tW) * 0.42, mY + (tY - mY) * 0.68],
      [tW, tY],
      [tW * 0.52, tY + s.crown * 0.85],
      [0, cY],
      [-tW * 0.52, tY + s.crown * 0.85],
      [-tW, tY],
      [-(tW + (mW - tW) * 0.42), mY + (tY - mY) * 0.68],
      [-mW, mY],
      [-mW * 0.99, bY + (mY - bY) * 0.58],
    ];
  };

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const ring = sampleRing(st);
    const vCoord = (st.z - minZ) / zSpan;
    for (let j = 0; j < segsPerRing; j++) {
      const [px, py] = ring[j];
      positions.push(px, py, st.z);
      uvs.push(j / segsPerRing, vCoord);
    }
  }

  // Connect adjacent station rings (outward CCW winding)
  for (let i = 0; i < stations.length - 1; i++) {
    const rowA = i * segsPerRing;
    const rowB = (i + 1) * segsPerRing;
    for (let j = 0; j < segsPerRing; j++) {
      const next = (j + 1) % segsPerRing;
      const a = rowA + j;
      const b = rowA + next;
      const c = rowB + next;
      const d = rowB + j;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // End caps (front bumper face normal -Z, rear fascia normal +Z)
  if (closeCaps) {
    const first = stations[0];
    const frontCenterIdx = positions.length / 3;
    positions.push(0, (first.bottomY + first.topY) * 0.5, first.z - 0.035);
    uvs.push(0.5, 0.5);
    for (let j = 0; j < segsPerRing; j++) {
      const next = (j + 1) % segsPerRing;
      indices.push(frontCenterIdx, next, j);
    }

    const last = stations[stations.length - 1];
    const rearStart = (stations.length - 1) * segsPerRing;
    const rearCenterIdx = positions.length / 3;
    positions.push(0, (last.bottomY + last.topY) * 0.5, last.z + 0.03);
    uvs.push(0.5, 0.5);
    for (let j = 0; j < segsPerRing; j++) {
      const next = (j + 1) % segsPerRing;
      indices.push(rearCenterIdx, rearStart + j, rearStart + next);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a realistic tire with curved sidewall using LatheGeometry + concave rim + brake caliper.
 */
function createSculptedWheel(
  radius: number,
  width: number,
  rimColor: number,
  caliperColor: number,
  spokeCount = 6,
  isLeft = true,
  carPBR?: CarPBRAssets
): { wheel: THREE.Group; spinGroup: THREE.Group } {
  const wheel = new THREE.Group();
  const spinGroup = new THREE.Group();
  wheel.add(spinGroup);

  const halfW = width * 0.5;
  // Curved tire cross-section profile for LatheGeometry (revolved around Y, rotated to X)
  const tireProfile = [
    new THREE.Vector2(radius * 0.68, -halfW * 0.90),
    new THREE.Vector2(radius * 0.90, -halfW),
    new THREE.Vector2(radius * 0.99, -halfW * 0.80),
    new THREE.Vector2(radius, -halfW * 0.45),
    new THREE.Vector2(radius, halfW * 0.45),
    new THREE.Vector2(radius * 0.99, halfW * 0.80),
    new THREE.Vector2(radius * 0.90, halfW),
    new THREE.Vector2(radius * 0.68, halfW * 0.90),
  ];
  const tireGeo = new THREE.LatheGeometry(tireProfile, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: carPBR ? 0xffffff : 0x101318,
    map: carPBR?.tire.albedo ?? null,
    normalMap: carPBR?.tire.normal ?? null,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: carPBR?.tire.roughness ?? null,
    roughness: carPBR ? 1.0 : 0.84,
    metalness: 0.08,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.18,
    metalness: 0.94,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    roughness: 0.3,
    metalness: 0.88,
  });
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    normalMap: carPBR?.rotor.normal ?? null,
    roughnessMap: carPBR?.rotor.roughness ?? null,
    roughness: carPBR ? 1.0 : 0.32,
    metalness: 0.88,
  });

  // Outer rim barrel lip
  const lipGeo = new THREE.CylinderGeometry(radius * 0.70, radius * 0.70, width * 0.88, 22, 1, true);
  lipGeo.rotateZ(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, rimMat);
  spinGroup.add(lip);

  // Dark recessed wheel inner face
  const barrelGeo = new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width * 0.62, 18);
  barrelGeo.rotateZ(Math.PI / 2);
  spinGroup.add(new THREE.Mesh(barrelGeo, barrelMat));

  // Ventilated brake rotor disc
  const discGeo = new THREE.CylinderGeometry(radius * 0.50, radius * 0.50, 0.04, 18);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.x = (isLeft ? -1 : 1) * (width * 0.14);
  spinGroup.add(disc);

  // Deep-dish outward face offset
  const outerX = (isLeft ? -1 : 1) * (width * 0.36);

  // Thin motorsport spokes
  const spokeGeo = new THREE.BoxGeometry(0.032, radius * 0.62, radius * 0.085);
  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.set(
      outerX,
      Math.cos(angle) * radius * 0.35,
      Math.sin(angle) * radius * 0.35
    );
    spoke.rotation.x = angle;
    spinGroup.add(spoke);
  }

  // Center lock / lug hub cap
  const hubGeo = new THREE.CylinderGeometry(radius * 0.14, radius * 0.15, 0.06, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  hub.position.x = outerX;
  spinGroup.add(hub);

  // Stationary Brembo brake caliper (does NOT spin with wheel!)
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, radius * 0.32, radius * 0.18),
    new THREE.MeshStandardMaterial({
      color: caliperColor,
      roughness: 0.25,
      metalness: 0.45,
    })
  );
  caliper.position.set((isLeft ? -1 : 1) * (width * 0.22), radius * 0.14, radius * 0.32);
  wheel.add(caliper);

  return { wheel, spinGroup };
}

function addWheelWellArches(parent: THREE.Group, coords: Array<[number, number]>, r: number): void {
  const archMat = new THREE.MeshStandardMaterial({
    color: 0x05070b,
    roughness: 0.96,
    metalness: 0.0,
  });
  const archGeo = new THREE.CylinderGeometry(r + 0.075, r + 0.075, 0.38, 16, 1, false, 0, Math.PI);
  archGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of coords) {
    const well = new THREE.Mesh(archGeo, archMat);
    well.position.set(wx * 0.92, r + 0.02, wz);
    parent.add(well);
  }
}

function getHeroBodyStations(carId: CarId): { body: LoftStation[]; cabin: LoftStation[]; length: number } {
  if (carId === 'supra') {
    // Long curvy bulbous Supra MK4 fastback — high rounded crown, pinched door waist, swelling rear haunches
    return {
      length: 4.54,
      body: [
        { z: -2.27, bottomY: 0.23, midY: 0.44, topY: 0.59, bottomW: 0.58, midW: 0.68, topW: 0.54, crown: 0.08 },
        { z: -1.96, bottomY: 0.18, midY: 0.48, topY: 0.69, bottomW: 0.84, midW: 0.96, topW: 0.80, crown: 0.11 },
        { z: -1.26, bottomY: 0.18, midY: 0.53, topY: 0.78, bottomW: 0.90, midW: 1.02, topW: 0.88, crown: 0.11 },
        { z: -0.45, bottomY: 0.18, midY: 0.54, topY: 0.81, bottomW: 0.84, midW: 0.90, topW: 0.80, crown: 0.07 },
        { z:  0.48, bottomY: 0.18, midY: 0.55, topY: 0.84, bottomW: 0.86, midW: 0.94, topW: 0.83, crown: 0.07 },
        { z:  1.30, bottomY: 0.19, midY: 0.58, topY: 0.87, bottomW: 0.95, midW: 1.08, topW: 0.93, crown: 0.08 },
        { z:  1.96, bottomY: 0.22, midY: 0.55, topY: 0.82, bottomW: 0.86, midW: 0.98, topW: 0.81, crown: 0.07 },
        { z:  2.27, bottomY: 0.28, midY: 0.49, topY: 0.72, bottomW: 0.66, midW: 0.78, topW: 0.64, crown: 0.05 },
      ],
      cabin: [
        { z: -0.70, bottomY: 0.77, midY: 0.81, topY: 0.84, bottomW: 0.76, midW: 0.74, topW: 0.66, crown: 0.03 },
        { z: -0.02, bottomY: 0.79, midY: 1.09, topY: 1.24, bottomW: 0.79, midW: 0.66, topW: 0.52, crown: 0.07 },
        { z:  0.76, bottomY: 0.81, midY: 1.07, topY: 1.20, bottomW: 0.79, midW: 0.65, topW: 0.50, crown: 0.06 },
        { z:  1.76, bottomY: 0.81, midY: 0.86, topY: 0.89, bottomW: 0.72, midW: 0.66, topW: 0.54, crown: 0.03 },
      ],
    };
  }

  if (carId === 'gt3') {
    // Authentic Porsche 911 GT3 RS teardrop silhouette — super low sloped frog nose, sweeping roof straight into massive rear hips
    return {
      length: 4.56,
      body: [
        { z: -2.28, bottomY: 0.16, midY: 0.30, topY: 0.42, bottomW: 0.66, midW: 0.75, topW: 0.62, crown: 0.01 },
        { z: -1.94, bottomY: 0.15, midY: 0.40, topY: 0.56, bottomW: 0.88, midW: 0.96, topW: 0.85, crown: -0.01 },
        { z: -1.26, bottomY: 0.15, midY: 0.47, topY: 0.70, bottomW: 0.91, midW: 1.00, topW: 0.90, crown: -0.02 },
        { z: -0.50, bottomY: 0.16, midY: 0.49, topY: 0.75, bottomW: 0.86, midW: 0.92, topW: 0.82, crown: 0.03 },
        { z:  0.38, bottomY: 0.16, midY: 0.52, topY: 0.80, bottomW: 0.92, midW: 1.02, topW: 0.89, crown: 0.04 },
        { z:  1.34, bottomY: 0.17, midY: 0.58, topY: 0.89, bottomW: 1.00, midW: 1.14, topW: 0.99, crown: 0.05 },
        { z:  1.98, bottomY: 0.21, midY: 0.55, topY: 0.83, bottomW: 0.92, midW: 1.04, topW: 0.88, crown: 0.04 },
        { z:  2.28, bottomY: 0.26, midY: 0.49, topY: 0.71, bottomW: 0.74, midW: 0.86, topW: 0.72, crown: 0.02 },
      ],
      cabin: [
        { z: -0.98, bottomY: 0.71, midY: 0.75, topY: 0.78, bottomW: 0.77, midW: 0.74, topW: 0.67, crown: 0.02 },
        { z: -0.22, bottomY: 0.75, midY: 1.08, topY: 1.26, bottomW: 0.79, midW: 0.67, topW: 0.52, crown: 0.08 },
        { z:  0.50, bottomY: 0.80, midY: 1.07, topY: 1.22, bottomW: 0.80, midW: 0.66, topW: 0.52, crown: 0.07 },
        { z:  1.90, bottomY: 0.84, midY: 0.90, topY: 0.93, bottomW: 0.78, midW: 0.70, topW: 0.58, crown: 0.03 },
      ],
    };
  }

  if (carId === 'rx7') {
    // Compact ultra-curvy Mazda RX-7 FD3S coke-bottle rotary coupe — shortest car, narrow pinched waist, round bubble roof
    return {
      length: 4.18,
      body: [
        { z: -2.09, bottomY: 0.19, midY: 0.34, topY: 0.45, bottomW: 0.60, midW: 0.70, topW: 0.56, crown: 0.05 },
        { z: -1.72, bottomY: 0.16, midY: 0.42, topY: 0.58, bottomW: 0.84, midW: 0.95, topW: 0.78, crown: 0.07 },
        { z: -1.16, bottomY: 0.16, midY: 0.47, topY: 0.68, bottomW: 0.87, midW: 0.98, topW: 0.84, crown: 0.07 },
        { z: -0.38, bottomY: 0.16, midY: 0.48, topY: 0.71, bottomW: 0.79, midW: 0.86, topW: 0.75, crown: 0.05 },
        { z:  0.42, bottomY: 0.16, midY: 0.49, topY: 0.73, bottomW: 0.81, midW: 0.89, topW: 0.77, crown: 0.05 },
        { z:  1.22, bottomY: 0.17, midY: 0.53, topY: 0.79, bottomW: 0.91, midW: 1.03, topW: 0.88, crown: 0.06 },
        { z:  1.84, bottomY: 0.21, midY: 0.50, topY: 0.74, bottomW: 0.80, midW: 0.90, topW: 0.75, crown: 0.05 },
        { z:  2.09, bottomY: 0.27, midY: 0.45, topY: 0.64, bottomW: 0.64, midW: 0.73, topW: 0.59, crown: 0.04 },
      ],
      cabin: [
        { z: -0.68, bottomY: 0.70, midY: 0.74, topY: 0.77, bottomW: 0.73, midW: 0.70, topW: 0.64, crown: 0.02 },
        { z: -0.04, bottomY: 0.72, midY: 0.99, topY: 1.13, bottomW: 0.75, midW: 0.62, topW: 0.46, crown: 0.07 },
        { z:  0.60, bottomY: 0.73, midY: 0.97, topY: 1.10, bottomW: 0.74, midW: 0.60, topW: 0.45, crown: 0.06 },
        { z:  1.56, bottomY: 0.74, midY: 0.80, topY: 0.83, bottomW: 0.68, midW: 0.61, topW: 0.50, crown: 0.03 },
      ],
    };
  }

  if (carId === 'nsx') {
    // Extreme cab-forward flat mid-engine Honda NSX Type-R wedge — razor-low nose, long flat squared rear engine deck
    return {
      length: 4.52,
      body: [
        { z: -2.26, bottomY: 0.15, midY: 0.26, topY: 0.36, bottomW: 0.68, midW: 0.78, topW: 0.66, crown: 0.01 },
        { z: -1.84, bottomY: 0.14, midY: 0.34, topY: 0.50, bottomW: 0.86, midW: 0.95, topW: 0.85, crown: 0.02 },
        { z: -1.08, bottomY: 0.14, midY: 0.42, topY: 0.64, bottomW: 0.90, midW: 0.99, topW: 0.90, crown: 0.02 },
        { z: -0.25, bottomY: 0.14, midY: 0.47, topY: 0.71, bottomW: 0.90, midW: 0.97, topW: 0.88, crown: 0.01 },
        { z:  0.70, bottomY: 0.14, midY: 0.49, topY: 0.75, bottomW: 0.92, midW: 1.00, topW: 0.90, crown: 0.01 },
        { z:  1.45, bottomY: 0.16, midY: 0.51, topY: 0.77, bottomW: 0.93, midW: 1.02, topW: 0.91, crown: 0.01 },
        { z:  2.02, bottomY: 0.20, midY: 0.50, topY: 0.76, bottomW: 0.90, midW: 0.98, topW: 0.88, crown: 0.01 },
        { z:  2.26, bottomY: 0.25, midY: 0.46, topY: 0.70, bottomW: 0.86, midW: 0.94, topW: 0.84, crown: 0.00 },
      ],
      cabin: [
        { z: -1.36, bottomY: 0.61, midY: 0.65, topY: 0.68, bottomW: 0.79, midW: 0.76, topW: 0.69, crown: 0.01 },
        { z: -0.44, bottomY: 0.69, midY: 0.97, topY: 1.11, bottomW: 0.80, midW: 0.66, topW: 0.55, crown: 0.02 },
        { z:  0.34, bottomY: 0.73, midY: 0.97, topY: 1.10, bottomW: 0.80, midW: 0.65, topW: 0.54, crown: 0.02 },
        { z:  1.05, bottomY: 0.75, midY: 0.80, topY: 0.83, bottomW: 0.76, midW: 0.70, topW: 0.62, crown: 0.01 },
      ],
    };
  }

  if (carId === 'evo') {
    // Tall upright boxy 4-door Mitsubishi Lancer Evo IX rally sedan — unmistakable high cabin, steep windshield & boxy shoulders
    return {
      length: 4.50,
      body: [
        { z: -2.25, bottomY: 0.21, midY: 0.46, topY: 0.68, bottomW: 0.82, midW: 0.89, topW: 0.81, crown: 0.02 },
        { z: -1.94, bottomY: 0.20, midY: 0.52, topY: 0.78, bottomW: 0.90, midW: 0.97, topW: 0.89, crown: 0.03 },
        { z: -1.24, bottomY: 0.20, midY: 0.57, topY: 0.85, bottomW: 0.92, midW: 0.99, topW: 0.91, crown: 0.03 },
        { z: -0.45, bottomY: 0.20, midY: 0.59, topY: 0.88, bottomW: 0.91, midW: 0.96, topW: 0.90, crown: 0.01 },
        { z:  0.65, bottomY: 0.20, midY: 0.60, topY: 0.90, bottomW: 0.92, midW: 0.97, topW: 0.91, crown: 0.01 },
        { z:  1.38, bottomY: 0.21, midY: 0.61, topY: 0.91, bottomW: 0.94, midW: 1.02, topW: 0.93, crown: 0.01 },
        { z:  2.02, bottomY: 0.24, midY: 0.59, topY: 0.89, bottomW: 0.90, midW: 0.97, topW: 0.89, crown: 0.01 },
        { z:  2.25, bottomY: 0.27, midY: 0.56, topY: 0.86, bottomW: 0.85, midW: 0.92, topW: 0.84, crown: 0.01 },
      ],
      cabin: [
        { z: -0.84, bottomY: 0.84, midY: 0.89, topY: 0.92, bottomW: 0.84, midW: 0.83, topW: 0.78, crown: 0.01 },
        { z: -0.28, bottomY: 0.87, midY: 1.24, topY: 1.44, bottomW: 0.84, midW: 0.77, topW: 0.69, crown: 0.02 },
        { z:  0.90, bottomY: 0.88, midY: 1.24, topY: 1.43, bottomW: 0.84, midW: 0.76, topW: 0.68, crown: 0.02 },
        { z:  1.42, bottomY: 0.88, midY: 0.94, topY: 0.97, bottomW: 0.82, midW: 0.78, topW: 0.72, crown: 0.01 },
      ],
    };
  }

  if (carId === 'm4') {
    // Muscular BMW M4 Competition coupe — tall vertical aggressive nose, chiseled power-dome hood, broad planted hips
    return {
      length: 4.72,
      body: [
        { z: -2.36, bottomY: 0.18, midY: 0.48, topY: 0.72, bottomW: 0.82, midW: 0.90, topW: 0.81, crown: 0.04 },
        { z: -2.02, bottomY: 0.18, midY: 0.52, topY: 0.78, bottomW: 0.91, midW: 1.00, topW: 0.90, crown: 0.08 },
        { z: -1.26, bottomY: 0.18, midY: 0.56, topY: 0.84, bottomW: 0.93, midW: 1.02, topW: 0.92, crown: 0.09 },
        { z: -0.45, bottomY: 0.18, midY: 0.58, topY: 0.86, bottomW: 0.92, midW: 0.98, topW: 0.90, crown: 0.04 },
        { z:  0.52, bottomY: 0.18, midY: 0.59, topY: 0.89, bottomW: 0.93, midW: 1.00, topW: 0.91, crown: 0.04 },
        { z:  1.38, bottomY: 0.19, midY: 0.60, topY: 0.91, bottomW: 0.96, midW: 1.08, topW: 0.95, crown: 0.04 },
        { z:  2.06, bottomY: 0.22, midY: 0.58, topY: 0.87, bottomW: 0.90, midW: 0.99, topW: 0.87, crown: 0.03 },
        { z:  2.36, bottomY: 0.26, midY: 0.53, topY: 0.80, bottomW: 0.82, midW: 0.91, topW: 0.80, crown: 0.02 },
      ],
      cabin: [
        { z: -0.82, bottomY: 0.81, midY: 0.85, topY: 0.88, bottomW: 0.83, midW: 0.80, topW: 0.74, crown: 0.02 },
        { z: -0.14, bottomY: 0.84, midY: 1.15, topY: 1.31, bottomW: 0.84, midW: 0.73, topW: 0.61, crown: 0.03 },
        { z:  0.76, bottomY: 0.85, midY: 1.13, topY: 1.28, bottomW: 0.83, midW: 0.71, topW: 0.59, crown: 0.03 },
        { z:  1.66, bottomY: 0.85, midY: 0.90, topY: 0.93, bottomW: 0.79, midW: 0.73, topW: 0.64, crown: 0.02 },
      ],
    };
  }

  if (carId === 'amg') {
    // Dramatic long-hood / short-rear-deck Mercedes-AMG GT R — cabin pushed WAY back over the rear axle!
    return {
      length: 4.68,
      body: [
        { z: -2.34, bottomY: 0.17, midY: 0.42, topY: 0.62, bottomW: 0.80, midW: 0.90, topW: 0.78, crown: 0.06 },
        { z: -1.94, bottomY: 0.17, midY: 0.50, topY: 0.74, bottomW: 0.93, midW: 1.04, topW: 0.92, crown: 0.08 },
        { z: -1.04, bottomY: 0.17, midY: 0.53, topY: 0.79, bottomW: 0.94, midW: 1.04, topW: 0.93, crown: 0.07 },
        { z: -0.05, bottomY: 0.17, midY: 0.54, topY: 0.81, bottomW: 0.92, midW: 1.00, topW: 0.90, crown: 0.04 },
        { z:  0.78, bottomY: 0.17, midY: 0.56, topY: 0.84, bottomW: 0.94, midW: 1.04, topW: 0.92, crown: 0.04 },
        { z:  1.46, bottomY: 0.18, midY: 0.58, topY: 0.85, bottomW: 0.98, midW: 1.12, topW: 0.97, crown: 0.04 },
        { z:  2.06, bottomY: 0.21, midY: 0.54, topY: 0.79, bottomW: 0.89, midW: 1.00, topW: 0.85, crown: 0.03 },
        { z:  2.34, bottomY: 0.25, midY: 0.49, topY: 0.71, bottomW: 0.76, midW: 0.86, topW: 0.72, crown: 0.02 },
      ],
      cabin: [
        { z: -0.08, bottomY: 0.77, midY: 0.81, topY: 0.84, bottomW: 0.80, midW: 0.77, topW: 0.70, crown: 0.02 },
        { z:  0.48, bottomY: 0.80, midY: 1.06, topY: 1.21, bottomW: 0.81, midW: 0.69, topW: 0.55, crown: 0.05 },
        { z:  1.10, bottomY: 0.81, midY: 1.04, topY: 1.17, bottomW: 0.80, midW: 0.67, topW: 0.54, crown: 0.05 },
        { z:  1.88, bottomY: 0.80, midY: 0.86, topY: 0.89, bottomW: 0.74, midW: 0.68, topW: 0.56, crown: 0.02 },
      ],
    };
  }

  if (carId === 'r8') {
    // Low wide squat mid-engine Audi R8 V10 — dramatic arched roofline, very broad shoulders & flat glass engine deck
    return {
      length: 4.44,
      body: [
        { z: -2.22, bottomY: 0.15, midY: 0.31, topY: 0.44, bottomW: 0.76, midW: 0.86, topW: 0.74, crown: 0.02 },
        { z: -1.86, bottomY: 0.15, midY: 0.41, topY: 0.59, bottomW: 0.94, midW: 1.04, topW: 0.92, crown: 0.03 },
        { z: -1.12, bottomY: 0.15, midY: 0.47, topY: 0.70, bottomW: 0.96, midW: 1.06, topW: 0.94, crown: 0.03 },
        { z: -0.28, bottomY: 0.15, midY: 0.49, topY: 0.74, bottomW: 0.96, midW: 1.05, topW: 0.94, crown: 0.02 },
        { z:  0.62, bottomY: 0.15, midY: 0.52, topY: 0.79, bottomW: 1.00, midW: 1.12, topW: 0.99, crown: 0.02 },
        { z:  1.38, bottomY: 0.17, midY: 0.54, topY: 0.82, bottomW: 1.01, midW: 1.13, topW: 1.00, crown: 0.02 },
        { z:  2.00, bottomY: 0.21, midY: 0.52, topY: 0.79, bottomW: 0.94, midW: 1.05, topW: 0.92, crown: 0.02 },
        { z:  2.22, bottomY: 0.25, midY: 0.48, topY: 0.72, bottomW: 0.86, midW: 0.96, topW: 0.84, crown: 0.01 },
      ],
      cabin: [
        { z: -1.12, bottomY: 0.67, midY: 0.71, topY: 0.74, bottomW: 0.80, midW: 0.78, topW: 0.70, crown: 0.02 },
        { z: -0.32, bottomY: 0.73, midY: 1.00, topY: 1.15, bottomW: 0.82, midW: 0.68, topW: 0.54, crown: 0.06 },
        { z:  0.46, bottomY: 0.76, midY: 1.01, topY: 1.14, bottomW: 0.82, midW: 0.67, topW: 0.53, crown: 0.06 },
        { z:  1.54, bottomY: 0.79, midY: 0.85, topY: 0.88, bottomW: 0.79, midW: 0.72, topW: 0.62, crown: 0.02 },
      ],
    };
  }

  if (carId === 'huracan') {
    // Extreme razor-sharp Italian wedge Lamborghini Huracán EVO — lowest, widest supercar silhouette!
    return {
      length: 4.54,
      body: [
        { z: -2.27, bottomY: 0.13, midY: 0.24, topY: 0.34, bottomW: 0.74, midW: 0.84, topW: 0.72, crown: 0.00 },
        { z: -1.82, bottomY: 0.13, midY: 0.34, topY: 0.49, bottomW: 0.94, midW: 1.04, topW: 0.92, crown: 0.01 },
        { z: -1.04, bottomY: 0.13, midY: 0.42, topY: 0.63, bottomW: 0.98, midW: 1.08, topW: 0.96, crown: 0.01 },
        { z: -0.22, bottomY: 0.13, midY: 0.46, topY: 0.69, bottomW: 0.98, midW: 1.07, topW: 0.96, crown: 0.01 },
        { z:  0.65, bottomY: 0.13, midY: 0.49, topY: 0.75, bottomW: 1.02, midW: 1.14, topW: 1.02, crown: 0.01 },
        { z:  1.42, bottomY: 0.15, midY: 0.51, topY: 0.77, bottomW: 1.04, midW: 1.16, topW: 1.04, crown: 0.01 },
        { z:  2.04, bottomY: 0.19, midY: 0.49, topY: 0.73, bottomW: 0.98, midW: 1.10, topW: 0.97, crown: 0.01 },
        { z:  2.27, bottomY: 0.24, midY: 0.44, topY: 0.66, bottomW: 0.90, midW: 1.01, topW: 0.89, crown: 0.00 },
      ],
      cabin: [
        { z: -1.42, bottomY: 0.56, midY: 0.60, topY: 0.63, bottomW: 0.80, midW: 0.76, topW: 0.67, crown: 0.00 },
        { z: -0.38, bottomY: 0.68, midY: 0.90, topY: 1.01, bottomW: 0.81, midW: 0.65, topW: 0.51, crown: 0.02 },
        { z:  0.40, bottomY: 0.71, midY: 0.91, topY: 1.01, bottomW: 0.81, midW: 0.64, topW: 0.50, crown: 0.02 },
        { z:  1.34, bottomY: 0.74, midY: 0.79, topY: 0.82, bottomW: 0.77, midW: 0.70, topW: 0.60, crown: 0.00 },
      ],
    };
  }

  // Default: Iconic 90s boxy squared Nissan Skyline R34 GT-R widebody coupe
  return {
    length: 4.60,
    body: [
      { z: -2.30, bottomY: 0.19, midY: 0.42, topY: 0.63, bottomW: 0.84, midW: 0.90, topW: 0.82, crown: 0.01 },
      { z: -2.02, bottomY: 0.18, midY: 0.48, topY: 0.72, bottomW: 0.92, midW: 0.98, topW: 0.90, crown: 0.02 },
      { z: -1.36, bottomY: 0.18, midY: 0.53, topY: 0.79, bottomW: 0.94, midW: 1.01, topW: 0.92, crown: 0.02 },
      { z: -0.56, bottomY: 0.18, midY: 0.55, topY: 0.83, bottomW: 0.93, midW: 0.98, topW: 0.91, crown: 0.01 },
      { z:  0.46, bottomY: 0.18, midY: 0.56, topY: 0.86, bottomW: 0.93, midW: 0.99, topW: 0.92, crown: 0.01 },
      { z:  1.32, bottomY: 0.19, midY: 0.58, topY: 0.88, bottomW: 0.96, midW: 1.05, topW: 0.95, crown: 0.01 },
      { z:  2.02, bottomY: 0.22, midY: 0.57, topY: 0.85, bottomW: 0.92, midW: 0.99, topW: 0.91, crown: 0.01 },
      { z:  2.30, bottomY: 0.26, midY: 0.53, topY: 0.81, bottomW: 0.88, midW: 0.94, topW: 0.87, crown: 0.00 },
    ],
    cabin: [
      { z: -0.82, bottomY: 0.80, midY: 0.85, topY: 0.88, bottomW: 0.83, midW: 0.82, topW: 0.77, crown: 0.01 },
      { z: -0.22, bottomY: 0.82, midY: 1.15, topY: 1.32, bottomW: 0.84, midW: 0.76, topW: 0.67, crown: 0.02 },
      { z:  0.72, bottomY: 0.83, midY: 1.15, topY: 1.31, bottomW: 0.83, midW: 0.75, topW: 0.66, crown: 0.02 },
      { z:  1.42, bottomY: 0.84, midY: 0.90, topY: 0.93, bottomW: 0.81, midW: 0.77, topW: 0.71, crown: 0.01 },
    ],
  };
}

export function createHeroCar(
  carId: CarId,
  initialFinish: CarFinish,
  carbonTextures: CarbonPBRTextures,
  shadowTexture: THREE.CanvasTexture,
  headlightPoolTexture?: THREE.CanvasTexture,
  isPrimaryHero = false,
  carPBR?: CarPBRAssets
): HeroCarRig {
  const spec = getCarSpec(carId);
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: initialFinish.hex,
    metalness: initialFinish.metalness,
    roughness: initialFinish.roughness,
    normalMap: carPBR?.flakeNormal ?? null,
    normalScale: new THREE.Vector2(0.08, 0.08),
    clearcoat: 0.92,
    clearcoatRoughness: 0.055,
    reflectivity: 0.88,
  });

  // Dedicated body-shell material carrying bold motorsport livery stripes, vents, panel shut lines & flake normals
  const bodyTex = carPBR?.livery ?? carPBR?.body;
  const hullPaintMaterial = new THREE.MeshPhysicalMaterial({
    color: initialFinish.hex,
    map: bodyTex?.albedo ?? null,
    metalness: initialFinish.metalness,
    roughnessMap: bodyTex?.roughness ?? null,
    roughness: Math.max(0.18, initialFinish.roughness * 1.12),
    normalMap: bodyTex?.normal ?? carPBR?.flakeNormal ?? null,
    normalScale: bodyTex ? new THREE.Vector2(0.36, 0.36) : new THREE.Vector2(0.08, 0.08),
    clearcoat: 0.94,
    clearcoatRoughness: 0.048,
    reflectivity: 0.92,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTextures.albedo,
    roughnessMap: carbonTextures.roughness,
    normalMap: carbonTextures.normal,
    roughness: 0.42,
    metalness: 0.4,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: carPBR?.glass ? 0xffffff : 0x060b14,
    map: carPBR?.glass ?? null,
    metalness: 0.28,
    roughness: 0.045,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    color: carPBR?.grille ? 0xffffff : 0x0b0f16,
    map: carPBR?.grille ?? null,
    roughness: 0.58,
    metalness: 0.42,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f16,
    roughness: 0.65,
    metalness: 0.35,
  });

  const intercoolerMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.92,
  });

  const exhaustMetalMat = new THREE.MeshStandardMaterial({
    color: 0xa1b0c4,
    roughness: 0.16,
    metalness: 0.96,
  });

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: 0xd8ecff,
    emissive: 0xdceeff,
    emissiveIntensity: 2.3,
    roughness: 0.05,
    metalness: 0.15,
    toneMapped: false,
  });

  const tailLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xcc1828,
    emissive: 0xe6192c,
    emissiveIntensity: 1.15,
    roughness: 0.14,
    toneMapped: false,
  });

  const brakeStripMaterial = new THREE.MeshStandardMaterial({
    color: 0x7a0f18,
    emissive: 0xd91628,
    emissiveIntensity: 0.65,
    roughness: 0.18,
    toneMapped: false,
  });

  // Grounded contact shadow plane
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.75, 5.55),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  group.add(shadowPlane);

  const { body: bodyStations, cabin: cabinStations, length } = getHeroBodyStations(carId);
  const halfL = length * 0.5;

  // 1. Sculpted lofted body shell with real tumblehome, widebody fenders & panel seam PBR maps
  const hullGeo = buildLoftedHull(bodyStations, true);
  const hullMesh = new THREE.Mesh(hullGeo, hullPaintMaterial);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // 2. Tapered dark glossy greenhouse cabin
  const cabinGeo = buildLoftedHull(cabinStations, true);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.castShadow = true;
  bodyGroup.add(cabinMesh);

  // Painted roof panel sitting flush across cabin top
  const roofStation = cabinStations[1];
  const roofLen = cabinStations[2].z - cabinStations[1].z + 0.12;
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(roofStation.topW * 1.92, 0.055, roofLen),
    paintMaterial
  );
  roofCap.position.set(0, roofStation.topY + roofStation.crown * 0.75, (cabinStations[1].z + cabinStations[2].z) * 0.5);
  bodyGroup.add(roofCap);

  // Body-colored side mirrors on angled stalks
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.08), darkTrimMat);
    stalk.position.set(side * 0.86, 0.83, -0.58);
    bodyGroup.add(stalk);

    const housing = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 8), paintMaterial);
    housing.scale.set(1.3, 0.65, 1.0);
    housing.position.set(side * 0.98, 0.86, -0.58);
    bodyGroup.add(housing);
  }

  // 3. Lower carbon front splitter, side aero skirts, and rear multi-fin diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.05, 0.42), carbonMat);
  splitter.position.set(0, 0.17, -halfL + 0.16);
  bodyGroup.add(splitter);

  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 2.35), carbonMat);
    skirt.position.set(side * 0.91, 0.18, 0.0);
    bodyGroup.add(skirt);
  }

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.24), carbonMat);
  diffuser.position.set(0, 0.25, halfL - 0.10);
  bodyGroup.add(diffuser);
  for (const fx of [-0.52, -0.26, 0, 0.26, 0.52]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.30), carbonMat);
    fin.position.set(fx, 0.24, halfL - 0.08);
    bodyGroup.add(fin);
  }

  // Front grille recess with honeycomb mesh texture + metallic intercooler core
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 0.10), grilleMat);
  grille.position.set(0, 0.32, -halfL + 0.02);
  bodyGroup.add(grille);

  if (carId === 'r34' || carId === 'supra' || carId === 'rx7') {
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.16, 0.08), intercoolerMat);
    core.position.set(0, 0.31, -halfL + 0.005);
    bodyGroup.add(core);
  }

  // Subtle natural exterior details: shark-fin roof antenna, door handles, windshield wiper & framed plates
  const antenna = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.16), darkTrimMat);
  antenna.position.set(0, roofStation.topY + roofStation.crown + 0.06, cabinStations[2].z - 0.14);
  antenna.rotation.x = -0.35;
  bodyGroup.add(antenna);

  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.02, 0.03), darkTrimMat);
  wiper.position.set(-0.08, cabinStations[0].bottomY + 0.06, cabinStations[0].z - 0.02);
  wiper.rotation.z = 0.04;
  bodyGroup.add(wiper);

  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 0.16), darkTrimMat);
    handle.position.set(side * 0.94, 0.72, 0.24);
    bodyGroup.add(handle);
  }

  // Rear & front license plates with slim dark surrounds
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, emissive: 0xd1fae5, emissiveIntensity: 0.28, roughness: 0.42 });
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.19, 0.03), darkTrimMat);
  plateFrame.position.set(0, 0.45, halfL + 0.028);
  bodyGroup.add(plateFrame);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.15, 0.032), plateMat);
  plate.position.set(0, 0.45, halfL + 0.032);
  bodyGroup.add(plate);

  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.03), plateMat);
  frontPlate.position.set(0, 0.29, -halfL - 0.02);
  bodyGroup.add(frontPlate);

  // 4. CAR-SPECIFIC SIGNATURE HEADLIGHTS, TAILLIGHTS & SPOILER
  const rearZ = halfL + 0.025;
  const frontZ = -halfL + 0.12;

  if (carId === 'r34') {
    // High bi-plane carbon GT wing
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.045, 0.34), carbonMat);
    blade.position.set(0, 1.24, halfL - 0.26);
    blade.rotation.x = 0.08;
    blade.castShadow = true;
    bodyGroup.add(blade);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.44, 0.18), darkTrimMat);
      strut.position.set(side * 0.56, 1.02, halfL - 0.28);
      bodyGroup.add(strut);
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.20, 0.42), paintMaterial);
      endplate.position.set(side * 0.94, 1.24, halfL - 0.26);
      bodyGroup.add(endplate);
    }
    // Signature quad round LED rings
    const ringGeo = new THREE.TorusGeometry(0.092, 0.024, 10, 24);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.22, 0.08), darkTrimMat);
    panel.position.set(0, 0.62, rearZ - 0.03);
    bodyGroup.add(panel);
    for (const x of [-0.66, -0.42, 0.42, 0.66]) {
      const ring = new THREE.Mesh(ringGeo, tailLightMaterial);
      ring.position.set(x, 0.62, rearZ + 0.015);
      bodyGroup.add(ring);
    }
    // Angular R34 headlights
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.085, 0.12), headlightMaterial);
      hl.position.set(side * 0.62, 0.56, frontZ);
      hl.rotation.y = side * -0.18;
      bodyGroup.add(hl);
    }
  } else if (carId === 'supra') {
    // Iconic arched Supra MK4 hoop wing (scaled around local origin so height stays exact)
    const hoopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.80, -0.02, -0.05),
      new THREE.Vector3(-0.74, 0.34, 0.02),
      new THREE.Vector3(0.0, 0.42, 0.05),
      new THREE.Vector3(0.74, 0.34, 0.02),
      new THREE.Vector3(0.80, -0.02, -0.05),
    ]);
    const hoopGeo = new THREE.TubeGeometry(hoopCurve, 32, 0.068, 10, false);
    hoopGeo.scale(1.0, 1.0, 1.85);
    const hoop = new THREE.Mesh(hoopGeo, paintMaterial);
    hoop.position.set(0, 0.79, halfL - 0.25);
    hoop.castShadow = true;
    bodyGroup.add(hoop);

    // Supra black taillight bezel + 4 glowing oval jewel pods
    for (const side of [-1, 1]) {
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.17, 0.08), darkTrimMat);
      bezel.position.set(side * 0.52, 0.60, rearZ - 0.025);
      bodyGroup.add(bezel);
      for (const off of [-0.14, 0.04, 0.19]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.06, 14), tailLightMaterial);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(side * (0.50 + off * 0.55), 0.60, rearZ + 0.015);
        bodyGroup.add(pod);
      }
      // Swept Supra headlights
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), headlightMaterial);
      hl.scale.set(1.5, 0.42, 0.9);
      hl.position.set(side * 0.62, 0.54, frontZ + 0.08);
      hl.rotation.y = side * -0.25;
      bodyGroup.add(hl);
    }
  } else if (carId === 'gt3') {
    // Motorsport swan-neck rear wing
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.04, 0.36), carbonMat);
    blade.position.set(0, 1.29, halfL - 0.22);
    blade.rotation.x = 0.09;
    blade.castShadow = true;
    bodyGroup.add(blade);
    for (const side of [-1, 1]) {
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 0.14), darkTrimMat);
      neck.position.set(side * 0.44, 1.07, halfL - 0.28);
      neck.rotation.x = 0.22;
      bodyGroup.add(neck);
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.44), paintMaterial);
      endplate.position.set(side * 0.98, 1.28, halfL - 0.22);
      bodyGroup.add(endplate);
    }
    // Signature seamless full-width glowing LED light bar
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.06, 0.06), tailLightMaterial);
    lightBar.position.set(0, 0.62, rearZ + 0.005);
    bodyGroup.add(lightBar);

    // Classic sloped oval Porsche frog-eye headlights
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), headlightMaterial);
      hl.scale.set(0.95, 0.46, 1.65);
      hl.position.set(side * 0.66, 0.56, frontZ + 0.24);
      hl.rotation.x = 0.32;
      bodyGroup.add(hl);
    }
  } else if (carId === 'nsx') {
    // Iconic integrated full-width rear deck wing & black-visor tail bar
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.05, 0.26), paintMaterial);
    blade.position.set(0, 0.99, halfL - 0.18);
    blade.castShadow = true;
    bodyGroup.add(blade);
    for (const side of [-1, 1]) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.24), paintMaterial);
      stand.position.set(side * 0.78, 0.86, halfL - 0.20);
      bodyGroup.add(stand);
    }
    const barHousing = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.15, 0.07), darkTrimMat);
    barHousing.position.set(0, 0.59, rearZ - 0.02);
    bodyGroup.add(barHousing);
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.068, 0.05), tailLightMaterial);
    tailBar.position.set(0, 0.59, rearZ + 0.015);
    bodyGroup.add(tailBar);
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.065, 0.11), headlightMaterial);
      hl.position.set(side * 0.60, 0.46, frontZ + 0.08);
      hl.rotation.y = side * -0.14;
      bodyGroup.add(hl);
    }
  } else if (carId === 'evo') {
    // Signature tall boxy Lancer Evo rally wing + carbon center plane
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.05, 0.30), carbonMat);
    blade.position.set(0, 1.24, halfL - 0.24);
    blade.castShadow = true;
    bodyGroup.add(blade);
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.38, 0.34), paintMaterial);
      fin.position.set(side * 0.84, 1.05, halfL - 0.24);
      bodyGroup.add(fin);
    }
    // Hood vent grille on rally sedan
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.03, 0.24), darkTrimMat);
    vent.position.set(0, 0.82, -1.25);
    bodyGroup.add(vent);
    for (const side of [-1, 1]) {
      const house = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.07), darkTrimMat);
      house.position.set(side * 0.56, 0.65, rearZ - 0.02);
      bodyGroup.add(house);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.05), tailLightMaterial);
      bar.position.set(side * 0.56, 0.65, rearZ + 0.015);
      bodyGroup.add(bar);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.10), headlightMaterial);
      hl.position.set(side * 0.60, 0.57, frontZ + 0.04);
      hl.rotation.y = side * -0.16;
      bodyGroup.add(hl);
    }
  } else if (carId === 'm4') {
    // BMW M4: unmistakable twin vertical kidney grilles, quad angel-eye DRLs, carbon ducktail & L-taillights
    for (const side of [-1, 1]) {
      const kidney = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.09), darkTrimMat);
      kidney.position.set(side * 0.19, 0.42, frontZ - 0.11);
      bodyGroup.add(kidney);
      const surround = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.37, 0.06), exhaustMetalMat);
      surround.position.set(side * 0.19, 0.42, frontZ - 0.10);
      bodyGroup.add(surround);

      // Iconic quad angel-eye ring DRL headlights
      const hlBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.10), headlightMaterial);
      hlBar.position.set(side * 0.62, 0.59, frontZ + 0.04);
      hlBar.rotation.y = side * -0.16;
      bodyGroup.add(hlBar);
      for (const ringOff of [-0.09, 0.09]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.015, 8, 16), headlightMaterial);
        ring.position.set(side * 0.62 + ringOff, 0.59, frontZ - 0.01);
        bodyGroup.add(ring);
      }

      // Signature L-shaped glowing red BMW taillights
      const lHoriz = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.05), tailLightMaterial);
      lHoriz.position.set(side * 0.56, 0.63, rearZ + 0.015);
      bodyGroup.add(lHoriz);
      const lVert = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.16, 0.05), tailLightMaterial);
      lVert.position.set(side * 0.78, 0.68, rearZ + 0.015);
      bodyGroup.add(lVert);
    }
    // Iconic BMW M tri-color vertical grille stripes on driver-side kidney
    const mStripeColors = [0x38bdf8, 0x1d4ed8, 0xef4444];
    for (let s = 0; s < 3; s++) {
      const mStripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.28, 0.025),
        new THREE.MeshBasicMaterial({ color: mStripeColors[s], toneMapped: false })
      );
      mStripe.position.set(0.09 + s * 0.032, 0.42, frontZ - 0.155);
      bodyGroup.add(mStripe);
    }
    // Carbon trunk lip ducktail spoiler
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.18), carbonMat);
    lip.position.set(0, 0.90, halfL - 0.10);
    lip.rotation.x = 0.24;
    bodyGroup.add(lip);
  } else if (carId === 'amg') {
    // Mercedes-AMG GT R: vertical-slat Panamericana grille, slim tail blades & fixed motorsport GT wing
    const panGrille = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.25, 0.08), darkTrimMat);
    panGrille.position.set(0, 0.37, frontZ - 0.10);
    bodyGroup.add(panGrille);
    for (let sx = -0.42; sx <= 0.43; sx += 0.105) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.23, 0.09), exhaustMetalMat);
      slat.position.set(sx, 0.37, frontZ - 0.115);
      bodyGroup.add(slat);
    }
    // Fixed black GT wing
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.04, 0.32), carbonMat);
    blade.position.set(0, 1.18, halfL - 0.22);
    blade.rotation.x = 0.07;
    blade.castShadow = true;
    bodyGroup.add(blade);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.36, 0.14), darkTrimMat);
      strut.position.set(side * 0.54, 1.00, halfL - 0.24);
      bodyGroup.add(strut);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.075, 0.11), headlightMaterial);
      hl.position.set(side * 0.64, 0.55, frontZ + 0.08);
      hl.rotation.y = side * -0.22;
      bodyGroup.add(hl);
      const tailBlade = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.055, 0.05), tailLightMaterial);
      tailBlade.position.set(side * 0.56, 0.61, rearZ + 0.015);
      bodyGroup.add(tailBlade);
    }
  } else if (carId === 'r8') {
    // Audi R8 V10: wide hex grille, contrasting carbon door sideblades & sharp angular DRLs
    const hexGrille = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.22, 0.08), darkTrimMat);
    hexGrille.position.set(0, 0.30, frontZ - 0.10);
    bodyGroup.add(hexGrille);
    for (const side of [-1, 1]) {
      // Signature R8 contrasting carbon sideblade behind doors
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.68), carbonMat);
      blade.position.set(side * 1.00, 0.58, 0.42);
      bodyGroup.add(blade);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.055, 0.10), headlightMaterial);
      hl.position.set(side * 0.62, 0.47, frontZ + 0.06);
      hl.rotation.y = side * -0.18;
      bodyGroup.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.06, 0.05), tailLightMaterial);
      tl.position.set(side * 0.58, 0.62, rearZ + 0.015);
      bodyGroup.add(tl);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.04, 0.28), carbonMat);
    wing.position.set(0, 1.12, halfL - 0.20);
    wing.castShadow = true;
    bodyGroup.add(wing);
    for (const side of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.12), darkTrimMat);
      st.position.set(side * 0.52, 0.96, halfL - 0.22);
      bodyGroup.add(st);
    }
  } else if (carId === 'huracan') {
    // Lamborghini Huracan EVO: razor wedge, Y-shape LED headlights & taillights, high carbon GT wing
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.04, 0.34), carbonMat);
    wing.position.set(0, 1.22, halfL - 0.18);
    wing.rotation.x = 0.08;
    wing.castShadow = true;
    bodyGroup.add(wing);
    for (const side of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.16), darkTrimMat);
      st.position.set(side * 0.56, 0.99, halfL - 0.20);
      bodyGroup.add(st);
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.42), paintMaterial);
      endplate.position.set(side * 0.98, 1.22, halfL - 0.18);
      bodyGroup.add(endplate);
      // Side intake blade
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.62), darkTrimMat);
      intake.position.set(side * 1.03, 0.50, 0.48);
      bodyGroup.add(intake);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 0.10), headlightMaterial);
      hl.position.set(side * 0.60, 0.43, frontZ + 0.08);
      hl.rotation.y = side * -0.24;
      bodyGroup.add(hl);
      // Thin aggressive Y-bar rear light
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.05), tailLightMaterial);
      tl.position.set(side * 0.60, 0.60, rearZ + 0.015);
      bodyGroup.add(tl);
    }
    const centerBar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.05), tailLightMaterial);
    centerBar.position.set(0, 0.60, rearZ + 0.015);
    bodyGroup.add(centerBar);
  } else {
    // RX-7 FD3S sculpted low wing + iconic full-width wrap-around visor taillight bar
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.045, 0.28), paintMaterial);
    wing.position.set(0, 1.02, halfL - 0.22);
    wing.castShadow = true;
    bodyGroup.add(wing);
    for (const side of [-1, 1]) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.22), paintMaterial);
      stand.position.set(side * 0.58, 0.88, halfL - 0.24);
      bodyGroup.add(stand);
    }
    // Black full-width visor housing
    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.16, 0.08), darkTrimMat);
    visor.position.set(0, 0.56, rearZ - 0.03);
    bodyGroup.add(visor);
    for (const x of [-0.58, -0.34, 0.34, 0.58]) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.065, 0.05), tailLightMaterial);
      seg.position.set(x, 0.56, rearZ + 0.015);
      bodyGroup.add(seg);
    }
    // Sleek low rotary bumper LED lamps
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.09), headlightMaterial);
      hl.position.set(side * 0.58, 0.44, frontZ + 0.05);
      hl.rotation.y = side * -0.15;
      bodyGroup.add(hl);
    }
  }

  // Center high-mount brake strip
  const centerBrake = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 0.05), brakeStripMaterial);
  centerBrake.position.set(0, carId === 'rx7' ? 0.72 : 0.78, rearZ - 0.06);
  bodyGroup.add(centerBrake);

  // 4A. Bespoke sculpted bodywork signature accents (unmistakable silhouettes from chase & garage angles!)
  if (carId === 'm4') {
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 1.38), paintMaterial);
    dome.position.set(0, 0.85, -1.42);
    dome.rotation.x = 0.055;
    bodyGroup.add(dome);
  } else if (carId === 'evo') {
    for (let vx = -0.52; vx <= 0.53; vx += 0.175) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.14), darkTrimMat);
      fin.position.set(vx, 1.46, 0.88);
      bodyGroup.add(fin);
    }
  } else if (carId === 'gt3') {
    for (let lz = 1.25; lz <= 1.72; lz += 0.11) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.025, 0.05), darkTrimMat);
      slat.position.set(0, 0.90, lz);
      bodyGroup.add(slat);
    }
  } else if (carId === 'huracan') {
    for (let lz = 0.78; lz <= 1.56; lz += 0.15) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.03, 0.08), darkTrimMat);
      louver.position.set(0, 0.79, lz);
      louver.rotation.x = -0.18;
      bodyGroup.add(louver);
    }
  } else if (carId === 'r8') {
    const engGlass = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.03, 0.92), glassMat);
    engGlass.position.set(0, 0.85, 1.05);
    engGlass.rotation.x = -0.08;
    bodyGroup.add(engGlass);
  }

  // 4B. Crisp recognizable brand emblem badges on hood nose & rear deck
  const badgeTex = createCarBrandBadgeTexture(carId);
  const badgeMat = new THREE.MeshStandardMaterial({
    map: badgeTex,
    transparent: true,
    roughness: 0.22,
    metalness: 0.55,
    alphaTest: 0.08,
  });
  const frontBadgeY =
    carId === 'huracan' ? 0.50 : carId === 'r8' ? 0.52 : carId === 'nsx' ? 0.53 : carId === 'rx7' ? 0.51 : carId === 'gt3' ? 0.56 : 0.64;
  const frontBadgeZ =
    carId === 'm4' ? -halfL + 0.10 : carId === 'amg' ? -halfL + 0.16 : carId === 'gt3' ? -halfL + 0.28 : -halfL + 0.18;
  const badgeSize = carId === 'r8' ? 0.28 : carId === 'r34' ? 0.19 : 0.17;
  const frontBadgeGeo = new THREE.PlaneGeometry(badgeSize, badgeSize * (carId === 'r8' ? 0.6 : 1));
  const frontBadge = new THREE.Mesh(frontBadgeGeo, badgeMat);
  frontBadge.position.set(0, frontBadgeY, frontBadgeZ);
  frontBadge.rotation.x = -Math.PI * 0.42;
  frontBadge.rotation.y = Math.PI;
  bodyGroup.add(frontBadge);

  const rearBadgeY = carId === 'rx7' ? 0.69 : carId === 'gt3' || carId === 'huracan' ? 0.70 : 0.72;
  const rearBadge = new THREE.Mesh(frontBadgeGeo, badgeMat);
  rearBadge.position.set(0, rearBadgeY, rearZ + 0.018);
  bodyGroup.add(rearBadge);

  // 5. Exhaust tips + animated Nitro flames
  const exhaustXs =
    carId === 'gt3'
      ? [-0.14, 0.14]
      : carId === 'huracan'
        ? [-0.24, 0.24]
        : carId === 'r34' || carId === 'm4' || carId === 'amg'
          ? [-0.56, -0.38, 0.38, 0.56]
          : [-0.52, 0.52];
  const flames: THREE.Mesh[] = [];
  const flameMaterial = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const flameGeo = new THREE.ConeGeometry(0.088, 0.92, 8);
  flameGeo.rotateX(Math.PI / 2);

  for (const ex of exhaustXs) {
    const pipeY = carId === 'huracan' ? 0.44 : 0.24;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.24, 12), exhaustMetalMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, pipeY, halfL + 0.01);
    bodyGroup.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMaterial);
    flame.position.set(ex, pipeY, halfL + 0.52);
    bodyGroup.add(flame);
    flames.push(flame);
  }

  // 6. Subtle ultra-transparent realistic headlight beams + feathery road light pool + balanced SpotLight
  const volumetricGroup = new THREE.Group();
  const volumetricMaterials: THREE.ShaderMaterial[] = [];

  const beamGeo = new THREE.ConeGeometry(2.6, 26, 20, 1, true);
  beamGeo.translate(0, -13, 0);
  beamGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const beamMat = createVolumetricConeMaterial(0xd8ecff, 0.075, 2.8);
    volumetricMaterials.push(beamMat);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side * 0.62, 0.54, -halfL + 0.04);
    beam.rotation.x = -0.045;
    beam.scale.set(0.95, 0.40, 1.0);
    volumetricGroup.add(beam);
  }

  const tailHazeGeo = new THREE.ConeGeometry(1.25, 3.2, 16, 1, true);
  tailHazeGeo.translate(0, -1.6, 0);
  tailHazeGeo.rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const hazeMat = createVolumetricConeMaterial(0xff1e33, 0.075, 2.5);
    volumetricMaterials.push(hazeMat);
    const haze = new THREE.Mesh(tailHazeGeo, hazeMat);
    haze.position.set(side * 0.55, 0.60, halfL + 0.08);
    haze.scale.set(1.0, 0.48, 1.0);
    volumetricGroup.add(haze);
  }
  bodyGroup.add(volumetricGroup);

  // Feathery transparent twin-beam headlight road pool (soft glow on wet asphalt, never opaque!)
  let headlightPool: THREE.Mesh | null = null;
  if (headlightPoolTexture) {
    const poolGeo = new THREE.PlaneGeometry(8.2, 24);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: headlightPoolTexture,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    headlightPool = new THREE.Mesh(poolGeo, poolMat);
    headlightPool.position.set(0, 0.045, -halfL - 11.6);
    headlightPool.visible = false;
    group.add(headlightPool);
  }

  // Realistic balanced forward SpotLight on primary hero car
  let headlightSpot: THREE.SpotLight | null = null;
  if (isPrimaryHero) {
    headlightSpot = new THREE.SpotLight(0xeef6ff, 16, 58, 0.52, 0.88, 1.65);
    headlightSpot.position.set(0, 0.72, -halfL + 0.1);
    headlightSpot.target.position.set(0, 0.0, -24);
    headlightSpot.visible = false;
    group.add(headlightSpot);
    group.add(headlightSpot.target);
  }

  const underglowLight = new THREE.PointLight(0xff2233, 1.45, 9, 2);
  underglowLight.position.set(0, 0.55, halfL + 0.35);
  bodyGroup.add(underglowLight);

  // 7. Recessed wheel arch wells + deep-dish sculpted alloy wheels w/ Brembo calipers
  const wheelR = 0.34;
  const frontZWheel = -halfL + 0.90;
  const rearZWheel = halfL - 0.94;
  const trackX = carId === 'gt3' || carId === 'huracan' || carId === 'amg' ? 0.96 : 0.92;
  const wheelCoords: Array<[number, number, boolean]> = [
    [-trackX, frontZWheel, true],
    [trackX, frontZWheel, true],
    [-trackX - (carId === 'gt3' ? 0.05 : 0.02), rearZWheel, false],
    [trackX + (carId === 'gt3' ? 0.05 : 0.02), rearZWheel, false],
  ];
  addWheelWellArches(group, wheelCoords.map(([x, z]) => [x, z]), wheelR);

  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const spokes = carId === 'gt3' ? 8 : carId === 'supra' ? 5 : 6;

  for (const [wx, wz, isFront] of wheelCoords) {
    const { wheel, spinGroup } = createSculptedWheel(
      wheelR,
      isFront ? 0.26 : 0.30,
      spec.rimHex,
      spec.caliperHex,
      spokes,
      wx < 0,
      carPBR
    );
    if (isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, wheelR, wz);
      pivot.add(wheel);
      group.add(pivot);
      frontSteerPivots.push(pivot);
    } else {
      wheel.position.set(wx, wheelR, wz);
      group.add(wheel);
    }
    wheels.push(spinGroup);
  }

  let currentRoll = 0;
  let currentPitch = 0;

  return {
    group,
    bodyGroup,
    carId,
    paintMaterial,
    hullPaintMaterial,
    tailLightMaterial,
    brakeStripMaterial,
    headlightMaterial,
    volumetricMaterials,
    volumetricGroup,
    wheels,
    frontSteerPivots,
    flames,
    flameMaterial,
    underglowLight,
    setFinish: (finish: CarFinish) => {
      paintMaterial.color.setHex(finish.hex);
      paintMaterial.metalness = finish.metalness;
      paintMaterial.roughness = finish.roughness;
      hullPaintMaterial.color.setHex(finish.hex);
      hullPaintMaterial.metalness = finish.metalness;
      hullPaintMaterial.roughness = Math.max(0.18, finish.roughness * 1.12);
    },
    setVolumetricVisible: (visible: boolean) => {
      volumetricGroup.visible = visible;
    },
    setHeadlightBeamsVisible: (visible: boolean) => {
      if (headlightPool) headlightPool.visible = visible;
      if (headlightSpot) headlightSpot.visible = visible;
    },
    updateVisuals: (dt, time, speedMs, steer, isBraking, isNitro, isGas = false) => {
      const spinDelta = (speedMs / wheelR) * dt;
      for (const w of wheels) w.rotation.x -= spinDelta;

      const targetSteerAngle = -steer * 0.25;
      for (const p of frontSteerPivots) {
        p.rotation.y = THREE.MathUtils.damp(p.rotation.y, targetSteerAngle, 8.5, dt);
      }

      const targetRoll = steer * 0.068;
      const targetPitch = isBraking ? -0.036 : isNitro ? 0.032 : isGas ? 0.014 : 0.0;
      currentRoll = THREE.MathUtils.damp(currentRoll, targetRoll, 6.2, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch, 5.5, dt);
      bodyGroup.rotation.z = currentRoll;
      bodyGroup.rotation.x = currentPitch;
      // Keep car 100% rock-steady when parked in garage showroom (zero vibration!)
      bodyGroup.position.y = speedMs > 3.5 ? Math.sin(time * 24) * (speedMs / 90) * 0.004 : 0;

      tailLightMaterial.emissiveIntensity = THREE.MathUtils.damp(tailLightMaterial.emissiveIntensity, isBraking ? 2.45 : 1.38, 16, dt);
      brakeStripMaterial.emissiveIntensity = THREE.MathUtils.damp(brakeStripMaterial.emissiveIntensity, isBraking ? 1.95 : 0.72, 16, dt);
      underglowLight.intensity = THREE.MathUtils.damp(underglowLight.intensity, isBraking ? 2.8 : isNitro ? 3.1 : isGas ? 2.1 : 1.45, 12, dt);
      underglowLight.color.setHex(isNitro ? 0x38bdf8 : isGas ? 0x7c3aed : 0xd91e32);

      for (const vm of volumetricMaterials) {
        vm.uniforms.uTime.value = time;
      }

      // Vivid twin electric-blue/violet exhaust flames on Nitro and hard Gas throttle!
      const targetFlameOp = isNitro ? 0.94 : isGas && speedMs > 18 ? 0.62 : 0.0;
      flameMaterial.opacity = THREE.MathUtils.damp(flameMaterial.opacity, targetFlameOp, 18, dt);
      if (flameMaterial.opacity > 0.02) {
        flameMaterial.color.setHex(
          isNitro
            ? Math.sin(time * 52) > 0 ? 0x38bdf8 : 0x818cf8
            : Math.sin(time * 46) > 0 ? 0x6366f1 : 0x3b82f6
        );
        flames.forEach((f, idx) => {
          const jitter = 0.72 + Math.sin(time * 58 + idx * 1.9) * 0.36;
          f.scale.set(
            isNitro ? 1.05 : 0.76,
            isNitro ? 1.05 : 0.76,
            isNitro ? jitter * 1.55 : jitter * 0.95
          );
        });
      }
    },
    dispose: () => {
      badgeTex.dispose();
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

const TRAFFIC_PALETTES = [
  0x9aa3af, // muted pearl silver
  0x172b54, // deep midnight navy
  0x59141b, // dark burgundy metallic
  0x14382c, // dark forest green
  0x4f3a1e, // muted warm bronze
  0x525d6b, // slate titanium
  0x1f2838, // charcoal blue
  0x302145, // deep plum slate
  0x183c47, // deep ocean steel
  0x262c36, // dark graphite
];

function getTrafficStations(type: TrafficType): {
  body: LoftStation[];
  cabin: LoftStation[];
  width: number;
  length: number;
  wheelR: number;
  tailY: number;
} {
  if (type === 'suv') {
    return {
      width: 1.94,
      length: 4.58,
      wheelR: 0.38,
      tailY: 0.84,
      body: [
        { z: -2.29, bottomY: 0.28, midY: 0.62, topY: 0.90, bottomW: 0.78, midW: 0.88, topW: 0.78, crown: 0.04 },
        { z: -1.85, bottomY: 0.26, midY: 0.68, topY: 0.98, bottomW: 0.89, midW: 0.98, topW: 0.88, crown: 0.05 },
        { z: -0.95, bottomY: 0.26, midY: 0.70, topY: 1.02, bottomW: 0.90, midW: 0.99, topW: 0.89, crown: 0.04 },
        { z:  0.90, bottomY: 0.26, midY: 0.72, topY: 1.04, bottomW: 0.91, midW: 1.00, topW: 0.90, crown: 0.04 },
        { z:  1.95, bottomY: 0.28, midY: 0.70, topY: 1.01, bottomW: 0.87, midW: 0.97, topW: 0.86, crown: 0.04 },
        { z:  2.29, bottomY: 0.32, midY: 0.64, topY: 0.94, bottomW: 0.78, midW: 0.88, topW: 0.78, crown: 0.03 },
      ],
      cabin: [
        { z: -1.00, bottomY: 0.97, midY: 1.02, topY: 1.05, bottomW: 0.82, midW: 0.80, topW: 0.74, crown: 0.02 },
        { z: -0.35, bottomY: 1.00, midY: 1.42, topY: 1.66, bottomW: 0.84, midW: 0.76, topW: 0.66, crown: 0.05 },
        { z:  1.42, bottomY: 1.00, midY: 1.42, topY: 1.64, bottomW: 0.84, midW: 0.76, topW: 0.66, crown: 0.05 },
        { z:  2.05, bottomY: 0.96, midY: 1.04, topY: 1.08, bottomW: 0.80, midW: 0.75, topW: 0.68, crown: 0.02 },
      ],
    };
  }

  if (type === 'kei_van') {
    // Sleek sculpted Tokyo minivan (Alphard/HiAce proportions, NOT a flat box)
    return {
      width: 1.82,
      length: 4.35,
      wheelR: 0.33,
      tailY: 0.74,
      body: [
        { z: -2.18, bottomY: 0.24, midY: 0.56, topY: 0.84, bottomW: 0.78, midW: 0.85, topW: 0.76, crown: 0.04 },
        { z: -1.78, bottomY: 0.22, midY: 0.64, topY: 0.94, bottomW: 0.86, midW: 0.93, topW: 0.84, crown: 0.05 },
        { z: -0.80, bottomY: 0.22, midY: 0.68, topY: 0.98, bottomW: 0.88, midW: 0.94, topW: 0.86, crown: 0.03 },
        { z:  1.45, bottomY: 0.22, midY: 0.68, topY: 0.98, bottomW: 0.88, midW: 0.94, topW: 0.86, crown: 0.03 },
        { z:  2.18, bottomY: 0.26, midY: 0.62, topY: 0.94, bottomW: 0.82, midW: 0.90, topW: 0.82, crown: 0.03 },
      ],
      cabin: [
        { z: -1.52, bottomY: 0.90, midY: 0.96, topY: 0.99, bottomW: 0.81, midW: 0.79, topW: 0.74, crown: 0.02 },
        { z: -0.82, bottomY: 0.94, midY: 1.48, topY: 1.78, bottomW: 0.83, midW: 0.78, topW: 0.70, crown: 0.05 },
        { z:  1.88, bottomY: 0.94, midY: 1.48, topY: 1.76, bottomW: 0.83, midW: 0.78, topW: 0.70, crown: 0.05 },
        { z:  2.12, bottomY: 0.92, midY: 1.00, topY: 1.04, bottomW: 0.79, midW: 0.76, topW: 0.70, crown: 0.02 },
      ],
    };
  }

  if (type === 'coupe') {
    return {
      width: 1.90,
      length: 4.44,
      wheelR: 0.33,
      tailY: 0.62,
      body: [
        { z: -2.22, bottomY: 0.20, midY: 0.40, topY: 0.56, bottomW: 0.68, midW: 0.79, topW: 0.68, crown: 0.04 },
        { z: -1.86, bottomY: 0.19, midY: 0.48, topY: 0.68, bottomW: 0.86, midW: 0.96, topW: 0.84, crown: 0.05 },
        { z: -0.70, bottomY: 0.19, midY: 0.53, topY: 0.77, bottomW: 0.87, midW: 0.94, topW: 0.84, crown: 0.04 },
        { z:  1.15, bottomY: 0.20, midY: 0.55, topY: 0.80, bottomW: 0.89, midW: 0.98, topW: 0.86, crown: 0.04 },
        { z:  1.95, bottomY: 0.22, midY: 0.53, topY: 0.76, bottomW: 0.84, midW: 0.93, topW: 0.80, crown: 0.03 },
        { z:  2.22, bottomY: 0.26, midY: 0.49, topY: 0.70, bottomW: 0.72, midW: 0.82, topW: 0.70, crown: 0.02 },
      ],
      cabin: [
        { z: -0.82, bottomY: 0.74, midY: 0.78, topY: 0.81, bottomW: 0.76, midW: 0.74, topW: 0.68, crown: 0.02 },
        { z: -0.10, bottomY: 0.76, midY: 1.06, topY: 1.22, bottomW: 0.78, midW: 0.68, topW: 0.56, crown: 0.05 },
        { z:  0.66, bottomY: 0.77, midY: 1.06, topY: 1.20, bottomW: 0.78, midW: 0.67, topW: 0.55, crown: 0.05 },
        { z:  1.56, bottomY: 0.77, midY: 0.83, topY: 0.86, bottomW: 0.74, midW: 0.69, topW: 0.58, crown: 0.02 },
      ],
    };
  }

  if (type === 'hatch') {
    // Compact sculpted Japanese hatchback (GR Yaris / Civic silhouette)
    return {
      width: 1.80,
      length: 4.02,
      wheelR: 0.31,
      tailY: 0.68,
      body: [
        { z: -2.01, bottomY: 0.21, midY: 0.42, topY: 0.63, bottomW: 0.72, midW: 0.82, topW: 0.72, crown: 0.03 },
        { z: -1.62, bottomY: 0.20, midY: 0.50, topY: 0.74, bottomW: 0.84, midW: 0.92, topW: 0.82, crown: 0.04 },
        { z: -0.60, bottomY: 0.20, midY: 0.54, topY: 0.82, bottomW: 0.85, midW: 0.92, topW: 0.83, crown: 0.03 },
        { z:  1.15, bottomY: 0.21, midY: 0.56, topY: 0.84, bottomW: 0.85, midW: 0.93, topW: 0.83, crown: 0.03 },
        { z:  1.86, bottomY: 0.24, midY: 0.54, topY: 0.80, bottomW: 0.80, midW: 0.88, topW: 0.78, crown: 0.03 },
        { z:  2.01, bottomY: 0.28, midY: 0.50, topY: 0.74, bottomW: 0.74, midW: 0.82, topW: 0.74, crown: 0.02 },
      ],
      cabin: [
        { z: -0.82, bottomY: 0.79, midY: 0.83, topY: 0.86, bottomW: 0.77, midW: 0.75, topW: 0.69, crown: 0.02 },
        { z: -0.18, bottomY: 0.82, midY: 1.18, topY: 1.38, bottomW: 0.79, midW: 0.72, topW: 0.62, crown: 0.05 },
        { z:  1.32, bottomY: 0.83, midY: 1.18, topY: 1.36, bottomW: 0.79, midW: 0.71, topW: 0.61, crown: 0.05 },
        { z:  1.86, bottomY: 0.82, midY: 0.92, topY: 0.98, bottomW: 0.76, midW: 0.70, topW: 0.62, crown: 0.02 },
      ],
    };
  }

  if (type === 'truck') {
    // Sleek Tokyo urban delivery cab-over truck base (cargo box mounted in createTrafficCar)
    return {
      width: 2.02,
      length: 5.10,
      wheelR: 0.36,
      tailY: 0.66,
      body: [
        { z: -2.55, bottomY: 0.28, midY: 0.68, topY: 1.05, bottomW: 0.86, midW: 0.96, topW: 0.90, crown: 0.03 },
        { z: -1.65, bottomY: 0.28, midY: 0.72, topY: 1.08, bottomW: 0.92, midW: 1.00, topW: 0.94, crown: 0.02 },
        { z:  2.25, bottomY: 0.28, midY: 0.70, topY: 0.95, bottomW: 0.90, midW: 0.98, topW: 0.92, crown: 0.02 },
        { z:  2.55, bottomY: 0.32, midY: 0.62, topY: 0.86, bottomW: 0.86, midW: 0.94, topW: 0.88, crown: 0.02 },
      ],
      cabin: [
        { z: -2.42, bottomY: 1.02, midY: 1.48, topY: 1.88, bottomW: 0.88, midW: 0.85, topW: 0.78, crown: 0.04 },
        { z: -1.78, bottomY: 1.04, midY: 1.54, topY: 1.94, bottomW: 0.90, midW: 0.86, topW: 0.80, crown: 0.04 },
        { z: -1.10, bottomY: 1.04, midY: 1.54, topY: 1.94, bottomW: 0.90, midW: 0.86, topW: 0.80, crown: 0.04 },
        { z: -0.96, bottomY: 1.02, midY: 1.24, topY: 1.40, bottomW: 0.88, midW: 0.85, topW: 0.80, crown: 0.02 },
      ],
    };
  }

  // Executive Japanese sedan & Tokyo Crown Comfort taxi
  return {
    width: 1.84,
    length: 4.54,
    wheelR: 0.33,
    tailY: 0.68,
    body: [
      { z: -2.27, bottomY: 0.22, midY: 0.46, topY: 0.67, bottomW: 0.74, midW: 0.84, topW: 0.74, crown: 0.03 },
      { z: -1.86, bottomY: 0.20, midY: 0.54, topY: 0.76, bottomW: 0.86, midW: 0.94, topW: 0.84, crown: 0.05 },
      { z: -0.75, bottomY: 0.20, midY: 0.57, topY: 0.84, bottomW: 0.87, midW: 0.94, topW: 0.85, crown: 0.03 },
      { z:  1.05, bottomY: 0.20, midY: 0.59, topY: 0.86, bottomW: 0.87, midW: 0.95, topW: 0.85, crown: 0.03 },
      { z:  1.96, bottomY: 0.22, midY: 0.57, topY: 0.83, bottomW: 0.83, midW: 0.91, topW: 0.81, crown: 0.03 },
      { z:  2.27, bottomY: 0.26, midY: 0.53, topY: 0.76, bottomW: 0.74, midW: 0.82, topW: 0.72, crown: 0.02 },
    ],
    cabin: [
      { z: -0.96, bottomY: 0.80, midY: 0.84, topY: 0.87, bottomW: 0.79, midW: 0.77, topW: 0.71, crown: 0.02 },
      { z: -0.26, bottomY: 0.83, midY: 1.18, topY: 1.38, bottomW: 0.81, midW: 0.73, topW: 0.62, crown: 0.05 },
      { z:  0.86, bottomY: 0.84, midY: 1.18, topY: 1.37, bottomW: 0.81, midW: 0.72, topW: 0.61, crown: 0.05 },
      { z:  1.58, bottomY: 0.84, midY: 0.89, topY: 0.92, bottomW: 0.77, midW: 0.72, topW: 0.64, crown: 0.02 },
    ],
  };
}

export function createTrafficCar(
  type: TrafficType,
  shadowTexture: THREE.CanvasTexture,
  carPBR?: CarPBRAssets
): TrafficCarRig {
  const group = new THREE.Group();
  const spec = getTrafficStations(type);
  const { width, length, wheelR, tailY } = spec;

  const colorHex =
    type === 'taxi'
      ? 0xf5b301
      : TRAFFIC_PALETTES[Math.floor(Math.random() * TRAFFIC_PALETTES.length)];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    map: carPBR?.body?.albedo ?? null,
    normalMap: carPBR?.body?.normal ?? carPBR?.flakeNormal ?? null,
    normalScale: carPBR?.body ? new THREE.Vector2(0.24, 0.24) : new THREE.Vector2(0.08, 0.08),
    roughnessMap: carPBR?.body?.roughness ?? null,
    metalness: type === 'kei_van' ? 0.35 : 0.62,
    roughness: type === 'kei_van' ? 0.36 : 0.26,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: carPBR?.glass ? 0xffffff : 0x070e1b,
    map: carPBR?.glass ?? null,
    roughness: 0.06,
    metalness: 0.32,
    clearcoat: 1.0,
  });

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xcc1828,
    emissive: 0xe01628,
    emissiveIntensity: 1.05,
    toneMapped: false,
  });

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xe6effa,
    emissive: 0xfff3cf,
    emissiveIntensity: 1.9,
    toneMapped: false,
  });

  const leftSignalMat = new THREE.MeshBasicMaterial({ color: 0x3a2605, toneMapped: false });
  const rightSignalMat = new THREE.MeshBasicMaterial({ color: 0x3a2605, toneMapped: false });

  // Soft contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.72, length + 0.88),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  group.add(shadow);

  // Sculpted lofted lower hull & tapered glasshouse cabin
  const hull = new THREE.Mesh(buildLoftedHull(spec.body, true), bodyMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  const cabin = new THREE.Mesh(buildLoftedHull(spec.cabin, true), glassMat);
  cabin.castShadow = true;
  group.add(cabin);

  // Body-colored roof panel
  const rMid = spec.cabin[1];
  const rLen = spec.cabin[2].z - spec.cabin[1].z + 0.1;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(rMid.topW * 1.9, 0.06, rLen), bodyMat);
  roof.position.set(0, rMid.topY + rMid.crown * 0.72, (spec.cabin[1].z + spec.cabin[2].z) * 0.5);
  group.add(roof);

  // Cargo box + amber clearance lights for urban delivery trucks
  if (type === 'truck') {
    const cargoMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.22 });
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.92, 3.35), cargoMat);
    cargo.position.set(0, 1.86, 0.78);
    cargo.castShadow = true;
    group.add(cargo);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.07, 0.22, 3.36),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45, metalness: 0.35 })
    );
    stripe.position.set(0, 1.42, 0.78);
    group.add(stripe);

    const markerMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, toneMapped: false });
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.12), markerMat);
      m.position.set(side * 0.82, 2.82, 2.42);
      group.add(m);
    }
  }

  // Tokyo Taxi glowing roof lantern
  if (type === 'taxi') {
    const lantern = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.14, 0.20),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 2.3,
        toneMapped: false,
      })
    );
    lantern.position.set(0, rMid.topY + rMid.crown + 0.1, 0.1);
    group.add(lantern);
  }

  // Natural exterior details: side mirrors, rear license plate & slim antenna
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.4 });
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.12), bodyMat);
    mirror.position.set(side * (width * 0.52), spec.cabin[0].bottomY + 0.06, spec.cabin[0].z + 0.12);
    group.add(mirror);
  }
  if (type !== 'truck') {
    const ant = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.07, 0.12), mirrorMat);
    ant.position.set(0, rMid.topY + rMid.crown + 0.05, spec.cabin[2].z - 0.15);
    group.add(ant);
  }
  const plateMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.13, 0.03),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, emissive: 0xe2e8f0, emissiveIntensity: 0.18, roughness: 0.5 })
  );
  plateMesh.position.set(0, tailY - 0.16, length * 0.5 + 0.035);
  group.add(plateMesh);

  // Sculpted rear taillights & turn-signal blinkers
  const tailZ = length * 0.5 + 0.02;
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.06), tailMat);
    tl.position.set(side * (width * 0.30), tailY, tailZ);
    group.add(tl);

    const sig = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.10, 0.07),
      side === -1 ? leftSignalMat : rightSignalMat
    );
    sig.position.set(side * (width * 0.42), tailY, tailZ + 0.01);
    group.add(sig);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.06), headMat);
    hl.position.set(side * (width * 0.30), tailY - 0.05, -tailZ);
    group.add(hl);
  }

  // Recessed wheels with sculpted tires
  const wheelZ = length * 0.31;
  const wheelX = width * 0.48;
  const wCoords: Array<[number, number]> = [
    [-wheelX, -wheelZ],
    [wheelX, -wheelZ],
    [-wheelX, wheelZ],
    [wheelX, wheelZ],
  ];
  addWheelWellArches(group, wCoords, wheelR);

  const wheels: THREE.Object3D[] = [];
  for (const [wx, wz] of wCoords) {
    const { wheel, spinGroup } = createSculptedWheel(wheelR, 0.22, 0x94a3b8, 0x334155, 5, wx < 0, carPBR);
    wheel.position.set(wx, wheelR, wz);
    group.add(wheel);
    wheels.push(spinGroup);
  }

  return {
    group,
    wheels,
    leftSignalMat,
    rightSignalMat,
    tailMat,
    halfWidth: width * 0.5,
    halfLength: length * 0.5,
    type,
    lane: 0,
    targetLane: 0,
    laneChangeTimer: 0,
    signalSide: 0,
    speedMs: 28,
    nearMissed: false,
    active: false,
  };
}
