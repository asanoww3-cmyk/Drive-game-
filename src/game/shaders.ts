import * as THREE from 'three';

// Single-pass AAA Post-Processing Shader:
// Combines SSR wet road reflections, Radial Speed Motion Blur, Screen-Space micro-AO,
// Camera Lens Raindrops, Chromatic Aberration, Vignette, Film Grain, and Cinematic Color Grading.
export const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uEnabled: { value: 1.0 },
    uSSR: { value: 1.0 },
    uAO: { value: 1.0 },
    uMotionBlur: { value: 1.0 },
    uRaindrops: { value: 1.0 },
    uTunnelFade: { value: 1.0 }, // 1 outside tunnel, 0 inside tunnel
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uShadowTint: { value: new THREE.Vector3(0.9, 0.98, 1.1) },
    uHighlightTint: { value: new THREE.Vector3(1.08, 1.01, 0.92) },
    uContrast: { value: 1.12 },
    uSaturation: { value: 1.16 },
    uBrightness: { value: 0.01 },
    uVignette: { value: 0.36 },
    uChromatic: { value: 0.0012 },
    uSpeedBlur: { value: 0.0 },
    uHeat: { value: 0.0 },
    uFlare: { value: 1.0 },
    uDof: { value: 0.0 },
    uGrain: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uEnabled;
    uniform float uSSR;
    uniform float uAO;
    uniform float uMotionBlur;
    uniform float uRaindrops;
    uniform float uTunnelFade;
    uniform vec2 uResolution;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uBrightness;
    uniform float uVignette;
    uniform float uChromatic;
    uniform float uSpeedBlur;
    uniform float uHeat;
    uniform float uFlare;
    uniform float uDof;
    uniform float uGrain;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    // Ultra-subtle rare lens moisture droplets (tiny, transparent, never distracting)
    vec3 lensDroplet(vec2 uv, float t, float scale) {
      float aspect = uResolution.x / max(1.0, uResolution.y);
      vec2 p = vec2(uv.x * aspect, uv.y) * scale;
      p.y += t * 0.14;
      vec2 id = floor(p);
      float n = rand(id);
      if (n < 0.90) return vec3(0.0);

      vec2 gv = fract(p) - 0.5;
      float dropSpeed = 0.14 + fract(n * 13.7) * 0.22;
      float fall = fract(t * dropSpeed + n * 29.1);
      float xJit = sin(fall * 6.2831 + n * 19.0) * 0.025 + (fract(n * 7.3) - 0.5) * 0.55;
      float dropY = 0.40 - fall * 0.80;

      vec2 d = gv - vec2(xJit, dropY);
      float r = length(d * vec2(1.0, 0.86));
      float head = smoothstep(0.036, 0.008, r);
      float rim = smoothstep(0.042, 0.028, r) - smoothstep(0.028, 0.012, r);

      vec2 normalOff = (d / max(r, 0.01)) * (head * 0.0036);
      float spec = max(0.0, dot(normalize(d + vec2(0.0001)), normalize(vec2(0.3, 0.9)))) * head * 0.24 + rim * 0.09;
      return vec3(normalOff, spec);
    }

    void main() {
      vec2 uv = vUv;

      // 1. Subtle crisp camera lens moisture (fades out inside dry tunnels!)
      float dropSpec = 0.0;
      if (uRaindrops > 0.5 && uTunnelFade > 0.05) {
        vec3 d = lensDroplet(uv, uTime, 15.0);
        uv = clamp(uv + d.xy * uTunnelFade, 0.001, 0.999);
        dropSpec = d.z * uTunnelFade;
      }

      // 1B. Subtle exhaust heat shimmer when boosting at high speed
      if (uHeat > 0.02) {
        float hMask = smoothstep(0.42, 0.14, uv.y) * smoothstep(0.30, 0.0, abs(uv.x - 0.5));
        float wave = sin(uv.y * 92.0 - uTime * 28.0 + uv.x * 24.0) * 0.0018 * uHeat * hMask;
        uv = clamp(uv + vec2(wave, 0.0), 0.001, 0.999);
      }

      vec2 center = uv - 0.5;
      float dist = length(center);

      // 2. Speed-driven radial motion blur (3 lightweight taps) + subtle horizon DoF
      vec3 baseColor;
      float dofBlur = uDof * smoothstep(0.68, 0.95, uv.y) * 0.0014;
      float blurAmt = uMotionBlur * clamp(uSpeedBlur - 0.25, 0.0, 1.2) * 0.0075 * dist + dofBlur;
      if (blurAmt > 0.0004) {
        vec2 dir = (uMotionBlur > 0.5 && uSpeedBlur > 0.24) ? center * blurAmt : vec2(blurAmt, blurAmt * 0.55);
        vec3 c0 = texture2D(tDiffuse, clamp(uv - dir, 0.001, 0.999)).rgb;
        vec3 c1 = texture2D(tDiffuse, uv).rgb;
        vec3 c2 = texture2D(tDiffuse, clamp(uv + dir, 0.001, 0.999)).rgb;
        baseColor = c0 * 0.24 + c1 * 0.52 + c2 * 0.24;
      } else {
        baseColor = texture2D(tDiffuse, uv).rgb;
      }

      // 3. Subtle chromatic aberration on outer edges at high speed / nitro
      float ca = uChromatic * (0.22 + uSpeedBlur * 1.9) * dist * dist;
      if (uEnabled > 0.5 && ca > 0.00022) {
        float r = texture2D(tDiffuse, clamp(uv + center * ca, 0.001, 0.999)).r;
        float b = texture2D(tDiffuse, clamp(uv - center * ca, 0.001, 0.999)).b;
        baseColor.r = mix(baseColor.r, r, 0.52);
        baseColor.b = mix(baseColor.b, b, 0.52);
      }

      // 3B. Subtle Anamorphic horizontal lens flare streak from bright lights
      if (uEnabled > 0.5 && uFlare > 0.05) {
        vec2 fx = vec2(0.014, 0.0);
        vec3 f1 = texture2D(tDiffuse, clamp(uv + fx, 0.001, 0.999)).rgb;
        vec3 f2 = texture2D(tDiffuse, clamp(uv - fx, 0.001, 0.999)).rgb;
        vec3 fPeak = max(f1, f2);
        float fLuma = dot(fPeak, vec3(0.2126, 0.7152, 0.0722));
        float fMask = smoothstep(0.82, 1.38, fLuma);
        baseColor += vec3(0.68, 0.84, 1.0) * fMask * 0.095 * uFlare;
      }

      // 4. Strong Cinematic SSR Wet-Asphalt Vertical Reflection Streak on lower road half
      if (uSSR > 0.5 && uv.y < 0.46) {
        float roadMask = smoothstep(0.46, 0.04, uv.y) * smoothstep(0.0, 0.16, 0.5 - abs(uv.x - 0.5));
        float mirrorY = clamp(0.47 + (0.46 - uv.y) * 0.90, 0.45, 0.96);
        float ripple = sin(uv.x * 118.0 + uTime * 3.1) * 0.0032;
        vec3 ssrColA = texture2D(tDiffuse, vec2(clamp(uv.x + ripple, 0.001, 0.999), mirrorY)).rgb;
        vec3 ssrColB = texture2D(tDiffuse, vec2(clamp(uv.x - ripple * 0.6, 0.001, 0.999), clamp(mirrorY - 0.04, 0.45, 0.96))).rgb;
        vec3 ssrCol = ssrColA * 0.62 + ssrColB * 0.38;
        float ssrLuma = dot(ssrCol, vec3(0.2126, 0.7152, 0.0722));
        float highlightGate = smoothstep(0.18, 0.78, ssrLuma);
        baseColor += ssrCol * highlightGate * roadMask * 0.48;
      }

      // 5. Fast micro-Ambient Occlusion + clean 4-tap FXAA-lite edge smoothing
      if (uSpeedBlur < 0.85) {
        vec2 texel = 1.0 / max(uResolution, vec2(1.0));
        vec3 nN = texture2D(tDiffuse, clamp(uv + vec2(0.0, texel.y), 0.001, 0.999)).rgb;
        vec3 nS = texture2D(tDiffuse, clamp(uv - vec2(0.0, texel.y), 0.001, 0.999)).rgb;
        vec3 nE = texture2D(tDiffuse, clamp(uv + vec2(texel.x, 0.0), 0.001, 0.999)).rgb;
        vec3 nW = texture2D(tDiffuse, clamp(uv - vec2(texel.x, 0.0), 0.001, 0.999)).rgb;
        vec3 avg = (nN + nS + nE + nW) * 0.25;
        vec3 lumaW = vec3(0.2126, 0.7152, 0.0722);
        float cLuma = dot(baseColor, lumaW);
        float lN = dot(nN, lumaW);
        float lS = dot(nS, lumaW);
        float lE = dot(nE, lumaW);
        float lW = dot(nW, lumaW);
        float lRange = max(max(lN, lS), max(lE, max(lW, cLuma))) - min(min(lN, lS), min(lE, min(lW, cLuma)));
        if (lRange > 0.09) {
          float blend = clamp((lRange - 0.09) * 1.15, 0.0, 0.42);
          baseColor = mix(baseColor, avg, blend);
        }
        if (uAO > 0.5) {
          float avgLuma = (lN + lS + lE + lW) * 0.25;
          float crease = clamp((avgLuma - cLuma) * 1.8, 0.0, 0.16);
          baseColor *= (1.0 - crease);
        }
      }

      // Crisp micro glint on top rim of lens droplets
      if (dropSpec > 0.01) {
        baseColor += vec3(0.76, 0.88, 1.0) * dropSpec * 0.22;
      }

      if (uEnabled < 0.5) {
        gl_FragColor = vec4(max(baseColor, vec3(0.0)), 1.0);
        return;
      }

      vec3 col = max(baseColor, vec3(0.0));

      // 6. Gentle ACES-style highlight shoulder rolloff + Cinematic Color Grading
      col = col / (col + vec3(1.18)) * 1.48;
      col += vec3(uBrightness);
      col = (col - 0.5) * uContrast + 0.5;
      col = clamp(col, 0.0, 1.35);

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = smoothstep(0.55, 0.0, luma);
      float highMask = smoothstep(0.35, 1.0, luma);
      col *= mix(vec3(1.0), uShadowTint, shadowMask * 0.82);
      col *= mix(vec3(1.0), uHighlightTint, highMask * 0.72);

      float gradedLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(gradedLuma), col, uSaturation);

      // Vignette tightening slightly with speed
      float vig = smoothstep(0.95, 0.26, dist * (1.12 + uSpeedBlur * 0.2));
      col *= mix(1.0 - uVignette, 1.0, vig);

      // Ultra-fine pixel-native film grain (zero chunky squares!)
      if (uGrain > 0.01) {
        float grain = (rand(floor(uv * uResolution) + fract(uTime * 0.7) * 17.0) - 0.5) * 0.004 * uGrain;
        col += grain;
      }

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

