import * as THREE from 'three';

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function fallbackTexture(colorHex = 0x808080): THREE.DataTexture {
  const data = new Uint8Array([
    (colorHex >> 16) & 255,
    (colorHex >> 8) & 255,
    colorHex & 255,
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.needsUpdate = true;
  return tex;
}

export function createRunwayTexture(): THREE.Texture {
  const res = makeCanvas(512, 2048);
  if (!res) return fallbackTexture(0x2a2f36);
  const { canvas, ctx } = res;

  // Dark weathered asphalt
  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle asphalt grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    const v = 30 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Side edge white stripes
  ctx.fillStyle = '#e8edf2';
  ctx.fillRect(14, 0, 8, canvas.height);
  ctx.fillRect(canvas.width - 22, 0, 8, canvas.height);

  // Dashed centerline
  for (let y = 140; y < canvas.height - 140; y += 90) {
    ctx.fillRect(canvas.width / 2 - 5, y, 10, 48);
  }

  // Threshold piano keys (both ends)
  for (const baseY of [20, canvas.height - 96]) {
    for (let i = 0; i < 8; i++) {
      const x = 44 + i * 54;
      ctx.fillRect(x, baseY, 26, 72);
    }
  }

  // Runway numbers (South end facing North 360° = '36', North end facing South 180° = '18')
  ctx.save();
  ctx.fillStyle = '#eef3f8';
  ctx.font = 'bold 58px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('36', canvas.width / 2, canvas.height - 140);
  ctx.translate(canvas.width / 2, 165);
  ctx.rotate(Math.PI);
  ctx.fillText('18', 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createApronTexture(): THREE.Texture {
  const res = makeCanvas(512, 512);
  if (!res) return fallbackTexture(0x6c7278);
  const { canvas, ctx } = res;

  ctx.fillStyle = '#70767d';
  ctx.fillRect(0, 0, 512, 512);

  // Concrete expansion slab grid
  ctx.strokeStyle = '#53585e';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  for (let i = 0; i < 2000; i++) {
    const v = 95 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRokafRoundelTexture(): THREE.Texture {
  const res = makeCanvas(256, 128);
  if (!res) return fallbackTexture(0x1e40af);
  const { canvas, ctx } = res;

  ctx.clearRect(0, 0, 256, 128);

  // Flanking ROKAF blue-white-blue bars
  ctx.fillStyle = '#0e4da4';
  ctx.fillRect(10, 44, 62, 40);
  ctx.fillRect(184, 44, 62, 40);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(10, 56, 62, 16);
  ctx.fillRect(184, 56, 62, 16);

  // Center Taegeuk circle
  const cx = 128;
  const cy = 64;
  const r = 44;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Red top half
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.fillStyle = '#cd2e3a';
  ctx.fill();

  // Blue bottom half
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI);
  ctx.fillStyle = '#0047a0';
  ctx.fill();

  // Taegeuk S-curve inner lobes
  ctx.beginPath();
  ctx.arc(cx - r / 2, cy, r / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#cd2e3a';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx + r / 2, cy, r / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#0047a0';
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTaegeukgiTexture(): THREE.Texture {
  const res = makeCanvas(192, 128);
  if (!res) return fallbackTexture(0xffffff);
  const { canvas, ctx } = res;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 192, 128);

  const cx = 96;
  const cy = 64;
  const r = 28;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.fillStyle = '#cd2e3a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI);
  ctx.fillStyle = '#0047a0';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx - r / 2, cy, r / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#cd2e3a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + r / 2, cy, r / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#0047a0';
  ctx.fill();

  // Four corner trigrams (stylized)
  ctx.fillStyle = '#111111';
  const corners = [
    [32, 26, -0.6],
    [160, 26, 0.6],
    [32, 102, 0.6],
    [160, 102, -0.6],
  ];
  for (const [x, y, ang] of corners) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillRect(-14, -9, 28, 4);
    ctx.fillRect(-14, -2, 28, 4);
    ctx.fillRect(-14, 5, 28, 4);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCockpitPanelTexture(): THREE.Texture {
  const res = makeCanvas(512, 192);
  if (!res) return fallbackTexture(0x111a20);
  const { canvas, ctx } = res;

  ctx.fillStyle = '#14191e';
  ctx.fillRect(0, 0, 512, 192);

  // Subtle recessed bezel framing
  ctx.strokeStyle = '#242d36';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 504, 184);

  // 3 MFDs
  const mfds = [24, 186, 348];
  for (let idx = 0; idx < mfds.length; idx++) {
    const x = mfds[idx];
    ctx.fillStyle = '#061a14';
    ctx.fillRect(x, 22, 138, 138);
    ctx.strokeStyle = '#3f4e5c';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, 22, 138, 138);

    // MFD side push-buttons
    ctx.fillStyle = '#2d3741';
    for (let k = 0; k < 5; k++) {
      ctx.fillRect(x - 6, 36 + k * 24, 5, 10);
      ctx.fillRect(x + 139, 36 + k * 24, 5, 10);
    }

    if (idx === 1) {
      // Attitude indicator + pitch ladder
      ctx.fillStyle = '#165a8a';
      ctx.fillRect(x + 12, 34, 114, 56);
      ctx.fillStyle = '#5c3c1e';
      ctx.fillRect(x + 12, 90, 114, 56);
      ctx.strokeStyle = '#6bff9f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 16, 90);
      ctx.lineTo(x + 122, 90);
      ctx.moveTo(x + 48, 66);
      ctx.lineTo(x + 90, 66);
      ctx.moveTo(x + 48, 114);
      ctx.lineTo(x + 90, 114);
      ctx.stroke();
    } else {
      // Radar/Engine bars + sweep line
      ctx.strokeStyle = '#2cf28e';
      ctx.lineWidth = 2;
      for (let b = 0; b < 4; b++) {
        const bh = 36 + ((b * 23 + idx * 17) % 68);
        ctx.fillStyle = '#24d97c';
        ctx.fillRect(x + 18 + b * 28, 146 - bh, 16, bh);
      }
      ctx.strokeRect(x + 14, 34, 110, 116);
    }
  }

  // Warning annunciator lamps
  const lamps = ['#16a34a', '#22c55e', '#f59e0b', '#ef4444'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = lamps[i];
    ctx.fillRect(28 + i * 32, 168, 22, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createScaleBoardTexture(): THREE.Texture {
  const res = makeCanvas(512, 1024);
  if (!res) return fallbackTexture(0x203040);
  const { canvas, ctx } = res;

  ctx.fillStyle = '#13212e';
  ctx.fillRect(0, 0, 512, 1024);
  ctx.strokeStyle = '#4f7ea6';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 1008);

  // Board total height represents 6.0 meters (y = 0 at bottom, y = 6m at top)
  const pxPerMeter = 1024 / 6.0;

  ctx.fillStyle = '#a7d8ff';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('실물 1:1 스케일 비교판 (6m)', 34, 52);

  for (let m = 0.5; m <= 5.5; m += 0.5) {
    const y = 1024 - m * pxPerMeter;
    ctx.strokeStyle = m % 1 === 0 ? '#78a9d1' : '#355069';
    ctx.lineWidth = m % 1 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(488, y);
    ctx.stroke();

    if (m % 1 === 0) {
      ctx.fillStyle = '#c8e5ff';
      ctx.font = 'bold 24px monospace';
      ctx.fillText(`${m.toFixed(1)}m`, 30, y - 8);
    }
  }

  // Highlight 1.3m & 1.8m lines
  const markers: Array<[number, string, string]> = [
    [1.3, '1.3m 공군 요원', '#34d399'],
    [1.8, '1.8m 공군 요원', '#fbbf24'],
    [5.6, 'SR-71 전고 5.6m', '#f87171'],
  ];
  for (const [m, label, color] of markers) {
    const y = 1024 - m * pxPerMeter;
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(492, y);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(label, 128, Math.max(85, y - 10));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBullseyeTexture(): THREE.Texture {
  const res = makeCanvas(512, 512);
  if (!res) return fallbackTexture(0xdc2626);
  const { canvas, ctx } = res;

  ctx.fillStyle = '#c4a97d';
  ctx.fillRect(0, 0, 512, 512);

  const rings: Array<[number, string]> = [
    [245, '#e8e2d5'],
    [200, '#c73a2f'],
    [155, '#e8e2d5'],
    [110, '#c73a2f'],
    [65, '#e8e2d5'],
    [28, '#dc2626'],
  ];
  for (const [r, c] of rings) {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
  }

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(256, 12);
  ctx.lineTo(256, 500);
  ctx.moveTo(12, 256);
  ctx.lineTo(500, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export interface AircraftSkinOptions {
  baseHex: string;
  panelDelta?: number;
  seamAlpha?: number;
  corrugation?: boolean;
  weathering?: number;
  repeatX?: number;
  repeatY?: number;
}

const skinCache = new Map<string, { map: THREE.Texture; bumpMap: THREE.Texture }>();

/**
 * 항공기 외피용 패널 라인·리벳·미세 웨더링 PBR 텍스처(컬러맵 + 범프맵) 생성
 */
export function createAircraftSkinTextures(options: AircraftSkinOptions): {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
} {
  const key = JSON.stringify(options);
  const cached = skinCache.get(key);
  if (cached) return cached;

  const size = 512;
  const res = makeCanvas(size, size);
  const bumpRes = makeCanvas(size, size);

  if (!res || !bumpRes) {
    const colorInt = parseInt(options.baseHex.replace('#', ''), 16) || 0x707880;
    const out = {
      map: fallbackTexture(colorInt),
      bumpMap: fallbackTexture(0x808080),
    };
    skinCache.set(key, out);
    return out;
  }

  const { canvas, ctx } = res;
  const { canvas: bumpCanvas, ctx: bctx } = bumpRes;
  const [br, bg, bb] = hexToRgb(options.baseHex);
  const panelDelta = options.panelDelta ?? 10;
  const seamAlpha = options.seamAlpha ?? 0.38;
  const weathering = options.weathering ?? 0.35;

  ctx.fillStyle = `rgb(${br},${bg},${bb})`;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  // 패널별 미세 명도 편차 (8x8 그리드)
  const cell = 64;
  for (let gx = 0; gx < size; gx += cell) {
    for (let gy = 0; gy < size; gy += cell) {
      const seed = Math.sin(gx * 0.13 + gy * 0.37) * 43758.5453;
      const frac = seed - Math.floor(seed) - 0.5;
      const d = frac * panelDelta * 2;
      ctx.fillStyle = `rgb(${clampByte(br + d)},${clampByte(bg + d)},${clampByte(bb + d)})`;
      ctx.fillRect(gx + 1, gy + 1, cell - 2, cell - 2);
    }
  }

  // SR-71 티타늄 주름(열팽창 코루게이션) 패턴
  if (options.corrugation) {
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = 'rgba(255,255,255,0.025)';
      ctx.fillRect(x, 0, 2, size);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(x + 4, 0, 2, size);

      bctx.fillStyle = '#b4b4b4';
      bctx.fillRect(x, 0, 3, size);
      bctx.fillStyle = '#5c5c5c';
      bctx.fillRect(x + 4, 0, 3, size);
    }
  }

  // 패널 심 라인 & 리벳 도트
  ctx.strokeStyle = `rgba(12,16,22,${seamAlpha})`;
  ctx.lineWidth = 1.5;
  bctx.strokeStyle = '#383838';
  bctx.lineWidth = 2;

  for (let i = 0; i <= size; i += cell) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(i, 0);
    bctx.lineTo(i, size);
    bctx.moveTo(0, i);
    bctx.lineTo(size, i);
    bctx.stroke();

    for (let r = 8; r < size; r += 16) {
      ctx.fillStyle = `rgba(255,255,255,${seamAlpha * 0.28})`;
      ctx.fillRect(i + 4, r, 1.5, 1.5);
      ctx.fillRect(r, i + 4, 1.5, 1.5);

      bctx.fillStyle = '#a6a6a6';
      bctx.fillRect(i + 4, r, 2, 2);
      bctx.fillRect(r, i + 4, 2, 2);
    }
  }

  // 기류 방향 미세 웨더링 스트릭
  if (weathering > 0) {
    for (let i = 0; i < Math.round(140 * weathering); i++) {
      const x = (i * 73) % size;
      const y = (i * 137) % size;
      const len = 18 + ((i * 29) % 44);
      ctx.fillStyle = `rgba(15,18,22,${0.05 * weathering})`;
      ctx.fillRect(x, y, 2, len);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(options.repeatX ?? 2, options.repeatY ?? 2);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(options.repeatX ?? 2, options.repeatY ?? 2);
  bumpMap.anisotropy = 4;

  const out = { map, bumpMap };
  skinCache.set(key, out);
  return out;
}

let suitTextureCache: THREE.Texture | null = null;

/**
 * 한국 공군 비행복(Nomex) 직조 & 봉제선 텍스처
 */
export function createFlightSuitTexture(): THREE.Texture {
  if (suitTextureCache) return suitTextureCache;
  const res = makeCanvas(256, 256);
  if (!res) {
    suitTextureCache = fallbackTexture(0x4b5c45);
    return suitTextureCache;
  }
  const { canvas, ctx } = res;
  ctx.fillStyle = '#4c5e46';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 6) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, 256, 1);
  }
  for (let x = 0; x < 256; x += 6) {
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(x, 0, 1, 256);
  }
  for (let i = 0; i < 1600; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  suitTextureCache = tex;
  return tex;
}

const ordnanceCache = new Map<string, THREE.Texture>();

/**
 * 폭탄 · 미사일 스텐실 & 탄두 밴드 텍스처
 */
export function createOrdnanceTexture(
  baseHex: string,
  bandHex: string,
  label: string,
  secondBandHex?: string
): THREE.Texture {
  const key = `${baseHex}|${bandHex}|${label}|${secondBandHex ?? ''}`;
  const cached = ordnanceCache.get(key);
  if (cached) return cached;

  const res = makeCanvas(512, 256);
  if (!res) {
    const fallback = fallbackTexture(parseInt(baseHex.replace('#', ''), 16) || 0x4b593c);
    ordnanceCache.set(key, fallback);
    return fallback;
  }
  const { canvas, ctx } = res;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect((i * 89) % 512, (i * 47) % 256, 10, 2);
  }

  ctx.fillStyle = bandHex;
  ctx.fillRect(0, 44, 512, 20);
  if (secondBandHex) {
    ctx.fillStyle = secondBandHex;
    ctx.fillRect(0, 150, 512, 16);
  }

  ctx.fillStyle = 'rgba(245, 248, 250, 0.88)';
  ctx.font = 'bold 26px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, 256, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  ordnanceCache.set(key, tex);
  return tex;
}

let terrainTexCache: THREE.Texture | null = null;

/**
 * 지형 잔디 · 흙 · 들판 타일 텍스처
 */
export function createTerrainTexture(): THREE.Texture {
  if (terrainTexCache) return terrainTexCache;
  const res = makeCanvas(512, 512);
  if (!res) {
    terrainTexCache = fallbackTexture(0x4b5c42);
    return terrainTexCache;
  }
  const { canvas, ctx } = res;
  ctx.fillStyle = '#4a5c40';
  ctx.fillRect(0, 0, 512, 512);

  // Independent seeded coordinates prevent diagonal bands on the repeating tile.
  let seed = 7919;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(random()*512), y = Math.floor(random()*512);
    const w = 6 + Math.floor(random()*18), h = 6 + Math.floor(random()*18);
    ctx.fillStyle =
      i % 5 === 0
        ? 'rgba(104, 116, 72, 0.28)'
        : i % 3 === 0
        ? 'rgba(54, 72, 46, 0.25)'
        : 'rgba(84, 102, 66, 0.22)';
    ctx.fillRect(x, y, w, h);
    if (x+w > 512) ctx.fillRect(x-512, y, w, h);
    if (y+h > 512) ctx.fillRect(x, y-512, w, h);
    if (x+w > 512 && y+h > 512) ctx.fillRect(x-512, y-512, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 40);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  terrainTexCache = tex;
  return tex;
}

let grateTexCache: THREE.Texture | null = null;

/**
 * B-52 캣워크 및 탑승 계단용 타공 금속 그레이트 텍스처
 */
export function createMetalGrateTexture(): THREE.Texture {
  if (grateTexCache) return grateTexCache;
  const res = makeCanvas(128, 128);
  if (!res) {
    grateTexCache = fallbackTexture(0x3a4046);
    return grateTexCache;
  }
  const { canvas, ctx } = res;
  ctx.fillStyle = '#3a4148';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#14181c';
  for (let x = 4; x < 128; x += 16) {
    for (let y = 4; y < 128; y += 16) {
      ctx.fillRect(x, y, 9, 9);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  grateTexCache = tex;
  return tex;
}

let ju88SplinterCache: { map: THREE.Texture; bumpMap: THREE.Texture } | null = null;

/**
 * 제2차 세계대전 Ju 88A-4 RLM 70/71 스플린터 위장 도색 + 패널라인/리벳 텍스처
 */
export function createJu88SplinterTextures(): {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
} {
  if (ju88SplinterCache) return ju88SplinterCache;

  const size = 512;
  const res = makeCanvas(size, size);
  const bumpRes = makeCanvas(size, size);
  if (!res || !bumpRes) {
    ju88SplinterCache = {
      map: fallbackTexture(0x3a4738),
      bumpMap: fallbackTexture(0x808080),
    };
    return ju88SplinterCache;
  }

  const { canvas, ctx } = res;
  const { canvas: bCanvas, ctx: bctx } = bumpRes;

  // RLM 71 Dark Green 베이스
  ctx.fillStyle = '#404c39';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  // RLM 70 Black-Green 각진 스플린터 다각형 패턴
  ctx.fillStyle = '#293327';
  const polys: Array<Array<[number, number]>> = [
    [
      [0, 0],
      [210, 0],
      [145, 220],
      [0, 175],
    ],
    [
      [270, 50],
      [512, 0],
      [512, 240],
      [340, 290],
    ],
    [
      [70, 260],
      [310, 230],
      [250, 512],
      [15, 450],
    ],
    [
      [360, 340],
      [512, 310],
      [512, 512],
      [330, 512],
    ],
  ];
  for (const pts of polys) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  // 패널 라인 & 리벳
  ctx.strokeStyle = 'rgba(15, 18, 16, 0.42)';
  ctx.lineWidth = 1.5;
  bctx.strokeStyle = '#3c3c3c';
  bctx.lineWidth = 2;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(i, 0);
    bctx.lineTo(i, size);
    bctx.moveTo(0, i);
    bctx.lineTo(size, i);
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  ju88SplinterCache = { map, bumpMap };
  return ju88SplinterCache;
}

let balkenkreuzCache: THREE.Texture | null = null;

/**
 * 제2차 세계대전 항공기 기하학적 발켄크로이츠(기체 식별 십자 마킹) 텍스처
 */
export function createBalkenkreuzTexture(): THREE.Texture {
  if (balkenkreuzCache) return balkenkreuzCache;
  const res = makeCanvas(256, 256);
  if (!res) {
    balkenkreuzCache = fallbackTexture(0xffffff);
    return balkenkreuzCache;
  }
  const { canvas, ctx } = res;
  ctx.clearRect(0, 0, 256, 256);

  // 흰색 외곽 브래킷
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(92, 20, 72, 216);
  ctx.fillRect(20, 92, 216, 72);

  // 중앙 검은색 십자
  ctx.fillStyle = '#111418';
  ctx.fillRect(108, 20, 40, 216);
  ctx.fillRect(20, 108, 216, 40);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  balkenkreuzCache = tex;
  return tex;
}
