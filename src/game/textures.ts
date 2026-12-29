import * as THREE from 'three';

export interface RoadPBRTextures {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  puddleAlpha: THREE.CanvasTexture; // controls planar reflection visibility
  dispose: () => void;
}

export interface ConcretePBRTextures {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  dispose: () => void;
}

export interface CarbonPBRTextures {
  albedo: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  dispose: () => void;
}

export interface BuildingFacadeSet {
  maps: THREE.CanvasTexture[];
  emissiveMaps: THREE.CanvasTexture[];
  roughnessMaps: THREE.CanvasTexture[];
  dispose: () => void;
}

export interface SignageTextures {
  gantrySigns: THREE.CanvasTexture[];
  neonBillboards: THREE.CanvasTexture[];
  dispose: () => void;
}

// Deterministic pseudo-random helper so procedural textures look consistent
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += smoothNoise(x * freq, y * freq) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

// Tileable fBM approximation using wrapped domain coordinates
function tileableFbm(u: number, v: number, scale: number, seed = 0): number {
  const x = u * scale;
  const y = v * scale;
  const nx = Math.cos(u * Math.PI * 2) * scale * 0.25 + seed;
  const ny = Math.sin(u * Math.PI * 2) * scale * 0.25 + seed;
  const nz = Math.cos(v * Math.PI * 2) * scale * 0.25 + seed * 1.7;
  const nw = Math.sin(v * Math.PI * 2) * scale * 0.25 + seed * 0.9;
  const n1 = fbm(nx + nz * 0.65, ny + nw * 0.65, 3);
  const n2 = fbm(x * 0.3 + nw, y * 0.3 + nz, 2);
  return n1 * 0.72 + n2 * 0.28;
}

function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  strength: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = height[y * size + xm];
      const hR = height[y * size + xp];
      const hD = height[ym * size + x];
      const hU = height[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createRoadPBRTextures(maxAnisotropy: number): RoadPBRTextures {
  const size = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = size;
  alphaCanvas.height = size;
  const pCtx = alphaCanvas.getContext('2d')!;
  const pImg = pCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      // Coarse + fine asphalt aggregate
      const grain = hash2(x * 1.13, y * 1.17);
      const midNoise = tileableFbm(u, v, 8, 2.3);
      const puddleField = tileableFbm(u, v, 3.5, 9.1);

      // Subtle tire wear polish in the 4 lane tracks
      const lanePos = (u * 4) % 1;
      const tireLeft = Math.exp(-Math.pow((lanePos - 0.28) / 0.11, 2));
      const tireRight = Math.exp(-Math.pow((lanePos - 0.72) / 0.11, 2));
      const tireTrack = Math.min(1, tireLeft + tireRight);

      // Realistic wet puddles scattered organically
      const puddle = Math.max(0, Math.min(1, (puddleField - 0.50) * 5.2));
      const puddleSmooth = puddle * puddle * (3 - 2 * puddle);

      // Asphalt base tone (rich midnight slate, darker in puddles)
      const base = 24 + midNoise * 16 + grain * 13 - tireTrack * 7 - puddleSmooth * 11;
      const r = Math.max(8, Math.min(70, Math.round(base * 0.94)));
      const g = Math.max(9, Math.min(74, Math.round(base * 0.98)));
      const b = Math.max(12, Math.min(82, Math.round(base * 1.12)));

      aImg.data[idx] = r;
      aImg.data[idx + 1] = g;
      aImg.data[idx + 2] = b;
      aImg.data[idx + 3] = 255;

      // Roughness: puddles = mirror-like (~0.04), tire tracks ~0.18, wet asphalt ~0.46
      let roughVal = 0.46 + (grain - 0.5) * 0.14 - tireTrack * 0.24;
      roughVal = roughVal * (1 - puddleSmooth) + 0.04 * puddleSmooth;
      const rByte = Math.max(8, Math.min(185, Math.round(roughVal * 255)));
      rImg.data[idx] = rByte;
      rImg.data[idx + 1] = rByte;
      rImg.data[idx + 2] = rByte;
      rImg.data[idx + 3] = 255;

      // Alpha map for overlay road mesh ABOVE the Planar Reflector:
      // Lower alpha = MUCH stronger wet neon planar reflections on the rain-slicked asphalt!
      const roadOpacity = 0.66 - tireTrack * 0.18 - puddleSmooth * 0.46;
      const alphaByte = Math.max(30, Math.min(198, Math.round(roadOpacity * 255)));
      pImg.data[idx] = alphaByte;
      pImg.data[idx + 1] = alphaByte;
      pImg.data[idx + 2] = alphaByte;
      pImg.data[idx + 3] = 255;

      // Height field: flattened inside puddles
      height[y * size + x] = (grain * 0.6 + midNoise * 0.4) * (1 - puddleSmooth * 0.94);
    }
  }

  // Paint branching asphalt cracks & glossy black tar-sealed fissures directly into height/albedo/roughness/alpha
  const drawCrackPath = (
    startX: number,
    startY: number,
    angle: number,
    steps: number,
    width: number,
    seed: number,
    allowBranch: boolean
  ) => {
    let cx = startX;
    let cy = startY;
    let a = angle;
    for (let s = 0; s < steps; s++) {
      const segLen = 5 + hash2(seed + s * 3.1, s * 7.7) * 9;
      const nx = cx + Math.cos(a) * segLen;
      const ny = cy + Math.sin(a) * segLen;

      // Interpolate along segment and carve crack into height + albedo + roughness + puddleAlpha
      const subSteps = Math.max(4, Math.ceil(segLen));
      for (let k = 0; k <= subSteps; k++) {
        const t = k / subSteps;
        const px = Math.floor((cx + (nx - cx) * t + size * 4) % size);
        const py = Math.floor((cy + (ny - cy) * t + size * 4) % size);
        const r = Math.ceil(width);
        for (let oy = -r; oy <= r; oy++) {
          for (let ox = -r; ox <= r; ox++) {
            const dist = Math.hypot(ox, oy);
            if (dist > width + 0.6) continue;
            const xx = (px + ox + size) % size;
            const yy = (py + oy + size) % size;
            const hIdx = yy * size + xx;
            const pIdx = hIdx * 4;
            const core = dist <= width * 0.55;
            const edge = !core && dist <= width + 0.25;
            if (core) {
              // Deep dark tar-sealed crack core (smooth glossy specular catch!)
              height[hIdx] = Math.min(height[hIdx], -0.45);
              aImg.data[pIdx] = 9;
              aImg.data[pIdx + 1] = 10;
              aImg.data[pIdx + 2] = 14;
              // Glossy wet/tar crack interior catches neon highlights
              rImg.data[pIdx] = 28;
              rImg.data[pIdx + 1] = 28;
              rImg.data[pIdx + 2] = 28;
              pImg.data[pIdx] = Math.min(pImg.data[pIdx], 92);
              pImg.data[pIdx + 1] = Math.min(pImg.data[pIdx + 1], 92);
              pImg.data[pIdx + 2] = Math.min(pImg.data[pIdx + 2], 92);
            } else if (edge) {
              // Subtle chipped lighter asphalt rim around crack lip
              height[hIdx] = Math.max(height[hIdx], 0.92);
              aImg.data[pIdx] = Math.min(82, aImg.data[pIdx] + 15);
              aImg.data[pIdx + 1] = Math.min(86, aImg.data[pIdx + 1] + 15);
              aImg.data[pIdx + 2] = Math.min(96, aImg.data[pIdx + 2] + 16);
              rImg.data[pIdx] = Math.min(230, rImg.data[pIdx] + 38);
              rImg.data[pIdx + 1] = Math.min(230, rImg.data[pIdx + 1] + 38);
              rImg.data[pIdx + 2] = Math.min(230, rImg.data[pIdx + 2] + 38);
            }
          }
        }
      }

      if (allowBranch && s > 2 && s < steps - 3 && hash2(seed * 1.9, s * 11.3) > 0.78) {
        const branchSide = hash2(s * 5.7, seed) > 0.5 ? 1 : -1;
        drawCrackPath(nx, ny, a + branchSide * (0.55 + hash2(seed, s) * 0.55), Math.floor(steps * 0.45), Math.max(0.75, width * 0.7), seed + s * 13.7, false);
      }

      cx = nx;
      cy = ny;
      a += (hash2(seed + s * 9.2, s * 4.1) - 0.5) * 0.72;
    }
  };

  // Realistic network of longitudinal & diagonal highway cracks across all 4 lanes
  const crackSeeds: Array<[number, number, number, number, number]> = [
    [68, 40, Math.PI * 0.46, 22, 1.35],
    [186, 130, Math.PI * 0.58, 24, 1.45],
    [312, 70, Math.PI * 0.42, 20, 1.25],
    [418, 240, Math.PI * 0.55, 22, 1.35],
    [134, 340, -0.22, 16, 1.15],
    [255, 420, 0.16, 18, 1.2],
    [378, 390, Math.PI * 0.35, 16, 1.1],
    [95, 210, Math.PI * 0.65, 15, 1.05],
    [445, 92, Math.PI * 0.72, 14, 1.0],
    [290, 260, Math.PI * 0.50, 17, 1.25],
  ];
  crackSeeds.forEach(([sx, sy, ang, st, w], idx) => {
    drawCrackPath(sx, sy, ang, st, w, 17.3 + idx * 31.7, true);
  });

  // Subtle asphalt repair patches (darker fresher rectangular tar overlays with crisp seams)
  const patches: Array<[number, number, number, number]> = [
    [76, 148, 66, 98],
    [340, 310, 74, 82],
    [206, 220, 48, 64],
  ];
  for (const [px, py, pw, ph] of patches) {
    for (let yy = py; yy < Math.min(size, py + ph); yy++) {
      for (let xx = px; xx < Math.min(size, px + pw); xx++) {
        const idx = (yy * size + xx) * 4;
        const border = xx <= px + 1 || xx >= px + pw - 2 || yy <= py + 1 || yy >= py + ph - 2;
        if (border) {
          aImg.data[idx] = 12;
          aImg.data[idx + 1] = 13;
          aImg.data[idx + 2] = 17;
          rImg.data[idx] = 42;
          rImg.data[idx + 1] = 42;
          rImg.data[idx + 2] = 42;
          height[yy * size + xx] = 0.08;
        } else {
          aImg.data[idx] = Math.max(10, aImg.data[idx] - 6);
          aImg.data[idx + 1] = Math.max(10, aImg.data[idx + 1] - 6);
          aImg.data[idx + 2] = Math.max(12, aImg.data[idx + 2] - 5);
          rImg.data[idx] = Math.max(24, Math.min(200, Math.round(rImg.data[idx] * 0.78)));
          rImg.data[idx + 1] = rImg.data[idx];
          rImg.data[idx + 2] = rImg.data[idx];
        }
      }
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  pCtx.putImageData(pImg, 0, 0);

  // Paint crisp Tokyo Shuto Expressway lane markings on top of albedo & roughness
  // Outer continuous shoulder lines (warm amber/yellow left & right)
  aCtx.fillStyle = '#e5a93c';
  aCtx.fillRect(10, 0, 7, size);
  aCtx.fillRect(size - 17, 0, 7, size);
  // Subtle crisp white inner curb lines
  aCtx.fillStyle = '#cbd5e1';
  aCtx.fillRect(22, 0, 3, size);
  aCtx.fillRect(size - 25, 0, 3, size);

  // Subtle shoulder rumble strip dashes
  aCtx.fillStyle = '#1e293b';
  for (let y = 0; y < size; y += 32) {
    aCtx.fillRect(3, y, 5, 14);
    aCtx.fillRect(size - 8, y, 5, 14);
  }

  // 3 internal dashed lane dividers (4 lanes total) — slightly weathered for realism
  aCtx.fillStyle = 'rgba(232, 238, 248, 0.84)';
  for (let i = 1; i <= 3; i++) {
    const lx = Math.round((size / 4) * i);
    for (let y = 0; y < size; y += 128) {
      aCtx.fillRect(lx - 3, y + 18, 6, 56);
    }
  }

  // Make painted markings slightly rougher than puddles and fully opaque over reflector
  const paintRough = (x: number, y: number, w: number, h: number) => {
    rCtx.fillStyle = 'rgba(130,130,130,0.85)';
    rCtx.fillRect(x, y, w, h);
    pCtx.fillStyle = 'rgba(238,238,238,1)';
    pCtx.fillRect(x, y, w, h);
  };
  paintRough(10, 0, 7, size);
  paintRough(size - 17, 0, 7, size);
  for (let i = 1; i <= 3; i++) {
    const lx = Math.round((size / 4) * i);
    for (let y = 0; y < size; y += 128) {
      paintRough(lx - 3, y + 18, 6, 56);
    }
  }

  // Authentic steel finger expansion joint across Shuto viaduct deck
  aCtx.fillStyle = 'rgba(8, 12, 18, 0.82)';
  aCtx.fillRect(0, size - 7, size, 7);
  aCtx.fillStyle = 'rgba(108, 122, 142, 0.68)';
  for (let x = 0; x < size; x += 12) {
    aCtx.fillRect(x, size - 7, 5, 3);
    aCtx.fillRect(x + 6, size - 4, 5, 3);
  }
  rCtx.fillStyle = 'rgba(48,48,48,0.9)';
  rCtx.fillRect(0, size - 7, size, 7);

  // Subtle manhole / drainage grate cover on right shoulder lane
  aCtx.save();
  aCtx.fillStyle = '#1e2530';
  aCtx.beginPath();
  aCtx.arc(462, 260, 14, 0, Math.PI * 2);
  aCtx.fill();
  aCtx.strokeStyle = '#475569';
  aCtx.lineWidth = 2;
  aCtx.stroke();
  aCtx.restore();

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = maxAnisotropy;

  const puddleAlpha = new THREE.CanvasTexture(alphaCanvas);
  puddleAlpha.wrapS = THREE.RepeatWrapping;
  puddleAlpha.wrapT = THREE.RepeatWrapping;
  puddleAlpha.anisotropy = maxAnisotropy;

  const normal = buildNormalFromHeight(height, size, 3.1);
  normal.anisotropy = maxAnisotropy;

  return {
    albedo,
    normal,
    roughness,
    puddleAlpha,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
      puddleAlpha.dispose();
    },
  };
}