// GPU-animated soft, tiny, transparent textured Tokyo drizzle shader
// Uses NormalBlending + feathered droplet texture so rain looks delicate and never distracting.
export function createRainShaderMaterial(rainTexture: THREE.CanvasTexture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDrop: { value: rainTexture },
      uTime: { value: 0 },
      uScrollZ: { value: 0 },
      uSpeedMs: { value: 12 },
      uTunnelZ: { value: -180 },
      uTunnelHalfLen: { value: 40 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;  // instanced base position (x, y, z)
      attribute vec3 aSeed;    // x: fall speed, y: size scale, z: opacity/warmth
      uniform float uTime;
      uniform float uScrollZ;
      uniform float uSpeedMs;
      uniform float uTunnelZ;
      uniform float uTunnelHalfLen;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vWarm;

      void main() {
        vUv = uv;
        float volumeH = 18.0;
        float volumeZ = 82.0; // [-68 .. +14]

        float fallSpeed = 16.0 + aSeed.x * 7.0;
        float cx = aOffset.x;
        float cy = mod(aOffset.y - uTime * fallSpeed, volumeH);
        float cz = mod(aOffset.z + uScrollZ + 68.0, volumeZ) - 68.0;

        // Smooth distance & edge fade (tiny delicate drizzle, never harsh near camera)
        float distFade = smoothstep(-68.0, -40.0, cz) * smoothstep(14.0, -1.5, cz);
        float heightFade = smoothstep(volumeH, volumeH - 3.5, cy) * smoothstep(0.0, 0.6, cy);
        float inTunnelZ = step(abs(cz - uTunnelZ), uTunnelHalfLen + 2.0);
        float inTunnelX = step(abs(cx), 8.2);
        float inTunnelY = step(cy, 6.9);
        float tunnelMask = 1.0 - inTunnelZ * inTunnelX * inTunnelY;

        vAlpha = distFade * heightFade * tunnelMask * (0.20 + aSeed.z * 0.22);
        vWarm = step(0.72, aSeed.z);

        // Crisp slender rain streaks elongated with speed (matches wet night cinema rain!)
        float wScale = 0.65 + aSeed.y * 0.45;
        float hScale = (0.95 + aSeed.y * 0.75) * (1.0 + uSpeedMs * 0.022);
        vec3 local = vec3(position.x * wScale, position.y * hScale, 0.0);

        // Dynamic wind & speed diagonal slant
        local.x += local.y * 0.14;
        vec3 worldPos = vec3(cx, cy, cz) + local;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDrop;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vWarm;

      void main() {
        vec4 tex = texture2D(tDrop, vUv);
        float a = tex.a * vAlpha;
        if (a < 0.01) discard;
        vec3 col = mix(vec3(0.78, 0.87, 0.98), vec3(1.0, 0.91, 0.78), vWarm);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

// Volumetric light cone shader (additive, soft Fresnel edge + longitudinal fade + rain mist)
export function createVolumetricConeMaterial(
  colorHex: number,
  opacity: number,
  fadePower = 1.6
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uFadePower: { value: fadePower },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uFadePower;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float ndotv = abs(dot(normalize(vNormalView), viewDir));
        float edgeFade = pow(ndotv, 2.65);
        float along = pow(clamp(vUv.y, 0.0, 1.0), uFadePower);
        float tipSoft = smoothstep(1.0, 0.80, vUv.y);
        float mist = 0.88 + 0.12 * sin(vUv.y * 14.0 - uTime * 3.2 + vUv.x * 6.2831);
        float alpha = edgeFade * along * tipSoft * mist * uOpacity;
        gl_FragColor = vec4(uColor * alpha * 0.78, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

// Sky gradient dome shader with Tokyo horizon light pollution glow
export function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTopColor: { value: new THREE.Color(0x040711) },
      uHorizonColor: { value: new THREE.Color(0x142442) },
      uGlowColor: { value: new THREE.Color(0x1f3a68) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGlowColor;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.58));
        float band = exp(-pow(h * 5.2, 2.0));
        sky += uGlowColor * band * 0.72;
        float fwd = max(0.0, dot(normalize(vec2(vWorldDir.x, vWorldDir.z)), vec2(0.0, -1.0)));
        sky += uGlowColor * pow(fwd, 5.0) * band * 0.62;

        // Crisp HDR moon disc & atmospheric halo high above the Tokyo skyline
        vec3 moonDir = normalize(vec3(-0.32, 0.42, -0.85));
        float md = max(0.0, dot(vWorldDir, moonDir));
        sky += vec3(0.76, 0.88, 1.0) * (pow(md, 26.0) * 0.48 + pow(md, 900.0) * 2.4);

        // Subtle crisp starfield peeking through high night zenith
        if (vWorldDir.y > 0.24) {
          vec2 starUv = floor(vWorldDir.xz / max(0.25, vWorldDir.y) * 90.0);
          float sn = hash(starUv);
          if (sn > 0.9965) {
            sky += vec3(0.82, 0.9, 1.0) * smoothstep(0.24, 0.65, h) * 0.7;
          }
        }

        // Layered volumetric drifting Tokyo clouds under-lit by city skyglow
        if (vWorldDir.y > 0.02) {
          vec2 cloudUv = vWorldDir.xz / (vWorldDir.y + 0.16) * 1.3 + vec2(uTime * 0.007, uTime * 0.014);
          float c1 = noise(cloudUv * 1.8) * 0.55 + noise(cloudUv * 4.2 + 3.1) * 0.30 + noise(cloudUv * 8.5) * 0.15;
          float cloudMask = smoothstep(0.42, 0.86, c1) * (1.0 - smoothstep(0.06, 0.82, h));
          vec3 cloudTint = mix(uGlowColor * 1.15, vec3(0.55, 0.24, 0.42), smoothstep(0.25, 0.65, noise(cloudUv * 1.1)));
          sky += cloudTint * cloudMask * 0.32;
        }
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}
