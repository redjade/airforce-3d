import { coastZ } from '../world/CoastalScenery';
import type { MinimapSnapshot } from '../types';

export interface RadarPoint {
  x: number;
  y: number;
  inRange: boolean;
}

/**
 * 기체 기준 상대 좌표(relX=+동, relZ=+남/-북)를 레이더 캔버스 픽셀 좌표로 투영합니다.
 * 순수 함수로 분리되어 Node 환경에서도 단위 테스트가 가능합니다.
 */
export function projectToRadar(
  relX: number,
  relZ: number,
  headingDeg: number,
  rangeM: number,
  halfSizePx: number,
  headingUp: boolean
): RadarPoint {
  const h = headingUp ? (headingDeg * Math.PI) / 180 : 0;
  const fwdX = Math.sin(h);
  const fwdZ = -Math.cos(h);
  const rightX = Math.cos(h);
  const rightZ = Math.sin(h);

  const screenRightM = relX * rightX + relZ * rightZ;
  const screenAheadM = relX * fwdX + relZ * fwdZ;

  const dist = Math.hypot(screenRightM, screenAheadM);
  const inRange = dist <= rangeM;
  const scale = halfSizePx / rangeM;

  return {
    x: halfSizePx + screenRightM * scale,
    y: halfSizePx - screenAheadM * scale,
    inRange,
  };
}

const SHORT_TARGET_NAMES: Record<string, string> = {
  '제1 사격장 대형 불스아이 과녁': '과녁',
  '모의 적 활주로 · 격납고 단지': '모의기지',
  '강화 지휘 벙커 · 레이더 기지': '벙커',
  '해상 표적 구축함 편대': '함대',
  '북부 적 공군기지 주 활주로': '적활주로',
  '적 공군기지 격납고 · 연료고': '적격납고',
  '적 기지 방공 사령부 · 통제탑': '적사령부',
};

const RANGES_M = [12000, 25000, 5000] as const;

export class FlightMinimap {
  public readonly element: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly modeBtn: HTMLButtonElement;
  private readonly rangeLabel: HTMLElement;
  private readonly footerEl: HTMLElement;

  private rangeIdx = 0;
  private headingUp = true;
  private sweepAngle = 0;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'minimap-panel';
    this.element.innerHTML = `
      <div class="minimap-head">
        <span class="minimap-title">RADAR <span id="mm-range">12km</span></span>
        <button class="minimap-mode-btn" id="mm-mode">HDG-UP</button>
      </div>
      <canvas class="minimap-canvas" width="168" height="168"></canvas>
      <div class="minimap-foot" id="mm-foot">기지 0.0km</div>
    `;

    this.canvas = this.element.querySelector<HTMLCanvasElement>('.minimap-canvas')!;
    this.ctx = this.canvas.getContext('2d');
    this.modeBtn = this.element.querySelector<HTMLButtonElement>('#mm-mode')!;
    this.rangeLabel = this.element.querySelector<HTMLElement>('#mm-range')!;
    this.footerEl = this.element.querySelector<HTMLElement>('#mm-foot')!;

    this.canvas.addEventListener('click', (e) => {
      e.stopPropagation();
      this.rangeIdx = (this.rangeIdx + 1) % RANGES_M.length;
      this.rangeLabel.textContent = `${RANGES_M[this.rangeIdx] / 1000}km`;
    });