export function createConcretePBRTextures(maxAnisotropy: number): ConcretePBRTextures {
  const size = 256;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const noise = tileableFbm(u, v, 6, 4.2);
      const streak = tileableFbm(u * 2.0, v * 0.4, 5, 1.8);
      const micro = hash2(x * 1.3, y * 0.9);
      const val = 58 + noise * 28 - streak * 18 + micro * 10;

      aImg.data[idx] = Math.round(val * 0.95);
      aImg.data[idx + 1] = Math.round(val * 0.98);
      aImg.data[idx + 2] = Math.round(val * 1.07);
      aImg.data[idx + 3] = 255;

      const rough = Math.max(90, Math.min(240, Math.round((0.55 + noise * 0.35 - streak * 0.18) * 255)));
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      height[y * size + x] = noise * 0.65 + micro * 0.35;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle vertical panel joints & amber/white Tokyo hazard stripe near top edge
  aCtx.fillStyle = 'rgba(15, 20, 30, 0.55)';
  aCtx.fillRect(0, 0, 3, size);
  aCtx.fillRect(128, 0, 3, size);
  aCtx.fillStyle = 'rgba(200, 210, 224, 0.18)';
  aCtx.fillRect(0, 22, size, 12);

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(22, 1);
  albedo.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(22, 1);
  roughness.anisotropy = maxAnisotropy;

  const normal = buildNormalFromHeight(height, size, 1.8);
  normal.repeat.set(22, 1);
  normal.anisotropy = maxAnisotropy;

  return {
    albedo,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

export function createCarbonPBRTextures(): CarbonPBRTextures {
  const size = 128;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  const cell = 8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      const weave = (gx + gy) % 2 === 0;
      const lx = (x % cell) / cell;
      const ly = (y % cell) / cell;
      const dome = Math.sin((weave ? lx : ly) * Math.PI);
      const lum = Math.round(16 + dome * (weave ? 24 : 13));
      aCtx.fillStyle = `rgb(${lum},${lum + 2},${lum + 6})`;
      aCtx.fillRect(x, y, 1, 1);

      const rough = Math.round((weave ? 0.24 : 0.42) * 255);
      rCtx.fillStyle = `rgb(${rough},${rough},${rough})`;
      rCtx.fillRect(x, y, 1, 1);

      height[y * size + x] = dome;
    }
  }

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(4, 4);

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(4, 4);

  const normal = buildNormalFromHeight(height, size, 1.4);
  normal.repeat.set(4, 4);

  return {
    albedo,
    roughness,
    normal,
    dispose: () => {
      albedo.dispose();
      roughness.dispose();
      normal.dispose();
    },
  };
}

