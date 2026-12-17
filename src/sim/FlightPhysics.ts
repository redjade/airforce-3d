import * as THREE from 'three';
import type { AircraftSpec, ControlState, FlightTelemetry } from '../types';

export interface IFlightModel {
  reset(position: THREE.Vector3, yawRad: number, onGround: boolean, speedMps?: number): void;
  step(dt: number, controls: ControlState, spec: AircraftSpec, payloadMassKg?: number): void;
  getPosition(): THREE.Vector3;
  getVelocity(): THREE.Vector3;
  getQuaternion(): THREE.Quaternion;
  getTelemetry(spec: AircraftSpec): FlightTelemetry;
}

/**
 * 심케이드(Sim-cade) + 항공 역학 사실성 보강 비행 물리 모델.
 * - 조작 난이도는 누구나 쉽게 날 수 있는 자동 수평 보조/선회 연동을 그대로 유지합니다.
 * - 엔진 스풀업 지연, ISA 고도별 공기밀도(TAS/IAS), 기어/폭탄창/에어브레이크 공력 항력,
 *   무장 중량 관성, 지면효과(Ground Effect), G-Load(중력가속도), 마하 1 돌파 이벤트를 반영합니다.
 */
export class SimcadeFlightModel implements IFlightModel {
  public position = new THREE.Vector3();
  public velocity = new THREE.Vector3();
  public quaternion = new THREE.Quaternion();

  public throttle = 0;
  public actualThrottle = 0;
  public afterburner = false;
  public airbrake = false;
  public onGround = true;
  public gearDeployed = true;
  public bayOpen = true;
  public autoLevelAssist = true;
  public easyAssist = false;
  public speedMps = 0;
  public verticalSpeedMps = 0;
  public gLoad = 1.0;
  public payloadMassKg = 0;

  private pitchRad = 0;
  private yawRad = 0;
  private rollRad = 0;
  private stalling = false;
  private prevMach = 0;
  private justTouchedDown = false;
  private justCrossedMach1 = false;

  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpForward = new THREE.Vector3();

  public reset(
    position: THREE.Vector3,
    yawRad: number,
    onGround: boolean,
    initialSpeedMps = 0
  ): void {
    this.position.copy(position);
    this.yawRad = yawRad;
    this.pitchRad = 0;
    this.rollRad = 0;
    this.onGround = onGround;
    this.gearDeployed = onGround;
    this.speedMps = initialSpeedMps;
    this.throttle = onGround ? 0 : 0.72;
    this.actualThrottle = this.throttle;
    this.afterburner = false;
    this.airbrake = false;
    this.verticalSpeedMps = 0;
    this.gLoad = 1.0;
    this.stalling = false;
    this.prevMach = 0;
    this.justTouchedDown = false;
    this.justCrossedMach1 = false;
    this.syncQuaternion();
    this.syncVelocityFromForward();
  }

  /** Resume the server's current pose after a temporary disconnect. */
  public restoreFlight(
    pose: Pick<import('../multiplayer/protocol').MpPlaneState,
      'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll' | 'speedMps' | 'onGround' | 'throttle' | 'afterburner'>,
    originX: number, originZ: number
  ): void {
    this.reset(new THREE.Vector3(pose.x + originX, pose.y, pose.z + originZ), pose.yaw, pose.onGround, pose.speedMps);
    this.pitchRad = pose.pitch;
    this.rollRad = pose.roll;
    this.throttle = this.actualThrottle = pose.throttle;
    this.afterburner = pose.afterburner;
    this.syncQuaternion();
    this.syncVelocityFromForward();
  }

  public consumeTouchdown(): boolean {
    const v = this.justTouchedDown;
    this.justTouchedDown = false;
    return v;
  }

  public consumeSonicBoom(): boolean {
    const v = this.justCrossedMach1;
    this.justCrossedMach1 = false;
    return v;
  }

  private syncQuaternion(): void {
    this.tmpEuler.set(this.pitchRad, this.yawRad, this.rollRad, 'YXZ');
    this.quaternion.setFromEuler(this.tmpEuler);
  }

  private syncVelocityFromForward(): void {
    this.tmpForward.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    this.velocity.copy(this.tmpForward).multiplyScalar(this.speedMps);
  }

