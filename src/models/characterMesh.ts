import * as THREE from 'three';
import type { CharacterPreset } from '../types';
import {
  createFlightSuitTexture,
  createRokafRoundelTexture,
  createTaegeukgiTexture,
} from './textures';

/**
 * 한국 공군(ROKAF) 남녀 조종사/요원 3D 캐릭터 (인체 비례 조형 · 2단 관절).
 * 기본 메시는 정확히 1.80m 높이(발바닥 y=0 ~ 정수리 y=1.80)로 구성한 뒤,
 * 프리셋 신장(1.30m / 1.80m)에 맞춰 정확히 스케일링합니다.
 */
export class CharacterRig {
  public readonly root = new THREE.Group();
  private readonly bodyScaleGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly helmetGroup = new THREE.Group();
  private readonly hairGroup = new THREE.Group();
  private readonly ponytailGroup = new THREE.Group();

  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftElbowPivot = new THREE.Group();
  private readonly rightElbowPivot = new THREE.Group();

  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly leftKneePivot = new THREE.Group();
  private readonly rightKneePivot = new THREE.Group();

  private readonly torsoLatheMesh: THREE.Mesh;
  private readonly pelvisMesh: THREE.Mesh;

  private helmetEnabled = true;
  private gaitPhase = 0;
  private lastAnimTimeSec: number | null = null;
  private smoothedMove = 0;
  private smoothedSprint = 0;