export function createBuildingFacadeSets(maxAnisotropy: number): BuildingFacadeSet {
  const palettes = [
    ['#ffe4b5', '#ffd194', '#a8d8ff', '#dbeafe'], // 0: Warm Shinjuku corporate office
    ['#bae6fd', '#38bdf8', '#fde68a', '#f8fafc'], // 1: Cool blue glass curtain-wall skyscraper
    ['#fecdd3', '#fda4af', '#bae6fd', '#fef3c7'], // 2: Ginza/Shibuya rose night glow
    ['#38bdf8', '#22d3ee', '#f472b6', '#fef08a'], // 3: Vertical neon LED media tower
    ['#fde68a', '#fed7aa', '#e2e8f0', '#94a3b8'], // 4: Dark concrete residential apartment balconies
    ['#fcd34d', '#f59e0b', '#fef3c7', '#ffffff'], // 5: Golden Ginza luxury boutique high-rise
  ];

  const maps: THREE.CanvasTexture[] = [];
  const emissiveMaps: THREE.CanvasTexture[] = [];
  const roughnessMaps: THREE.CanvasTexture[] = [];

  for (let variant = 0; variant < 6; variant++) {
    const w = 256;
    const h = 512;
    const aCanvas = document.createElement('canvas');
    aCanvas.width = w;
    aCanvas.height = h;
    const aCtx = aCanvas.getContext('2d')!;

    const eCanvas = document.createElement('canvas');
    eCanvas.width = w;
    eCanvas.height = h;
    const eCtx = eCanvas.getContext('2d')!;

    const rCanvas = document.createElement('canvas');
    rCanvas.width = w;
    rCanvas.height = h;
    const rCtx = rCanvas.getContext('2d')!;

    // Structural dark concrete/glass mullion base
    aCtx.fillStyle = variant === 1 ? '#0e1726' : '#121824';
    aCtx.fillRect(0, 0, w, h);

    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, w, h);

    rCtx.fillStyle = '#b0b0b0'; // concrete mullions rougher
    rCtx.fillRect(0, 0, w, h);

    const cols = variant === 1 ? 8 : 6;
    const rows = variant === 1 ? 24 : 18;
    const padX = variant === 1 ? 4 : 7;
    const padY = variant === 1 ? 4 : 7;
    const cellW = w / cols;
    const cellH = h / rows;
    const colors = palettes[variant];

    for (let r = 0; r < rows; r++) {
      // Floor slab shadow line
      aCtx.fillStyle = 'rgba(4, 7, 14, 0.7)';
      aCtx.fillRect(0, r * cellH, w, 2);

      const floorLitChance = 0.22 + hash2(r * 1.9, variant * 13.7) * 0.45;
      for (let c = 0; c < cols; c++) {
        const wx = c * cellW + padX * 0.5;
        const wy = r * cellH + padY * 0.5;
        const ww = cellW - padX;
        const wh = cellH - padY;

        // Window glass is smoother than mullions
        rCtx.fillStyle = '#242424';
        rCtx.fillRect(wx, wy, ww, wh);

        const seed = hash2(c * 3.1 + variant * 17, r * 7.3 + variant * 5);
        if (seed < floorLitChance) {
          const col = colors[Math.floor(hash2(c * 9.7, r * 2.1 + variant) * colors.length)];
          const brightness = 0.45 + hash2(c, r * 5.2 + variant) * 0.55;
          aCtx.fillStyle = col;
          aCtx.globalAlpha = brightness * 0.7;
          aCtx.fillRect(wx, wy, ww, wh);
          aCtx.globalAlpha = 1;

          eCtx.fillStyle = col;
          eCtx.globalAlpha = brightness;
          eCtx.fillRect(wx, wy, ww, wh);
          // Interior horizontal blind/desk silhouette for depth
          eCtx.fillStyle = '#000000';
          eCtx.globalAlpha = 0.35;
          eCtx.fillRect(wx, wy + wh * 0.65, ww, wh * 0.35);
          eCtx.globalAlpha = 1;
        } else {
          aCtx.fillStyle = '#1b263b';
          aCtx.fillRect(wx, wy, ww, wh);
        }
      }
    }

    // Distinct architectural signature bands per facade style
    if (variant === 3) {
      // Bright horizontal LED media screen bands on Shibuya-style commercial towers
      const screenColors = ['#38bdf8', '#ec4899', '#f59e0b'];
      for (let b = 0; b < 3; b++) {
        const sy = 90 + b * 140;
        eCtx.fillStyle = screenColors[b];
        eCtx.globalAlpha = 0.85;
        eCtx.fillRect(10, sy, w - 20, 26);
        eCtx.globalAlpha = 0.35;
        eCtx.fillStyle = '#ffffff';
        eCtx.fillRect(20, sy + 6, w - 40, 8);
        eCtx.globalAlpha = 1;
      }
    } else if (variant === 4) {
      // Distinct residential horizontal balcony slabs
      aCtx.fillStyle = '#1f2937';
      for (let r = 0; r < rows; r++) {
        aCtx.fillRect(0, r * cellH + cellH - 5, w, 5);
      }
    } else if (variant === 5) {
      // Warm illuminated golden luxury retail podium band near base
      eCtx.fillStyle = '#fcd34d';
      eCtx.globalAlpha = 0.72;
      eCtx.fillRect(8, h - 64, w - 16, 48);
      eCtx.globalAlpha = 1;
    }

    // Subtle rooftop accent crown strip on top of texture
    const accents = ['#38bdf8', '#f59e0b', '#fb7185', '#22d3ee', '#fbbf24', '#fde047'];
    eCtx.fillStyle = accents[variant % accents.length];
    eCtx.globalAlpha = 0.88;
    eCtx.fillRect(0, 0, w, 7);
    eCtx.globalAlpha = 1;

    const map = new THREE.CanvasTexture(aCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = maxAnisotropy;

    const emissiveMap = new THREE.CanvasTexture(eCanvas);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.wrapS = THREE.RepeatWrapping;
    emissiveMap.wrapT = THREE.RepeatWrapping;
    emissiveMap.anisotropy = maxAnisotropy;

    const roughnessMap = new THREE.CanvasTexture(rCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.anisotropy = maxAnisotropy;

    maps.push(map);
    emissiveMaps.push(emissiveMap);
    roughnessMaps.push(roughnessMap);
  }

  return {
    maps,
    emissiveMaps,
    roughnessMaps,
    dispose: () => {
      maps.forEach((m) => m.dispose());
      emissiveMaps.forEach((m) => m.dispose());
      roughnessMaps.forEach((m) => m.dispose());
    },
  };
}

export function createSignageTextures(maxAnisotropy: number): SignageTextures {
  const gantryCols = [
    [
      { jp: '新宿', en: 'Shinjuku', arrow: '↑' },
      { jp: '渋谷', en: 'Shibuya', arrow: '↑' },
      { jp: '東京駅', en: 'Tokyo Sta.', arrow: '↑' },
    ],
    [
      { jp: '池袋', en: 'Ikebukuro', arrow: '↖' },
      { jp: '銀座', en: 'Ginza', arrow: '↑' },
      { jp: '台場', en: 'Odaiba', arrow: '↗' },
    ],
    [
      { jp: '新宿', en: 'Shinjuku', arrow: '↑' },
      { jp: '六本木', en: 'Roppongi', arrow: '↑' },
      { jp: '羽田', en: 'Haneda', arrow: '↗' },
    ],
  ];

  const gantrySigns = gantryCols.map((cols) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;

    // Authentic Shuto Expressway green highway 3-column directional sign board
    ctx.fillStyle = '#0e5a3d';
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = '#eef8f3';
    ctx.lineWidth = 7;
    ctx.strokeRect(8, 8, 496, 144);

    const grad = ctx.createLinearGradient(0, 0, 512, 160);
    grad.addColorStop(0, 'rgba(255,255,255,0.14)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(255,255,255,0.10)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 160);

    const colW = 512 / 3;
    ctx.strokeStyle = 'rgba(232,245,238,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(colW, 20);
    ctx.lineTo(colW, 140);
    ctx.moveTo(colW * 2, 20);
    ctx.lineTo(colW * 2, 140);
    ctx.stroke();

    cols.forEach((c, idx) => {
      const x0 = idx * colW;
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 46px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.arrow, x0 + 16, 78);

      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.jp, x0 + colW * 0.57, 62);

      ctx.font = 'bold 17px sans-serif';
      ctx.fillStyle = '#d1fae5';
      ctx.fillText(c.en, x0 + colW * 0.57, 108);
    });

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    return tex;
  });

  const billboardSpecs = [
    { bg: '#d91628', border: '#ff5263', text: 'カラオケ', sub: 'SHINJUKU', accent: '#ffffff' },
    { bg: '#0c3de8', border: '#38bdf8', text: '東京', sub: 'TOKYO', accent: '#bae6fd' },
    { bg: '#1e0b1c', border: '#fb7185', text: '東京湾', sub: 'MIDNIGHT RUN', accent: '#fda4af' },
    { bg: '#b91c1c', border: '#fb923c', text: '高速GT', sub: 'SHUTO C1', accent: '#fef08a' },
    { bg: '#081b2f', border: '#38bdf8', text: '渋谷', sub: 'SHIBUYA 24H', accent: '#e0f2fe' },
    { bg: '#2e1065', border: '#c084fc', text: '銀座', sub: 'TOKYO NIGHT', accent: '#f3e8ff' },
    { bg: '#c81e1e', border: '#fca5a5', text: '新宿', sub: 'EXPRESSWAY', accent: '#ffffff' },
    { bg: '#0b2545', border: '#60a5fa', text: '秋葉原', sub: 'ELECTRIC TOWN', accent: '#bae6fd' },
  ];

  const neonBillboards = billboardSpecs.map((spec) => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = spec.bg;
    ctx.fillRect(0, 0, 256, 512);

    const bGrad = ctx.createLinearGradient(0, 0, 0, 512);
    bGrad.addColorStop(0, 'rgba(255,255,255,0.18)');
    bGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
    bGrad.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = bGrad;
    ctx.fillRect(0, 0, 256, 512);

    ctx.strokeStyle = spec.border;
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 232, 488);

    // Stacked vertical Japanese characters for authentic vibrant Tokyo neon
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = spec.border;
    ctx.shadowBlur = 22;
    ctx.font = 'bold 80px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = spec.text.split('');
    const step = 310 / Math.max(1, chars.length);
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, 128, 120 + idx * step);
    });

    ctx.shadowBlur = 8;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillStyle = spec.accent;
    ctx.fillText(spec.sub, 128, 459);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    return tex;
  });

  return {
    gantrySigns,
    neonBillboards,
    dispose: () => {
      gantrySigns.forEach((t) => t.dispose());
      neonBillboards.forEach((t) => t.dispose());
    },
  };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.45)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function createSoftSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.82)');
  grad.addColorStop(0.42, 'rgba(226, 232, 240, 0.45)');
  grad.addColorStop(0.75, 'rgba(180, 195, 215, 0.14)');
  grad.addColorStop(1, 'rgba(180, 195, 215, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTrainWindowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#dce6f2';
  ctx.fillRect(0, 0, 512, 128);
  // Subtle Shuto commuter/Shinkansen stripe
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 74, 512, 12);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 86, 512, 5);
  // Glowing passenger windows
  for (let x = 22; x < 488; x += 62) {
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(x, 26, 46, 36);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(x, 26, 46, 8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft feathered gossamer rain droplet texture (used as tiny transparent textured sprites)
export function createRainDropTexture(): THREE.CanvasTexture {
  const w = 32;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Soft vertical teardrop gradient: transparent feathered tail -> crisp translucent tip
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(210, 228, 255, 0.0)');
  grad.addColorStop(0.35, 'rgba(215, 232, 255, 0.14)');
  grad.addColorStop(0.75, 'rgba(232, 242, 255, 0.42)');
  grad.addColorStop(0.92, 'rgba(255, 255, 255, 0.65)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, 4);
  ctx.bezierCurveTo(w * 0.72, h * 0.45, w * 0.88, h * 0.84, w * 0.5, h - 4);
  ctx.bezierCurveTo(w * 0.12, h * 0.84, w * 0.28, h * 0.45, w * 0.5, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft twin-beam LED headlight road projection pool texture (illuminates asphalt cracks ahead!)
export function createHeadlightPoolTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Subtle realistic feathery twin-beam LED projection (transparent, no milky white patch!)
  for (const bx of [w * 0.36, w * 0.64]) {
    const grad = ctx.createRadialGradient(bx, h * 0.92, 6, bx, h * 0.46, h * 0.52);
    grad.addColorStop(0.0, 'rgba(220, 238, 255, 0.36)');
    grad.addColorStop(0.24, 'rgba(190, 220, 255, 0.17)');
    grad.addColorStop(0.58, 'rgba(155, 198, 255, 0.05)');
    grad.addColorStop(1.0, 'rgba(155, 198, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(bx, h * 0.50, w * 0.32, h * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Crisp recognizable brand emblem badge texture mounted on hood nose & rear deck of each hero car
export function createCarBrandBadgeTexture(carId: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  if (carId === 'm4') {
    // Iconic BMW blue/white quartered roundel inside chrome & black ring
    ctx.fillStyle = '#0a0e14';
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 6;
    ctx.stroke();

    const drawQuad = (start: number, end: number, col: string) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, 35, start, end);
      ctx.closePath();
      ctx.fill();
    };
    drawQuad(0, Math.PI / 2, '#2563eb');
    drawQuad(Math.PI / 2, Math.PI, '#ffffff');
    drawQuad(Math.PI, Math.PI * 1.5, '#2563eb');
    drawQuad(Math.PI * 1.5, Math.PI * 2, '#ffffff');

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 35, 0, Math.PI * 2);
    ctx.stroke();
  } else if (carId === 'amg') {
    // Crisp 3-pointed star in silver ring
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, 50, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f1f5f9';
    for (let i = 0; i < 3; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 48, cy + Math.sin(ang) * 48);
      ctx.lineTo(cx + Math.cos(ang + 0.25) * 9, cy + Math.sin(ang + 0.25) * 9);
      ctx.lineTo(cx + Math.cos(ang - 0.25) * 9, cy + Math.sin(ang - 0.25) * 9);
      ctx.closePath();
      ctx.fill();
    }
  } else if (carId === 'r8') {
    // Four interlocking chrome rings
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6.5;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(28 + i * 24, cy, 17, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (carId === 'huracan') {
    // Gold-trimmed black racing shield emblem
    ctx.fillStyle = '#09090b';
    ctx.strokeStyle = '#f5b800';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx, 12);
    ctx.lineTo(108, 28);
    ctx.lineTo(98, 86);
    ctx.lineTo(cx, 118);
    ctx.lineTo(30, 86);
    ctx.lineTo(20, 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f5b800';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('V10', cx, cy + 4);
  } else if (carId === 'gt3') {
    // Classic gold & crimson shield crest
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx, 12);
    ctx.lineTo(104, 26);
    ctx.lineTo(94, 88);
    ctx.lineTo(cx, 118);
    ctx.lineTo(34, 88);
    ctx.lineTo(24, 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(36, 30, 28, 26);
    ctx.fillRect(64, 56, 28, 26);
    ctx.fillStyle = '#111827';
    ctx.fillRect(64, 30, 28, 26);
    ctx.fillRect(36, 56, 28, 26);
  } else if (carId === 'r34') {
    // Bold iconic red GT-R emblem badge
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, 30, 108, 68);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 30, 108, 68);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GT', cx, 52);
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 38px sans-serif';
    ctx.fillText('R', cx, 82);
  } else if (carId === 'nsx') {
    // Iconic red Type-R H emblem
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(18, 20, 92, 88, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 74px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', cx, cy + 4);
  } else if (carId === 'evo') {
    // Red triple-diamond rally emblem
    ctx.fillStyle = '#ef4444';
    const drawDiamond = (dx: number, dy: number, rot: number) => {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(15, 0);
      ctx.lineTo(0, 24);
      ctx.lineTo(-15, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawDiamond(cx, 38, 0);
    drawDiamond(cx - 28, 86, -Math.PI / 3);
    drawDiamond(cx + 28, 86, Math.PI / 3);
  } else if (carId === 'supra') {
    // Silver oval RZ badge
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52, 34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RZ', cx, cy + 2);
  } else {
    // RX-7 silver winged crest
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 50, 36, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(24, 52);
    ctx.lineTo(cx, 78);
    ctx.lineTo(104, 52);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface SurfacePBRTextures {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a TRUE floating-point equirectangular HDR Tokyo night sky DataTexture
 * with dynamic-range light lobes (values up to 6.5 in the moonlight core & sodium/neon
 * horizon bands) for authentic PMREM IBL reflections on clearcoat paint, wet road & glass.
 */
export function createTokyoHdrSkyTexture(
  topHex = 0x03050e,
  horizonHex = 0x10203d,
  glowHex = 0x264b80,
  accentHex = 0xf59e0b
): THREE.DataTexture {
  const width = 256;
  const height = 128;
  const data = new Uint16Array(width * height * 4);

  const topCol = new THREE.Color(topHex);
  const horCol = new THREE.Color(horizonHex);
  const glowCol = new THREE.Color(glowHex);
  const accCol = new THREE.Color(accentHex);
  const moonCol = new THREE.Color(0xdceeff);

  const moonDir = new THREE.Vector3(-0.32, 0.42, -0.85).normalize();
  const dir = new THREE.Vector3();
  const toHalf = THREE.DataUtils.toHalfFloat;
  const oneHalf = toHalf(1.0);

  for (let y = 0; y < height; y++) {
    const v = 1 - y / (height - 1);
    const phi = (1 - v) * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const theta = u * Math.PI * 2;
      dir.set(sinPhi * Math.sin(theta), cosPhi, sinPhi * Math.cos(theta));

      let r = 0;
      let g = 0;
      let b = 0;

      if (dir.y >= 0) {
        const hPow = Math.pow(dir.y, 0.55);
        r = THREE.MathUtils.lerp(horCol.r * 1.4, topCol.r * 0.65, hPow);
        g = THREE.MathUtils.lerp(horCol.g * 1.4, topCol.g * 0.65, hPow);
        b = THREE.MathUtils.lerp(horCol.b * 1.4, topCol.b * 0.65, hPow);

        // HDR horizon neon/sodium band (razor-sharp horizontal reflections along car sides!)
        const band = Math.exp(-Math.pow(dir.y * 5.2, 2.0));
        const cityWave = 0.72 + 0.28 * Math.sin(theta * 3.0 + 0.7) * Math.cos(theta * 2.0 - 0.4);
        r += glowCol.r * band * 1.65 * cityWave;
        g += glowCol.g * band * 1.65 * cityWave;
        b += glowCol.b * band * 1.85 * cityWave;

        // Warm amber & cyan Tokyo skyline lobes (soft HDR peaks ~2.6)
        const lobeA = Math.pow(Math.max(0, Math.sin(theta + 0.45)), 8.0) * Math.exp(-Math.pow((dir.y - 0.14) * 7.0, 2.0));
        const lobeB = Math.pow(Math.max(0, Math.cos(theta * 2.0 - 0.8)), 10.0) * Math.exp(-Math.pow((dir.y - 0.18) * 6.5, 2.0));
        r += accCol.r * lobeA * 2.6 + 0.35 * lobeB * 1.8;
        g += accCol.g * lobeA * 2.2 + 0.95 * lobeB * 2.1;
        b += accCol.b * lobeA * 1.4 + 1.45 * lobeB * 2.6;

        // Overhead expressway light strip specular highlight for hood & roof creases
        const strip = Math.exp(-Math.pow((dir.y - 0.62) * 8.0, 2.0)) * (0.45 + 0.55 * Math.pow(Math.abs(Math.cos(theta)), 4.0));
        r += 0.55 * strip;
        g += 0.72 * strip;
        b += 1.05 * strip;

        // Bright HDR Moon disc & soft halo (core value ~6.5)
        const md = Math.max(0, dir.dot(moonDir));
        const halo = Math.pow(md, 22.0) * 1.15;
        const core = Math.pow(md, 340.0) * 6.5;
        r += moonCol.r * (halo + core);
        g += moonCol.g * (halo + core);
        b += moonCol.b * (halo + core);
      } else {
        const bounce = Math.exp(-Math.pow(dir.y * 4.5, 2.0));
        r = 0.03 + horCol.r * bounce * 0.45 + accCol.r * bounce * 0.12;
        g = 0.035 + horCol.g * bounce * 0.42 + accCol.g * bounce * 0.1;
        b = 0.055 + horCol.b * bounce * 0.5;
      }

      const idx = (y * width + x) * 4;
      data[idx] = toHalf(r);
      data[idx + 1] = toHalf(g);
      data[idx + 2] = toHalf(b);
      data[idx + 3] = oneHalf;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Paired PBR maps (albedo + normal + roughness) for the epoxy underground garage floor.
 */
export function createGarageFloorPBRTextures(maxAnisotropy = 4): SurfacePBRTextures {
  const size = 512;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  height.fill(0.55);

  aCtx.fillStyle = '#0d121b';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#383838';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rad = 10 + Math.random() * 44;
    const light = Math.random() > 0.52;
    aCtx.fillStyle = light ? 'rgba(38, 52, 74, 0.14)' : 'rgba(4, 7, 13, 0.22)';
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();

    const rv = light ? 96 : 38;
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  for (let i = 0; i < size * size; i++) {
    height[i] += (Math.random() - 0.5) * 0.08;
  }

  aCtx.strokeStyle = 'rgba(100, 116, 139, 0.26)';
  aCtx.lineWidth = 3;
  rCtx.strokeStyle = '#c8c8c8';
  rCtx.lineWidth = 4;
  for (let p = 0; p < size; p += 128) {
    aCtx.beginPath();
    aCtx.moveTo(p, 0);
    aCtx.lineTo(p, size);
    aCtx.stroke();
    aCtx.beginPath();
    aCtx.moveTo(0, p);
    aCtx.lineTo(size, p);
    aCtx.stroke();

    rCtx.beginPath();
    rCtx.moveTo(p, 0);
    rCtx.lineTo(p, size);
    rCtx.stroke();
    rCtx.beginPath();
    rCtx.moveTo(0, p);
    rCtx.lineTo(size, p);
    rCtx.stroke();

    for (let k = 0; k < size; k++) {
      for (let t = -1; t <= 1; t++) {
        const px = (p + t + size) % size;
        height[k * size + px] = 0.08;
        height[px * size + k] = 0.08;
      }
    }
  }

  aCtx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  aCtx.lineWidth = 1;
  rCtx.strokeStyle = 'rgba(155, 155, 155, 0.35)';
  rCtx.lineWidth = 1;
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const ang = Math.random() * Math.PI * 2;
    const len = 18 + Math.random() * 48;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rCtx.stroke();
  }

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  const roughness = new THREE.CanvasTexture(rCanvas);
  const normal = buildNormalFromHeight(height, size, 2.2);

  for (const t of [albedo, roughness, normal]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 4);
    t.anisotropy = maxAnisotropy;
  }

  return {
    albedo,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Paired PBR maps for concrete garage walls with ribbed steel lower wainscot.
 */
export function createGarageWallPBRTextures(maxAnisotropy = 4): SurfacePBRTextures {
  const w = 512;
  const h = 256;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = w;
  aCanvas.height = h;
  const aCtx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = w;
  rCanvas.height = h;
  const rCtx = rCanvas.getContext('2d')!;

  const nCanvas = document.createElement('canvas');
  nCanvas.width = w;
  nCanvas.height = h;
  const nCtx = nCanvas.getContext('2d')!;

  aCtx.fillStyle = '#151b27';
  aCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, w, 174);
  rCtx.fillStyle = '#626262';
  rCtx.fillRect(0, 174, w, 82);

  nCtx.fillStyle = 'rgb(128,128,255)';
  nCtx.fillRect(0, 0, w, h);

  for (let x = 0; x < w; x += 64) {
    aCtx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    aCtx.fillRect(x, 0, 3, 174);
    nCtx.fillStyle = 'rgb(96,128,245)';
    nCtx.fillRect(x, 0, 2, 174);
    nCtx.fillStyle = 'rgb(160,128,245)';
    nCtx.fillRect(x + 2, 0, 2, 174);

    aCtx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    for (let y = 36; y < 165; y += 52) {
      aCtx.beginPath();
      aCtx.arc(x + 12, y, 2, 0, Math.PI * 2);
      aCtx.arc(x + 52, y, 2, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  aCtx.fillStyle = '#0b1018';
  aCtx.fillRect(0, 174, w, 82);
  for (let x = 0; x < w; x += 16) {
    aCtx.fillStyle = 'rgba(71, 85, 105, 0.34)';
    aCtx.fillRect(x, 178, 4, 74);
    nCtx.fillStyle = 'rgb(70,128,240)';
    nCtx.fillRect(x, 178, 3, 74);
    nCtx.fillStyle = 'rgb(190,128,240)';
    nCtx.fillRect(x + 5, 178, 3, 74);
  }

  aCtx.fillStyle = '#1f2937';
  aCtx.fillRect(0, 168, w, 7);
  aCtx.fillStyle = '#d97706';
  for (let x = -16; x < w + 16; x += 28) {
    aCtx.beginPath();
    aCtx.moveTo(x, 175);
    aCtx.lineTo(x + 10, 175);
    aCtx.lineTo(x + 17, 168);
    aCtx.lineTo(x + 7, 168);
    aCtx.closePath();
    aCtx.fill();
  }

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  const roughness = new THREE.CanvasTexture(rCanvas);
  const normal = new THREE.CanvasTexture(nCanvas);

  for (const t of [albedo, roughness, normal]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.repeat.set(4, 1);
    t.anisotropy = maxAnisotropy;
  }

  return {
    albedo,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Subtle metallic pearl flake micro-normal map for automotive clearcoat paint.
 */
export function createCarFlakeNormalTexture(): THREE.CanvasTexture {
  const size = 128;
  const height = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    height[i] = Math.random();
  }
  const normal = buildNormalFromHeight(height, size, 0.55);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(14, 14);
  return normal;
}

/**
 * Paired PBR maps for realistic grooved performance rubber tires.
 */
export function createTirePBRTextures(): SurfacePBRTextures {
  const size = 128;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  aCtx.fillStyle = '#14171d';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mainGroove = Math.abs((x % 32) - 16) < 2.5 ? 1 : 0;
      const diag = Math.abs(((y + x * 0.65) % 24) - 12) < 2.0 ? 1 : 0;
      const isGroove = mainGroove || diag;
      height[y * size + x] = isGroove ? 0.12 : 0.78 + (Math.random() - 0.5) * 0.08;
      if (isGroove) {
        aCtx.fillStyle = '#080a0e';
        aCtx.fillRect(x, y, 1, 1);
        rCtx.fillStyle = '#ededed';
        rCtx.fillRect(x, y, 1, 1);
      }
    }
  }

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  const roughness = new THREE.CanvasTexture(rCanvas);
  const normal = buildNormalFromHeight(height, size, 2.0);
  for (const t of [albedo, roughness, normal]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 1);
  }
  return {
    albedo,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Paired concentric brushed steel maps for brake rotors & wheel hubs.
 */
export function createBrushedMetalPBRTextures(): { normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture; dispose: () => void } {
  const size = 128;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - half, y - half);
      const ring = 0.5 + 0.5 * Math.sin(dist * 1.45);
      const rough = Math.round((0.22 + ring * 0.18) * 255);
      rCtx.fillStyle = `rgb(${rough},${rough},${rough})`;
      rCtx.fillRect(x, y, 1, 1);
      height[y * size + x] = ring * 0.5;
    }
  }
  const roughness = new THREE.CanvasTexture(rCanvas);
  const normal = buildNormalFromHeight(height, size, 1.3);
  return {
    normal,
    roughness,
    dispose: () => {
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Paired 512x512 automotive body PBR textures (albedo + normal + roughness) mapped to
 * buildLoftedHull UVs (U wraps perimeter, V runs front 0.0 -> rear 1.0).
 * Keeps albedo near-white so user paint colors stay accurate while adding real recessed
 * panel seams (hood, doors, trunk, fuel cap), subtle lower rocker AO, and micro-flake normals.
 */
export function createCarBodyPBRTextures(maxAnisotropy = 4): SurfacePBRTextures {
  const size = 512;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  aCtx.fillStyle = '#f5f6f8';
  aCtx.fillRect(0, 0, size, size);

  const aoLeft = aCtx.createLinearGradient(0, 0, size * 0.22, 0);
  aoLeft.addColorStop(0, 'rgba(20, 26, 36, 0.42)');
  aoLeft.addColorStop(0.55, 'rgba(20, 26, 36, 0.14)');
  aoLeft.addColorStop(1, 'rgba(20, 26, 36, 0)');
  aCtx.fillStyle = aoLeft;
  aCtx.fillRect(0, 0, size * 0.22, size);

  const aoRight = aCtx.createLinearGradient(size, 0, size * 0.78, 0);
  aoRight.addColorStop(0, 'rgba(20, 26, 36, 0.42)');
  aoRight.addColorStop(0.55, 'rgba(20, 26, 36, 0.14)');
  aoRight.addColorStop(1, 'rgba(20, 26, 36, 0)');
  aCtx.fillStyle = aoRight;
  aCtx.fillRect(size * 0.78, 0, size * 0.22, size);

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const bright = Math.random() > 0.48;
    aCtx.fillStyle = bright ? 'rgba(255,255,255,0.06)' : 'rgba(18,24,34,0.05)';
    aCtx.fillRect(x, y, 2, 2);
  }

  const frontShade = aCtx.createLinearGradient(0, 0, 0, size * 0.08);
  frontShade.addColorStop(0, 'rgba(15, 20, 30, 0.28)');
  frontShade.addColorStop(1, 'rgba(15, 20, 30, 0)');
  aCtx.fillStyle = frontShade;
  aCtx.fillRect(0, 0, size, size * 0.08);

  const rearShade = aCtx.createLinearGradient(0, size, 0, size * 0.91);
  rearShade.addColorStop(0, 'rgba(15, 20, 30, 0.30)');
  rearShade.addColorStop(1, 'rgba(15, 20, 30, 0)');
  aCtx.fillStyle = rearShade;
  aCtx.fillRect(0, size * 0.91, size, size * 0.09);

  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  const rLeft = rCtx.createLinearGradient(0, 0, size * 0.2, 0);
  rLeft.addColorStop(0, 'rgba(255,255,255,0.45)');
  rLeft.addColorStop(1, 'rgba(255,255,255,0)');
  rCtx.fillStyle = rLeft;
  rCtx.fillRect(0, 0, size * 0.2, size);
  const rRight = rCtx.createLinearGradient(size, 0, size * 0.8, 0);
  rRight.addColorStop(0, 'rgba(255,255,255,0.45)');
  rRight.addColorStop(1, 'rgba(255,255,255,0)');
  rCtx.fillStyle = rRight;
  rCtx.fillRect(size * 0.8, 0, size * 0.2, size);

  const height = new Float32Array(size * size);
  let seed = 9187;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < size * size; i++) {
    height[i] = 0.72 + (rnd() - 0.5) * 0.08;
  }

  const drawSeam = (x0: number, y0: number, x1: number, y1: number, widthPx = 2.4, depth = 0.58) => {
    aCtx.strokeStyle = 'rgba(12, 16, 24, 0.58)';
    aCtx.lineWidth = widthPx;
    aCtx.lineCap = 'round';
    aCtx.beginPath();
    aCtx.moveTo(x0, y0);
    aCtx.lineTo(x1, y1);
    aCtx.stroke();

    rCtx.strokeStyle = '#ffffff';
    rCtx.lineWidth = widthPx + 0.8;
    rCtx.beginPath();
    rCtx.moveTo(x0, y0);
    rCtx.lineTo(x1, y1);
    rCtx.stroke();

    const steps = Math.max(8, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const rad = Math.max(1, Math.ceil(widthPx * 0.7));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(x0 + (x1 - x0) * t);
      const cy = Math.round(y0 + (y1 - y0) * t);
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const px = cx + dx;
          const py = cy + dy;
          if (px < 0 || px >= size || py < 0 || py >= size) continue;
          const falloff = Math.max(0, 1 - Math.hypot(dx, dy) / (rad + 0.5));
          const idx = py * size + px;
          height[idx] = Math.min(height[idx], 0.72 - depth * falloff);
        }
      }
    }
  };

  // Hood shut lines & subtle power-bulge creases
  drawSeam(size * 0.46, size * 0.08, size * 0.44, size * 0.34, 2.2, 0.55);
  drawSeam(size * 0.68, size * 0.08, size * 0.70, size * 0.34, 2.2, 0.55);
  drawSeam(size * 0.46, size * 0.08, size * 0.68, size * 0.08, 2.2, 0.55);
  drawSeam(size * 0.52, size * 0.11, size * 0.50, size * 0.32, 1.4, 0.18);
  drawSeam(size * 0.62, size * 0.11, size * 0.64, size * 0.32, 1.4, 0.18);

  // Front & rear bumper fascia seams
  drawSeam(size * 0.08, size * 0.14, size * 0.44, size * 0.14, 2.0, 0.46);
  drawSeam(size * 0.70, size * 0.14, size * 0.94, size * 0.14, 2.0, 0.46);
  drawSeam(size * 0.08, size * 0.86, size * 0.45, size * 0.86, 2.0, 0.46);
  drawSeam(size * 0.69, size * 0.86, size * 0.94, size * 0.86, 2.0, 0.46);

  // Door shut lines & side shoulder creases
  drawSeam(size * 0.14, size * 0.36, size * 0.42, size * 0.34, 2.2, 0.54);
  drawSeam(size * 0.14, size * 0.65, size * 0.42, size * 0.66, 2.2, 0.54);
  drawSeam(size * 0.15, size * 0.36, size * 0.15, size * 0.65, 1.8, 0.42);
  drawSeam(size * 0.28, size * 0.35, size * 0.28, size * 0.66, 1.5, 0.22);

  drawSeam(size * 0.72, size * 0.34, size * 0.94, size * 0.36, 2.2, 0.54);
  drawSeam(size * 0.72, size * 0.66, size * 0.94, size * 0.65, 2.2, 0.54);
  drawSeam(size * 0.93, size * 0.36, size * 0.93, size * 0.65, 1.8, 0.42);
  drawSeam(size * 0.84, size * 0.35, size * 0.84, size * 0.66, 1.5, 0.22);

  // Rear trunk decklid seams & fuel cap
  drawSeam(size * 0.46, size * 0.74, size * 0.68, size * 0.74, 2.2, 0.52);
  drawSeam(size * 0.46, size * 0.74, size * 0.47, size * 0.90, 2.2, 0.52);
  drawSeam(size * 0.68, size * 0.74, size * 0.67, size * 0.90, 2.2, 0.52);

  aCtx.strokeStyle = 'rgba(12, 16, 24, 0.48)';
  aCtx.lineWidth = 1.8;
  aCtx.beginPath();
  aCtx.arc(size * 0.79, size * 0.77, 11, 0, Math.PI * 2);
  aCtx.stroke();

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.anisotropy = maxAnisotropy;

  const normal = buildNormalFromHeight(height, size, 1.65);
  normal.anisotropy = maxAnisotropy;

  return {
    albedo,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Crisp honeycomb motorsport intake grille texture for front bumpers & ducts.
 */
export function createGrilleMeshTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070a0f';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#2e3a4c';
  ctx.lineWidth = 2.1;
  const r = 8;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let row = -1; row < size / dy + 2; row++) {
    for (let col = -1; col < size / dx + 2; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 3) * i;
        const px = cx + Math.cos(ang) * (r - 1);
        const py = cy + Math.sin(ang) * (r - 1);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Subtle automotive smoked glass texture with sunstrip and rear defroster grid.
 */
export function createWindowGlassTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#040811');
  grad.addColorStop(0.28, '#0b1424');
  grad.addColorStop(0.68, '#09111e');
  grad.addColorStop(1, '#050a14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#03050a';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  ctx.strokeStyle = 'rgba(130, 150, 180, 0.14)';
  ctx.lineWidth = 1;
  for (let y = size * 0.62; y < size * 0.92; y += 8) {
    ctx.beginPath();
    ctx.moveTo(size * 0.34, y);
    ctx.lineTo(size * 0.66, y);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(2, 4, 8, 0.52)';
  ctx.fillRect(size * 0.36, 0, 8, size);
  ctx.fillRect(size * 0.64, 0, 8, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Paired 512x512 Motorsport Livery + Panel Seam PBR textures for hero & rival sports cars.
 * Uses satin-contrast racing stripes, hood air-extractors, side speed-slashes, carbon
 * lower rocker band, and deep recessed panel seams so textures read vividly in motion
 * while still honoring every player-selected paint color.
 */
export function createCarLiveryPBRTextures(maxAnisotropy = 4): SurfacePBRTextures {
  const size = 512;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  // Rich base tint (slightly off-white so paint color stays deep, never washed out)
  aCtx.fillStyle = '#eaedf2';
  aCtx.fillRect(0, 0, size, size);

  // Glossy clearcoat base roughness
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);

  // Micro metallic flake speckle for authentic automotive paint texture
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const bright = Math.random() > 0.48;
    aCtx.fillStyle = bright ? 'rgba(255,255,255,0.09)' : 'rgba(18,24,38,0.07)';
    aCtx.fillRect(x, y, 2, 2);
  }

  // Deep lower rocker AO + satin carbon lower sill band along both flanks (visible on curves!)
  const aoLeft = aCtx.createLinearGradient(0, 0, size * 0.24, 0);
  aoLeft.addColorStop(0, 'rgba(10, 14, 22, 0.72)');
  aoLeft.addColorStop(0.55, 'rgba(12, 16, 26, 0.28)');
  aoLeft.addColorStop(1, 'rgba(12, 16, 26, 0)');
  aCtx.fillStyle = aoLeft;
  aCtx.fillRect(0, 0, size * 0.24, size);

  const aoRight = aCtx.createLinearGradient(size, 0, size * 0.76, 0);
  aoRight.addColorStop(0, 'rgba(10, 14, 22, 0.72)');
  aoRight.addColorStop(0.55, 'rgba(12, 16, 26, 0.28)');
  aoRight.addColorStop(1, 'rgba(12, 16, 26, 0)');
  aCtx.fillStyle = aoRight;
  aCtx.fillRect(size * 0.76, 0, size * 0.24, size);

  // Satin matte-carbon weave texture on lower side skirts & rockers
  aCtx.fillStyle = 'rgba(14, 18, 28, 0.55)';
  aCtx.fillRect(0, 0, size * 0.14, size);
  aCtx.fillRect(size * 0.86, 0, size * 0.14, size);
  rCtx.fillStyle = '#f2f2f2';
  rCtx.fillRect(0, 0, size * 0.15, size);
  rCtx.fillRect(size * 0.85, 0, size * 0.15, size);

  // Bold Motorsport Twin Center Stripes running nose -> hood -> rear deck!
  // On buildLoftedHull UV: top center is around U = 0.57 (j=8 out of 14 = 0.571)
  const centerU = size * 0.571;
  const stripeW = size * 0.022;
  const stripeGap = size * 0.014;
  // Dark satin carbon center stripes
  aCtx.fillStyle = 'rgba(20, 26, 36, 0.72)';
  aCtx.fillRect(centerU - stripeGap - stripeW, size * 0.02, stripeW, size * 0.96);
  aCtx.fillRect(centerU + stripeGap, size * 0.02, stripeW, size * 0.96);
  // Crisp bright metallic pinstripes flanking the center stripes
  aCtx.fillStyle = 'rgba(245, 248, 255, 0.95)';
  aCtx.fillRect(centerU - stripeGap - stripeW - 4, size * 0.02, 2.5, size * 0.96);
  aCtx.fillRect(centerU + stripeGap + stripeW + 1.5, size * 0.02, 2.5, size * 0.96);
  // Make stripes slightly satin compared to clearcoat paint so moonlight catches edges!
  rCtx.fillStyle = '#efefef';
  rCtx.fillRect(centerU - stripeGap - stripeW, size * 0.02, stripeW, size * 0.96);
  rCtx.fillRect(centerU + stripeGap, size * 0.02, stripeW, size * 0.96);

  // Diagonal Midnight Street-Drift Side Graphics (clearly visible on both sides in chase & garage!)
  const drawSideSlash = (baseX: number, dir: number) => {
    aCtx.save();
    aCtx.fillStyle = 'rgba(24, 30, 42, 0.62)';
    aCtx.beginPath();
    aCtx.moveTo(baseX, size * 0.30);
    aCtx.lineTo(baseX + dir * 48, size * 0.35);
    aCtx.lineTo(baseX + dir * 32, size * 0.74);
    aCtx.lineTo(baseX - dir * 10, size * 0.69);
    aCtx.closePath();
    aCtx.fill();

    aCtx.strokeStyle = 'rgba(235, 242, 255, 0.85)';
    aCtx.lineWidth = 3;
    aCtx.beginPath();
    aCtx.moveTo(baseX + dir * 10, size * 0.24);
    aCtx.lineTo(baseX + dir * 56, size * 0.76);
    aCtx.stroke();

    aCtx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    aCtx.lineWidth = 1.6;
    aCtx.beginPath();
    aCtx.moveTo(baseX + dir * 20, size * 0.26);
    aCtx.lineTo(baseX + dir * 64, size * 0.74);
    aCtx.stroke();

    // Subtle crisp number badge circle on doors (Tokyo midnight club style)
    aCtx.fillStyle = 'rgba(248, 250, 252, 0.86)';
    aCtx.beginPath();
    aCtx.arc(baseX + dir * 24, size * 0.52, 22, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
    aCtx.lineWidth = 2.5;
    aCtx.stroke();
    aCtx.fillStyle = '#0f172a';
    aCtx.font = 'bold 20px monospace';
    aCtx.textAlign = 'center';
    aCtx.textBaseline = 'middle';
    aCtx.fillText('07', baseX + dir * 24, size * 0.525);
    aCtx.restore();
  };
  drawSideSlash(size * 0.25, 1);
  drawSideSlash(size * 0.86, -1);

  // Hood heat-extractor louver vents (visible from chase/hood/high cams!)
  for (const vx of [centerU - 68, centerU + 36]) {
    for (let vy = 0; vy < 4; vy++) {
      const y = size * 0.16 + vy * 12;
      aCtx.fillStyle = 'rgba(8, 12, 18, 0.82)';
      aCtx.fillRect(vx, y, 32, 6);
      aCtx.fillStyle = 'rgba(210, 220, 235, 0.28)';
      aCtx.fillRect(vx, y + 6, 32, 1.5);
    }
  }

  // Heightfield combining recessed panel shut lines + louver grooves + metallic micro-flake
  const height = new Float32Array(size * size);
  let seed = 4321;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < size * size; i++) {
    height[i] = 0.74 + (rnd() - 0.5) * 0.1;
  }

  const drawSeam = (x0: number, y0: number, x1: number, y1: number, widthPx = 2.8, depth = 0.68) => {
    aCtx.strokeStyle = 'rgba(8, 12, 20, 0.72)';
    aCtx.lineWidth = widthPx;
    aCtx.lineCap = 'round';
    aCtx.beginPath();
    aCtx.moveTo(x0, y0);
    aCtx.lineTo(x1, y1);
    aCtx.stroke();

    rCtx.strokeStyle = '#ffffff';
    rCtx.lineWidth = widthPx + 1.0;
    rCtx.beginPath();
    rCtx.moveTo(x0, y0);
    rCtx.lineTo(x1, y1);
    rCtx.stroke();

    const steps = Math.max(8, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const rad = Math.max(1, Math.ceil(widthPx * 0.75));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(x0 + (x1 - x0) * t);
      const cy = Math.round(y0 + (y1 - y0) * t);
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const px = cx + dx;
          const py = cy + dy;
          if (px < 0 || px >= size || py < 0 || py >= size) continue;
          const falloff = Math.max(0, 1 - Math.hypot(dx, dy) / (rad + 0.5));
          const idx = py * size + px;
          height[idx] = Math.min(height[idx], 0.74 - depth * falloff);
        }
      }
    }
  };

  // Sharp hood, bumper, door, trunk & fuel cap panel gaps
  drawSeam(size * 0.45, size * 0.08, size * 0.43, size * 0.34, 2.8, 0.68);
  drawSeam(size * 0.69, size * 0.08, size * 0.71, size * 0.34, 2.8, 0.68);
  drawSeam(size * 0.45, size * 0.08, size * 0.69, size * 0.08, 2.8, 0.68);
  drawSeam(size * 0.08, size * 0.14, size * 0.43, size * 0.14, 2.4, 0.58);
  drawSeam(size * 0.71, size * 0.14, size * 0.94, size * 0.14, 2.4, 0.58);
  drawSeam(size * 0.08, size * 0.86, size * 0.45, size * 0.86, 2.4, 0.58);
  drawSeam(size * 0.69, size * 0.86, size * 0.94, size * 0.86, 2.4, 0.58);
  drawSeam(size * 0.14, size * 0.36, size * 0.42, size * 0.34, 2.8, 0.68);
  drawSeam(size * 0.14, size * 0.65, size * 0.42, size * 0.66, 2.8, 0.68);
  drawSeam(size * 0.72, size * 0.34, size * 0.94, size * 0.36, 2.8, 0.68);
  drawSeam(size * 0.72, size * 0.66, size * 0.94, size * 0.65, 2.8, 0.68);
  drawSeam(size * 0.46, size * 0.74, size * 0.68, size * 0.74, 2.8, 0.68);
  drawSeam(size * 0.46, size * 0.74, size * 0.47, size * 0.90, 2.8, 0.68);
  drawSeam(size * 0.68, size * 0.74, size * 0.67, size * 0.90, 2.8, 0.68);

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.anisotropy = maxAnisotropy;

  const normal = buildNormalFromHeight(height, size, 2.1);
  normal.anisotropy = maxAnisotropy;

  return {
    albedo,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Paired alpine volcanic rock + moonlit snow cap texture for Mount Fuji and horizon peaks.
 */
export function createMountainTextures(maxAnisotropy = 4): SurfacePBRTextures {
  const size = 512;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  // Vertical gradient: UV v=0 bottom basalt -> forested foothills -> jagged moonlit snow cap
  const grad = aCtx.createLinearGradient(0, size, 0, 0);
  grad.addColorStop(0.0, '#0c131d');
  grad.addColorStop(0.28, '#13202a');
  grad.addColorStop(0.50, '#1e283b');
  grad.addColorStop(0.64, '#364663');
  grad.addColorStop(0.76, '#9eb5d4');
  grad.addColorStop(1.0, '#dce9fa');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  // Jagged snowline fingers cascading down volcanic gullies
  aCtx.fillStyle = '#b9cee8';
  for (let i = 0; i < 18; i++) {
    const cx = (i / 18) * size;
    const w = 16 + Math.random() * 24;
    const drop = 55 + Math.random() * 95;
    aCtx.beginPath();
    aCtx.moveTo(cx - w * 0.5, size * 0.24);
    aCtx.lineTo(cx + w * 0.5, size * 0.24);
    aCtx.lineTo(cx + (Math.random() - 0.5) * 18, size * 0.24 + drop);
    aCtx.closePath();
    aCtx.fill();
  }

  // Volcanic scree & dark basalt rock crag lines
  const height = new Float32Array(size * size);
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 18 + Math.random() * 55;
    aCtx.strokeStyle = y < size * 0.34 ? 'rgba(220, 235, 255, 0.26)' : 'rgba(6, 10, 18, 0.34)';
    aCtx.lineWidth = 1.5 + Math.random() * 3.0;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + (Math.random() - 0.5) * 18, y + len);
    aCtx.stroke();
  }

  let seed = 7719;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ridge = Math.sin(x * 0.095 + Math.sin(y * 0.03) * 1.6) * 0.25 + 0.5;
      height[y * size + x] = ridge * 0.72 + rnd() * 0.28;
    }
  }

  const rGrad = rCtx.createLinearGradient(0, size, 0, 0);
  rGrad.addColorStop(0.0, '#ededed');
  rGrad.addColorStop(0.6, '#d8d8d8');
  rGrad.addColorStop(1.0, '#969696'); // slightly crisper snow sheen under moonlight
  rCtx.fillStyle = rGrad;
  rCtx.fillRect(0, 0, size, size);

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.anisotropy = maxAnisotropy;

  const normal = buildNormalFromHeight(height, size, 2.4);
  normal.wrapS = THREE.RepeatWrapping;
  normal.anisotropy = maxAnisotropy;

  return {
    albedo,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Nocturnal Japanese roadside embankment grass, moss & stone texture.
 */
export function createEmbankmentTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0e1f17';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const tone = Math.random();
    if (tone > 0.65) ctx.fillStyle = 'rgba(34, 72, 48, 0.42)';
    else if (tone > 0.3) ctx.fillStyle = 'rgba(20, 44, 30, 0.5)';
    else ctx.fillStyle = 'rgba(10, 20, 16, 0.55)';
    ctx.fillRect(x, y, 2 + Math.random() * 4, 2 + Math.random() * 6);
  }

  // Scattered pale stone pebbles & fallen sakura petals
  for (let i = 0; i < 85; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(244, 174, 202, 0.25)' : 'rgba(100, 116, 139, 0.22)';
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, 1.5 + Math.random() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 26);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export interface SakuraTextureSet {
  bark: SurfacePBRTextures;
  canopy: SurfacePBRTextures;
  clusterCard: THREE.CanvasTexture;
  petal: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Procedural dark cherry bark PBR texture featuring iconic horizontal lenticel stripes.
 */
export function createSakuraBarkTextures(maxAnisotropy = 4): SurfacePBRTextures {
  const size = 256;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  aCtx.fillStyle = '#2d1f1d';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);

  const height = new Float32Array(size * size);
  let seed = 4219;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 420; i++) {
    const x = rnd() * size;
    const w = 1 + rnd() * 2.5;
    const dark = rnd() > 0.45;
    aCtx.fillStyle = dark ? 'rgba(22, 14, 14, 0.45)' : 'rgba(72, 48, 44, 0.28)';
    aCtx.fillRect(x, 0, w, size);
    rCtx.fillStyle = dark ? 'rgba(225, 225, 225, 0.35)' : 'rgba(155, 155, 155, 0.3)';
    rCtx.fillRect(x, 0, w, size);
  }

  // Signature horizontal silvery-amber lenticel dashes of Japanese sakura bark
  for (let i = 0; i < 165; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const len = 10 + rnd() * 28;
    const h = 1.6 + rnd() * 2.2;
    aCtx.fillStyle = rnd() > 0.35 ? 'rgba(148, 108, 92, 0.58)' : 'rgba(176, 132, 114, 0.44)';
    aCtx.fillRect(x, y, len, h);
    aCtx.fillStyle = 'rgba(16, 10, 10, 0.55)';
    aCtx.fillRect(x, y + h, len, 1.1);
  }

  for (let i = 0; i < 28; i++) {
    const x = rnd() * size;
    const y = size * (0.65 + rnd() * 0.35);
    aCtx.fillStyle = 'rgba(34, 62, 44, 0.32)';
    aCtx.beginPath();
    aCtx.ellipse(x, y, 6 + rnd() * 14, 8 + rnd() * 16, 0, 0, Math.PI * 2);
    aCtx.fill();
  }

  for (let y = 0; y < size; y++) {
    const lentBand = Math.sin(y * 0.55) * 0.16;
    for (let x = 0; x < size; x++) {
      const grain = Math.sin(x * 0.42 + Math.sin(y * 0.08) * 1.4) * 0.25 + 0.5;
      height[y * size + x] = Math.max(0, Math.min(1, grain + lentBand + (rnd() - 0.5) * 0.22));
    }
  }

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = maxAnisotropy;

  const normal = buildNormalFromHeight(height, size, 2.2);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.anisotropy = maxAnisotropy;

  return {
    albedo,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

function drawSakuraFlower(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rot: number,
  lightness: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);

  const l = Math.max(0.75, Math.min(1.18, lightness));
  const petalOuter = `rgb(${Math.min(255, Math.round(252 * l))}, ${Math.min(255, Math.round(188 * l))}, ${Math.min(255, Math.round(212 * l))})`;
  const petalTip = `rgb(${Math.min(255, Math.round(255 * l))}, ${Math.min(255, Math.round(234 * l))}, ${Math.min(255, Math.round(242 * l))})`;
  const centerTone = '#c04472';

  for (let p = 0; p < 5; p++) {
    ctx.save();
    ctx.rotate((p * Math.PI * 2) / 5);
    const pg = ctx.createRadialGradient(0, -radius * 0.15, radius * 0.08, 0, -radius * 0.65, radius * 0.72);
    pg.addColorStop(0, centerTone);
    pg.addColorStop(0.28, petalOuter);
    pg.addColorStop(1, petalTip);
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-radius * 0.48, -radius * 0.25, -radius * 0.56, -radius * 0.92, -radius * 0.14, -radius * 1.0);
    ctx.lineTo(0, -radius * 0.80);
    ctx.lineTo(radius * 0.14, -radius * 1.0);
    ctx.bezierCurveTo(radius * 0.56, -radius * 0.92, radius * 0.48, -radius * 0.25, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = '#9f1d52';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
  ctx.fill();

  for (let s = 0; s < 6; s++) {
    const a = (s * Math.PI * 2) / 6 + 0.2;
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * radius * 0.24, Math.sin(a) * radius * 0.24, radius * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Generates paired PBR canopy textures, airy alpha-cutout branch cluster sprite cards,
 * and a notched single-petal texture for realistic Japanese cherry blossom trees.
 */
export function createSakuraBlossomTextures(maxAnisotropy = 4): SakuraTextureSet {
  const bark = createSakuraBarkTextures(maxAnisotropy);

  const cSize = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = cSize;
  cCanvas.height = cSize;
  const cCtx = cCanvas.getContext('2d')!;

  const crCanvas = document.createElement('canvas');
  crCanvas.width = cSize;
  crCanvas.height = cSize;
  const crCtx = crCanvas.getContext('2d')!;

  cCtx.fillStyle = '#5c203b';
  cCtx.fillRect(0, 0, cSize, cSize);
  crCtx.fillStyle = '#b8b8b8';
  crCtx.fillRect(0, 0, cSize, cSize);

  let seed = 8821;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 140; i++) {
    const x = rnd() * cSize;
    const y = rnd() * cSize;
    const rad = 22 + rnd() * 34;
    const g = cCtx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, rnd() > 0.35 ? 'rgba(255, 198, 222, 0.72)' : 'rgba(232, 128, 172, 0.65)');
    g.addColorStop(1, 'rgba(92, 32, 59, 0)');
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(x, y, rad, 0, Math.PI * 2);
    cCtx.fill();
  }

  cCtx.strokeStyle = 'rgba(46, 22, 26, 0.72)';
  for (let i = 0; i < 24; i++) {
    cCtx.lineWidth = 2 + rnd() * 3.5;
    const x0 = rnd() * cSize;
    const y0 = rnd() * cSize;
    cCtx.beginPath();
    cCtx.moveTo(x0, y0);
    cCtx.quadraticCurveTo(x0 + (rnd() - 0.5) * 90, y0 - 25 + (rnd() - 0.5) * 60, x0 + (rnd() - 0.5) * 140, y0 - 40 + (rnd() - 0.5) * 90);
    cCtx.stroke();
  }

  for (let i = 0; i < 220; i++) {
    const x = rnd() * cSize;
    const y = rnd() * cSize;
    const r = 10 + rnd() * 14;
    drawSakuraFlower(cCtx, x, y, r, rnd() * Math.PI * 2, 0.8 + rnd() * 0.34);
    crCtx.fillStyle = `rgba(${Math.round(135 + rnd() * 55)},${Math.round(135 + rnd() * 55)},${Math.round(135 + rnd() * 55)},0.75)`;
    crCtx.beginPath();
    crCtx.arc(x, y, r * 0.9, 0, Math.PI * 2);
    crCtx.fill();
  }

  const cHeight = new Float32Array(cSize * cSize);
  for (let y = 0; y < cSize; y++) {
    for (let x = 0; x < cSize; x++) {
      const wave = Math.sin(x * 0.14) * Math.cos(y * 0.14) * 0.25 + 0.5;
      cHeight[y * cSize + x] = wave * 0.6 + rnd() * 0.4;
    }
  }

  const canopyAlbedo = new THREE.CanvasTexture(cCanvas);
  canopyAlbedo.colorSpace = THREE.SRGBColorSpace;
  canopyAlbedo.wrapS = THREE.RepeatWrapping;
  canopyAlbedo.wrapT = THREE.RepeatWrapping;
  canopyAlbedo.repeat.set(2, 2);
  canopyAlbedo.anisotropy = maxAnisotropy;

  const canopyRough = new THREE.CanvasTexture(crCanvas);
  canopyRough.wrapS = THREE.RepeatWrapping;
  canopyRough.wrapT = THREE.RepeatWrapping;
  canopyRough.repeat.set(2, 2);
  canopyRough.anisotropy = maxAnisotropy;

  const canopyNormal = buildNormalFromHeight(cHeight, cSize, 2.0);
  canopyNormal.wrapS = THREE.RepeatWrapping;
  canopyNormal.wrapT = THREE.RepeatWrapping;
  canopyNormal.repeat.set(2, 2);
  canopyNormal.anisotropy = maxAnisotropy;

  // Airy alpha-cutout sakura branch & blossom cluster card
  const fSize = 512;
  const fCanvas = document.createElement('canvas');
  fCanvas.width = fSize;
  fCanvas.height = fSize;
  const fCtx = fCanvas.getContext('2d')!;
  fCtx.clearRect(0, 0, fSize, fSize);

  fCtx.strokeStyle = '#311b1e';
  fCtx.lineCap = 'round';
  const branchPaths: Array<[number, number, number, number, number, number, number]> = [
    [256, 480, 240, 310, 145, 130, 10],
    [248, 360, 310, 265, 398, 152, 8],
    [244, 300, 165, 250, 74, 210, 7],
    [275, 290, 340, 215, 322, 88, 6],
    [215, 225, 200, 150, 232, 68, 5],
    [325, 225, 388, 250, 444, 268, 5],
  ];
  for (const [x0, y0, qx, qy, x1, y1, lw] of branchPaths) {
    fCtx.lineWidth = lw;
    fCtx.beginPath();
    fCtx.moveTo(x0, y0);
    fCtx.quadraticCurveTo(qx, qy, x1, y1);
    fCtx.stroke();
  }

  const clusterCenters: Array<[number, number, number]> = [
    [145, 135, 76], [232, 92, 74], [322, 108, 72],
    [392, 168, 74], [95, 215, 72], [202, 198, 86],
    [306, 216, 86], [412, 262, 64], [160, 292, 68],
    [336, 296, 68], [250, 286, 84],
  ];
  for (const [cx, cy, spread] of clusterCenters) {
    for (let k = 0; k < 9; k++) {
      const ang = rnd() * Math.PI * 2;
      const dist = rnd() * spread * 0.72;
      drawSakuraFlower(fCtx, cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, 15 + rnd() * 19, rnd() * Math.PI * 2, 0.84 + rnd() * 0.3);
    }
  }

  const clusterCard = new THREE.CanvasTexture(fCanvas);
  clusterCard.colorSpace = THREE.SRGBColorSpace;
  clusterCard.anisotropy = maxAnisotropy;

  // Notched single pink cherry blossom petal
  const pSize = 128;
  const pCanvas = document.createElement('canvas');
  pCanvas.width = pSize;
  pCanvas.height = pSize;
  const pCtx = pCanvas.getContext('2d')!;
  pCtx.clearRect(0, 0, pSize, pSize);
  const pGrad = pCtx.createRadialGradient(64, 90, 8, 64, 58, 58);
  pGrad.addColorStop(0, '#db5b8d');
  pGrad.addColorStop(0.38, '#ffb8d6');
  pGrad.addColorStop(1, '#fff0f6');
  pCtx.fillStyle = pGrad;
  pCtx.beginPath();
  pCtx.moveTo(64, 112);
  pCtx.bezierCurveTo(18, 92, 16, 28, 48, 16);
  pCtx.lineTo(64, 34);
  pCtx.lineTo(80, 16);
  pCtx.bezierCurveTo(112, 28, 110, 92, 64, 112);
  pCtx.closePath();
  pCtx.fill();

  const petal = new THREE.CanvasTexture(pCanvas);
  petal.colorSpace = THREE.SRGBColorSpace;

  return {
    bark,
    canopy: {
      albedo: canopyAlbedo,
      normal: canopyNormal,
      roughness: canopyRough,
      dispose: () => {
        canopyAlbedo.dispose();
        canopyNormal.dispose();
        canopyRough.dispose();
      },
    },
    clusterCard,
    petal,
    dispose: () => {
      bark.dispose();
      canopyAlbedo.dispose();
      canopyNormal.dispose();
      canopyRough.dispose();
      clusterCard.dispose();
      petal.dispose();
    },
  };
}

export interface JapaneseNatureTextureSet {
  forestGround: SurfacePBRTextures;
  bambooStalk: SurfacePBRTextures;
  toriiLacquer: SurfacePBRTextures;
  graniteStone: SurfacePBRTextures;
  shrineStone: SurfacePBRTextures;
  woodDeck: SurfacePBRTextures;
  darkAsphalt: SurfacePBRTextures;
  waterNormal: THREE.CanvasTexture;
  wildflowerCard: THREE.CanvasTexture;
  mapleCard: THREE.CanvasTexture;
  pineCard: THREE.CanvasTexture;
  fujiSlope: SurfacePBRTextures;
  dispose: () => void;
}

/**
 * Generates ultra-detailed procedural PBR textures for the open-world Japanese nature pass:
 * - Lush mossy forest soil with fallen momiji maple leaves & sakura petals
 * - Segmented Arashiyama bamboo stalks with glossy vertical fibers & dark rings
 * - Authentic vermilion Torii lacquer wood grain with subtle weathered dark base
 * - Carved mossy granite stone for traditional ishidoro lanterns & boulders
 * - Alpha-cutout crimson Japanese maple & evergreen pine branch cards
 * - Volcanic rock + snow-dusted Mount Fuji slope texture
 */
export function createJapaneseNatureTextures(maxAnisotropy = 4): JapaneseNatureTextureSet {
  let seed = 9137;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Forest Moss & Lush Grass Ground PBR (512x512 — crisp bright neutral-green so biome vertex tint stays rich & vivid!)
  const gSize = 512;
  const gA = document.createElement('canvas');
  const gR = document.createElement('canvas');
  gA.width = gR.width = gSize;
  gA.height = gR.height = gSize;
  const gACtx = gA.getContext('2d')!;
  const gRCtx = gR.getContext('2d')!;

  gACtx.fillStyle = '#5c7c48';
  gACtx.fillRect(0, 0, gSize, gSize);
  gRCtx.fillStyle = '#cfcfcf';
  gRCtx.fillRect(0, 0, gSize, gSize);

  const gHeight = new Float32Array(gSize * gSize);
  for (let i = 0; i < 480; i++) {
    const x = rnd() * gSize;
    const y = rnd() * gSize;
    const rad = 14 + rnd() * 42;
    const shade = rnd();
    const grad = gACtx.createRadialGradient(x, y, 2, x, y, rad);
    if (shade > 0.62) {
      grad.addColorStop(0, 'rgba(138, 178, 92, 0.58)');
      grad.addColorStop(1, 'rgba(92, 124, 72, 0)');
    } else if (shade > 0.34) {
      grad.addColorStop(0, 'rgba(68, 118, 62, 0.56)');
      grad.addColorStop(1, 'rgba(56, 94, 52, 0)');
    } else {
      grad.addColorStop(0, 'rgba(116, 94, 62, 0.48)');
      grad.addColorStop(1, 'rgba(84, 68, 48, 0)');
    }
    gACtx.fillStyle = grad;
    gACtx.beginPath();
    gACtx.arc(x, y, rad, 0, Math.PI * 2);
    gACtx.fill();
  }

  // Dense fine moss tufts & sunlit grass blades
  for (let i = 0; i < 4600; i++) {
    const x = rnd() * gSize;
    const y = rnd() * gSize;
    const h = 4 + rnd() * 9;
    const gCol = rnd();
    gACtx.strokeStyle =
      gCol > 0.72
        ? 'rgba(168, 210, 108, 0.72)'
        : gCol > 0.38
          ? 'rgba(88, 140, 68, 0.74)'
          : 'rgba(48, 86, 44, 0.78)';
    gACtx.lineWidth = 1.2 + rnd() * 1.4;
    gACtx.beginPath();
    gACtx.moveTo(x, y);
    gACtx.lineTo(x + (rnd() - 0.5) * 4.5, y - h);
    gACtx.stroke();
  }

  // Distinct tiny pebbles, fallen crimson maple leaves, golden specks & sakura petals
  for (let i = 0; i < 520; i++) {
    const x = rnd() * gSize;
    const y = rnd() * gSize;
    const r = rnd();
    if (r > 0.74) gACtx.fillStyle = 'rgba(235, 92, 68, 0.78)';
    else if (r > 0.50) gACtx.fillStyle = 'rgba(252, 190, 216, 0.74)';
    else if (r > 0.30) gACtx.fillStyle = 'rgba(250, 204, 72, 0.62)';
    else gACtx.fillStyle = 'rgba(154, 158, 152, 0.64)';
    gACtx.beginPath();
    gACtx.ellipse(x, y, 2 + rnd() * 3.8, 1.4 + rnd() * 2.4, rnd() * Math.PI, 0, Math.PI * 2);
    gACtx.fill();
  }

  for (let y = 0; y < gSize; y++) {
    for (let x = 0; x < gSize; x++) {
      const wave =
        Math.sin(x * 0.06) * Math.cos(y * 0.06) * 0.25 +
        Math.sin(x * 0.18 + y * 0.12) * 0.18 +
        0.5;
      gHeight[y * gSize + x] = Math.max(0, Math.min(1, wave + (rnd() - 0.5) * 0.26));
    }
  }
  const gAlbedo = new THREE.CanvasTexture(gA);
  gAlbedo.colorSpace = THREE.SRGBColorSpace;
  gAlbedo.wrapS = gAlbedo.wrapT = THREE.RepeatWrapping;
  gAlbedo.repeat.set(38, 38);
  gAlbedo.anisotropy = maxAnisotropy;

  const gRough = new THREE.CanvasTexture(gR);
  gRough.wrapS = gRough.wrapT = THREE.RepeatWrapping;
  gRough.repeat.set(38, 38);
  gRough.anisotropy = maxAnisotropy;

  const gNormal = buildNormalFromHeight(gHeight, gSize, 2.2);
  gNormal.wrapS = gNormal.wrapT = THREE.RepeatWrapping;
  gNormal.repeat.set(38, 38);
  gNormal.anisotropy = maxAnisotropy;

  // 2. Segmented Arashiyama Bamboo Stalk PBR (256x512)
  const bW = 256;
  const bH = 512;
  const bA = document.createElement('canvas');
  const bR = document.createElement('canvas');
  bA.width = bR.width = bW;
  bA.height = bR.height = bH;
  const bACtx = bA.getContext('2d')!;
  const bRCtx = bR.getContext('2d')!;

  const bambooGrad = bACtx.createLinearGradient(0, 0, bW, 0);
  bambooGrad.addColorStop(0, '#2a5a28');
  bambooGrad.addColorStop(0.28, '#558e40');
  bambooGrad.addColorStop(0.55, '#6ba649');
  bambooGrad.addColorStop(0.82, '#3d7231');
  bambooGrad.addColorStop(1, '#244d23');
  bACtx.fillStyle = bambooGrad;
  bACtx.fillRect(0, 0, bW, bH);
  bRCtx.fillStyle = '#6e6e6e';
  bRCtx.fillRect(0, 0, bW, bH);

  // Subtle vertical culm fibers
  for (let i = 0; i < 360; i++) {
    const x = rnd() * bW;
    bACtx.fillStyle = rnd() > 0.5 ? 'rgba(176, 218, 128, 0.14)' : 'rgba(20, 48, 22, 0.16)';
    bACtx.fillRect(x, 0, 1 + rnd() * 2, bH);
  }
  // Signature raised bamboo nodes
  const bHeight = new Float32Array(bW * bW);
  for (let ny = 42; ny < bH; ny += 88) {
    bACtx.fillStyle = 'rgba(24, 48, 22, 0.72)';
    bACtx.fillRect(0, ny - 3, bW, 5);
    bACtx.fillStyle = 'rgba(196, 226, 150, 0.55)';
    bACtx.fillRect(0, ny + 2, bW, 4);
    bACtx.fillStyle = 'rgba(38, 62, 26, 0.45)';
    bACtx.fillRect(0, ny + 6, bW, 3);
    bRCtx.fillStyle = '#b4b4b4';
    bRCtx.fillRect(0, ny - 2, bW, 9);
  }
  for (let y = 0; y < bW; y++) {
    const nodeBump = (y % 44 < 4) ? 0.9 : 0.45;
    for (let x = 0; x < bW; x++) {
      bHeight[y * bW + x] = nodeBump + (rnd() - 0.5) * 0.08;
    }
  }
  const bAlbedo = new THREE.CanvasTexture(bA);
  bAlbedo.colorSpace = THREE.SRGBColorSpace;
  bAlbedo.wrapS = bAlbedo.wrapT = THREE.RepeatWrapping;
  bAlbedo.anisotropy = maxAnisotropy;
  const bRough = new THREE.CanvasTexture(bR);
  bRough.wrapS = bRough.wrapT = THREE.RepeatWrapping;
  const bNormal = buildNormalFromHeight(bHeight, bW, 1.8);
  bNormal.wrapS = bNormal.wrapT = THREE.RepeatWrapping;

  // 3. Vermilion Torii Lacquer Wood Grain PBR (256x256)
  const tSize = 256;
  const tA = document.createElement('canvas');
  const tR = document.createElement('canvas');
  tA.width = tR.width = tSize;
  tA.height = tR.height = tSize;
  const tACtx = tA.getContext('2d')!;
  const tRCtx = tR.getContext('2d')!;

  const tGrad = tACtx.createLinearGradient(0, 0, 0, tSize);
  tGrad.addColorStop(0, '#c8281c');
  tGrad.addColorStop(0.55, '#b62016');
  tGrad.addColorStop(0.88, '#8f1912');
  tGrad.addColorStop(1, '#261816');
  tACtx.fillStyle = tGrad;
  tACtx.fillRect(0, 0, tSize, tSize);
  tRCtx.fillStyle = '#5c5c5c';
  tRCtx.fillRect(0, 0, tSize, tSize);

  const tHeight = new Float32Array(tSize * tSize);
  for (let i = 0; i < 420; i++) {
    const x = rnd() * tSize;
    const w = 1 + rnd() * 2.4;
    tACtx.fillStyle = rnd() > 0.5 ? 'rgba(248, 92, 62, 0.16)' : 'rgba(62, 12, 8, 0.24)';
    tACtx.fillRect(x, 0, w, tSize);
    tRCtx.fillStyle = rnd() > 0.5 ? 'rgba(130, 130, 130, 0.25)' : 'rgba(60, 60, 60, 0.25)';
    tRCtx.fillRect(x, 0, w, tSize);
  }
  for (let y = 0; y < tSize; y++) {
    for (let x = 0; x < tSize; x++) {
      tHeight[y * tSize + x] = 0.5 + Math.sin(x * 0.45 + Math.sin(y * 0.08) * 1.1) * 0.2 + (rnd() - 0.5) * 0.08;
    }
  }
  const tAlbedo = new THREE.CanvasTexture(tA);
  tAlbedo.colorSpace = THREE.SRGBColorSpace;
  tAlbedo.wrapS = tAlbedo.wrapT = THREE.RepeatWrapping;
  tAlbedo.anisotropy = maxAnisotropy;
  const tRough = new THREE.CanvasTexture(tR);
  tRough.wrapS = tRough.wrapT = THREE.RepeatWrapping;
  const tNormal = buildNormalFromHeight(tHeight, tSize, 1.3);
  tNormal.wrapS = tNormal.wrapT = THREE.RepeatWrapping;

  // 4. Weathered Mossy Granite Stone PBR (256x256)
  const sSize = 256;
  const sA = document.createElement('canvas');
  const sR = document.createElement('canvas');
  sA.width = sR.width = sSize;
  sA.height = sR.height = sSize;
  const sACtx = sA.getContext('2d')!;
  const sRCtx = sR.getContext('2d')!;
  sACtx.fillStyle = '#6c7270';
  sACtx.fillRect(0, 0, sSize, sSize);
  sRCtx.fillStyle = '#dedede';
  sRCtx.fillRect(0, 0, sSize, sSize);

  const sHeight = new Float32Array(sSize * sSize);
  for (let i = 0; i < 1600; i++) {
    const x = rnd() * sSize;
    const y = rnd() * sSize;
    const rad = 1 + rnd() * 3.5;
    sACtx.fillStyle = rnd() > 0.5 ? 'rgba(182, 188, 184, 0.35)' : 'rgba(54, 58, 56, 0.42)';
    sACtx.fillRect(x, y, rad, rad);
  }
  for (let i = 0; i < 42; i++) {
    const x = rnd() * sSize;
    const y = rnd() * sSize;
    const rad = 10 + rnd() * 26;
    const mg = sACtx.createRadialGradient(x, y, 1, x, y, rad);
    mg.addColorStop(0, 'rgba(66, 102, 48, 0.52)');
    mg.addColorStop(1, 'rgba(66, 102, 48, 0)');
    sACtx.fillStyle = mg;
    sACtx.beginPath();
    sACtx.arc(x, y, rad, 0, Math.PI * 2);
    sACtx.fill();
  }
  for (let y = 0; y < sSize; y++) {
    for (let x = 0; x < sSize; x++) {
      sHeight[y * sSize + x] = 0.5 + (rnd() - 0.5) * 0.45;
    }
  }
  const sAlbedo = new THREE.CanvasTexture(sA);
  sAlbedo.colorSpace = THREE.SRGBColorSpace;
  sAlbedo.wrapS = sAlbedo.wrapT = THREE.RepeatWrapping;
  sAlbedo.anisotropy = maxAnisotropy;
  const sRough = new THREE.CanvasTexture(sR);
  sRough.wrapS = sRough.wrapT = THREE.RepeatWrapping;
  const sNormal = buildNormalFromHeight(sHeight, sSize, 2.2);
  sNormal.wrapS = sNormal.wrapT = THREE.RepeatWrapping;

  // 5. Alpha-Cutout Crimson-Gold Japanese Momiji Maple Foliage Card (512x512)
  const mSize = 512;
  const mC = document.createElement('canvas');
  mC.width = mC.height = mSize;
  const mCtx = mC.getContext('2d')!;
  mCtx.clearRect(0, 0, mSize, mSize);

  mCtx.strokeStyle = 'rgba(42, 24, 18, 0.85)';
  mCtx.lineWidth = 4;
  for (let i = 0; i < 6; i++) {
    mCtx.beginPath();
    mCtx.moveTo(mSize * 0.5, mSize * 0.82);
    mCtx.quadraticCurveTo(
      mSize * (0.28 + rnd() * 0.44),
      mSize * 0.55,
      mSize * (0.18 + rnd() * 0.64),
      mSize * (0.18 + rnd() * 0.35)
    );
    mCtx.stroke();
  }

  for (let i = 0; i < 150; i++) {
    const a = rnd() * Math.PI * 2;
    const rad = Math.pow(rnd(), 0.68) * 190;
    const lx = 256 + Math.cos(a) * rad * 1.05;
    const ly = 248 + Math.sin(a) * rad * 0.86;
    const leafR = 14 + rnd() * 14;
    const cPick = rnd();
    const color =
      cPick > 0.72
        ? '#f97316'
        : cPick > 0.42
          ? '#dc2626'
          : cPick > 0.16
            ? '#b91c1c'
            : '#f59e0b';
    mCtx.save();
    mCtx.translate(lx, ly);
    mCtx.rotate(rnd() * Math.PI * 2);
    mCtx.fillStyle = color;
    mCtx.beginPath();
    for (let p = 0; p < 7; p++) {
      const pa = -Math.PI * 0.85 + (p / 6) * Math.PI * 1.7;
      const tipR = p === 3 ? leafR * 1.15 : leafR * 0.92;
      mCtx.lineTo(Math.cos(pa) * tipR, Math.sin(pa) * tipR);
      const midA = pa + 0.22;
      mCtx.lineTo(Math.cos(midA) * leafR * 0.36, Math.sin(midA) * leafR * 0.36);
    }
    mCtx.closePath();
    mCtx.fill();
    mCtx.restore();
  }
  const mapleCard = new THREE.CanvasTexture(mC);
  mapleCard.colorSpace = THREE.SRGBColorSpace;
  mapleCard.anisotropy = maxAnisotropy;

  // 6. Alpha-Cutout Deep Emerald Japanese Pine/Cedar Needle Card (512x512)
  const pnC = document.createElement('canvas');
  pnC.width = pnC.height = 512;
  const pnCtx = pnC.getContext('2d')!;
  pnCtx.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 220; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.pow(rnd(), 0.72) * 185;
    const px = 256 + Math.cos(a) * d;
    const py = 256 + Math.sin(a) * d * 0.72;
    const shade = rnd();
    pnCtx.strokeStyle =
      shade > 0.72
        ? '#3f7344'
        : shade > 0.35
          ? '#244d2d'
          : '#16331f';
    pnCtx.lineWidth = 3.2 + rnd() * 2.2;
    const baseA = rnd() * Math.PI * 2;
    for (let n = 0; n < 7; n++) {
      const na = baseA + (n - 3) * 0.24;
      const len = 18 + rnd() * 22;
      pnCtx.beginPath();
      pnCtx.moveTo(px, py);
      pnCtx.lineTo(px + Math.cos(na) * len, py + Math.sin(na) * len);
      pnCtx.stroke();
    }
  }
  const pineCard = new THREE.CanvasTexture(pnC);
  pineCard.colorSpace = THREE.SRGBColorSpace;
  pineCard.anisotropy = maxAnisotropy;

  // 7. Mount Fuji Volcanic Basalt + Snow-Cap Slope Texture (512x512)
  const fSize = 512;
  const fA = document.createElement('canvas');
  const fR = document.createElement('canvas');
  fA.width = fR.width = fSize;
  fA.height = fR.height = fSize;
  const fACtx = fA.getContext('2d')!;
  const fRCtx = fR.getContext('2d')!;
  const fGrad = fACtx.createLinearGradient(0, 0, 0, fSize);
  fGrad.addColorStop(0.0, '#eef4ff');
  fGrad.addColorStop(0.26, '#e2ebf8');
  fGrad.addColorStop(0.36, '#8ea4c4');
  fGrad.addColorStop(0.46, '#39475e');
  fGrad.addColorStop(0.76, '#273147');
  fGrad.addColorStop(1.0, '#1d2d29');
  fACtx.fillStyle = fGrad;
  fACtx.fillRect(0, 0, fSize, fSize);
  fRCtx.fillStyle = '#cfcfcf';
  fRCtx.fillRect(0, 0, fSize, fSize);

  // Iconic jagged snow-finger gullies draping down Fuji's cone
  fACtx.fillStyle = '#e8f1ff';
  for (let x = 0; x < fSize; x += 18) {
    const depth = 135 + Math.sin(x * 0.14) * 32 + rnd() * 48;
    fACtx.beginPath();
    fACtx.moveTo(x - 6, 0);
    fACtx.lineTo(x + 14, 0);
    fACtx.lineTo(x + 4 + (rnd() - 0.5) * 10, depth);
    fACtx.closePath();
    fACtx.fill();
  }
  const fHeight = new Float32Array(fSize * fSize);
  for (let y = 0; y < fSize; y++) {
    for (let x = 0; x < fSize; x++) {
      fHeight[y * fSize + x] = 0.5 + Math.sin(x * 0.12) * 0.22 + (rnd() - 0.5) * 0.18;
    }
  }
  const fujiAlbedo = new THREE.CanvasTexture(fA);
  fujiAlbedo.colorSpace = THREE.SRGBColorSpace;
  fujiAlbedo.anisotropy = maxAnisotropy;
  const fujiRough = new THREE.CanvasTexture(fR);
  const fujiNormal = buildNormalFromHeight(fHeight, fSize, 1.8);

  // 8. Traditional Japanese Shrine Flagstone Courtyard PBR (ishidatami, 512x512)
  const stSize = 512;
  const stA = document.createElement('canvas');
  const stR = document.createElement('canvas');
  stA.width = stR.width = stSize;
  stA.height = stR.height = stSize;
  const stACtx = stA.getContext('2d')!;
  const stRCtx = stR.getContext('2d')!;
  stACtx.fillStyle = '#384632'; // mossy mortar seams
  stACtx.fillRect(0, 0, stSize, stSize);
  stRCtx.fillStyle = '#dedede';
  stRCtx.fillRect(0, 0, stSize, stSize);
  const stHeight = new Float32Array(stSize * stSize);
  const cols = 4;
  const rows = 6;
  const cw = stSize / cols;
  const rh = stSize / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cw + off + 4;
      const by = r * rh + 4;
      const bw = cw - 8;
      const bh = rh - 8;
      const tone = 112 + Math.floor(rnd() * 36);
      stACtx.fillStyle = `rgb(${tone}, ${tone + 2}, ${tone - 3})`;
      stACtx.fillRect(bx, by, bw, bh);
      stRCtx.fillStyle = `rgb(${155 + Math.floor(rnd() * 45)},${155 + Math.floor(rnd() * 45)},${155 + Math.floor(rnd() * 45)})`;
      stRCtx.fillRect(bx, by, bw, bh);
      for (let sp = 0; sp < 40; sp++) {
        stACtx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(24,28,24,0.14)';
        stACtx.fillRect(bx + rnd() * bw, by + rnd() * bh, 2 + rnd() * 4, 2 + rnd() * 4);
      }
      for (let py = Math.max(0, Math.floor(by)); py < Math.min(stSize, Math.floor(by + bh)); py++) {
        for (let px = Math.max(0, Math.floor(bx)); px < Math.min(stSize, Math.floor(bx + bw)); px++) {
          stHeight[py * stSize + px] = 0.78 + (rnd() - 0.5) * 0.14;
        }
      }
    }
  }
  const stAlbedo = new THREE.CanvasTexture(stA);
  stAlbedo.colorSpace = THREE.SRGBColorSpace;
  stAlbedo.wrapS = stAlbedo.wrapT = THREE.RepeatWrapping;
  stAlbedo.repeat.set(4, 4);
  stAlbedo.anisotropy = maxAnisotropy;
  const stRough = new THREE.CanvasTexture(stR);
  stRough.wrapS = stRough.wrapT = THREE.RepeatWrapping;
  stRough.repeat.set(4, 4);
  const stNormal = buildNormalFromHeight(stHeight, stSize, 2.5);
  stNormal.wrapS = stNormal.wrapT = THREE.RepeatWrapping;
  stNormal.repeat.set(4, 4);

  // 9. Weathered Cedar Wood Deck Planks PBR (256x256)
  const wSize = 256;
  const wA = document.createElement('canvas');
  const wR = document.createElement('canvas');
  wA.width = wR.width = wSize;
  wA.height = wR.height = wSize;
  const wACtx = wA.getContext('2d')!;
  const wRCtx = wR.getContext('2d')!;
  const wHeight = new Float32Array(wSize * wSize);
  wACtx.fillStyle = '#382519';
  wACtx.fillRect(0, 0, wSize, wSize);
  wRCtx.fillStyle = '#b8b8b8';
  wRCtx.fillRect(0, 0, wSize, wSize);
  const planks = 8;
  const ph = wSize / planks;
  for (let p = 0; p < planks; p++) {
    const py = p * ph;
    const base = 92 + Math.floor(rnd() * 28);
    wACtx.fillStyle = `rgb(${base + 24}, ${base - 8}, ${base - 36})`;
    wACtx.fillRect(0, py + 2, wSize, ph - 4);
    for (let g = 0; g < 35; g++) {
      wACtx.fillStyle = rnd() > 0.5 ? 'rgba(42,24,14,0.22)' : 'rgba(190,145,105,0.16)';
      wACtx.fillRect(0, py + 2 + rnd() * (ph - 4), wSize, 1 + rnd() * 1.5);
    }
    wACtx.fillStyle = '#1f1510';
    wACtx.fillRect(14, py + ph * 0.5 - 1.5, 3, 3);
    wACtx.fillRect(wSize - 17, py + ph * 0.5 - 1.5, 3, 3);
    for (let y = Math.floor(py + 2); y < Math.floor(py + ph - 2); y++) {
      for (let x = 0; x < wSize; x++) {
        wHeight[y * wSize + x] = 0.72 + Math.sin(x * 0.08 + p) * 0.08 + (rnd() - 0.5) * 0.1;
      }
    }
  }
  const wAlbedo = new THREE.CanvasTexture(wA);
  wAlbedo.colorSpace = THREE.SRGBColorSpace;
  wAlbedo.wrapS = wAlbedo.wrapT = THREE.RepeatWrapping;
  wAlbedo.repeat.set(2, 6);
  wAlbedo.anisotropy = maxAnisotropy;
  const wRough = new THREE.CanvasTexture(wR);
  wRough.wrapS = wRough.wrapT = THREE.RepeatWrapping;
  wRough.repeat.set(2, 6);
  const wNormal = buildNormalFromHeight(wHeight, wSize, 2.0);
  wNormal.wrapS = wNormal.wrapT = THREE.RepeatWrapping;
  wNormal.repeat.set(2, 6);

  // 10. Rich Dark Charcoal Aggregate Asphalt PBR (512x512 — textured, crisp, ZERO glare!)
  const aSize = 512;
  const aA = document.createElement('canvas');
  const aR = document.createElement('canvas');
  aA.width = aR.width = aSize;
  aA.height = aR.height = aSize;
  const aACtx = aA.getContext('2d')!;
  const aRCtx = aR.getContext('2d')!;
  aACtx.fillStyle = '#252a33';
  aACtx.fillRect(0, 0, aSize, aSize);
  aRCtx.fillStyle = '#c8c8c8';
  aRCtx.fillRect(0, 0, aSize, aSize);
  // Subtle darker wheel-track wear lanes
  for (const tx of [aSize * 0.28, aSize * 0.72]) {
    const tr = aACtx.createLinearGradient(tx - 58, 0, tx + 58, 0);
    tr.addColorStop(0, 'rgba(18,22,28,0)');
    tr.addColorStop(0.5, 'rgba(16,20,26,0.42)');
    tr.addColorStop(1, 'rgba(18,22,28,0)');
    aACtx.fillStyle = tr;
    aACtx.fillRect(tx - 58, 0, 116, aSize);
  }
  // Subtle warm gravel edge shoulders
  for (const sx of [0, aSize - 26]) {
    aACtx.fillStyle = 'rgba(72, 66, 56, 0.55)';
    aACtx.fillRect(sx, 0, 26, aSize);
  }
  // Crisp volcanic mineral stone flecks
  for (let i = 0; i < 6500; i++) {
    const x = rnd() * aSize;
    const y = rnd() * aSize;
    const br = rnd();
    aACtx.fillStyle =
      br > 0.75
        ? 'rgba(116, 124, 136, 0.24)'
        : br > 0.4
          ? 'rgba(54, 60, 72, 0.28)'
          : 'rgba(16, 20, 26, 0.36)';
    const sz = 1 + rnd() * 2.2;
    aACtx.fillRect(x, y, sz, sz);
  }
  const aHeight = new Float32Array(aSize * aSize);
  for (let i = 0; i < aHeight.length; i++) aHeight[i] = 0.5 + (rnd() - 0.5) * 0.32;
  const aAlbedo = new THREE.CanvasTexture(aA);
  aAlbedo.colorSpace = THREE.SRGBColorSpace;
  aAlbedo.wrapS = aAlbedo.wrapT = THREE.RepeatWrapping;
  aAlbedo.anisotropy = maxAnisotropy;
  const aRough = new THREE.CanvasTexture(aR);
  aRough.wrapS = aRough.wrapT = THREE.RepeatWrapping;
  const aNormal = buildNormalFromHeight(aHeight, aSize, 1.3);
  aNormal.wrapS = aNormal.wrapT = THREE.RepeatWrapping;

  // 11. Seamless Rippling Lake Water Normal Map (256x256)
  const wnSize = 256;
  const wnHeight = new Float32Array(wnSize * wnSize);
  for (let y = 0; y < wnSize; y++) {
    const ty = (y / wnSize) * Math.PI * 2;
    for (let x = 0; x < wnSize; x++) {
      const tx = (x / wnSize) * Math.PI * 2;
      wnHeight[y * wnSize + x] =
        0.5 +
        Math.sin(tx * 4 + Math.cos(ty * 3) * 0.8) * 0.22 +
        Math.cos(ty * 5 - Math.sin(tx * 2) * 0.7) * 0.18 +
        Math.sin((tx + ty) * 7) * 0.08;
    }
  }
  const waterNormal = buildNormalFromHeight(wnHeight, wnSize, 2.2);
  waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping;
  waterNormal.repeat.set(6, 6);

  // 12. Alpha-Cutout Lush Japanese Meadow Grass & Wildflower Tuft Card (256x256)
  const wfC = document.createElement('canvas');
  wfC.width = wfC.height = 256;
  const wfCtx = wfC.getContext('2d')!;
  wfCtx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 28; i++) {
    const bx = 42 + rnd() * 172;
    const h = 95 + rnd() * 115;
    const lean = (rnd() - 0.5) * 65;
    wfCtx.strokeStyle = rnd() > 0.5 ? '#5c9444' : '#3a6e34';
    wfCtx.lineWidth = 4 + rnd() * 3;
    wfCtx.lineCap = 'round';
    wfCtx.beginPath();
    wfCtx.moveTo(bx, 248);
    wfCtx.quadraticCurveTo(bx + lean * 0.4, 248 - h * 0.55, bx + lean, 248 - h);
    wfCtx.stroke();
    if (i % 3 === 0) {
      const fPick = rnd();
      wfCtx.fillStyle = fPick > 0.65 ? '#fbcfe8' : fPick > 0.35 ? '#fef08a' : '#f8fafc';
      const fx = bx + lean;
      const fy = 248 - h;
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        wfCtx.beginPath();
        wfCtx.arc(fx + Math.cos(pa) * 6, fy + Math.sin(pa) * 6, 4.5, 0, Math.PI * 2);
        wfCtx.fill();
      }
      wfCtx.fillStyle = '#f59e0b';
      wfCtx.beginPath();
      wfCtx.arc(fx, fy, 3.2, 0, Math.PI * 2);
      wfCtx.fill();
    }
  }
  const wildflowerCard = new THREE.CanvasTexture(wfC);
  wildflowerCard.colorSpace = THREE.SRGBColorSpace;
  wildflowerCard.anisotropy = maxAnisotropy;

  return {
    forestGround: {
      albedo: gAlbedo,
      normal: gNormal,
      roughness: gRough,
      dispose: () => {
        gAlbedo.dispose();
        gNormal.dispose();
        gRough.dispose();
      },
    },
    bambooStalk: {
      albedo: bAlbedo,
      normal: bNormal,
      roughness: bRough,
      dispose: () => {
        bAlbedo.dispose();
        bNormal.dispose();
        bRough.dispose();
      },
    },
    toriiLacquer: {
      albedo: tAlbedo,
      normal: tNormal,
      roughness: tRough,
      dispose: () => {
        tAlbedo.dispose();
        tNormal.dispose();
        tRough.dispose();
      },
    },
    graniteStone: {
      albedo: sAlbedo,
      normal: sNormal,
      roughness: sRough,
      dispose: () => {
        sAlbedo.dispose();
        sNormal.dispose();
        sRough.dispose();
      },
    },
    shrineStone: {
      albedo: stAlbedo,
      normal: stNormal,
      roughness: stRough,
      dispose: () => {
        stAlbedo.dispose();
        stNormal.dispose();
        stRough.dispose();
      },
    },
    woodDeck: {
      albedo: wAlbedo,
      normal: wNormal,
      roughness: wRough,
      dispose: () => {
        wAlbedo.dispose();
        wNormal.dispose();
        wRough.dispose();
      },
    },
    darkAsphalt: {
      albedo: aAlbedo,
      normal: aNormal,
      roughness: aRough,
      dispose: () => {
        aAlbedo.dispose();
        aNormal.dispose();
        aRough.dispose();
      },
    },
    waterNormal,
    wildflowerCard,
    mapleCard,
    pineCard,
    fujiSlope: {
      albedo: fujiAlbedo,
      normal: fujiNormal,
      roughness: fujiRough,
      dispose: () => {
        fujiAlbedo.dispose();
        fujiNormal.dispose();
        fujiRough.dispose();
      },
    },
    dispose: () => {
      gAlbedo.dispose();
      gNormal.dispose();
      gRough.dispose();
      bAlbedo.dispose();
      bNormal.dispose();
      bRough.dispose();
      tAlbedo.dispose();
      tNormal.dispose();
      tRough.dispose();
      sAlbedo.dispose();
      sNormal.dispose();
      sRough.dispose();
      stAlbedo.dispose();
      stNormal.dispose();
      stRough.dispose();
      wAlbedo.dispose();
      wNormal.dispose();
      wRough.dispose();
      aAlbedo.dispose();
      aNormal.dispose();
      aRough.dispose();
      waterNormal.dispose();
      wildflowerCard.dispose();
      mapleCard.dispose();
      pineCard.dispose();
      fujiAlbedo.dispose();
      fujiNormal.dispose();
      fujiRough.dispose();
    },
  };
}