  public step(
    dt: number,
    controls: ControlState,
    spec: AircraftSpec,
    payloadMassKg = 0,
    maxThrottleCap = 1
  ): void {
    const p = spec.physics;
    const clampedDt = Math.min(0.05, Math.max(0.0001, dt));
    this.payloadMassKg = Math.max(0, payloadMassKg);
    const cap = THREE.MathUtils.clamp(maxThrottleCap, 0, 1);

    // 1. 지령 스로틀 & 엔진 스풀업(Spool-up) 지연 반영 (피격 중파 시 출력 제한)
    if (controls.throttleAbsolute !== null) {
      this.throttle = THREE.MathUtils.clamp(controls.throttleAbsolute, 0, cap);
    } else if (Math.abs(controls.throttleDelta) > 0.001) {
      this.throttle = THREE.MathUtils.clamp(
        this.throttle + controls.throttleDelta * 0.8 * clampedDt,
        0,
        cap
      );
    } else {
      this.throttle = Math.min(this.throttle, cap);
    }
    if (this.easyAssist && !this.onGround && !controls.brakeHeld) {
      this.throttle = Math.max(this.throttle, Math.min(cap, 0.58));
    }
    const spoolRate = p.spoolRate ?? (spec.id === 'b52' ? 0.95 : spec.id === 'sr71' ? 1.45 : 1.95);
    this.actualThrottle +=
      (this.throttle - this.actualThrottle) * Math.min(1, spoolRate * clampedDt);
    if (Math.abs(this.throttle - this.actualThrottle) < 0.002) {
      this.actualThrottle = this.throttle;
    }

    this.afterburner = p.hasAfterburner && this.actualThrottle >= 0.88;
    this.airbrake = !this.onGround && controls.brakeHeld;

    // 2. ISA 고도별 공기밀도, 형상 항력(기어/폭탄창/에어브레이크) & 무장 중량 관성
    const altM = Math.max(0, this.position.y);
    const airDensityRatio = Math.exp(-altM / 8500);
    const massFactor = 1 / (1 + this.payloadMassKg / 55000);

    const topSpeed = this.afterburner ? p.afterburnerMaxSpeedMps : p.maxSpeedMps;
    const accelMax = this.afterburner ? p.afterburnerAccelMps2 : p.dryAccelMps2;
    const altRatio = THREE.MathUtils.clamp(altM / p.serviceCeilingM, 0, 1.15);
    const ceilingFactor = Math.max(0.12, 1 - Math.max(0, altRatio - 0.85) * 2.8);

    const thrustAccel = this.actualThrottle * accelMax * ceilingFactor * massFactor;

    let configDragMult = Math.max(0.28, airDensityRatio);
    if (!this.onGround) {
      if (this.gearDeployed) configDragMult *= 1.32;
      if (this.bayOpen) configDragMult *= 1.14;
    }
    const dragAccel = p.dragFactor * configDragMult * this.speedMps * this.speedMps;
    const airbrakeAccel = this.airbrake ? Math.min(18, this.speedMps * 0.14) : 0;
    const gravityPitchAccel = -Math.sin(this.pitchRad) * 9.81 * 0.55;
    const brakeAccel =
      this.onGround && (controls.brakeHeld || this.throttle < 0.03)
        ? controls.brakeHeld
          ? p.brakeDecelMps2
          : 4.5
        : 0;

    this.speedMps +=
      (thrustAccel - dragAccel - airbrakeAccel + gravityPitchAccel - brakeAccel) * clampedDt;
    this.speedMps = THREE.MathUtils.clamp(this.speedMps, 0, topSpeed);

    // 마하 1.0 음속 돌파 이벤트 체크
    const speedOfSound = altM > 11000 ? 295 : THREE.MathUtils.lerp(340.3, 295, altM / 11000);
    const currentMach = this.speedMps / speedOfSound;
    if (this.prevMach < 1.0 && currentMach >= 1.0 && !this.onGround) {
      this.justCrossedMach1 = true;
    }
    this.prevMach = currentMach;

    // 3. 지상 활주 vs 공중 비행 분기
    if (this.onGround) {
      this.position.y = 0;
      this.rollRad = THREE.MathUtils.lerp(this.rollRad, 0, 6 * clampedDt);
      this.gLoad = THREE.MathUtils.lerp(this.gLoad, 1.0, Math.min(1, 8 * clampedDt));

      const groundSteer = Math.min(1, this.speedMps / 25);
      this.yawRad += (controls.yaw - controls.roll * 0.65) * 0.75 * groundSteer * clampedDt;

      if (this.speedMps >= p.takeoffSpeedMps * 0.82 && controls.pitch > 0.05) {
        this.pitchRad = THREE.MathUtils.clamp(
          this.pitchRad + controls.pitch * p.pitchRateRad * 0.75 * massFactor * clampedDt,
          0,
          0.32
        );
      } else {
        this.pitchRad = THREE.MathUtils.lerp(this.pitchRad, 0, 5 * clampedDt);
      }

      this.syncQuaternion();
      this.syncVelocityFromForward();
      this.position.x += this.velocity.x * clampedDt;
      this.position.z += this.velocity.z * clampedDt;

      if (this.speedMps >= p.takeoffSpeedMps && this.pitchRad > 0.055) {
        this.onGround = false;
        this.position.y = 0.35;
      }
      this.verticalSpeedMps = 0;
      this.stalling = false;
      return;
    }

    // 4. 공중 조종 입력 반영 + G-Load 계산
    this.stalling = this.speedMps < p.stallSpeedMps;
    const authority = THREE.MathUtils.clamp(this.speedMps / p.takeoffSpeedMps, 0.35, 1.15);

    const prevPitch = this.pitchRad;
    this.pitchRad += controls.pitch * p.pitchRateRad * authority * massFactor * clampedDt;
    this.rollRad += -controls.roll * p.rollRateRad * authority * clampedDt;
    this.yawRad += controls.yaw * p.yawRateRad * authority * clampedDt;

    // 뱅크 각도에 비례한 자연스러운 선회(Bank-to-Turn)
    this.yawRad += Math.sin(this.rollRad) * p.turnAuthority * authority * clampedDt;

    if (this.autoLevelAssist) {
      const rollLevelRate = this.easyAssist ? 3.2 : 1.75;
      if (Math.abs(controls.roll) < 0.05) {
        this.rollRad = THREE.MathUtils.lerp(this.rollRad, 0, rollLevelRate * clampedDt);
      }
      if (Math.abs(controls.pitch) < 0.05 && !this.stalling) {
        this.pitchRad = THREE.MathUtils.lerp(this.pitchRad, 0, (this.easyAssist ? 1.2 : 0.65) * clampedDt);
      }
    }

    if (this.easyAssist && this.position.y < 42 && this.pitchRad < 0.14) {
      this.pitchRad = THREE.MathUtils.lerp(this.pitchRad, 0.18, 5.0 * clampedDt);
    }

    this.pitchRad = THREE.MathUtils.clamp(this.pitchRad, -1.25, 1.25);
    this.rollRad = THREE.MathUtils.clamp(this.rollRad, -1.45, 1.45);

    if (this.position.y >= p.serviceCeilingM && this.pitchRad > 0) {
      this.pitchRad = THREE.MathUtils.lerp(this.pitchRad, 0, 2.5 * clampedDt);
    }

    const pitchRateActual = (this.pitchRad - prevPitch) / clampedDt;
    const turnG = 1 / Math.max(0.32, Math.cos(this.rollRad));
    const pullG = (pitchRateActual * this.speedMps) / 9.81;
    const rawG = THREE.MathUtils.clamp(turnG + pullG, -1.5, 7.5);
    this.gLoad = THREE.MathUtils.lerp(this.gLoad, rawG, Math.min(1, 10 * clampedDt));

    this.syncQuaternion();
    this.syncVelocityFromForward();

    // 실속 침하 & 저고도 지면효과(Ground Effect) 착륙 쿠션
    if (this.stalling) {
      const sinkMps = (p.stallSpeedMps - this.speedMps) * 0.45;
      this.velocity.y -= sinkMps;
      this.pitchRad = THREE.MathUtils.lerp(this.pitchRad, -0.22, 1.5 * clampedDt);
    } else if (this.position.y < 15 && this.velocity.y < -1.5) {
      const geFactor = 1 - this.position.y / 15;
      this.velocity.y += geFactor * 2.8;
    }

    const prevY = this.position.y;
    this.position.addScaledVector(this.velocity, clampedDt);
    this.verticalSpeedMps = (this.position.y - prevY) / clampedDt;

    // 지면 접지 / 착륙 판정
    if (this.position.y <= 0) {
      this.position.y = 0;
      if (this.gearDeployed && Math.abs(this.rollRad) < 0.35 && this.verticalSpeedMps > -22) {
        this.onGround = true;
        this.justTouchedDown = true;
        this.pitchRad = 0;
        this.rollRad = 0;
        this.verticalSpeedMps = 0;
        this.syncQuaternion();
      } else {
        this.position.y = 4.0;
        this.pitchRad = Math.max(0.12, this.pitchRad);
        this.rollRad *= 0.4;
        this.speedMps = Math.max(this.speedMps, p.takeoffSpeedMps * 1.05);
        this.syncQuaternion();
      }
    }
  }

