import * as THREE from 'three';

function makeNormalFromHeight(height: Float32Array, size: number, strength = 2.0): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const y0 = (y - 1 + size) % size;
    const y1 = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const x0 = (x - 1 + size) % size;
      const x1 = (x + 1) % size;
      const dx = (height[y * size + x1] - height[y * size + x0]) * strength;
      const dy = (height[y1 * size + x] - height[y0 * size + x]) * strength;
      const dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export interface ValleyMaterialTextures {
  stoneWall: { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture };
  copperTile: { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture };
  plaster: { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture };
  thatch: { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture };
  waterfall: THREE.CanvasTexture;
  petalDisc: THREE.CanvasTexture;
  leafCluster: THREE.CanvasTexture;
  cloudSoft: THREE.CanvasTexture;
  dispose: () => void;
}

export function createValleyMaterialTextures(maxAniso = 4): ValleyMaterialTextures {
  let seed = 4729;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Irregular Mossy Ishigaki Castle Stone Wall (no two stones match!)
  const sz = 256;
  const swA = document.createElement('canvas');
  const swR = document.createElement('canvas');
  swA.width = swR.width = sz;
  swA.height = swR.height = sz;
  const swAC = swA.getContext('2d')!;
  const swRC = swR.getContext('2d')!;
  swAC.fillStyle = '#33422c'; // mossy stone joints
  swAC.fillRect(0, 0, sz, sz);
  swRC.fillStyle = '#f0f0f0';
  swRC.fillRect(0, 0, sz, sz);
  const swH = new Float32Array(sz * sz);

  let rowY = 0;
  let rIdx = 0;
  while (rowY < sz) {
    const rh = 24 + Math.floor(rnd() * 18);
    let colX = (rIdx % 2) * -18;
    while (colX < sz) {
      const cw = 32 + Math.floor(rnd() * 28);
      const bx = colX + 2.5;
      const by = rowY + 2.5;
      const bw = cw - 5;
      const bh = rh - 5;
      const lum = 104 + Math.floor(rnd() * 48);
      const warm = Math.floor((rnd() - 0.5) * 14);
      swAC.fillStyle = `rgb(${lum + warm}, ${lum + Math.floor(warm * 0.5)}, ${lum - warm * 0.4})`;
      swAC.beginPath();
      swAC.roundRect(bx, by, bw, bh, 5);
      swAC.fill();
      // Subtle moss creep on bottom edge of random stones
      if (rnd() > 0.42) {
        const mg = swAC.createLinearGradient(0, by + bh - 10, 0, by + bh);
        mg.addColorStop(0, 'rgba(62, 92, 46, 0)');
        mg.addColorStop(1, 'rgba(56, 86, 40, 0.58)');
        swAC.fillStyle = mg;
        swAC.fillRect(bx, by + bh - 10, bw, 10);
      }
      // Subtle mineral grain
      for (let g = 0; g < 18; g++) {
        swAC.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(24,26,28,0.14)';
        swAC.fillRect(bx + rnd() * bw, by + rnd() * bh, 2 + rnd() * 3, 2 + rnd() * 3);
      }
      const rough = 185 + Math.floor(rnd() * 50);
      swRC.fillStyle = `rgb(${rough},${rough},${rough})`;
      swRC.fillRect(bx, by, bw, bh);
      const x0 = Math.max(0, Math.floor(bx));
      const x1 = Math.min(sz, Math.floor(bx + bw));
      const y0 = Math.max(0, Math.floor(by));
      const y1 = Math.min(sz, Math.floor(by + bh));
      const stoneH = 0.65 + rnd() * 0.28;
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          swH[py * sz + px] = stoneH + (rnd() - 0.5) * 0.08;
        }
      }
      colX += cw;
    }
    rowY += rh;
    rIdx++;
  }
  const stoneWallA = new THREE.CanvasTexture(swA);
  stoneWallA.colorSpace = THREE.SRGBColorSpace;
  stoneWallA.wrapS = stoneWallA.wrapT = THREE.RepeatWrapping;
  stoneWallA.repeat.set(3, 2);
  stoneWallA.anisotropy = maxAniso;
  const stoneWallR = new THREE.CanvasTexture(swR);
  stoneWallR.wrapS = stoneWallR.wrapT = THREE.RepeatWrapping;
  stoneWallR.repeat.set(3, 2);
  const stoneWallN = makeNormalFromHeight(swH, sz, 2.6);
  stoneWallN.repeat.set(3, 2);

  // 2. Aged Copper-Green Kawara Roof Tiles (uneven tile color + patinated grooves!)
  const ctA = document.createElement('canvas');
  const ctR = document.createElement('canvas');
  ctA.width = ctR.width = sz;
  ctA.height = ctR.height = sz;
  const ctAC = ctA.getContext('2d')!;
  const ctRC = ctR.getContext('2d')!;
  ctAC.fillStyle = '#263d38';
  ctAC.fillRect(0, 0, sz, sz);
  ctRC.fillStyle = '#9a9a9a';
  ctRC.fillRect(0, 0, sz, sz);
  const ctH = new Float32Array(sz * sz);
  const tileCols = 12;
  const tileRows = 10;
  const tcw = sz / tileCols;
  const trh = sz / tileRows;
  for (let ry = 0; ry < tileRows; ry++) {
    for (let cx = 0; cx < tileCols; cx++) {
      const tx = cx * tcw;
      const ty = ry * trh;
      const v = Math.floor((rnd() - 0.5) * 26);
      ctAC.fillStyle = `rgb(${54 + v}, ${96 + v}, ${84 + v})`;
      ctAC.fillRect(tx + 1, ty + 1, tcw - 2, trh - 2);
      // Curved highlight ridge
      ctAC.fillStyle = 'rgba(164, 214, 194, 0.24)';
      ctAC.fillRect(tx + 3, ty + 1, tcw * 0.35, trh - 3);
      // Dark overlap shadow under previous row
      ctAC.fillStyle = 'rgba(14, 24, 22, 0.45)';
      ctAC.fillRect(tx, ty + trh - 3, tcw, 3);
      const rv = 115 + Math.floor(rnd() * 65);
      ctRC.fillStyle = `rgb(${rv},${rv},${rv})`;
      ctRC.fillRect(tx, ty, tcw, trh);
    }
  }
  for (let y = 0; y < sz; y++) {
    const ry = ((y % trh) / trh);
    for (let x = 0; x < sz; x++) {
      const rx = ((x % tcw) / tcw);
      ctH[y * sz + x] = Math.sin(rx * Math.PI) * 0.65 + (1 - ry) * 0.25;
    }
  }
  const copperTileA = new THREE.CanvasTexture(ctA);
  copperTileA.colorSpace = THREE.SRGBColorSpace;
  copperTileA.wrapS = copperTileA.wrapT = THREE.RepeatWrapping;
  copperTileA.repeat.set(3, 2);
  copperTileA.anisotropy = maxAniso;
  const copperTileR = new THREE.CanvasTexture(ctR);
  copperTileR.wrapS = copperTileR.wrapT = THREE.RepeatWrapping;
  copperTileR.repeat.set(3, 2);
  const copperTileN = makeNormalFromHeight(ctH, sz, 2.2);
  copperTileN.repeat.set(3, 2);

  // 3. Soft White Shikkui Plaster with subtle rain streaks under eaves
  const plA = document.createElement('canvas');
  const plR = document.createElement('canvas');
  plA.width = plR.width = sz;
  plA.height = plR.height = sz;
  const plAC = plA.getContext('2d')!;
  const plRC = plR.getContext('2d')!;
  plAC.fillStyle = '#e7dfd2';
  plAC.fillRect(0, 0, sz, sz);
  plRC.fillStyle = '#dedede';
  plRC.fillRect(0, 0, sz, sz);
  // Soft rain streaks from top edge
  for (let i = 0; i < 42; i++) {
    const sx = rnd() * sz;
    const len = 28 + rnd() * 140;
    const sg = plAC.createLinearGradient(0, 0, 0, len);
    sg.addColorStop(0, 'rgba(92, 84, 74, 0.26)');
    sg.addColorStop(1, 'rgba(92, 84, 74, 0)');
    plAC.fillStyle = sg;
    plAC.fillRect(sx, 0, 2 + rnd() * 6, len);
  }
  const plH = new Float32Array(sz * sz);
  for (let i = 0; i < 2400; i++) {
    plAC.fillStyle = rnd() > 0.5 ? 'rgba(255,252,244,0.16)' : 'rgba(130,120,108,0.10)';
    plAC.fillRect(rnd() * sz, rnd() * sz, 2, 2);
  }
  for (let i = 0; i < plH.length; i++) plH[i] = 0.5 + (rnd() - 0.5) * 0.16;
  const plasterA = new THREE.CanvasTexture(plA);
  plasterA.colorSpace = THREE.SRGBColorSpace;
  plasterA.wrapS = plasterA.wrapT = THREE.RepeatWrapping;
  plasterA.anisotropy = maxAniso;
  const plasterR = new THREE.CanvasTexture(plR);
  plasterR.wrapS = plasterR.wrapT = THREE.RepeatWrapping;
  const plasterN = makeNormalFromHeight(plH, sz, 0.9);

  // 4. Woven Kaya Thatch Roof Texture
  const thA = document.createElement('canvas');
  const thR = document.createElement('canvas');
  thA.width = thR.width = sz;
  thA.height = thR.height = sz;
  const thAC = thA.getContext('2d')!;
  const thRC = thR.getContext('2d')!;
  thAC.fillStyle = '#5c4a32';
  thAC.fillRect(0, 0, sz, sz);
  thRC.fillStyle = '#e8e8e8';
  thRC.fillRect(0, 0, sz, sz);
  const thH = new Float32Array(sz * sz);
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * sz;
    const y = rnd() * sz;
    const h = 10 + rnd() * 24;
    const shade = rnd();
    thAC.strokeStyle =
      shade > 0.68 ? '#8c724c' : shade > 0.34 ? '#634f34' : '#3d2f1e';
    thAC.lineWidth = 1.2 + rnd() * 1.4;
    thAC.beginPath();
    thAC.moveTo(x, y);
    thAC.lineTo(x + (rnd() - 0.5) * 3, y + h);
    thAC.stroke();
  }
  // Mossy weather patch on thatch
  for (let i = 0; i < 16; i++) {
    const mx = rnd() * sz;
    const my = rnd() * sz;
    const mg = thAC.createRadialGradient(mx, my, 2, mx, my, 24);
    mg.addColorStop(0, 'rgba(72, 92, 46, 0.38)');
    mg.addColorStop(1, 'rgba(72, 92, 46, 0)');
    thAC.fillStyle = mg;
    thAC.beginPath();
    thAC.arc(mx, my, 24, 0, Math.PI * 2);
    thAC.fill();
  }
  for (let y = 0; y < sz; y++) {
    for (let x = 0; x < sz; x++) {
      thH[y * sz + x] = 0.5 + Math.sin(x * 0.9) * 0.2 + (rnd() - 0.5) * 0.24;
    }
  }
  const thatchA = new THREE.CanvasTexture(thA);
  thatchA.colorSpace = THREE.SRGBColorSpace;
  thatchA.wrapS = thatchA.wrapT = THREE.RepeatWrapping;
  thatchA.repeat.set(2, 2);
  thatchA.anisotropy = maxAniso;
  const thatchR = new THREE.CanvasTexture(thR);
  thatchR.wrapS = thatchR.wrapT = THREE.RepeatWrapping;
  thatchR.repeat.set(2, 2);
  const thatchN = makeNormalFromHeight(thH, sz, 2.0);
  thatchN.repeat.set(2, 2);

  // 5. Flowing Waterfall Cascade Texture
  const wf = document.createElement('canvas');
  wf.width = 128;
  wf.height = 256;
  const wfc = wf.getContext('2d')!;
  const wfg = wfc.createLinearGradient(0, 0, 128, 0);
  wfg.addColorStop(0, 'rgba(190, 232, 248, 0.25)');
  wfg.addColorStop(0.25, 'rgba(218, 242, 255, 0.85)');
  wfg.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
  wfg.addColorStop(0.75, 'rgba(212, 240, 255, 0.82)');
  wfg.addColorStop(1, 'rgba(190, 232, 248, 0.2)');
  wfc.fillStyle = wfg;
  wfc.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 120; i++) {
    const sx = rnd() * 128;
    const sy = rnd() * 256;
    const sl = 24 + rnd() * 56;
    wfc.fillStyle = rnd() > 0.3 ? 'rgba(255,255,255,0.65)' : 'rgba(125,211,252,0.5)';
    wfc.fillRect(sx, sy, 2 + rnd() * 4, sl);
  }
  const waterfall = new THREE.CanvasTexture(wf);
  waterfall.colorSpace = THREE.SRGBColorSpace;
  waterfall.wrapS = waterfall.wrapT = THREE.RepeatWrapping;

  // 6. Crisp Alpha-Cutout Soft Blossom / Leaf Blade Discs for Instanced Foliage
  const pd = document.createElement('canvas');
  pd.width = pd.height = 64;
  const pdc = pd.getContext('2d')!;
  pdc.clearRect(0, 0, 64, 64);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    pdc.save();
    pdc.translate(32 + Math.cos(a) * 10, 32 + Math.sin(a) * 10);
    pdc.rotate(a);
    pdc.fillStyle = '#ffffff';
    pdc.beginPath();
    pdc.ellipse(0, 0, 14, 9.5, 0, 0, Math.PI * 2);
    pdc.fill();
    pdc.restore();
  }
  const petalDisc = new THREE.CanvasTexture(pd);
  petalDisc.colorSpace = THREE.SRGBColorSpace;

  const lc = document.createElement('canvas');
  lc.width = lc.height = 64;
  const lcc = lc.getContext('2d')!;
  lcc.clearRect(0, 0, 64, 64);
  lcc.fillStyle = '#ffffff';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.4;
    lcc.beginPath();
    lcc.ellipse(32 + Math.cos(a) * 12, 32 + Math.sin(a) * 12, 13, 6.5, a, 0, Math.PI * 2);
    lcc.fill();
  }
  const leafCluster = new THREE.CanvasTexture(lc);
  leafCluster.colorSpace = THREE.SRGBColorSpace;

  // 7. Soft Pink Sunset Cloud Card
  const cl = document.createElement('canvas');
  cl.width = 256;
  cl.height = 96;
  const clc = cl.getContext('2d')!;
  clc.clearRect(0, 0, 256, 96);
  for (let i = 0; i < 14; i++) {
    const cx = 36 + rnd() * 184;
    const cy = 36 + rnd() * 30;
    const rx = 28 + rnd() * 44;
    const ry = 12 + rnd() * 18;
    const cg = clc.createRadialGradient(cx, cy, 2, cx, cy, rx);
    cg.addColorStop(0, 'rgba(255, 224, 214, 0.72)');
    cg.addColorStop(0.55, 'rgba(255, 190, 184, 0.34)');
    cg.addColorStop(1, 'rgba(255, 180, 175, 0)');
    clc.fillStyle = cg;
    clc.beginPath();
    clc.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    clc.fill();
  }
  const cloudSoft = new THREE.CanvasTexture(cl);
  cloudSoft.colorSpace = THREE.SRGBColorSpace;

  return {
    stoneWall: { albedo: stoneWallA, normal: stoneWallN, roughness: stoneWallR },
    copperTile: { albedo: copperTileA, normal: copperTileN, roughness: copperTileR },
    plaster: { albedo: plasterA, normal: plasterN, roughness: plasterR },
    thatch: { albedo: thatchA, normal: thatchN, roughness: thatchR },
    waterfall,
    petalDisc,
    leafCluster,
    cloudSoft,
    dispose: () => {
      [
        stoneWallA,
        stoneWallN,
        stoneWallR,
        copperTileA,
        copperTileN,
        copperTileR,
        plasterA,
        plasterN,
        plasterR,
        thatchA,
        thatchN,
        thatchR,
        waterfall,
        petalDisc,
        leafCluster,
        cloudSoft,
      ].forEach((t) => t.dispose());
    },
  };
}
