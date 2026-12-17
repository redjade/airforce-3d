import * as THREE from 'three';
import type { AircraftId, CameraMode, PlayerMode } from '../types';
import type { AircraftAssembly } from '../models/aircraft/AircraftAssembly';
import type { BallisticsSystem } from './Ballistics';

export class CameraRig {
  public lookOffsetYaw = 0;
  public lookOffsetPitch = 0;

  private readonly smoothPos = new THREE.Vector3();
  private readonly headOffset = new THREE.Vector3();
  private readonly localHeadGoal = new THREE.Vector3();
  private readonly tmpEye = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpBack = new THREE.Vector3();
  private headRollLag = 0;
  private prevSpeedMps = 0;
  private initialized = false;

  public snap(): void {
    this.initialized = false;
    this.resetLookOffset();
  }

  public resetLookOffset(): void {
    this.lookOffsetYaw = 0;
    this.lookOffsetPitch = 0;
    this.headOffset.set(0, 0, 0);
    this.headRollLag = 0;
  }

  public addPilotingLookDelta(dx: number, dy: number): void {
    this.lookOffsetYaw = THREE.MathUtils.clamp(this.lookOffsetYaw - dx * 0.0025, -2.2, 2.2);
    this.lookOffsetPitch = THREE.MathUtils.clamp(this.lookOffsetPitch - dy * 0.0022, -0.75, 1.3);
  }

  private applyProjectionIfChanged(
    camera: THREE.PerspectiveCamera,
    nextFov: number,
    nextNear: number
  ): void {
    if (Math.abs(camera.fov - nextFov) > 0.001 || Math.abs(camera.near - nextNear) > 0.001) {
      camera.fov = nextFov;
      camera.near = nextNear;
      camera.updateProjectionMatrix();
    }
  }