  public getYawRad(): number {
    return this.yawRad;
  }

  public getPitchRad(): number {
    return this.pitchRad;
  }

  public getRollRad(): number {
    return this.rollRad;
  }

  public applyGuidedPose(
    pos: THREE.Vector3,
    yawRad: number,
    pitchRad: number,
    rollRad: number,
    speedMps: number,
    throttle: number,
    onGround: boolean,
    dt: number,
    airbrake = false
  ): void {
    const prevY = this.position.y;
    const wasOnGround = this.onGround;
    this.position.copy(pos);
    this.yawRad = yawRad;
    this.pitchRad = pitchRad;
    this.rollRad = rollRad;
    this.speedMps = Math.max(0, speedMps);
    this.throttle = THREE.MathUtils.clamp(throttle, 0, 1);
    this.actualThrottle = THREE.MathUtils.lerp(
      this.actualThrottle,
      this.throttle,
      Math.min(1, 2.0 * Math.max(0.001, dt))
    );
    this.onGround = onGround;
    this.airbrake = airbrake;
    this.afterburner = false;
    this.stalling = false;
    this.verticalSpeedMps = onGround ? 0 : (pos.y - prevY) / Math.max(0.001, dt);
    const targetG = onGround ? 1.0 : THREE.MathUtils.clamp(1 / Math.max(0.35, Math.cos(rollRad)), 0.8, 3.2);
    this.gLoad = THREE.MathUtils.lerp(this.gLoad, targetG, Math.min(1, 8 * Math.max(0.001, dt)));
    if (!wasOnGround && onGround) {
      this.justTouchedDown = true;
    }
    this.syncQuaternion();
    this.syncVelocityFromForward();
  }

