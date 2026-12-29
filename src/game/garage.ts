import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createGarageFloorPBRTextures, createGarageWallPBRTextures } from './textures';

export interface GarageShowroom {
  group: THREE.Group;
  setAccentColor: (hex: number) => void;
  setVisible: (visible: boolean) => void;
  setShowcaseCar: (carGroup: THREE.Group) => void;
  dispose: () => void;
}

/**
 * Generates the painted wall mural matching the iconic reference garage:
 * Tilted white crown + distressed white brush title + vivid red italic "RACING 3D".
 */
function createWallMuralTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(512, 265);
  ctx.rotate(-0.085);

  // Subtle drop shadow painted onto concrete
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;

  // White Crown icon tilted slightly left above title
  ctx.save();
  ctx.translate(-140, -142);
  ctx.rotate(-0.08);
  ctx.fillStyle = '#e5e7eb';
  ctx.beginPath();
  ctx.moveTo(-48, 30);
  ctx.lineTo(-62, -24);
  ctx.lineTo(-22, 2);
  ctx.lineTo(0, -40);
  ctx.lineTo(24, 2);
  ctx.lineTo(62, -24);
  ctx.lineTo(48, 30);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-46, 36, 92, 10);
  ctx.restore();

  // Main giant bold italic brush-style title
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 italic 138px "Impact", "Arial Black", sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('SHUTO DRIFT', 0, -24);

  // Vivid red italic RACING 3D underneath
  ctx.font = '900 italic 86px "Impact", "Arial Black", sans-serif';
  ctx.fillStyle = '#dc2626';
  ctx.shadowColor = 'rgba(220, 38, 38, 0.45)';
  ctx.shadowBlur = 14;
  ctx.fillText('RACING 3D', 10, 88);

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Glowing hot-magenta neon "DRIFT" script wall sign for the right showcase bay.
 */
function createDriftNeonTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Outer ambient magenta glow
  ctx.save();
  ctx.translate(384, 136);
  ctx.rotate(-0.07);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 italic 146px "Impact", "Arial Black", sans-serif';

  ctx.shadowColor = '#e879f9';
  ctx.shadowBlur = 42;
  ctx.strokeStyle = '#d946ef';
  ctx.lineWidth = 18;
  ctx.strokeText('DRIFT', 0, 0);

  ctx.shadowBlur = 22;
  ctx.strokeStyle = '#f0abfc';
  ctx.lineWidth = 8;
  ctx.strokeText('DRIFT', 0, 0);

  ctx.shadowBlur = 10;
  ctx.fillStyle = '#fdf4ff';
  ctx.fillText('DRIFT', 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * High-resolution panoramic deep-blue night skyline viewed through the floor-to-ceiling
 * black steel-mullioned garage window (iconic Tokyo / metropolitan glow!).
 */
function createCityWindowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  // Rich cobalt-to-indigo night sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, 640);
  sky.addColorStop(0, '#071333');
  sky.addColorStop(0.38, '#102a6e');
  sky.addColorStop(0.72, '#1d4ea3');
  sky.addColorStop(0.92, '#3b73c9');
  sky.addColorStop(1, '#1e3a6e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 640);

  // Subtle moonlight haze glow behind skyscrapers
  const haze = ctx.createRadialGradient(480, 470, 20, 480, 470, 420);
  haze.addColorStop(0, 'rgba(96, 165, 250, 0.45)');
  haze.addColorStop(0.6, 'rgba(59, 130, 246, 0.16)');
  haze.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, 1024, 640);

  // Far layered skyline silhouette
  const farBuildings = [
    [0, 320, 75], [70, 270, 60], [125, 340, 80], [200, 210, 65],
    [260, 290, 90], [345, 245, 70], [410, 300, 65], [470, 185, 85],
    [550, 260, 72], [615, 225, 80], [690, 310, 75], [760, 240, 68],
    [822, 285, 88], [905, 220, 70], [970, 300, 65],
  ];
  ctx.fillStyle = '#0e1f48';
  for (const [bx, by, bw] of farBuildings) {
    ctx.fillRect(bx, by, bw, 640 - by);
  }

  // Iconic illuminated needle tower silhouette (Tokyo/Empire vibe)
  ctx.save();
  ctx.fillStyle = '#0b1838';
  ctx.fillRect(356, 128, 34, 512);
  ctx.fillRect(365, 88, 16, 44);
  ctx.fillStyle = '#93c5fd';
  ctx.fillRect(371, 30, 4, 60);
  // Warm vertical crown lights
  const spireGlow = ctx.createRadialGradient(373, 148, 4, 373, 148, 70);
  spireGlow.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
  spireGlow.addColorStop(0.5, 'rgba(56, 189, 248, 0.25)');
  spireGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = spireGlow;
  ctx.fillRect(290, 80, 170, 160);
  ctx.restore();

  // Mid & foreground skyscrapers with crisp lit office window grids
  const towers = [
    { x: 24, y: 270, w: 86, hue: '#08142e', accent: '#60a5fa' },
    { x: 120, y: 225, w: 74, hue: '#0a1632', accent: '#fde68a' },
    { x: 210, y: 295, w: 92, hue: '#071128', accent: '#38bdf8' },
    { x: 430, y: 155, w: 88, hue: '#081228', accent: '#fde047' },
    { x: 530, y: 230, w: 102, hue: '#071430', accent: '#93c5fd' },
    { x: 645, y: 270, w: 84, hue: '#091532', accent: '#c084fc' },
    { x: 742, y: 205, w: 92, hue: '#08132d', accent: '#7dd3fc' },
    { x: 846, y: 265, w: 108, hue: '#061024', accent: '#fbbf24' },
    { x: 960, y: 215, w: 68, hue: '#08142f', accent: '#60a5fa' },
  ];

  // Deterministic pseudo-random helper so city lights look sharp and rich
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const t of towers) {
    ctx.fillStyle = t.hue;
    ctx.fillRect(t.x, t.y, t.w, 640 - t.y);

    // Subtle glowing roof rim
    ctx.fillStyle = t.accent;
    ctx.fillRect(t.x + 2, t.y, t.w - 4, 3);

    // Lit window strips
    for (let wy = t.y + 14; wy < 560; wy += 11) {
      for (let wx = t.x + 8; wx < t.x + t.w - 8; wx += 9) {
        const r = rand();
        if (r > 0.42) {
          ctx.fillStyle =
            r > 0.88
              ? '#fef08a'
              : r > 0.68
                ? '#bae6fd'
                : r > 0.54
                  ? 'rgba(255,255,255,0.72)'
                  : 'rgba(147,197,253,0.42)';
          ctx.fillRect(wx, wy, 5, 6);
        }
      }
    }
  }

  // Horizon bridge / street bokeh glow line across lower glass
  const streetGlow = ctx.createLinearGradient(0, 520, 0, 610);
  streetGlow.addColorStop(0, 'rgba(251, 191, 36, 0)');
  streetGlow.addColorStop(0.5, 'rgba(251, 191, 36, 0.34)');
  streetGlow.addColorStop(1, 'rgba(15, 23, 42, 0.72)');
  ctx.fillStyle = streetGlow;
  ctx.fillRect(0, 520, 1024, 90);

  // Sparkling lower bokeh dots
  for (let i = 0; i < 60; i++) {
    const bx = rand() * 1024;
    const by = 540 + rand() * 55;
    const br = 2 + rand() * 4;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(253, 224, 71, 0.78)' : 'rgba(125, 211, 252, 0.82)';
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Steel window mullions painted cleanly over the skyline
  ctx.fillStyle = '#090e1a';
  const vCount = 8;
  for (let i = 0; i <= vCount; i++) {
    const mx = (i / vCount) * 1024;
    ctx.fillRect(mx - 6, 0, 12, 640);
  }
  const hLines = [0, 145, 315, 485, 628];
  for (const hy of hLines) {
    ctx.fillRect(0, hy - 6, 1024, 14);
  }

  // Subtle vertical blue specular sheen across glass panes
  const sheen = ctx.createLinearGradient(0, 0, 1024, 640);
  sheen.addColorStop(0, 'rgba(255,255,255,0.06)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(147,197,253,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 1024, 640);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Exact industrial modern showroom garage matching the reference screenshot:
 * Camera sits around (-3.6, 1.42, -4.6) looking toward (+0.2, 0.72, 0) so:
 * - Hero car front faces screen-left-forward (-Z)
 * - Screen-LEFT backdrop (+X, +Z wall): giant painted SHUTO DRIFT / RACING 3D mural,
 *   hanging wheel/rim rack, warm workbench light, and glossy red tool chest!
 * - Screen-CENTER/RIGHT backdrop (-X..+X, +Z wall): giant blue night Tokyo skyline window!
 * - Screen-RIGHT bay (-X wall): hot-magenta neon DRIFT sign, rolling tool cart, & parked purple sports car!
 */
export function createGarageShowroom(initialAccentHex: number, isSoftwareGl = false): GarageShowroom {
  const group = new THREE.Group();
  const roomW = 24;
  const roomD = 22;
  const roomH = 6.2;

  const floorPBR = createGarageFloorPBRTextures(5);
  const wallPBR = createGarageWallPBRTextures(4);
  const muralTex = createWallMuralTexture();
  const driftNeonTex = createDriftNeonTexture();
  const windowTex = createCityWindowTexture();
  const extraTextures = [muralTex, driftNeonTex, windowTex];

  // 1. Mirror-Glossy Polished Concrete Floor (real-time Reflector + semi-transparent PBR concrete overlay!)
  let floorReflector: Reflector | null = null;
  if (!isSoftwareGl) {
    try {
      floorReflector = new Reflector(new THREE.PlaneGeometry(roomW, roomD), {
        clipBias: 0.004,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x627086,
      });
      floorReflector.rotation.x = -Math.PI / 2;
      floorReflector.position.y = -0.006;
      group.add(floorReflector);
    } catch {
      floorReflector = null;
    }
  }

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorPBR.albedo,
    normalMap: floorPBR.normal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: floorPBR.roughness,
    color: 0x262d38,
    roughness: 0.34,
    metalness: 0.42,
    transparent: Boolean(floorReflector),
    opacity: floorReflector ? 0.68 : 1.0,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  group.add(floor);

  // Subtle industrial concrete expansion joints
  const seamMat = new THREE.MeshBasicMaterial({ color: 0x0b0f17, transparent: true, opacity: 0.35 });
  for (const offset of [-5.2, 0, 5.2]) {
    const seamZ = new THREE.Mesh(new THREE.PlaneGeometry(roomW, 0.035), seamMat);
    seamZ.rotation.x = -Math.PI / 2;
    seamZ.position.set(0, 0.003, offset);
    group.add(seamZ);

    const seamX = new THREE.Mesh(new THREE.PlaneGeometry(0.035, roomD), seamMat);
    seamX.rotation.x = -Math.PI / 2;
    seamX.position.set(offset, 0.003, 0);
    group.add(seamX);
  }

  // 2. Dark Industrial Charcoal Concrete Walls & Ceiling
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallPBR.albedo,
    normalMap: wallPBR.normal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: wallPBR.roughness,
    color: 0x2e333c,
    roughness: 0.88,
    metalness: 0.16,
  });
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0x11151d,
    roughness: 0.92,
    metalness: 0.25,
  });

  // Back showcase wall (at +Z, facing -Z toward camera)
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomH), wallMat);
  backWall.rotation.y = Math.PI;
  backWall.position.set(0, roomH / 2, roomD / 2);
  group.add(backWall);

  // Opposite wall behind camera (at -Z)
  const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomH), wallMat);
  frontWall.position.set(0, roomH / 2, -roomD / 2);
  group.add(frontWall);

  // Right-side screen wall (at -X, facing +X — holds the glowing magenta DRIFT sign & parked purple car bay!)
  const sideBayWall = new THREE.Mesh(new THREE.PlaneGeometry(roomD, roomH), wallMat);
  sideBayWall.rotation.y = Math.PI / 2;
  sideBayWall.position.set(-roomW / 2, roomH / 2, 0);
  group.add(sideBayWall);

  // Left-side screen wall (at +X, facing -X — closes room for clean 360° orbit)
  const oppBayWall = new THREE.Mesh(new THREE.PlaneGeometry(roomD, roomH), wallMat);
  oppBayWall.rotation.y = -Math.PI / 2;
  oppBayWall.position.set(roomW / 2, roomH / 2, 0);
  group.add(oppBayWall);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = roomH;
  group.add(ceiling);

  // 3. Structural Steel Columns & Overhead Rafters
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1f2633, roughness: 0.48, metalness: 0.78 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.48, metalness: 0.72 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.16, metalness: 0.94 });
  const toolRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.28, metalness: 0.56 });

  const pillarGeo = new THREE.BoxGeometry(0.55, roomH, 0.55);
  for (const px of [-roomW / 2 + 0.3, -4.8, 2.2, roomW / 2 - 0.3]) {
    const pillar = new THREE.Mesh(pillarGeo, steelMat);
    pillar.position.set(px, roomH / 2, roomD / 2 - 0.28);
    group.add(pillar);
  }
  for (const pz of [-5.2, 2.4]) {
    const sidePillarL = new THREE.Mesh(pillarGeo, steelMat);
    sidePillarL.position.set(roomW / 2 - 0.28, roomH / 2, pz);
    group.add(sidePillarL);

    const sidePillarR = new THREE.Mesh(pillarGeo, steelMat);
    sidePillarR.position.set(-roomW / 2 + 0.28, roomH / 2, pz);
    group.add(sidePillarR);
  }

  // Ceiling steel beams
  const beamGeo = new THREE.BoxGeometry(roomW, 0.28, 0.28);
  for (const bz of [-6, 0, 6]) {
    const beam = new THREE.Mesh(beamGeo, steelMat);
    beam.position.set(0, roomH - 0.16, bz);
    group.add(beam);
  }

  // 4. Geometric Overhead Studio Ceiling LED Light Strips (exact modern angled grid!)
  const ledWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fbff, toneMapped: false });
  const ledWarmMat = new THREE.MeshBasicMaterial({ color: 0xffe6b8, toneMapped: false });
  const accentMat = new THREE.MeshBasicMaterial({
    color: initialAccentHex,
    toneMapped: false,
  });

  const makeLedBar = (w: number, d: number, x: number, y: number, z: number, rotY = 0, mat = ledWhiteMat) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), mat);
    bar.position.set(x, y, z);
    bar.rotation.y = rotY;
    group.add(bar);
  };

  // Concentric modern geometric rectangles overhead (mirroring cleanly on floor & hero car hood!)
  makeLedBar(8.6, 0.14, 0, roomH - 0.26, 0);
  makeLedBar(8.6, 0.14, 0, roomH - 0.26, 4.6);
  makeLedBar(8.6, 0.14, 0, roomH - 0.26, -4.6);
  makeLedBar(0.14, 9.3, -4.3, roomH - 0.26, 0);
  makeLedBar(0.14, 9.3, 4.3, roomH - 0.26, 0);

  // Inner sharp showroom rectangle + diagonal accent wings
  makeLedBar(4.8, 0.13, 0, roomH - 0.24, -2.1);
  makeLedBar(4.8, 0.13, 0, roomH - 0.24, 2.1);
  makeLedBar(0.13, 4.3, -2.4, roomH - 0.24, 0);
  makeLedBar(0.13, 4.3, 2.4, roomH - 0.24, 0);
  makeLedBar(4.4, 0.12, -5.8, roomH - 0.28, 3.8, 0.55);
  makeLedBar(4.4, 0.12, 5.8, roomH - 0.28, 3.8, -0.55);
  makeLedBar(0.12, 3.6, 0, roomH - 0.24, 0, Math.PI / 4, accentMat);

  // 5. Screen-LEFT Wall Section (+X on +Z back wall): Painted Mural + Rim Rack + Warm Workbench + Red Tool Chest
  const mural = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 3.6),
    new THREE.MeshBasicMaterial({ map: muralTex, transparent: true, depthWrite: false })
  );
  mural.rotation.y = Math.PI;
  mural.position.set(6.4, 3.85, roomD / 2 - 0.08);
  group.add(mural);

  // Vertical crisp white accent strip framing the mural bay corner
  const cornerTube = new THREE.Mesh(new THREE.BoxGeometry(0.12, 5.2, 0.12), ledWhiteMat);
  cornerTube.position.set(2.55, 2.7, roomD / 2 - 0.2);
  group.add(cornerTube);

  // Hanging Workbench Steel Shelves + Spare Sport Rims/Tires + Warm Under-Shelf LED Strip
  const benchShelfTop = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.08, 0.8), darkMetalMat);
  benchShelfTop.position.set(6.5, 2.35, roomD / 2 - 0.52);
  group.add(benchShelfTop);

  // Warm under-shelf light strip casting cozy amber glow over the workbench
  makeLedBar(4.5, 0.08, 6.5, 2.28, roomD / 2 - 0.55, 0, ledWarmMat);

  // Spare alloy wheels & tires sitting on the upper shelf
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f141e, roughness: 0.84, metalness: 0.12 });
  const tireGeo = new THREE.TorusGeometry(0.32, 0.13, 12, 22);
  for (let i = 0; i < 3; i++) {
    const rimX = 5.05 + i * 1.15;
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(rimX, 2.74, roomD / 2 - 0.52);
    group.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 14), chromeMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(rimX, 2.74, roomD / 2 - 0.52);
    group.add(hub);
  }

  // Dark steel workbench counter next to the red tool chest
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.09, 1.0), darkMetalMat);
  benchTop.position.set(5.1, 1.0, roomD / 2 - 0.72);
  group.add(benchTop);
  for (const lx of [3.7, 6.5]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.96, 0.9), steelMat);
    leg.position.set(lx, 0.48, roomD / 2 - 0.72);
    group.add(leg);
  }

  // Iconic Glossy Bright RED Rolling Tool Chest with chrome drawer handles (screen-LEFT!)
  const chest = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.48, 0.92), toolRedMat);
  chest.position.set(8.2, 0.74, roomD / 2 - 0.76);
  group.add(chest);
  const chestTop = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.07, 0.98), darkMetalMat);
  chestTop.position.set(8.2, 1.51, roomD / 2 - 0.76);
  group.add(chestTop);
  for (let d = 0; d < 6; d++) {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.045, 0.05), chromeMat);
    handle.position.set(8.2, 0.26 + d * 0.21, roomD / 2 - 1.24);
    group.add(handle);
  }

  // Industrial metal shelving rack beside the panoramic window
  const rackX = 3.2;
  for (const rx of [rackX - 0.85, rackX + 0.85]) {
    for (const rz of [roomD / 2 - 0.35, roomD / 2 - 1.05]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.0, 0.08), steelMat);
      post.position.set(rx, 1.5, rz);
      group.add(post);
    }
  }
  for (const ry of [0.65, 1.45, 2.25, 2.95]) {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 0.76), darkMetalMat);
    deck.position.set(rackX, ry, roomD / 2 - 0.7);
    group.add(deck);
  }

  // 6. Center-Right Panoramic Industrial Window overlooking Glowing Deep-Blue Night Skyline!
  const windowFrame = new THREE.Mesh(new THREE.BoxGeometry(10.6, 5.1, 0.22), darkMetalMat);
  windowFrame.position.set(-3.1, 2.95, roomD / 2 - 0.06);
  group.add(windowFrame);

  const windowGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(10.1, 4.65),
    new THREE.MeshBasicMaterial({ map: windowTex, toneMapped: false })
  );
  windowGlass.rotation.y = Math.PI;
  windowGlass.position.set(-3.1, 2.95, roomD / 2 - 0.18);
  group.add(windowGlass);

  // Subtle floor sill / curb below the panoramic window
  const sill = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.48, 0.34), steelMat);
  sill.position.set(-3.1, 0.24, roomD / 2 - 0.22);
  group.add(sill);

  // 7. Far-Right Bay (-X wall facing +X): Glowing Hot-Magenta Neon DRIFT Sign + Rolling Cart + Showcase Car Slot!
  const driftSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.75),
    new THREE.MeshBasicMaterial({ map: driftNeonTex, transparent: true, toneMapped: false, depthWrite: false })
  );
  driftSign.rotation.y = Math.PI / 2;
  driftSign.position.set(-roomW / 2 + 0.14, 3.65, 5.2);
  group.add(driftSign);

  // Also a subtle angled back-right shutter frame under the neon sign
  const bayFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.75, 5.8), darkMetalMat);
  bayFrame.position.set(-roomW / 2 + 0.08, 1.38, 5.2);
  group.add(bayFrame);

  // Dark metallic rolling tool cart tucked beside the purple bay car
  const cart = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.25, 0.72), steelMat);
  cart.position.set(-roomW / 2 + 0.9, 0.625, 1.5);
  group.add(cart);
  for (let d = 0; d < 4; d++) {
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.56), chromeMat);
    ch.position.set(-roomW / 2 + 1.49, 0.28 + d * 0.25, 1.5);
    group.add(ch);
  }

  // Container for the real parked deep-purple sports car on the right bay!
  const showcaseCarAnchor = new THREE.Group();
  showcaseCarAnchor.position.set(-7.6, 0.0, 5.1);
  showcaseCarAnchor.rotation.y = -1.06; // angled heroically toward the center camera!
  group.add(showcaseCarAnchor);

  // 8. Dramatic Cinema Showroom Lighting (matches cool blue window + warm left bench + magenta right bay!)
  const overheadKey = new THREE.PointLight(0xf8fbff, 14.5, 28, 1.35);
  overheadKey.position.set(-0.5, 5.1, -1.6);
  group.add(overheadKey);

  const frontFill = new THREE.PointLight(0xdbeafe, 10.5, 22, 1.45);
  frontFill.position.set(-3.4, 2.5, -5.2);
  group.add(frontFill);

  const windowBounce = new THREE.PointLight(0x3b82f6, 13.0, 26, 1.4);
  windowBounce.position.set(-3.1, 3.1, 8.6);
  group.add(windowBounce);

  const benchWarm = new THREE.PointLight(0xffb86c, 9.5, 18, 1.5);
  benchWarm.position.set(6.2, 2.1, 8.4);
  group.add(benchWarm);

  const driftNeonGlow = new THREE.PointLight(0xe879f9, 13.5, 22, 1.45);
  driftNeonGlow.position.set(-9.6, 3.1, 5.2);
  group.add(driftNeonGlow);

  return {
    group,
    setAccentColor: (hex: number) => {
      accentMat.color.setHex(hex);
    },
    setVisible: (visible: boolean) => {
      group.visible = visible;
    },
    setShowcaseCar: (carGroup: THREE.Group) => {
      while (showcaseCarAnchor.children.length > 0) {
        showcaseCarAnchor.remove(showcaseCarAnchor.children[0]);
      }
      showcaseCarAnchor.add(carGroup);
    },
    dispose: () => {
      floorPBR.dispose();
      wallPBR.dispose();
      extraTextures.forEach((t) => t.dispose());
      if (floorReflector) {
        floorReflector.geometry.dispose();
        floorReflector.getRenderTarget().dispose();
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
