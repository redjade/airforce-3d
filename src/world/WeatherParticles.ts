import * as THREE from 'three';
import type { EnvironmentState } from './EnvironmentCycle';

function createSnowflakeTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.55, 'rgba(235, 245, 255, 0.75)');
  grad.addColorStop(1, 'rgba(220, 235, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function wrapCoord(val: number, center: number, halfSpan: number): number {
  const span = halfSpan * 2;
  return center + ((((val - center + halfSpan) % span) + span) % span) - halfSpan;
}

/**
 * 단일 드로우콜 기반 모바일 친화 빗줄기(LineSegments) & 눈송이(Points) 강수 시스템
 */
export class WeatherParticles {
  public readonly group = new THREE.Group();

  private readonly rainCount: number;
  private readonly snowCount: number;

  private readonly rainBoxHalfW = 45;
  private readonly rainBoxHalfH = 26;
  private readonly snowBoxHalfW = 47.5;
  private readonly snowBoxHalfH = 26;

  private readonly rainHeads: Float32Array;
  private readonly rainLinePositions: Float32Array;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly rainLines: THREE.LineSegments;

  private readonly snowPositions: Float32Array;
  private readonly snowPhase: Float32Array;
  private readonly snowGeo: THREE.BufferGeometry;
  private readonly snowMat: THREE.PointsMaterial;
  private readonly snowPoints: THREE.Points;
  private readonly snowTex: THREE.Texture | null;

  private initializedCenter = false;
  private lastCamPos = new THREE.Vector3();

