import * as THREE from 'three';
import type { TeamId } from '../multiplayer/protocol';
import { BASES, parking } from '../data/airbases';
import { SERVICE_SECONDS } from './GroundServiceManager';
import type { AircraftSpec } from '../types';
import type { SimcadeFlightModel } from './FlightPhysics';

export const RETURN_SECONDS = 20;
const TRANSFER_SECONDS = RETURN_SECONDS - SERVICE_SECONDS;

export type AutoLandPhase = 'idle' | 'approach' | 'final' | 'rollout' | 'taxi' | 'complete';

export interface AutoLandStepResult {
  completed: boolean;
}

const PHASE_LABELS: Record<AutoLandPhase, string | null> = {
  idle: null,
  approach: '접근 선회 (활주로 정렬)',
  final: '최종 진입 · 기어 전개',
  rollout: '활주로 착륙 감속',
  taxi: '유도로 · 원래 주기장 이동',
  complete: '주기장 복귀 완료',
};

function wrapAngle(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * 이륙 후 공중(또는 지상) 어디에서든 활주로 자동 착륙 후 원래 주기장 자리까지
 * 복귀·주차하는 다단계 자동 조종 컨트롤러.
 * 모든 경로점은 논리 월드 좌표로 보관하여 Floating Origin 이동 중에도 정확히 추적합니다.
 */
export class AutoLandController {
  public active = false;
  public phase: AutoLandPhase = 'idle';

  private useSouthboundRwy18 = true;
  private fafLogical: [number, number, number] = [60, 320, -3950];
  private touchdownLogical: [number, number] = [60, -2400];
  private team: TeamId = 'A';
  private groundSeconds = 0;

  public get transferFade(): number {
    return this.active ? THREE.MathUtils.smoothstep(this.groundSeconds, TRANSFER_SECONDS - 0.45, TRANSFER_SECONDS) : 0;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getPhaseLabel(): string | null {
    if (this.active && (this.phase === 'rollout' || this.phase === 'taxi')) {
      return '주기장 이동 · ' + Math.ceil(TRANSFER_SECONDS - this.groundSeconds) + '초';
    }
    return this.active ? PHASE_LABELS[this.phase] : null;
  }

  public cancel(): void {
    this.active = false;
    this.phase = 'idle';
  }

  public start(
    aircraftPos: THREE.Vector3,
    _originOffsetX: number,
    originOffsetZ: number,
    _spec: AircraftSpec,
    onGround: boolean,
    team: TeamId = 'A'
  ): { runwayName: string } {
    this.team = team;
    this.groundSeconds = 0;
    this.active = true;
    if (onGround) {
      this.phase = 'taxi';
      return { runwayName: '주기장 복귀' };
    }
    const base = BASES[team];
    this.useSouthboundRwy18 = aircraftPos.z - originOffsetZ < base.z;
    const sign = this.useSouthboundRwy18 ? -1 : 1;
    this.fafLogical = [base.x, 320, base.z + sign * (base.halfLength + 1350)];
    this.touchdownLogical = [base.x, base.z + sign * (base.halfLength - 320)];

    this.phase = 'approach';
    return { runwayName: this.useSouthboundRwy18 ? '활주로 18 (남향)' : '활주로 36 (북향)' };
  }

  public step(
    dt: number,
    physics: SimcadeFlightModel,
    spec: AircraftSpec,
    originOffsetX: number,
    originOffsetZ: number
  ): AutoLandStepResult {
    if (!this.active) return { completed: false };
    const clampedDt = Math.min(0.05, Math.max(0.0001, dt));

    const pos = physics.getPosition().clone();
    const lx = pos.x - originOffsetX;
    const lz = pos.z - originOffsetZ;
    let yaw = physics.getYawRad();
    let pitch = physics.getPitchRad();
    let roll = physics.getRollRad();
    let speed = physics.speedMps;

    const vr = spec.physics.takeoffSpeedMps;

    if (this.phase === 'approach') {
      const [fx, fy, fz] = this.fafLogical;
      const dx = fx - lx;
      const dz = fz - lz;
      const distHoriz = Math.hypot(dx, dz);

      const targetYaw = Math.atan2(-dx, -dz);
      const yawDiff = wrapAngle(targetYaw - yaw);
      const turnRate = Math.max(0.75, spec.physics.turnAuthority * 1.2);
      const stepYaw = THREE.MathUtils.clamp(yawDiff, -turnRate * clampedDt, turnRate * clampedDt);
      yaw = wrapAngle(yaw + stepYaw);

      const desiredRoll = THREE.MathUtils.clamp(-yawDiff * 0.9, -0.55, 0.55);
      roll = THREE.MathUtils.lerp(roll, desiredRoll, Math.min(1, 3.5 * clampedDt));

      const targetSpeed = distHoriz > 2800 ? Math.min(spec.physics.cruiseSpeedMps * 0.9, Math.max(vr * 1.5, 220)) : vr * 1.35;
      const speedRate = speed > targetSpeed ? 55 : 22;
      speed += THREE.MathUtils.clamp(targetSpeed - speed, -speedRate * clampedDt, speedRate * clampedDt);
      speed = Math.max(vr * 1.1, speed);

      const altErr = fy - pos.y;
      const maxSink = pos.y > 2000 ? 180 : 38;
      const desiredVy = THREE.MathUtils.clamp(altErr * 0.35, -maxSink, 28);
      const nextY = Math.max(40, pos.y + desiredVy * clampedDt);

      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      pos.x += fwdX * speed * clampedDt;
      pos.z += fwdZ * speed * clampedDt;
      pos.y = nextY;

      pitch = THREE.MathUtils.clamp(Math.atan2(desiredVy, Math.max(20, speed)), -0.45, 0.35);
      physics.applyGuidedPose(pos, yaw, pitch, roll, speed, 0.45, false, clampedDt, speed > targetSpeed + 15);

      if (distHoriz < 420 && Math.abs(pos.y - fy) < 220) {
        this.phase = 'final';
        physics.gearDeployed = true;
      }
      return { completed: false };
    }

    if (this.phase === 'final') {
      physics.gearDeployed = true;
      const [tdX, tdZ] = this.touchdownLogical;
      const dx = tdX - lx;
      const dz = tdZ - lz;
      const distTD = Math.hypot(dx, dz);

      const targetYaw = Math.atan2(-dx, -dz);
      const yawDiff = wrapAngle(targetYaw - yaw);
      yaw = wrapAngle(yaw + THREE.MathUtils.clamp(yawDiff, -0.95 * clampedDt, 0.95 * clampedDt));
      roll = THREE.MathUtils.lerp(roll, THREE.MathUtils.clamp(-yawDiff * 0.5, -0.2, 0.2), Math.min(1, 5 * clampedDt));

      const targetSpeed = vr * 1.02;
      speed += THREE.MathUtils.clamp(targetSpeed - speed, -35 * clampedDt, 18 * clampedDt);
      speed = Math.max(vr * 0.95, speed);

      // ~11도 활공각(Glideslope) + 25m 이하 플레어 완충
      const idealAlt = distTD * 0.205;
      const altErr = idealAlt - pos.y;
      const maxDescent = pos.y < 25 ? -3.5 : -28;
      const desiredVy = THREE.MathUtils.clamp(altErr * 0.85 - 2.8, maxDescent, 12);

      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      pos.x += fwdX * speed * clampedDt;
      pos.z += fwdZ * speed * clampedDt;
      pos.y = Math.max(0, pos.y + desiredVy * clampedDt);

      const flarePitch = pos.y < 25 ? 0.055 : Math.atan2(desiredVy, Math.max(20, speed));
      pitch = THREE.MathUtils.lerp(pitch, THREE.MathUtils.clamp(flarePitch, -0.25, 0.12), Math.min(1, 5 * clampedDt));

      const touched = pos.y <= 0.15 || distTD < 28;
      if (touched) {
        pos.y = 0;
        pitch = 0;
        roll = 0;
        this.phase = 'rollout';
        physics.applyGuidedPose(pos, yaw, 0, 0, speed, 0, true, clampedDt, true);
      } else {
        physics.applyGuidedPose(pos, yaw, pitch, roll, speed, 0.28, false, clampedDt, false);
      }
      return { completed: false };
    }

    // Keep touchdown and braking visible, then cut to the stand under a short fade.
    // The ground transfer and the entire service animation share a 20 s budget.
    this.groundSeconds += clampedDt;
    if (this.groundSeconds + 1e-8 >= TRANSFER_SECONDS) {
      const stand = parking(this.team, spec);
      pos.set(stand.x + originOffsetX, 0, stand.z + originOffsetZ);
      physics.reset(pos, stand.yaw, true, 0);
      this.active = false;
      this.phase = 'complete';
      return { completed: true };
    }
    speed = Math.max(0, speed - 19 * clampedDt);
    pos.x -= Math.sin(yaw) * speed * clampedDt;
    pos.z -= Math.cos(yaw) * speed * clampedDt;
    physics.applyGuidedPose(pos, yaw, 0, 0, speed, 0, true, clampedDt, speed > 0);
    if (speed < 1) this.phase = 'taxi';
    return { completed: false };
  }
}
