import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../../data/aircraftSpecs';
import type {
  AircraftId,
  CombatSnapshot,
  ControlState,
  FlightTelemetry,
} from '../../types';

export type CockpitVariant = 'modern_jet' | 'early_jet' | 'prop_fighter' | 'heavy_cockpit';

export function resolveCockpitVariant(id: AircraftId): CockpitVariant {
  if (id === 'f16' || id === 'f15' || id === 'sr71' || id === 'f22' || id === 'a10') return 'modern_jet';
  if (id === 'f86' || id === 'f80') return 'early_jet';
  if (id === 'p51d') return 'prop_fighter';
  return 'heavy_cockpit';
}

/**
 * 1인칭 조종석 탑승 시 조종사 눈(cockpitEyeAnchor)을 원점으로 배치되는
 * 3D 파일럿 콕핏 인테리어(캐노피 프레임 · 글레어쉴드 · HUD/K-14 조준경 · MFD/계기판 · 가동 스틱/스로틀).
 */
export class CockpitRig {
  public readonly root = new THREE.Group();

  private currentVariant: CockpitVariant = 'modern_jet';
  private readonly variantGroups: Record<CockpitVariant, THREE.Group>;
  private readonly stickPivot = new THREE.Group();
  private readonly throttlePivot = new THREE.Group();
  private readonly hudGlassMat: THREE.MeshBasicMaterial;
  private readonly mfdCanvas: HTMLCanvasElement | null = null;
  private readonly mfdCtx: CanvasRenderingContext2D | null = null;
  private readonly mfdTex: THREE.CanvasTexture | null = null;
  private panelRedrawAccum = 0;

  constructor() {
    this.root.visible = false;

    this.hudGlassMat = new THREE.MeshBasicMaterial({
      color: 0x38f297,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // 실시간 동적 계기판 / MFD 캔버스 텍스처 (Headless 안전 가드)
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        this.mfdCanvas = canvas;
        this.mfdCtx = ctx;
        this.mfdTex = new THREE.CanvasTexture(canvas);
        this.mfdTex.colorSpace = THREE.SRGBColorSpace;
        this.drawPanel(null, null, null, 'modern_jet');
      }
    }

    this.variantGroups = {
      modern_jet: this.buildModernJetCockpit(),
      early_jet: this.buildEarlyJetCockpit(),
      prop_fighter: this.buildPropFighterCockpit(),
      heavy_cockpit: this.buildHeavyCockpit(),
    };

    for (const key of Object.keys(this.variantGroups) as CockpitVariant[]) {
      this.variantGroups[key].visible = key === this.currentVariant;
      this.root.add(this.variantGroups[key]);
    }

    this.buildInteractiveControls();
    this.root.add(this.stickPivot, this.throttlePivot);
  }