  constructor(isCoarse = false) {
    this.rainCount = isCoarse ? 600 : 1100;
    this.snowCount = isCoarse ? 700 : 1300;

    // 1. 빗줄기 (단일 LineSegments 드로우콜)
    this.rainHeads = new Float32Array(this.rainCount * 3);
    this.rainLinePositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainHeads[i * 3] = (Math.random() * 2 - 1) * this.rainBoxHalfW;
      this.rainHeads[i * 3 + 1] = (Math.random() * 2 - 1) * this.rainBoxHalfH;
      this.rainHeads[i * 3 + 2] = (Math.random() * 2 - 1) * this.rainBoxHalfW;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.rainLinePositions, 3)
    );
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xc2d8ee,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;

    // 2. 눈송이 (단일 Points 드로우콜)
    this.snowPositions = new Float32Array(this.snowCount * 3);
    this.snowPhase = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] = (Math.random() * 2 - 1) * this.snowBoxHalfW;
      this.snowPositions[i * 3 + 1] = (Math.random() * 2 - 1) * this.snowBoxHalfH;
      this.snowPositions[i * 3 + 2] = (Math.random() * 2 - 1) * this.snowBoxHalfW;
      this.snowPhase[i] = Math.random() * Math.PI * 2;
    }
    this.snowGeo = new THREE.BufferGeometry();
    this.snowGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.snowPositions, 3)
    );
    this.snowTex = createSnowflakeTexture();
    this.snowMat = new THREE.PointsMaterial({
      color: 0xf4f9ff,
      ...(this.snowTex ? { map: this.snowTex } : {}),
      size: isCoarse ? 0.28 : 0.24,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(this.snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;

    this.group.add(this.rainLines, this.snowPoints);
  }

  public rebase(shiftX: number, shiftZ: number): void {
    if (!this.initializedCenter) return;
    this.lastCamPos.x += shiftX;
    this.lastCamPos.z += shiftZ;
    for (let i = 0; i < this.rainCount; i++) {
      this.rainHeads[i * 3] += shiftX;
      this.rainHeads[i * 3 + 2] += shiftZ;
    }
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] += shiftX;
      this.snowPositions[i * 3 + 2] += shiftZ;
    }
  }

  public update(
    dt: number,
    cameraPos: THREE.Vector3,
    env: EnvironmentState,
    timeSec: number
  ): void {
    if (!this.initializedCenter) {
      this.scatterAround(cameraPos);
      this.initializedCenter = true;
      this.lastCamPos.copy(cameraPos);
    } else if (cameraPos.distanceTo(this.lastCamPos) > 120) {
      this.scatterAround(cameraPos);
    }
    this.lastCamPos.copy(cameraPos);

    // 구름층 상단(3.8km~5.6km) 이상에서는 비/눈이 자연 소멸
    const altT = THREE.MathUtils.clamp((cameraPos.y - 3800) / (5600 - 3800), 0, 1);
    const altFade = 1 - altT * altT * (3 - 2 * altT);

    // 비 업데이트
    const effectiveRain = env.rainIntensity * altFade;
    if (effectiveRain < 0.02) {
      this.rainLines.visible = false;
    } else {
      this.rainLines.visible = true;
      const lum = 0.35 + 0.55 * env.dayFactor;
      this.rainMat.color.setRGB(0.76 * lum, 0.85 * lum, 0.96 * lum);
      this.rainMat.opacity = 0.54 * effectiveRain;

      const activeDrops = Math.max(40, Math.floor(this.rainCount * effectiveRain));
      this.rainGeo.setDrawRange(0, activeDrops * 2);

      const windVx = 2.5;
      const fallVy = -28.0;
      const streakX = -0.075;
      const streakY = 0.85;
      const camX = cameraPos.x;
      const camY = cameraPos.y;
      const camZ = cameraPos.z;

      for (let i = 0; i < activeDrops; i++) {
        const b3 = i * 3;
        let x = wrapCoord(this.rainHeads[b3] + windVx * dt, camX, this.rainBoxHalfW);
        let y = wrapCoord(this.rainHeads[b3 + 1] + fallVy * dt, camY, this.rainBoxHalfH);
        let z = wrapCoord(this.rainHeads[b3 + 2], camZ, this.rainBoxHalfW);

        this.rainHeads[b3] = x;
        this.rainHeads[b3 + 1] = y;
        this.rainHeads[b3 + 2] = z;

        const b6 = i * 6;
        this.rainLinePositions[b6] = x;
        this.rainLinePositions[b6 + 1] = y;
        this.rainLinePositions[b6 + 2] = z;
        this.rainLinePositions[b6 + 3] = x + streakX;
        this.rainLinePositions[b6 + 4] = y + streakY;
        this.rainLinePositions[b6 + 5] = z;
      }
      const attr = this.rainGeo.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }

    // 눈 업데이트
    const effectiveSnow = env.snowIntensity * altFade;
    if (effectiveSnow < 0.02) {
      this.snowPoints.visible = false;
    } else {
      this.snowPoints.visible = true;
      const lum = 0.42 + 0.55 * env.dayFactor;
      this.snowMat.color.setRGB(0.95 * lum, 0.97 * lum, 1.0 * lum);
      this.snowMat.opacity = 0.88 * effectiveSnow;

      const activeFlakes = Math.max(50, Math.floor(this.snowCount * effectiveSnow));
      this.snowGeo.setDrawRange(0, activeFlakes);

      const fallVy = -2.3;
      const camX = cameraPos.x;
      const camY = cameraPos.y;
      const camZ = cameraPos.z;

      for (let i = 0; i < activeFlakes; i++) {
        const b3 = i * 3;
        const ph = this.snowPhase[i];
        const swayX = Math.sin(timeSec * 1.4 + ph) * 1.1;
        const swayZ = Math.cos(timeSec * 1.1 + ph * 1.3) * 0.7;

        const x = wrapCoord(this.snowPositions[b3] + swayX * dt, camX, this.snowBoxHalfW);
        const y = wrapCoord(this.snowPositions[b3 + 1] + fallVy * dt, camY, this.snowBoxHalfH);
        const z = wrapCoord(this.snowPositions[b3 + 2] + swayZ * dt, camZ, this.snowBoxHalfW);

        this.snowPositions[b3] = x;
        this.snowPositions[b3 + 1] = y;
        this.snowPositions[b3 + 2] = z;
      }
      const attr = this.snowGeo.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }
  }

  private scatterAround(center: THREE.Vector3): void {
    for (let i = 0; i < this.rainCount; i++) {
      this.rainHeads[i * 3] = center.x + (Math.random() * 2 - 1) * this.rainBoxHalfW;
      this.rainHeads[i * 3 + 1] = center.y + (Math.random() * 2 - 1) * this.rainBoxHalfH;
      this.rainHeads[i * 3 + 2] = center.z + (Math.random() * 2 - 1) * this.rainBoxHalfW;
    }
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] = center.x + (Math.random() * 2 - 1) * this.snowBoxHalfW;
      this.snowPositions[i * 3 + 1] = center.y + (Math.random() * 2 - 1) * this.snowBoxHalfH;
      this.snowPositions[i * 3 + 2] = center.z + (Math.random() * 2 - 1) * this.snowBoxHalfW;
    }
  }

  public dispose(): void {
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.snowGeo.dispose();
    this.snowMat.dispose();
    this.snowTex?.dispose();
  }
}
