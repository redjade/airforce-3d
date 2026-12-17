import * as THREE from 'three';
import { BASES } from '../data/airbases';
import type { AircraftSpec } from '../types';
import type { SimcadeFlightModel } from './FlightPhysics';

export type AiPilotMission = 'strike' | 'range' | 'orbit' | 'rtb';

export const AI_PILOT_MISSION_LABELS: Record<AiPilotMission, string> = {
  strike: '적 기지 폭격 항로',
  range: '사격장 폭격 항로',
  orbit: '전장 상공 선회',
  rtb: '아군 기지 초계',
};

function wrapAngle(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * 싱글플레이에서 "AI 조종사 + 인간 사수/폭격수" 운용 시 기체를 자동 조종하는 컨트롤러.
 * - 활주로 지상 상태라면 스스로 가속·이륙·기어 수납까지 수행합니다.
 * - 폭격 항로(`strike` / `range`) 진입 시 수평 자세를 안정적으로 잡아 폭격수 CCIP 조준을 돕습니다.
 */
export class AiPilotController {
  public team: 'A' | 'B' = 'A';
  public active = false;
  public mission: AiPilotMission = 'strike';
  public phaseLabel = 'AI 자동 비행';

  private racetrackLeg: 'inbound' | 'outbound' = 'inbound';
  private orbitAngleRad = 0;
  private orbitCenterLogical: [number, number] = [60, -6000];

  public isActive(): boolean {
    return this.active;
  }

  public start(
    mission: AiPilotMission,
    currentPos: THREE.Vector3,
    originOffsetX: number,
    originOffsetZ: number
  ): void {
    this.active = true;
    this.setMission(mission, currentPos, originOffsetX, originOffsetZ);
  }

  public setMission(
    mission: AiPilotMission,
    currentPos: THREE.Vector3,
    originOffsetX: number,
    originOffsetZ: number
  ): void {
    this.mission = mission;
    this.racetrackLeg = 'inbound';
    const lx = currentPos.x - originOffsetX;
    const lz = currentPos.z - originOffsetZ;
    this.orbitCenterLogical = lz > -2500 ? [60, -6500] : [lx, lz];
  }

  public cancel(): void {
    this.active = false;
  }

  public step(
    dt: number,
    physics: SimcadeFlightModel,
    spec: AircraftSpec,
    originOffsetX: number,
    originOffsetZ: number,
    throttleCap = 1
  ): void {
    if (!this.active) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    const pos = physics.getPosition().clone();
    let yaw = physics.getYawRad();
    let pitch = physics.getPitchRad();
    let roll = physics.getRollRad();
    let speed = physics.speedMps;

    if (throttleCap <= 0.01) {
      this.phaseLabel = '긴급 정비 대기';
      physics.applyGuidedPose(pos, yaw, 0, 0, 0, 0, physics.onGround, clampedDt, false);
      return;
    }

    // 1. 활주로 지상 상태에서는 AI가 직접 가속해 자동 이륙
    if (physics.onGround) {
      this.phaseLabel = 'AI 자동 이륙 활주';
      const accel = Math.max(18, spec.physics.dryAccelMps2 * 1.15);
      speed = Math.min(spec.physics.takeoffSpeedMps * 1.25, speed + accel * clampedDt);
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      pos.x += fwdX * speed * clampedDt;
      pos.z += fwdZ * speed * clampedDt;
      pos.y = 0;

      if (speed >= spec.physics.takeoffSpeedMps * 1.05) {
        pos.y = 4;
        physics.gearDeployed = false;
        physics.applyGuidedPose(pos, yaw, 0.14, 0, speed, 0.92 * throttleCap, false, clampedDt, false);
      } else {
        physics.gearDeployed = true;
        physics.applyGuidedPose(pos, yaw, 0, 0, speed, 0.92 * throttleCap, true, clampedDt, false);
      }
      return;
    }

    physics.gearDeployed = false;
    const lx = pos.x - originOffsetX;
    const lz = pos.z - originOffsetZ;

    let goalX = 60;
    let goalY = 620;
    let goalZ = -6500;
    let levelingBombRun = false;

    if (this.mission === 'strike') {
      if (this.racetrackLeg === 'inbound') {
        goalX = 300;
        goalY = 680;
        goalZ = -19600;
        const distTarget = Math.hypot(300 - lx, -18500 - lz);
        this.phaseLabel =
          distTarget < 3500 ? '적 기지 폭격 진입 (수평 유지)' : `적 기지 폭격 접근 (${(distTarget / 1000).toFixed(1)}km)`;
        levelingBombRun = distTarget < 3500;
        if (lz <= -20200) {
          this.racetrackLeg = 'outbound';
        }
      } else {
        goalX = 2600;
        goalY = 740;
        goalZ = -15200;
        this.phaseLabel = '재진입 선회 (적 기지)';
        if (Math.hypot(goalX - lx, goalZ - lz) < 900) {
          this.racetrackLeg = 'inbound';
        }
      }
    } else if (this.mission === 'range') {
      if (this.racetrackLeg === 'inbound') {
        goalX = 60;
        goalY = 520;
        goalZ = -9000;
        const distTarget = Math.hypot(60 - lx, -6400 - lz);
        this.phaseLabel =
          distTarget < 3200 ? '사격장 폭격 진입 (수평 유지)' : `사격장 폭격 접근 (${(distTarget / 1000).toFixed(1)}km)`;
        levelingBombRun = distTarget < 3200;
        if (lz <= -9400) {
          this.racetrackLeg = 'outbound';
        }
      } else {
        goalX = 2200;
        goalY = 560;
        goalZ = -3200;
        this.phaseLabel = '재진입 선회 (사격장)';
        if (Math.hypot(goalX - lx, goalZ - lz) < 850) {
          this.racetrackLeg = 'inbound';
        }
      }
    } else if (this.mission === 'rtb') {
      this.orbitAngleRad += 0.18 * clampedDt;
      goalX = BASES[this.team].x + Math.cos(this.orbitAngleRad) * 1400;
      goalY = 520;
      goalZ = BASES[this.team].z + Math.sin(this.orbitAngleRad) * 1400;
      this.phaseLabel = '아군 기지 상공 초계 선회';
    } else {
      this.orbitAngleRad += 0.16 * clampedDt;
      goalX = this.orbitCenterLogical[0] + Math.cos(this.orbitAngleRad) * 1500;
      goalY = 650;
      goalZ = this.orbitCenterLogical[1] + Math.sin(this.orbitAngleRad) * 1500;
      this.phaseLabel = '전장 상공 선회 (사수 교전)';
    }

    const dx = goalX - lx;
    const dz = goalZ - lz;
    const targetYaw = Math.atan2(-dx, -dz);
    const yawDiff = wrapAngle(targetYaw - yaw);
    const turnRate = Math.max(0.55, Math.min(1.05, spec.physics.turnAuthority * 0.85));
    const stepYaw = THREE.MathUtils.clamp(yawDiff, -turnRate * clampedDt, turnRate * clampedDt);
    yaw = wrapAngle(yaw + stepYaw);

    const rawDesiredRoll =
      levelingBombRun && Math.abs(yawDiff) < 0.25
        ? 0
        : THREE.MathUtils.clamp(-yawDiff * 0.9, -0.42, 0.42);
    roll = THREE.MathUtils.lerp(roll, rawDesiredRoll, Math.min(1, 3.0 * clampedDt));

    const targetSpeed = Math.max(
      spec.physics.takeoffSpeedMps * 1.25,
      spec.physics.cruiseSpeedMps * 0.78 * throttleCap
    );
    speed += THREE.MathUtils.clamp(targetSpeed - speed, -28 * clampedDt, 24 * clampedDt);

    const altErr = goalY - pos.y;
    const desiredVy = THREE.MathUtils.clamp(altErr * 0.32, -26, 28);
    const nextY = Math.max(120, pos.y + desiredVy * clampedDt);

    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    pos.x += fwdX * speed * clampedDt;
    pos.z += fwdZ * speed * clampedDt;
    pos.y = nextY;

    const targetPitch = THREE.MathUtils.clamp(Math.atan2(desiredVy, Math.max(30, speed)), -0.28, 0.3);
    pitch = THREE.MathUtils.lerp(pitch, targetPitch, Math.min(1, 4.0 * clampedDt));

    physics.applyGuidedPose(
      pos,
      yaw,
      pitch,
      roll,
      speed,
      THREE.MathUtils.clamp(0.75 * throttleCap, 0.35, 1),
      false,
      clampedDt,
      false
    );
  }
}