  constructor(preset: CharacterPreset) {
    this.root.add(this.bodyScaleGroup);
    // 골반/허리 높이(0.90m)를 피벗으로 삼아 상체 전경 시 목·어깨·팔·머리가 일체로 회전하도록 구성
    this.torsoGroup.position.set(0, 0.90, 0);
    this.bodyScaleGroup.add(this.torsoGroup);

    const suitTex = createFlightSuitTexture();
    const suitMat = new THREE.MeshStandardMaterial({
      map: suitTex,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.05,
    });
    const suitTrimMat = new THREE.MeshStandardMaterial({
      color: 0x3b4936,
      roughness: 0.82,
    });
    const harnessMat = new THREE.MeshStandardMaterial({
      color: 0x21262c,
      roughness: 0.65,
      metalness: 0.12,
    });
    const metalBuckleMat = new THREE.MeshStandardMaterial({
      color: 0xc8d0d8,
      metalness: 0.88,
      roughness: 0.22,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.55,
      metalness: 0.15,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: 0x0c0d0f,
      roughness: 0.9,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xe3b692,
      roughness: 0.55,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x1a181a,
      roughness: 0.75,
    });
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: 0x9aa6b2,
      roughness: 0.24,
      metalness: 0.35,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
    });
    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e1824,
      roughness: 0.06,
      metalness: 0.9,
      clearcoat: 1.0,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x2b3328,
      roughness: 0.72,
    });
    const flagMat = new THREE.MeshBasicMaterial({ map: createTaegeukgiTexture() });
    const roundelMat = new THREE.MeshBasicMaterial({
      map: createRokafRoundelTexture(),
      transparent: true,
    });
    const wingBadgeMat = new THREE.MeshStandardMaterial({
      color: 0xf4c430,
      metalness: 0.78,
      roughness: 0.24,
    });

    // 1. 인체 곡선 골반 & 몸통 (torsoGroup 기준 y=-0.02..+0.575 => 전체 높이 0.88..1.475m)
    this.pelvisMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.165, 16, 12),
      suitMat
    );
    this.pelvisMesh.position.y = 0.0;
    this.pelvisMesh.scale.set(1.06, 0.76, 0.74);
    this.pelvisMesh.castShadow = true;
    this.torsoGroup.add(this.pelvisMesh);

    const torsoProfile = [
      new THREE.Vector2(0.01, -0.02),
      new THREE.Vector2(0.155, 0.01),
      new THREE.Vector2(0.145, 0.12), // 잘록한 허리
      new THREE.Vector2(0.165, 0.25), // 흉곽
      new THREE.Vector2(0.195, 0.42), // 상흉부
      new THREE.Vector2(0.18, 0.52),  // 어깨 라운드
      new THREE.Vector2(0.08, 0.57),  // 목 칼라 베이스
      new THREE.Vector2(0.01, 0.575),
    ];
    this.torsoLatheMesh = new THREE.Mesh(
      new THREE.LatheGeometry(torsoProfile, 18),
      suitMat
    );
    this.torsoLatheMesh.scale.set(1.05, 1.0, 0.68);
    this.torsoLatheMesh.castShadow = true;
    this.torsoGroup.add(this.torsoLatheMesh);

    // 비행복 칼라, 중앙 지퍼, 서바이벌 하네스 & 금속 퀵릴리즈 버클
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.072, 0.022, 8, 16),
      suitTrimMat
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.565;

    const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.44, 0.02), harnessMat);
    zipper.position.set(0, 0.31, -0.125);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.16, 0.055, 16), harnessMat);
    belt.scale.set(1.06, 1, 0.73);
    belt.position.y = 0.06;

    const chestBuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 12), metalBuckleMat);
    chestBuckle.rotation.x = Math.PI / 2;
    chestBuckle.position.set(0, 0.22, -0.128);

    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.028, 0.015), wingBadgeMat);
    badge.position.set(-0.075, 0.42, -0.13);
    const nameTag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.024, 0.015), harnessMat);
    nameTag.position.set(0.075, 0.42, -0.13);

    this.torsoGroup.add(collar, zipper, belt, chestBuckle, badge, nameTag);

    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.46, 0.24), harnessMat);
      strap.position.set(side * 0.095, 0.30, 0);
      strap.rotation.z = side * -0.06;
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.024), suitTrimMat);
      pocket.position.set(side * 0.085, 0.31, -0.122);
      this.torsoGroup.add(strap, pocket);
    }

    // 2. 2단 관절 양팔 (어깨 -> 상완 -> 팔꿈치 -> 전완 -> 장갑 손 + 엄지) — torsoGroup 자식
    const buildArm = (side: -1 | 1, shoulderPivot: THREE.Group, elbowPivot: THREE.Group) => {
      shoulderPivot.position.set(side * 0.225, 0.49, 0);

      const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), suitMat);
      deltoid.castShadow = true;

      const upperArm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.054, 0.045, 0.27, 12),
        suitMat
      );
      upperArm.position.y = -0.135;
      upperArm.castShadow = true;

      if (side === -1) {
        const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.074, 0.05), flagMat);
        patch.position.set(-0.056, -0.10, 0);
        patch.rotation.y = -Math.PI / 2;
        shoulderPivot.add(patch);
      } else {
        const rPatch = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.042), roundelMat);
        rPatch.position.set(0.056, -0.10, 0);
        rPatch.rotation.y = Math.PI / 2;
        shoulderPivot.add(rPatch);
      }

      elbowPivot.position.y = -0.27;
      const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), suitMat);
      const forearm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.036, 0.25, 12),
        suitMat
      );
      forearm.position.y = -0.125;
      forearm.castShadow = true;

      // 장갑 손 + 엄지
      const wristCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.036, 0.035, 10), gloveMat);
      wristCuff.position.y = -0.245;
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), gloveMat);
      palm.scale.set(0.75, 1.25, 0.95);
      palm.position.y = -0.285;
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.028, 4, 6), gloveMat);
      thumb.position.set(-side * 0.025, -0.275, -0.032);
      thumb.rotation.x = -0.4;

      elbowPivot.add(elbowBall, forearm, wristCuff, palm, thumb);
      shoulderPivot.add(deltoid, upperArm, elbowPivot);
      this.torsoGroup.add(shoulderPivot);
    };
    buildArm(-1, this.leftArmPivot, this.leftElbowPivot);
    buildArm(1, this.rightArmPivot, this.rightElbowPivot);

    // 3. 2단 관절 양다리 (고관절 -> 허벅지 -> 무릎 -> 종아리 -> 레이스업 전투화)
    const buildLeg = (side: -1 | 1, hipPivot: THREE.Group, kneePivot: THREE.Group) => {
      hipPivot.position.set(side * 0.10, 0.87, 0);

      const thigh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082, 0.064, 0.40, 14),
        suitMat
      );
      thigh.position.y = -0.20;
      thigh.castShadow = true;

      // 파일럿 니보드 / 허벅지 포켓
      const thighPocket = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.13, 0.04), suitTrimMat);
      thighPocket.position.set(side * 0.052, -0.21, -0.035);
      thighPocket.rotation.y = side * -0.4;

      kneePivot.position.y = -0.40;
      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), suitTrimMat);
      const calf = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.048, 0.33, 14),
        suitMat
      );
      calf.position.y = -0.165;
      calf.castShadow = true;

      // 전투화(발목 컷, 레이스 덮개, 둥근 앞코, 밑창 y=-0.47 => 총합 0.87 - 0.40 - 0.47 = 0.00m!)
      const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.056, 0.14, 12), bootMat);
      bootShaft.position.y = -0.35;
      const bootBody = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.08, 0.18), bootMat);
      bootBody.position.set(0, -0.415, -0.035);
      bootBody.castShadow = true;
      const toeBox = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), bootMat);
      toeBox.scale.set(1.0, 0.72, 1.3);
      toeBox.position.set(0, -0.42, -0.12);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.025, 0.255), soleMat);
      sole.position.set(0, -0.4575, -0.05);

      kneePivot.add(kneeCap, calf, bootShaft, bootBody, toeBox, sole);
      hipPivot.add(thigh, thighPocket, kneePivot);
      this.bodyScaleGroup.add(hipPivot);
    };
    buildLeg(-1, this.leftLegPivot, this.leftKneePivot);
    buildLeg(1, this.rightLegPivot, this.rightKneePivot);

    // 4. 머리, 얼굴 조형, 헤어 & HGU-55/P 비행 헬멧 (torsoGroup 기준 y=0.57 => 전체 1.47..1.80m)
    this.headGroup.position.set(0, 0.57, 0);
    this.torsoGroup.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.09, 12), skinMat);
    neck.position.y = 0.04;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 16), skinMat);
    head.scale.set(0.88, 1.07, 0.96);
    head.position.y = 0.185;
    head.castShadow = true;
    this.headGroup.add(neck, head);

    // 귀, 코, 눈, 눈썹
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), skinMat);
      ear.scale.set(0.45, 1.15, 0.75);
      ear.position.set(sx * 0.096, 0.185, 0.005);

      const sclera = new THREE.Mesh(
        new THREE.SphereGeometry(0.015, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xf8fafc })
      );
      sclera.position.set(sx * 0.036, 0.20, -0.098);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 8), hairMat);
      pupil.position.set(sx * 0.036, 0.20, -0.11);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.007, 0.01), hairMat);
      brow.position.set(sx * 0.036, 0.222, -0.104);
      this.headGroup.add(ear, sclera, pupil, brow);
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.032, 6), skinMat);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 0.178, -0.112);
    const mouth = new THREE.Mesh(
      new THREE.BoxGeometry(0.034, 0.007, 0.01),
      new THREE.MeshStandardMaterial({ color: 0xb97a68, roughness: 0.6 })
    );
    mouth.position.set(0, 0.142, -0.102);
    this.headGroup.add(nose, mouth);

    // 헤어 (헬멧 벗었을 때)
    const hairCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.116, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairCrown.scale.set(0.90, 1.07, 0.99);
    hairCrown.position.y = 0.194;
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), hairMat);
    hairBack.scale.set(0.88, 0.95, 0.78);
    hairBack.position.set(0, 0.175, 0.026);
    this.hairGroup.add(hairCrown, hairBack);

    const hairTie = new THREE.Mesh(
      new THREE.TorusGeometry(0.028, 0.008, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a })
    );
    hairTie.position.set(0, 0.175, 0.11);
    const ponyUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.11, 10), hairMat);
    ponyUpper.position.set(0, 0.135, 0.135);
    ponyUpper.rotation.x = 0.42;
    const ponyTip = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.12, 10), hairMat);
    ponyTip.position.set(0, 0.045, 0.165);
    ponyTip.rotation.x = Math.PI - 0.15;
    this.ponytailGroup.add(hairTie, ponyUpper, ponyTip);
    this.hairGroup.add(this.ponytailGroup);
    this.headGroup.add(this.hairGroup);

    // HGU-55/P 공군 비행 헬멧 + 금속 레일 + 스모크 바이저 + 산소마스크 실루엣
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.136, 18, 16), helmetMat);
    shell.position.y = 0.195;
    shell.scale.set(0.97, 1.02, 1.07);
    shell.castShadow = true;

    const visorCover = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.048, 0.09),
      helmetMat
    );
    visorCover.position.set(0, 0.275, -0.075);
    visorCover.rotation.x = 0.35;

    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(
        0.139,
        16,
        12,
        -Math.PI * 0.34,
        Math.PI * 0.68,
        Math.PI * 0.26,
        Math.PI * 0.34
      ),
      visorMat
    );
    visor.position.set(0, 0.195, -0.012);
    visor.rotation.y = Math.PI;

    for (const sx of [-1, 1]) {
      const earCup = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.03, 12), helmetMat);
      earCup.rotation.z = Math.PI / 2;
      earCup.position.set(sx * 0.126, 0.185, 0.005);
      this.helmetGroup.add(earCup);
    }

    const micBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.11, 6), harnessMat);
    micBoom.rotation.z = Math.PI / 2;
    micBoom.rotation.y = 0.7;
    micBoom.position.set(-0.045, 0.135, -0.095);

    this.helmetGroup.add(shell, visorCover, visor, micBoom);
    this.headGroup.add(this.helmetGroup);

    this.applyPreset(preset);
    this.setHelmet(true, preset);
  }

  public applyPreset(preset: CharacterPreset): void {
    const scale = preset.heightM / 1.8;
    this.bodyScaleGroup.scale.setScalar(scale);

    this.torsoLatheMesh.scale.set(1.05 * preset.shoulderWidthScale, 1.0, 0.68 * preset.torsoBulkScale);
    this.pelvisMesh.scale.set(1.06 * preset.hipWidthScale, 0.76, 0.74);
    this.leftArmPivot.position.x = -0.225 * preset.shoulderWidthScale;
    this.rightArmPivot.position.x = 0.225 * preset.shoulderWidthScale;
    this.ponytailGroup.visible = preset.gender === 'female' && !this.helmetEnabled;
  }

  public setHelmet(enabled: boolean, preset: CharacterPreset): void {
    this.helmetEnabled = enabled;
    this.helmetGroup.visible = enabled;
    this.hairGroup.visible = !enabled;
    this.ponytailGroup.visible = !enabled && preset.gender === 'female';
  }

  public isHelmetEnabled(): boolean {
    return this.helmetEnabled;
  }

  public setFirstPersonHidden(isFps: boolean): void {
    this.headGroup.visible = !isFps;
  }

  /**
   * 테스트·진단용 관절 자세 및 목-칼라 간격(m) 조회
   */
  public getJointDiagnostics(): {
    torsoPitchRad: number;
    headPitchRad: number;
    leftHipRad: number;
    rightHipRad: number;
    leftKneeRad: number;
    rightKneeRad: number;
    collarToNeckBaseGapM: number;
  } {
    this.root.updateMatrixWorld(true);
    const collarWorld = new THREE.Vector3(0, 0.565, 0).applyMatrix4(this.torsoGroup.matrixWorld);
    const neckBaseWorld = new THREE.Vector3(0, -0.005, 0).applyMatrix4(this.headGroup.matrixWorld);
    return {
      torsoPitchRad: this.torsoGroup.rotation.x,
      headPitchRad: this.headGroup.rotation.x,
      leftHipRad: this.leftLegPivot.rotation.x,
      rightHipRad: this.rightLegPivot.rotation.x,
      leftKneeRad: this.leftKneePivot.rotation.x,
      rightKneeRad: this.rightKneePivot.rotation.x,
      collarToNeckBaseGapM: collarWorld.distanceTo(neckBaseWorld),
    };
  }

  public updateAnimation(
    speedMps: number,
    isGrounded: boolean,
    isCrouching: boolean,
    timeSec: number
  ): void {
    // 1. 연속 위상 적분 (걷기↔달리기 가감속 시 주파수 변화로 인한 다리 튐 방지)
    const targetMove = THREE.MathUtils.clamp(speedMps / 3.6, 0, 1);
    const targetSprint = THREE.MathUtils.clamp((speedMps - 4.2) / 5.5, 0, 1);

    if (this.lastAnimTimeSec === null || timeSec < this.lastAnimTimeSec) {
      this.smoothedMove = targetMove;
      this.smoothedSprint = targetSprint;
      const initFreq = THREE.MathUtils.lerp(6.4, 11.2, this.smoothedSprint);
      this.gaitPhase = timeSec * initFreq;
    } else {
      const dt = THREE.MathUtils.clamp(timeSec - this.lastAnimTimeSec, 0, 0.1);
      const damp = 1 - Math.exp(-12 * dt);
      this.smoothedMove += (targetMove - this.smoothedMove) * damp;
      this.smoothedSprint += (targetSprint - this.smoothedSprint) * damp;
      if (targetMove === 0 && this.smoothedMove < 0.002) {
        this.smoothedMove = 0;
        this.smoothedSprint = 0;
      }
      const freq = THREE.MathUtils.lerp(6.4, 11.2, this.smoothedSprint);
      this.gaitPhase = (this.gaitPhase + dt * freq) % (Math.PI * 2000);
    }
    this.lastAnimTimeSec = timeSec;

    const move = this.smoothedMove;
    const sprint = this.smoothedSprint;
    const pL = this.gaitPhase;
    const pR = this.gaitPhase + Math.PI;

    // 2. 하체 (-Z 정면 기준: 고관절 +는 전진 스윙, 무릎 -는 후방 굽힘)
    if (isGrounded) {
      const hipAmp = THREE.MathUtils.lerp(0.42, 0.78, sprint);
      const hipBias = THREE.MathUtils.lerp(0.05, 0.12, sprint);
      const crouchHip = isCrouching ? 0.62 : 0;
      const swingKneeDepth = THREE.MathUtils.lerp(0.68, 1.48, sprint);
      const stanceKneeDepth = THREE.MathUtils.lerp(0.14, 0.36, sprint);
      const crouchKnee = isCrouching ? 1.18 : 0;

      const evalLeg = (phase: number) => {
        const hip = (Math.sin(phase) * hipAmp + hipBias) * move + crouchHip;
        const swingFlex = Math.pow(Math.max(0, Math.cos(phase - 0.35)), 1.3) * swingKneeDepth;
        const stanceFlex = Math.pow(Math.max(0, Math.sin(phase - 0.9)), 2) * stanceKneeDepth;
        const knee = -Math.min(1.85, (swingFlex + stanceFlex) * move + crouchKnee);
        return { hip, knee };
      };

      const left = evalLeg(pL);
      const right = evalLeg(pR);
      this.leftLegPivot.rotation.x = left.hip;
      this.leftKneePivot.rotation.x = left.knee;
      this.rightLegPivot.rotation.x = right.hip;
      this.rightKneePivot.rotation.x = right.knee;
    } else {
      this.leftLegPivot.rotation.x = 0.36;
      this.leftKneePivot.rotation.x = -0.68;
      this.rightLegPivot.rotation.x = -0.22;
      this.rightKneePivot.rotation.x = -0.45;
    }

    // 3. 상체 교차 팔치기 + 골반 스침 방지를 위한 자연스러운 외전
    const armAbduct = THREE.MathUtils.lerp(0.06, 0.11, sprint * move);
    this.leftArmPivot.rotation.z = -armAbduct;
    this.rightArmPivot.rotation.z = armAbduct;

    const armAmp = THREE.MathUtils.lerp(0.38, 0.85, sprint);
    const leftArmSwing = isGrounded ? -Math.sin(pL) * armAmp * move : 0.38;
    const rightArmSwing = isGrounded ? Math.sin(pL) * armAmp * move : -0.18;
    this.leftArmPivot.rotation.x = leftArmSwing;
    this.rightArmPivot.rotation.x = rightArmSwing;

    const baseElbow = THREE.MathUtils.lerp(0.12, THREE.MathUtils.lerp(0.28, 1.22, sprint), move);
    const elbowLift = THREE.MathUtils.lerp(0.32, 0.45, sprint);
    this.leftElbowPivot.rotation.x = baseElbow + Math.max(0, leftArmSwing) * elbowLift;
    this.rightElbowPivot.rotation.x = baseElbow + Math.max(0, rightArmSwing) * elbowLift;

    // 4. 상체 전경(-X = 전방 숙임), 교차 트위스트, 시선 안정화, 질주 바운스 & 포니테일 찰랑임
    const breathe = Math.sin(timeSec * 2.1) * 0.012;
    const forwardLean =
      (isCrouching ? 0.24 : move * THREE.MathUtils.lerp(0.05, 0.22, sprint)) + (isGrounded ? 0 : 0.06);
    this.torsoGroup.rotation.x = -forwardLean + breathe;
    this.torsoGroup.rotation.y = isGrounded
      ? Math.sin(pL) * THREE.MathUtils.lerp(0.06, 0.13, sprint) * move
      : 0;
    this.torsoGroup.rotation.z = isGrounded
      ? Math.sin(pL) * THREE.MathUtils.lerp(0.015, 0.028, sprint) * move
      : 0;

    this.headGroup.rotation.x = -this.torsoGroup.rotation.x * 0.78;
    this.headGroup.rotation.y = -this.torsoGroup.rotation.y * 0.72;
    this.headGroup.rotation.z = -this.torsoGroup.rotation.z * 0.65;

    this.ponytailGroup.rotation.x = -0.08 * move - Math.abs(Math.sin(pL)) * 0.16 * sprint * move;

    const bobAmp = THREE.MathUtils.lerp(0.022, 0.058, sprint);
    const walkBob = isGrounded ? Math.abs(Math.sin(pL)) * bobAmp * move : 0;
    const crouchDrop = isCrouching ? -0.15 * this.bodyScaleGroup.scale.y : 0;
    this.bodyScaleGroup.position.y = crouchDrop + walkBob;
  }

  /**
   * 공군 지상 정비·급유·무장 요원용 안전 조끼(+선택적 야광 유도봉) 부착
   */
  public attachGroundCrewGear(vestColorHex: number, withMarshalingWands = false): void {
    const vestMat = new THREE.MeshStandardMaterial({
      color: vestColorHex,
      roughness: 0.52,
      metalness: 0.08,
    });
    const reflectiveMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x94a3b8,
      emissiveIntensity: 0.28,
      roughness: 0.2,
      metalness: 0.75,
    });

    const vestBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.194, 0.172, 0.35, 16),
      vestMat
    );
    vestBody.scale.set(1.06, 1.0, 0.78);
    vestBody.position.y = 0.31;
    vestBody.castShadow = true;

    const waistReflect = new THREE.Mesh(
      new THREE.CylinderGeometry(0.176, 0.178, 0.045, 16),
      reflectiveMat
    );
    waistReflect.scale.set(1.07, 1.0, 0.80);
    waistReflect.position.y = 0.18;

    const chestReflect = new THREE.Mesh(
      new THREE.CylinderGeometry(0.197, 0.192, 0.04, 16),
      reflectiveMat
    );
    chestReflect.scale.set(1.07, 1.0, 0.80);
    chestReflect.position.y = 0.39;

    this.torsoGroup.add(vestBody, waistReflect, chestReflect);

    for (const side of [-1, 1]) {
      const shoulderReflect = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.14, 0.24),
        reflectiveMat
      );
      shoulderReflect.position.set(side * 0.105, 0.45, 0);
      this.torsoGroup.add(shoulderReflect);
    }

    if (withMarshalingWands) {
      const gripMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
      const glowWandMat = new THREE.MeshBasicMaterial({ color: 0xff6b1a });
      for (const pivot of [this.leftElbowPivot, this.rightElbowPivot]) {
        const wandGroup = new THREE.Group();
        wandGroup.position.set(0, -0.30, -0.02);

        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 8), gripMat);
        handle.rotation.x = Math.PI / 2;
        handle.position.z = -0.04;

        const baton = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.32, 8), glowWandMat);
        baton.rotation.x = Math.PI / 2;
        baton.position.z = -0.24;

        wandGroup.add(handle, baton);
        pivot.add(wandGroup);
      }
    }
  }

  /**
   * 지상 급유·무장 장착·기체 유도 및 경례 작업 애니메이션
   */
  public updateWorkPose(
    mode: 'idle' | 'work_high' | 'work_crouch' | 'marshal' | 'salute',
    timeSec: number
  ): void {
    const scale = this.bodyScaleGroup.scale.y;
    this.torsoGroup.rotation.y = 0;
    this.torsoGroup.rotation.z = 0;
    this.headGroup.rotation.set(0, 0, 0);
    this.ponytailGroup.rotation.x = 0;

    if (mode === 'marshal') {
      this.leftLegPivot.rotation.x = 0.04;
      this.rightLegPivot.rotation.x = -0.04;
      this.leftKneePivot.rotation.x = 0;
      this.rightKneePivot.rotation.x = 0;
      this.bodyScaleGroup.position.y = 0;
      this.torsoGroup.rotation.x = -0.03;

      const wave = Math.sin(timeSec * 5.2);
      this.leftArmPivot.rotation.z = -1.75 - wave * 0.42;
      this.rightArmPivot.rotation.z = 1.75 + wave * 0.42;
      this.leftArmPivot.rotation.x = 0.42 + Math.cos(timeSec * 2.6) * 0.18;
      this.rightArmPivot.rotation.x = 0.42 + Math.cos(timeSec * 2.6) * 0.18;
      this.leftElbowPivot.rotation.x = 0.35;
      this.rightElbowPivot.rotation.x = 0.35;
      return;
    }

    if (mode === 'work_high') {
      this.leftLegPivot.rotation.x = 0.08;
      this.rightLegPivot.rotation.x = -0.08;
      this.leftKneePivot.rotation.x = 0;
      this.rightKneePivot.rotation.x = 0;
      this.bodyScaleGroup.position.y = 0;
      this.torsoGroup.rotation.x = 0.08;

      const w1 = Math.sin(timeSec * 4.8);
      const w2 = Math.cos(timeSec * 5.4);
      this.leftArmPivot.rotation.z = -0.22;
      this.rightArmPivot.rotation.z = 0.22;
      this.leftArmPivot.rotation.x = 1.95 + w1 * 0.22;
      this.rightArmPivot.rotation.x = 2.05 + w2 * 0.22;
      this.leftElbowPivot.rotation.x = 0.45 + Math.max(0, -w1) * 0.35;
      this.rightElbowPivot.rotation.x = 0.45 + Math.max(0, w2) * 0.35;
      return;
    }

    if (mode === 'work_crouch') {
      this.leftLegPivot.rotation.x = 0.65;
      this.rightLegPivot.rotation.x = 0.65;
      this.leftKneePivot.rotation.x = -1.2;
      this.rightKneePivot.rotation.x = -1.2;
      this.bodyScaleGroup.position.y = -0.15 * scale;
      this.torsoGroup.rotation.x = -0.28;
      this.headGroup.rotation.x = 0.20;

      const work = Math.sin(timeSec * 6.0);
      this.leftArmPivot.rotation.z = -0.12;
      this.rightArmPivot.rotation.z = 0.12;
      this.leftArmPivot.rotation.x = 1.05 + work * 0.18;
      this.rightArmPivot.rotation.x = 1.12 - work * 0.18;
      this.leftElbowPivot.rotation.x = 0.72 + Math.abs(work) * 0.25;
      this.rightElbowPivot.rotation.x = 0.72 + Math.abs(work) * 0.25;
      return;
    }

    if (mode === 'salute') {
      this.leftLegPivot.rotation.x = 0;
      this.rightLegPivot.rotation.x = 0;
      this.leftKneePivot.rotation.x = 0;
      this.rightKneePivot.rotation.x = 0;
      this.bodyScaleGroup.position.y = 0;
      this.torsoGroup.rotation.x = 0;

      this.leftArmPivot.rotation.z = -0.06;
      this.leftArmPivot.rotation.x = 0.04;
      this.leftElbowPivot.rotation.x = 0.12;

      this.rightArmPivot.rotation.z = 0.95;
      this.rightArmPivot.rotation.x = 1.05;
      this.rightElbowPivot.rotation.x = 1.65;
      return;
    }

    // 'idle'
    this.leftLegPivot.rotation.x = 0;
    this.rightLegPivot.rotation.x = 0;
    this.leftKneePivot.rotation.x = 0;
    this.rightKneePivot.rotation.x = 0;
    this.bodyScaleGroup.position.y = 0;
    this.torsoGroup.rotation.x = Math.sin(timeSec * 2.0) * 0.015;
    this.leftArmPivot.rotation.z = -0.06;
    this.rightArmPivot.rotation.z = 0.06;
    this.leftArmPivot.rotation.x = 0.05;
    this.rightArmPivot.rotation.x = 0.05;
    this.leftElbowPivot.rotation.x = 0.15;
    this.rightElbowPivot.rotation.x = 0.15;
  }
}