    this.modeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.headingUp = !this.headingUp;
      this.modeBtn.textContent = this.headingUp ? 'HDG-UP' : 'N-UP';
    });
  }

  public update(snap: MinimapSnapshot, dt: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const half = w * 0.5;
    const rangeM = RANGES_M[this.rangeIdx];

    this.sweepAngle = (this.sweepAngle + dt * 1.45) % (Math.PI * 2);

    ctx.clearRect(0, 0, w, h);

    // 원형 스코프 클리핑
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // 배경 육지 & 북쪽 해안선(바다)
    ctx.fillStyle = '#07141c';
    ctx.fillRect(0, 0, w, h);

    // 해안선 (world z = -7800m 기준 북쪽은 짙은 남색)
    const point = (x: number, z: number) => {
      const p = projectToRadar(x-snap.planeWorldX,z-snap.planeWorldZ,snap.headingDeg,rangeM,half,this.headingUp);
      ctx.lineTo(p.x,p.y);
    };
    ctx.fillStyle = '#0b2238';
    ctx.beginPath();
    for(let x=-30000;x<=30000;x+=500) point(x,coastZ(x));
    point(30000,-48000);
    point(-30000,-48000);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#15312d';
    ctx.beginPath();
    for (let i=0;i<40;i++) {
      const angle = i*Math.PI/20;
      point(300+2600*Math.cos(angle),-18500+2200*Math.sin(angle));
    }
    ctx.closePath();
    ctx.fill();

    // 거리 동심원 & 십자선
    ctx.strokeStyle = 'rgba(56, 242, 151, 0.22)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 0.98]) {
      ctx.beginPath();
      ctx.arc(half, half, (half - 2) * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, h);
    ctx.moveTo(0, half);
    ctx.lineTo(w, half);
    ctx.stroke();

    // 레이더 스윕 부채꼴
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(56, 242, 151, 0.02)');
    grad.addColorStop(1, 'rgba(56, 242, 151, 0.16)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, half, this.sweepAngle - 0.45, this.sweepAngle);
    ctx.closePath();
    ctx.fill();

    // 활주로 36 (길이 3,200m: 중심 z=-1150 기준 ±1600m) & 북쪽 진입선
    const northBase = snap.homeTeam === 'B';
    const halfLength = northBase ? 1400 : 1600;
    const rwyS = projectToRadar(
      snap.runwayCenterRelX,
      snap.runwayCenterRelZ + halfLength,
      snap.headingDeg,
      rangeM,
      half,
      this.headingUp
    );
    const rwyN = projectToRadar(
      snap.runwayCenterRelX,
      snap.runwayCenterRelZ - halfLength,
      snap.headingDeg,
      rangeM,
      half,
      this.headingUp
    );
    const rwyExtend = projectToRadar(
      snap.runwayCenterRelX,
      snap.runwayCenterRelZ + (northBase ? 9500 : -9500),
      snap.headingDeg,
      rangeM,
      half,
      this.headingUp
    );

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(56, 242, 151, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const departure = northBase ? rwyS : rwyN;
    ctx.moveTo(departure.x, departure.y);
    ctx.lineTo(rwyExtend.x, rwyExtend.y);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(rwyS.x, rwyS.y);
    ctx.lineTo(rwyN.x, rwyN.y);
    ctx.stroke();

    // 사격장 표적 4종
    let nearestName = '';
    let nearestDist = Infinity;
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'left';

    for (const t of snap.targets) {
      const dist = Math.hypot(t.relX, t.relZ);
      if (!t.destroyed && dist < nearestDist) {
        nearestDist = dist;
        nearestName = SHORT_TARGET_NAMES[t.name] ?? t.name;
      }

      const pt = projectToRadar(t.relX, t.relZ, snap.headingDeg, rangeM, half, this.headingUp);
      // 범위 밖이면 원 가장자리에 방향 핀 표시
      const clampedX = pt.inRange
        ? pt.x
        : half + ((pt.x - half) / Math.hypot(pt.x - half, pt.y - half)) * (half - 9);
      const clampedY = pt.inRange
        ? pt.y
        : half + ((pt.y - half) / Math.hypot(pt.x - half, pt.y - half)) * (half - 9);

      if (t.destroyed) {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(clampedX - 3, clampedY - 3);
        ctx.lineTo(clampedX + 3, clampedY + 3);
        ctx.moveTo(clampedX + 3, clampedY - 3);
        ctx.lineTo(clampedX - 3, clampedY + 3);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(clampedX, clampedY - 4.5);
        ctx.lineTo(clampedX + 4.5, clampedY);
        ctx.lineTo(clampedX, clampedY + 4.5);
        ctx.lineTo(clampedX - 4.5, clampedY);
        ctx.closePath();
        ctx.fill();

        if (pt.inRange) {
          ctx.fillStyle = '#fde68a';
          ctx.fillText(SHORT_TARGET_NAMES[t.name] ?? '표적', clampedX + 6, clampedY + 3);
        }
      }
    }

    // 활성 투하 폭탄 / 미사일
    ctx.fillStyle = '#fef08a';
    for (const pr of snap.projectiles) {
      const pt = projectToRadar(pr.relX, pr.relZ, snap.headingDeg, rangeM, half, this.headingUp);
      if (!pt.inRange) continue;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 북부 적 공군기지 위치 & 아군 호위기(4) · 적군기(7) · 접근 미사일 블립
    if (snap.enemyBaseRel) {
      const eb = projectToRadar(
        snap.enemyBaseRel.relX,
        snap.enemyBaseRel.relZ,
        snap.headingDeg,
        rangeM,
        half,
        this.headingUp
      );
      const ex = eb.inRange
        ? eb.x
        : half + ((eb.x - half) / Math.max(1, Math.hypot(eb.x - half, eb.y - half))) * (half - 10);
      const ey = eb.inRange
        ? eb.y
        : half + ((eb.y - half) / Math.max(1, Math.hypot(eb.x - half, eb.y - half))) * (half - 10);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.strokeRect(ex - 4, ey - 4, 8, 8);
      if (eb.inRange) {
        ctx.fillStyle = '#fca5a5';
        ctx.fillText('적기지', ex + 6, ey + 3);
      }
    }

    if (snap.escorts) {
      ctx.fillStyle = '#38bdf8';
      for (const f of snap.escorts) {
        if (!f.alive) continue;
        const pt = projectToRadar(f.relX, f.relZ, snap.headingDeg, rangeM, half, this.headingUp);
        if (!pt.inRange) continue;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (snap.enemies) {
      for (const e of snap.enemies) {
        const pt = projectToRadar(e.relX, e.relZ, snap.headingDeg, rangeM, half, this.headingUp);
        const cx = pt.inRange
          ? pt.x
          : half + ((pt.x - half) / Math.max(1, Math.hypot(pt.x - half, pt.y - half))) * (half - 7);
        const cy = pt.inRange
          ? pt.y
          : half + ((pt.y - half) / Math.max(1, Math.hypot(pt.x - half, pt.y - half))) * (half - 7);
        ctx.fillStyle = e.isLocked ? '#facc15' : '#ef4444';
        if (e.isBomber) {
          ctx.fillRect(cx - 3, cy - 3, 6, 6);
        } else {
          ctx.beginPath();
          ctx.arc(cx, cy, e.isLocked ? 3.5 : 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (snap.incomingMissiles) {
      ctx.fillStyle = '#fb923c';
      for (const im of snap.incomingMissiles) {
        const pt = projectToRadar(im.relX, im.relZ, snap.headingDeg, rangeM, half, this.headingUp);
        if (!pt.inRange) continue;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // CCIP 착탄 예정 십자선
    if (snap.ccipRel) {
      const cpt = projectToRadar(
        snap.ccipRel.relX,
        snap.ccipRel.relZ,
        snap.headingDeg,
        rangeM,
        half,
        this.headingUp
      );
      if (cpt.inRange) {
        ctx.strokeStyle = '#38f297';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cpt.x - 5, cpt.y);
        ctx.lineTo(cpt.x + 5, cpt.y);
        ctx.moveTo(cpt.x, cpt.y - 5);
        ctx.lineTo(cpt.x, cpt.y + 5);
        ctx.stroke();
      }
    }

    // 북쪽(N) 인디케이터 & 중앙 내 기체 아이콘
    const northPt = projectToRadar(0, -rangeM * 0.86, snap.headingDeg, rangeM, half, this.headingUp);
    ctx.fillStyle = '#f87171';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', northPt.x, northPt.y + 3);

    const planeRot = this.headingUp ? 0 : (snap.headingDeg * Math.PI) / 180;
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(planeRot);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // 스코프 테두리
    ctx.strokeStyle = 'rgba(56, 242, 151, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.stroke();

    const baseKm = (snap.baseDistM / 1000).toFixed(1);
    const tgtText =
      nearestDist < Infinity ? `${nearestName} ${(nearestDist / 1000).toFixed(1)}km` : '표적 완파';
    this.footerEl.textContent = `기지 ${baseKm}km · ${tgtText}`;
  }
}
