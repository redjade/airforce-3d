import * as THREE from 'three';
import type { AircraftId, CharacterPreset, ControlState, WalkableSurface } from '../types';
import type { AircraftAssembly } from '../models/aircraft/AircraftAssembly';

export interface SurfaceMatch {
  yWorld: number;
  ceilingWorld: number;
  surface: WalkableSurface | null;
}

/**
 * 한 개의 WalkableSurface 위에서 로컬 좌표 기반 지면 높이 보간 (순수 함수: 유닛 테스트 가능)
 */
export function evaluateSurfaceAtLocal(
  surface: WalkableSurface,
  localX: number,
  localZ: number,
  marginM = 0.22
): { yLocal: number; ceilingY: number } | null {
  if (
    localX < surface.minX - marginM ||
    localX > surface.maxX + marginM ||
    localZ < surface.minZ - marginM ||
    localZ > surface.maxZ + marginM
  ) {
    return null;
  }

  const spanZ = surface.maxZ - surface.minZ;
  const t = spanZ > 0.001 ? THREE.MathUtils.clamp((localZ - surface.minZ) / spanZ, 0, 1) : 0;
  const yLocal = THREE.MathUtils.lerp(surface.yAtMinZ, surface.yAtMaxZ, t);
  return { yLocal, ceilingY: surface.ceilingY };
}

export class CharacterController {
  public readonly position = new THREE.Vector3(-68, 0, 196);
  public yaw = 0.08;
  public pitch = 0.04;
  public velocityY = 0;
  public isGrounded = true;
  public isCrouching = false;
  public isSprinting = false;
  public currentSpeedMps = 0;

  public currentSurfaceLabel = '공군 기지 주기장';
  public currentIsInterior = false;
  public currentAircraftId: AircraftId | null = null;
  public nearbyAircraftId: AircraftId | null = null;

  private readonly tmpLocal = new THREE.Vector3();
  private readonly tmpWorld = new THREE.Vector3();

  public getEyeHeight(preset: CharacterPreset): number {
    return this.isCrouching ? preset.crouchEyeHeightM : preset.eyeHeightM;
  }

  public update(
    dt: number,
    controls: ControlState,
    preset: CharacterPreset,
    aircrafts: Map<AircraftId, { assembly: AircraftAssembly; bayOpen: boolean; onGround: boolean }>
  ): void {
    const clampedDt = Math.min(0.05, dt);
    this.isCrouching = controls.crouch;

    // 1. 시선 회전
    this.yaw -= controls.lookDeltaX * 0.0028;
    this.pitch = THREE.MathUtils.clamp(this.pitch - controls.lookDeltaY * 0.0024, -1.35, 1.35);

    // 2. 수평 이동 (Yaw 기준 전후좌우 · 걷기 3.8 m/s / 달리기 10.5 m/s, 기체 내부는 5.5 m/s 제한)
    const baseWalk = this.isCrouching ? 2.2 : 3.8;
    const maxSprint = this.currentIsInterior ? 5.5 : 10.5;
    const wantsSprint = controls.sprint && !this.isCrouching;
    const speedLimit = wantsSprint ? maxSprint : baseWalk;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let moveX = rightX * controls.moveX + fwdX * controls.moveY;
    let moveZ = rightZ * controls.moveX + fwdZ * controls.moveY;
    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }

    const targetSpeed = Math.min(1, mag) * speedLimit;
    const accelRate = targetSpeed > this.currentSpeedMps ? 12 : 16;
    this.currentSpeedMps += (targetSpeed - this.currentSpeedMps) * Math.min(1, accelRate * clampedDt);
    if (targetSpeed < 0.05 && this.currentSpeedMps < 0.08) {
      this.currentSpeedMps = 0;
    }

    this.isSprinting = wantsSprint && mag > 0.1;
    const stepSpeed = mag > 0.01 ? this.currentSpeedMps : 0;
    this.position.x += moveX * stepSpeed * clampedDt;
    this.position.z += moveZ * stepSpeed * clampedDt;