  private createPanelScreen(width: number, height: number): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      map: this.mfdTex ?? null,
      color: this.mfdTex ? 0xffffff : 0x102a2e,
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  }

  private buildModernJetCockpit(): THREE.Group {
    const g = new THREE.Group();
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e252d, roughness: 0.78, metalness: 0.2 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x12171d, roughness: 0.52, metalness: 0.55 });
    const padMat = new THREE.MeshStandardMaterial({ color: 0x2f3742, roughness: 0.85 });

    // 전방 글레어쉴드(Glare shield) & 계기반 코밍
    const coaming = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.34), darkMat);
    coaming.position.set(0, -0.31, -0.58);
    coaming.rotation.x = 0.14;
    g.add(coaming);

    const screen = this.createPanelScreen(0.58, 0.22);
    screen.position.set(0, -0.39, -0.51);
    screen.rotation.x = -0.22;
    g.add(screen);

    // 콜리메이트 HUD combiner 유리 & 이중 프레임 암
    const hudFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.24, 0.02), frameMat);
    hudFrameL.position.set(-0.14, -0.1, -0.52);
    hudFrameL.rotation.x = -0.34;
    const hudFrameR = hudFrameL.clone();
    hudFrameR.position.x = 0.14;
    const hudTopBar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.014, 0.02), frameMat);
    hudTopBar.position.set(0, 0.01, -0.56);

    const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.21), this.hudGlassMat);
    hudGlass.position.set(0, -0.09, -0.53);
    hudGlass.rotation.x = -0.34;
    const hudReticle = this.buildCollimatedHudReticle();
    hudReticle.position.set(0, -0.09, -0.525);
    hudReticle.rotation.x = -0.34;
    g.add(hudFrameL, hudFrameR, hudTopBar, hudGlass, hudReticle);

    // 버블 캐노피 전방 아치 & 좌우 실(Sill) 레일
    const bowCurve = new THREE.TorusGeometry(0.45, 0.019, 8, 28, Math.PI * 1.05);
    const bow = new THREE.Mesh(bowCurve, frameMat);
    bow.position.set(0, -0.04, -0.38);
    bow.rotation.z = -Math.PI * 0.025;
    g.add(bow);

    for (const side of [-1, 1]) {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.96), padMat);
      sill.position.set(side * 0.39, -0.26, -0.22);
      const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.85), darkMat);
      consoleBox.position.set(side * 0.36, -0.44, -0.25);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.042, 0.02), frameMat);
      mirror.position.set(side * 0.28, 0.21, -0.39);
      mirror.rotation.y = side * -0.4;
      g.add(sill, consoleBox, mirror);
    }

    return g;
  }

  private buildEarlyJetCockpit(): THREE.Group {
    const g = new THREE.Group();
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x22282e, roughness: 0.78 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x171b20, roughness: 0.48, metalness: 0.5 });

    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.36), darkMat);
    dash.position.set(0, -0.32, -0.56);
    const screen = this.createPanelScreen(0.56, 0.22);
    screen.position.set(0, -0.38, -0.48);
    screen.rotation.x = -0.18;
    g.add(dash, screen);

    // K-14 자이로 광학 조준경
    const sightBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 0.12, 10), frameMat);
    sightBody.rotation.x = Math.PI / 2;
    sightBody.position.set(0, -0.21, -0.54);
    const sightGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.12), this.hudGlassMat);
    sightGlass.position.set(0, -0.1, -0.54);
    sightGlass.rotation.x = -0.32;
    const pip = new THREE.Mesh(
      new THREE.RingGeometry(0.024, 0.028, 16),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide })
    );
    pip.position.set(0, -0.095, -0.535);
    g.add(sightBody, sightGlass, pip);

    // 각진 전방 방탄 윈드실드 스트럿
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.024, 8, 22, Math.PI), frameMat);
    arch.position.set(0, -0.04, -0.42);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.44, 6), frameMat);
      strut.position.set(side * 0.24, 0.04, -0.54);
      strut.rotation.z = side * 0.34;
      strut.rotation.x = 0.42;
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.9), frameMat);
      sill.position.set(side * 0.37, -0.26, -0.22);
      g.add(strut, sill);
    }
    return g;
  }

  private buildPropFighterCockpit(): THREE.Group {
    const g = new THREE.Group();
    const greenCockpitMat = new THREE.MeshStandardMaterial({ color: 0x354434, roughness: 0.78 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1b2024, roughness: 0.55, metalness: 0.4 });

    const coaming = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.36), frameMat);
    coaming.position.set(0, -0.32, -0.54);
    const screen = this.createPanelScreen(0.54, 0.22);
    screen.position.set(0, -0.38, -0.47);
    screen.rotation.x = -0.18;
    g.add(coaming, screen);

    // 레플렉터 광학 조준경
    const reflector = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.11), this.hudGlassMat);
    reflector.position.set(0, -0.1, -0.52);
    reflector.rotation.x = -0.36;
    const pip = new THREE.Mesh(
      new THREE.RingGeometry(0.02, 0.024, 16),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide })
    );
    pip.position.set(0, -0.1, -0.515);
    g.add(reflector, pip);

    // 아치형 방탄 유리 프레임 rails
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.46, 6), frameMat);
      strut.position.set(side * 0.22, 0.03, -0.52);
      strut.rotation.z = side * 0.28;
      strut.rotation.x = 0.46;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.92), greenCockpitMat);
      rail.position.set(side * 0.35, -0.25, -0.2);
      g.add(strut, rail);
    }
    const topBow = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.02, 8, 22, Math.PI), frameMat);
    topBow.position.set(0, -0.02, -0.38);
    g.add(topBow);
    return g;
  }

  private buildHeavyCockpit(): THREE.Group {
    const g = new THREE.Group();
    const cockpitMat = new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.78 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x161b20, roughness: 0.55, metalness: 0.35 });

    // 넓은 다중 계기판 코밍 & 상부 오버헤드 패널
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.18, 0.42), cockpitMat);
    dash.position.set(0.1, -0.33, -0.64);
    const screen = this.createPanelScreen(0.76, 0.24);
    screen.position.set(0, -0.37, -0.53);
    screen.rotation.x = -0.2;
    const overhead = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.38), cockpitMat);
    overhead.position.set(0.1, 0.36, -0.45);
    g.add(dash, screen, overhead);

    // 전면 중앙·좌측 조종석 창틀 기둥(시야 가림 없이 우측/상단 창틀 구획만 표현)
    for (const px of [-0.52, -0.24, 0.28, 0.62]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.68, 0.036), frameMat);
      pillar.position.set(px, 0.02, -0.62);
      pillar.rotation.x = -0.32;
      g.add(pillar);
    }
    const sillBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.04, 0.04), frameMat);
    sillBar.position.set(0.06, -0.25, -0.68);
    g.add(sillBar);

    const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.16), this.hudGlassMat);
    hudGlass.position.set(0, -0.11, -0.58);
    hudGlass.rotation.x = -0.3;
    g.add(hudGlass);

    return g;
  }

  private buildCollimatedHudReticle(): THREE.Group {
    const g = new THREE.Group();
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.034, 0.038, 24), reticleMat);
    const topTick = new THREE.Mesh(new THREE.PlaneGeometry(0.004, 0.022), reticleMat);
    topTick.position.y = 0.048;
    const leftTick = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.004), reticleMat);
    leftTick.position.x = -0.052;
    const rightTick = leftTick.clone();
    rightTick.position.x = 0.052;
    g.add(ring, topTick, leftTick, rightTick);
    return g;
  }

  private buildInteractiveControls(): void {
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.45, metalness: 0.6 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.72 });
    const triggerMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });

    // 조종간 (Stick)
    this.stickPivot.position.set(0, -0.58, -0.36);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.22, 8), darkSteel);
    shaft.position.y = 0.11;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.055), gripMat);
    grip.position.set(0, 0.23, 0.01);
    const fireBtn = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), triggerMat);
    fireBtn.position.set(0, 0.26, 0.035);
    this.stickPivot.add(shaft, grip, fireBtn);

    // 좌측 스로틀 레버
    this.throttlePivot.position.set(-0.29, -0.44, -0.4);
    const leverArm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.13, 0.024), darkSteel);
    leverArm.position.y = 0.065;
    const leverGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.075, 10), gripMat);
    leverGrip.rotation.z = Math.PI / 2;
    leverGrip.position.set(0.02, 0.13, 0);
    this.throttlePivot.add(leverArm, leverGrip);
  }

  private drawPanel(
    telemetry: FlightTelemetry | null,
    combat: CombatSnapshot | null,
    aircraftId: AircraftId | null,
    variant: CockpitVariant,
    label = AIRCRAFT_SPECS[aircraftId ?? 'c130'].shortName
  ): void {
    if (!this.mfdCtx || !this.mfdCanvas || !this.mfdTex) return;
    const ctx = this.mfdCtx;
    const w = this.mfdCanvas.width;
    const h = this.mfdCanvas.height;

    ctx.fillStyle = variant === 'modern_jet' ? '#07131a' : '#121518';
    ctx.fillRect(0, 0, w, h);

    if (aircraftId === 'f16' || aircraftId === 'f15' || aircraftId === 'c130' || aircraftId === 'b52') {
      ctx.fillStyle = '#092838';
      ctx.fillRect(4, 3, w - 8, 18);
      ctx.fillStyle = '#81f4ed';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(label + '   |   FLIGHT     NAV     SYS', 16, 17);
      ctx.fillText(Math.round(telemetry?.altitudeM ?? 0) + ' M', 412, 17);
    }
    // 좌측 MFD / PFD 자세 지시계
    const pitchPx = (telemetry?.pitchDeg ?? 0) * 1.4;
    const rollRad = ((telemetry?.rollDeg ?? 0) * Math.PI) / 180;
    ctx.save();
    ctx.beginPath();
    ctx.rect(24, 24, 190, 208);
    ctx.clip();
    ctx.translate(119, 128);
    ctx.rotate(-rollRad);
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(-160, -200 + pitchPx, 320, 200);
    ctx.fillStyle = '#5c3d21';
    ctx.fillRect(-160, pitchPx, 320, 200);
    ctx.strokeStyle = '#38f297';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-120, pitchPx);
    ctx.lineTo(120, pitchPx);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = variant === 'modern_jet' ? '#1e4e68' : '#475569';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 190, 208);

    // 중앙/우측 엔진 · 연료 · 전투 상태 MFD
    ctx.fillStyle = '#0b1822';
    ctx.fillRect(236, 24, 252, 208);
    ctx.strokeRect(236, 24, 252, 208);

    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#38f297';
    ctx.fillText(
      `IAS ${Math.round(telemetry?.iasKmh ?? 0)} km/h`,
      252,
      60
    );
    ctx.fillText(
      `ALT ${Math.round(telemetry?.altitudeM ?? 0)} m`,
      252,
      92
    );
    ctx.fillStyle = telemetry?.afterburner ? '#fb923c' : '#38bdf8';
    ctx.fillText(
      `THR ${Math.round((telemetry?.actualThrottle ?? 0) * 100)}%${telemetry?.afterburner ? ' AB' : ''}`,
      252,
      124
    );

    const hpPct = combat?.playerHpPct ?? 100;
    ctx.fillStyle = hpPct <= 30 ? '#ef4444' : hpPct <= 60 ? '#f59e0b' : '#22c55e';
    ctx.fillText(`HP  ${hpPct}%`, 252, 158);
    ctx.fillRect(340, 142, Math.round((hpPct / 100) * 130), 16);

    // RWR / 실속 경고등
    if (combat?.rwrLocked || telemetry?.stalling) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(252, 178, 220, 38);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(
        combat?.rwrLocked ? 'RWR LOCK WARN!' : 'STALL WARN!',
        266,
        204
      );
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(
        `${label} ·HDG ${String(Math.round(telemetry?.headingDeg ?? 0)).padStart(3, '0')}`,
        252,
        204
      );
    }

    this.mfdTex.needsUpdate = true;
  }

  public update(
    dt: number,
    aircraftId: AircraftId,
    telemetry: FlightTelemetry,
    controls: ControlState,
    combat: CombatSnapshot | null,
    visible: boolean,
    label?: string
  ): void {
    this.root.visible = visible;
    if (!visible) return;

    const nextVariant = resolveCockpitVariant(aircraftId);
    if (nextVariant !== this.currentVariant) {
      this.variantGroups[this.currentVariant].visible = false;
      this.variantGroups[nextVariant].visible = true;
      this.currentVariant = nextVariant;
    }

    // 조종간 피치/롤 연동
    this.stickPivot.rotation.x = controls.pitch * 0.24;
    this.stickPivot.rotation.z = -controls.roll * 0.26;
    // 스로틀 레버 전진/후진 연동
    this.throttlePivot.rotation.x = 0.35 - telemetry.throttle * 0.72;
    // 조종석 사이드스틱 위치: F-16 · F-22A는 우측 사이드스틱, 나머지는 센터 스틱
    this.stickPivot.position.x = aircraftId === 'f16' || aircraftId === 'f22' ? 0.26 : 0;

    this.hudGlassMat.opacity = telemetry.stalling || combat?.rwrLocked ? 0.32 : 0.22;

    this.panelRedrawAccum += dt;
    if (this.panelRedrawAccum >= 0.08) {
      this.panelRedrawAccum = 0;
      this.drawPanel(telemetry, combat, aircraftId, nextVariant, label);
    }
  }
}