  public update(
    camera: THREE.PerspectiveCamera,
    dt: number,
    playerMode: PlayerMode,
    cameraMode: CameraMode,
    characterPos: THREE.Vector3,
    characterEyeHeight: number,
    characterYaw: number,
    characterPitch: number,
    characterIsInterior: boolean,
    activeAircraft: AircraftAssembly | null,
    activeAircraftId: AircraftId,
    speedMps: number,
    ballistics: BallisticsSystem,
    shakeImpulse: number,
    onFootSpeedMps = 0,
    timeSec = 0,
    gLoad = 1,
    onGround = false,
    stalling = false,
    afterburner = false,
    airbrake = false,
    rollInput = 0,
    pitchInput = 0
  ): void {
    const safeDt = Math.max(0.004, Math.min(0.05, dt));
    const accelMps2 = (speedMps - this.prevSpeedMps) / safeDt;
    this.prevSpeedMps = speedMps;

    const shakeX = shakeImpulse > 0 ? (Math.random() - 0.5) * shakeImpulse * 0.9 : 0;
    const shakeY = shakeImpulse > 0 ? (Math.random() - 0.5) * shakeImpulse * 0.9 : 0;

    // 1. 폭탄캠(Weapon Cam) 우선 처리
    if (cameraMode === 'bomb_cam') {
      const target = ballistics.getBombCamTarget();
      if (target) {
        const dir = target.velocity.lengthSq() > 4
          ? target.velocity.clone().normalize()
          : new THREE.Vector3(0, -0.3, -1).normalize();
        const camPos = target.position
          .clone()
          .addScaledVector(dir, target.active ? -18 : -42)
          .add(new THREE.Vector3(8, target.active ? 7 : 22, 0));
        camPos.y = Math.max(1.5, camPos.y);
        camera.position.copy(camPos);
        camera.lookAt(target.position);
        this.applyProjectionIfChanged(camera, 58, 0.8);
        return;
      }
    }

    // 2. 도보 모드 카메라
    if (playerMode === 'on_foot') {
      const sprintBlend = THREE.MathUtils.clamp((onFootSpeedMps - 4.0) / 6.0, 0, 1);
      const targetOnFootFov = THREE.MathUtils.lerp(68, 76, sprintBlend);
      const nextFov = THREE.MathUtils.lerp(camera.fov, targetOnFootFov, Math.min(1, dt * 8));
      this.applyProjectionIfChanged(camera, nextFov, 0.22);

      if (cameraMode === 'first_person') {
        const moveRatio = Math.min(1, onFootSpeedMps / 4.0);
        const bobFreq = THREE.MathUtils.lerp(8.2, 14.5, sprintBlend);
        const bobY = Math.sin(timeSec * bobFreq * 2) * (0.025 + sprintBlend * 0.03) * moveRatio;
        camera.position.set(
          characterPos.x + shakeX,
          characterPos.y + characterEyeHeight + bobY + shakeY,
          characterPos.z
        );
        this.tmpEuler.set(characterPitch, characterYaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(this.tmpEuler);
        this.smoothPos.copy(camera.position);
        this.initialized = true;
        return;
      }

      // 도보 3인칭 (기체 내부 보행 시 벽을 뚫지 않도록 거리 자동 축소)
      const radius = characterIsInterior ? 1.85 : 4.4;
      const pivot = new THREE.Vector3(
        characterPos.x,
        characterPos.y + characterEyeHeight * 0.88,
        characterPos.z
      );
      const backX = Math.sin(characterYaw) * Math.cos(characterPitch * 0.65);
      const backZ = Math.cos(characterYaw) * Math.cos(characterPitch * 0.65);
      const backY = -Math.sin(characterPitch * 0.65) * 0.8 + 0.25;

      const desired = new THREE.Vector3(
        pivot.x + backX * radius,
        Math.max(characterPos.y + 0.35, pivot.y + backY * radius),
        pivot.z + backZ * radius
      );

      if (!this.initialized) {
        this.smoothPos.copy(desired);
        this.initialized = true;
      } else {
        this.smoothPos.lerp(desired, Math.min(1, dt * 14));
      }
      camera.position.set(this.smoothPos.x + shakeX, this.smoothPos.y + shakeY, this.smoothPos.z);
      camera.lookAt(pivot);
      return;
    }

    // 3. 비행 조종 모드 카메라
    if (!activeAircraft) return;
    activeAircraft.root.updateMatrixWorld(true);

    if (cameraMode === 'first_person') {
      activeAircraft.cockpitEyeAnchor.getWorldPosition(this.tmpEye);
      activeAircraft.cockpitEyeAnchor.getWorldQuaternion(this.tmpQuat);

      // 파일럿 머리 G-하중 / 가감속 관성 / 기체 버펫(실속 · 활주) 다이나믹스
      const yComp = THREE.MathUtils.clamp(-(gLoad - 1) * 0.022 + pitchInput * 0.01, -0.1, 0.05);
      const zSurge = THREE.MathUtils.clamp(
        accelMps2 * 0.0012 + (afterburner ? 0.024 : 0) - (airbrake ? 0.024 : 0),
        -0.04,
        0.048
      );
      const xLean = THREE.MathUtils.clamp(-rollInput * 0.042, -0.05, 0.05);

      const runwayVibAmp = onGround && speedMps > 5 ? Math.min(0.014, speedMps * 0.00028) : 0;
      const buffetAmp = stalling || gLoad > 4.2 ? (stalling ? 0.022 : Math.min(0.02, (gLoad - 4.2) * 0.006)) : 0;
      const microHumY =
        Math.sin(timeSec * 41) * (runwayVibAmp + buffetAmp) +
        (speedMps > 8 ? Math.sin(timeSec * 19) * 0.0022 : 0);
      const microHumX = Math.cos(timeSec * 33) * (runwayVibAmp * 0.7 + buffetAmp * 0.9);

      this.localHeadGoal.set(xLean + microHumX, yComp + microHumY, zSurge);
      this.headOffset.lerp(this.localHeadGoal, Math.min(1, safeDt * 11));
      this.headRollLag = THREE.MathUtils.lerp(
        this.headRollLag,
        THREE.MathUtils.clamp(-rollInput * 0.055, -0.07, 0.07),
        Math.min(1, safeDt * 9)
      );

      const rotatedOffset = this.headOffset.clone().applyQuaternion(this.tmpQuat);
      this.tmpEuler.set(this.lookOffsetPitch, this.lookOffsetYaw, this.headRollLag, 'YXZ');
      const offsetQuat = new THREE.Quaternion().setFromEuler(this.tmpEuler);
      camera.position.set(
        this.tmpEye.x + rotatedOffset.x + shakeX,
        this.tmpEye.y + rotatedOffset.y + shakeY,
        this.tmpEye.z + rotatedOffset.z
      );
      camera.quaternion.copy(this.tmpQuat).multiply(offsetQuat);
      const cockpitTargetFov = THREE.MathUtils.clamp(
        68 + (speedMps / 700) * 8 + (afterburner ? 2.5 : 0),
        68,
        78
      );
      const nextFov = THREE.MathUtils.lerp(camera.fov, cockpitTargetFov, Math.min(1, safeDt * 6));
      this.applyProjectionIfChanged(camera, nextFov, 0.08);
      return;
    }

    // 조종 3인칭 추적 카메라
    const distByPlane =
      activeAircraftId === 'b52'
        ? 58
        : activeAircraftId === 'b2'
        ? 54
        : activeAircraftId === 'c130'
        ? 42
        : activeAircraftId === 'b17'
        ? 36
        : activeAircraftId === 'sr71'
        ? 31
        : activeAircraftId === 'a10'
        ? 27
        : activeAircraftId === 'b25' || activeAircraftId === 'f15' || activeAircraftId === 'f22'
        ? 26
        : activeAircraftId === 'f80' || activeAircraftId === 'p51d' || activeAircraftId === 'f86' || activeAircraftId === 'f16'
        ? 21
        : 25;
    const heightByPlane =
      activeAircraftId === 'b52'
        ? 14
        : activeAircraftId === 'b2'
        ? 13.0
        : activeAircraftId === 'c130'
        ? 10
        : activeAircraftId === 'b17'
        ? 8.6
        : activeAircraftId === 'sr71'
        ? 6.8
        : activeAircraftId === 'a10'
        ? 5.9
        : activeAircraftId === 'b25' || activeAircraftId === 'f15' || activeAircraftId === 'f22'
        ? 5.8
        : activeAircraftId === 'f80' || activeAircraftId === 'p51d' || activeAircraftId === 'f86' || activeAircraftId === 'f16'
        ? 4.4
        : 5.4;

    const planePos = activeAircraft.root.position;
    const planeQuat = activeAircraft.root.quaternion;

    this.tmpEuler.set(this.lookOffsetPitch * 0.7, this.lookOffsetYaw, 0, 'YXZ');
    const orbitQuat = new THREE.Quaternion().setFromEuler(this.tmpEuler);
    const combinedQuat = planeQuat.clone().multiply(orbitQuat);

    this.tmpBack
      .set(0, heightByPlane, distByPlane)
      .applyQuaternion(combinedQuat)
      .add(planePos);

    this.tmpBack.y = Math.max(1.2, this.tmpBack.y);
    camera.position.set(this.tmpBack.x + shakeX, this.tmpBack.y + shakeY, this.tmpBack.z);

    const lookAhead = new THREE.Vector3(0, 2.2, -16).applyQuaternion(planeQuat).add(planePos);
    camera.lookAt(lookAhead);

    // 속도에 따른 동적 FOV 연출 (마하 3 비행 체감)
    const targetFov = THREE.MathUtils.clamp(62 + (speedMps / 1050) * 22, 62, 86);
    const nextFov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 5));
    this.applyProjectionIfChanged(camera, nextFov, 0.8);
  }
}