    // 3. 지상 + 항공기 내부/램프 보행 가능 표면 탐색
    const support = this.findSupportSurface(this.position.x, this.position.y, this.position.z, preset, aircrafts);

    if (this.isGrounded && controls.jump) {
      this.velocityY = 4.9;
      this.isGrounded = false;
    }

    this.velocityY -= 15.0 * clampedDt;
    this.position.y += this.velocityY * clampedDt;

    if (this.position.y <= support.yWorld) {
      this.position.y = support.yWorld;
      this.velocityY = 0;
      this.isGrounded = true;
    } else if (this.position.y - support.yWorld < 0.22 && this.velocityY <= 0) {
      // 경사로 내려갈 때 붕 뜨지 않도록 스냅
      this.position.y = support.yWorld;
      this.velocityY = 0;
      this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }

    if (support.surface) {
      this.currentSurfaceLabel = support.surface.label;
      this.currentIsInterior = support.surface.isInterior;
      this.currentAircraftId = support.surface.aircraftId ?? null;
    } else {
      this.currentSurfaceLabel = '공군 기지 주기장';
      this.currentIsInterior = false;
      this.currentAircraftId = null;
    }

    // 4. 탑승 가능한 가장 가까운 기체 판별
    this.nearbyAircraftId = this.currentAircraftId;
    if (!this.nearbyAircraftId) {
      let bestDist = Infinity;
      for (const [id, entry] of aircrafts) {
        const bp = entry.assembly.spec.boardingPointLocal;
        this.tmpWorld.set(bp[0], bp[1], bp[2]).applyMatrix4(entry.assembly.root.matrixWorld);
        const d = this.position.distanceTo(this.tmpWorld);
        if (d <= entry.assembly.spec.boardingRadiusM && d < bestDist) {
          bestDist = d;
          this.nearbyAircraftId = id;
        }
      }
    }
  }

  private findSupportSurface(
    wx: number,
    wy: number,
    wz: number,
    preset: CharacterPreset,
    aircrafts: Map<AircraftId, { assembly: AircraftAssembly; bayOpen: boolean; onGround: boolean }>
  ): SurfaceMatch {
    let best: SurfaceMatch = {
      yWorld: 0,
      ceilingWorld: 9999,
      surface: null,
    };

    const charHeight = this.isCrouching ? preset.heightM * 0.65 : preset.heightM;

    for (const entry of aircrafts.values()) {
      if (!entry.onGround) continue;
      const rp = entry.assembly.root.position;
      const maxR = entry.assembly.spec.lengthM * 0.75 + 10;
      const dxR = wx - rp.x;
      const dzR = wz - rp.z;
      if (dxR * dxR + dzR * dzR > maxR * maxR) continue;
      const surfaces = entry.assembly.getWorldWalkableSurfaces();
      for (const { surface, worldMatrix, worldMatrixInv } of surfaces) {
        if (surface.requiresBayOpen && !entry.bayOpen) continue;

        this.tmpLocal.set(wx, wy, wz).applyMatrix4(worldMatrixInv);
        const hit = evaluateSurfaceAtLocal(surface, this.tmpLocal.x, this.tmpLocal.z);
        if (!hit) continue;

        // 0.95m 이하의 단차만 밟고 올라갈 수 있음 (계단/경사로 스무스)
        if (hit.yLocal - this.tmpLocal.y > 0.95) continue;
        // 천장 높이 확인 (단, 아주 좁은 공간에서도 막히지 않도록 0.1m 여유)
        if (hit.ceilingY - hit.yLocal < Math.min(1.15, charHeight * 0.82)) continue;

        this.tmpWorld.set(this.tmpLocal.x, hit.yLocal, this.tmpLocal.z).applyMatrix4(worldMatrix);
        if (this.tmpWorld.y >= best.yWorld) {
          best = {
            yWorld: this.tmpWorld.y,
            ceilingWorld: hit.ceilingY,
            surface,
          };
        }
      }
    }
    return best;
  }
}