  public getPosition(): THREE.Vector3 {
    return this.position;
  }

  public getVelocity(): THREE.Vector3 {
    return this.velocity;
  }

  public getQuaternion(): THREE.Quaternion {
    return this.quaternion;
  }

  public getTelemetry(spec: AircraftSpec): FlightTelemetry {
    const alt = Math.max(0, this.position.y);
    const speedOfSound = alt > 11000 ? 295 : THREE.MathUtils.lerp(340.3, 295, alt / 11000);
    const airDensityRatio = Math.exp(-alt / 8500);
    const headingRad = ((-this.yawRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

    return {
      aircraftId: spec.id,
      speedMps: this.speedMps,
      speedKmh: this.speedMps * 3.6,
      iasKmh: this.speedMps * Math.sqrt(airDensityRatio) * 3.6,
      mach: this.speedMps / speedOfSound,
      altitudeM: alt,
      verticalSpeedMps: this.verticalSpeedMps,
      headingDeg: THREE.MathUtils.radToDeg(headingRad),
      pitchDeg: THREE.MathUtils.radToDeg(this.pitchRad),
      rollDeg: THREE.MathUtils.radToDeg(-this.rollRad),
      gLoad: this.gLoad,
      throttle: this.throttle,
      actualThrottle: this.actualThrottle,
      afterburner: this.afterburner,
      airbrake: this.airbrake,
      payloadMassKg: this.payloadMassKg,
      onGround: this.onGround,
      stalling: this.stalling,
      gearDeployed: this.gearDeployed,
      bayOpen: this.bayOpen,
    };
  }
}
