import * as THREE from 'three';
import type { TeamId } from '../multiplayer/protocol';
import { onRunway } from '../data/airbases';
import { CHARACTER_PRESETS } from '../data/characters';
import { CharacterRig } from '../models/characterMesh';
import { createWeaponMesh } from '../models/weaponsMesh';
import type {
  AircraftId,
  GroundServicePhase,
  GroundServiceSnapshot,
  WeaponSpec,
} from '../types';

export function isInBaseServiceZone(logicalX: number, logicalZ: number, team: TeamId = 'A'): boolean {
  if (team === 'B') return onRunway(team, logicalX, logicalZ) ||
    (logicalX >= 328 && logicalX <= 690 && logicalZ >= -18710 && logicalZ <= -18290);
  return logicalX >= -245 && logicalX <= 115 && logicalZ >= -2780 && logicalZ <= 470;
}

interface ServiceLayout {
  fuelTruckStart: [number, number];
  fuelTruckStop: [number, number];
  fuelPortLocal: [number, number, number];
  ordnanceCartStart: [number, number];
  ordnanceCartStop: [number, number];
  ordnanceTargetLocal: [number, number, number];
  leadStart: [number, number];
  leadStop: [number, number];
  leadLookAt: [number, number];
  inspectStop: [number, number];
  inspectLookAt: [number, number];
}

const standardLayouts: Record<import("../types").ClassicSlot, ServiceLayout> = {
  b52: {
    fuelTruckStart: [18.5, -24.0],
    fuelTruckStop: [14.5, 4.0],
    fuelPortLocal: [10.5, 3.8, 1.5],
    ordnanceCartStart: [-10.5, -26.0],
    ordnanceCartStop: [-7.8, -1.5],
    ordnanceTargetLocal: [-1.5, 2.5, 0.0],
    leadStart: [-10.5, -34.0],
    leadStop: [-4.2, -26.5],
    leadLookAt: [0.0, -14.0],
    inspectStop: [9.5, -6.5],
    inspectLookAt: [0.0, -5.0],
  },
  c130: {
    fuelTruckStart: [16.0, -22.0],
    fuelTruckStop: [12.5, 1.5],
    fuelPortLocal: [9.0, 3.9, -0.3],
    ordnanceCartStart: [-8.5, 32.0],
    ordnanceCartStop: [-5.2, 11.8],
    ordnanceTargetLocal: [0.0, 1.5, 9.5],
    leadStart: [-8.0, -26.0],
    leadStop: [-3.5, -17.5],
    leadLookAt: [0.0, -10.0],
    inspectStop: [7.6, -5.2],
    inspectLookAt: [0.0, -2.5],
  },
  sr71: {
    fuelTruckStart: [11.5, -20.0],
    fuelTruckStop: [9.2, 3.5],
    fuelPortLocal: [5.8, 2.0, 3.2],
    ordnanceCartStart: [-9.5, -20.0],
    ordnanceCartStop: [-7.2, 2.0],
    ordnanceTargetLocal: [-1.8, 1.6, 1.5],
    leadStart: [-7.5, -25.0],
    leadStop: [-2.8, -18.5],
    leadLookAt: [0.0, -10.0],
    inspectStop: [5.5, -4.8],
    inspectLookAt: [0.0, -2.0],
  },
  ju88: {
    fuelTruckStart: [10.5, -16.0],
    fuelTruckStop: [8.5, 1.5],
    fuelPortLocal: [5.5, 2.2, -0.5],
    ordnanceCartStart: [-9.0, -16.0],
    ordnanceCartStop: [-7.0, 0.5],
    ordnanceTargetLocal: [-3.8, 1.8, -0.5],
    leadStart: [-7.0, -16.0],
    leadStop: [-2.6, -9.8],
    leadLookAt: [0.0, -3.5],
    inspectStop: [5.0, -4.8],
    inspectLookAt: [0.0, -1.0],
  },
  f80: {
    fuelTruckStart: [10.0, -14.0],
    fuelTruckStop: [7.8, 1.8],
    fuelPortLocal: [4.8, 1.35, 0.1],
    ordnanceCartStart: [-8.5, -14.0],
    ordnanceCartStop: [-6.4, 0.8],
    ordnanceTargetLocal: [-2.8, 0.85, -0.2],
    leadStart: [-6.0, -14.0],
    leadStop: [-2.4, -8.5],
    leadLookAt: [0.0, -2.5],
    inspectStop: [4.6, -4.0],
    inspectLookAt: [0.0, -1.0],
  },
  b25: {
    fuelTruckStart: [11.5, -18.0],
    fuelTruckStop: [8.8, 2.2],
    fuelPortLocal: [5.5, 2.2, -0.5],
    ordnanceCartStart: [-9.5, -18.0],
    ordnanceCartStop: [-6.8, -0.5],
    ordnanceTargetLocal: [-0.4, 1.5, -1.0],
    leadStart: [-7.5, -18.0],
    leadStop: [-2.8, -11.5],
    leadLookAt: [0.0, -4.5],
    inspectStop: [5.0, -5.0],
    inspectLookAt: [0.0, -1.5],
  },
  b17: {
    fuelTruckStart: [14.5, -22.0],
    fuelTruckStop: [11.8, 3.0],
    fuelPortLocal: [8.2, 3.0, -2.5],
    ordnanceCartStart: [-11.0, -22.0],
    ordnanceCartStop: [-8.4, -2.5],
    ordnanceTargetLocal: [-0.5, 1.8, -2.5],
    leadStart: [-8.5, -24.0],
    leadStop: [-3.4, -15.5],
    leadLookAt: [0.0, -7.0],
    inspectStop: [6.8, -6.0],
    inspectLookAt: [0.0, -3.0],
  },
  p51d: {
    fuelTruckStart: [10.0, -14.0],
    fuelTruckStop: [7.6, 1.5],
    fuelPortLocal: [4.6, 1.35, -0.3],
    ordnanceCartStart: [-8.5, -14.0],
    ordnanceCartStop: [-6.2, 0.6],
    ordnanceTargetLocal: [-2.4, 1.35, -0.45],
    leadStart: [-6.0, -14.0],
    leadStop: [-2.4, -8.5],
    leadLookAt: [0.0, -2.5],
    inspectStop: [4.6, -4.0],
    inspectLookAt: [0.0, -1.0],
  },
  f86: {
    fuelTruckStart: [10.0, -14.0],
    fuelTruckStop: [7.8, 1.8],
    fuelPortLocal: [4.8, 1.35, 0.1],
    ordnanceCartStart: [-8.5, -14.0],
    ordnanceCartStop: [-6.4, 0.8],
    ordnanceTargetLocal: [-2.8, 1.1, 0.2],
    leadStart: [-6.0, -14.0],
    leadStop: [-2.4, -8.5],
    leadLookAt: [0.0, -2.5],
    inspectStop: [4.6, -4.0],
    inspectLookAt: [0.0, -1.0],
  },
  f16: {
    fuelTruckStart: [11.0, -16.0],
    fuelTruckStop: [8.4, 1.8],
    fuelPortLocal: [4.8, 1.5, 0.4],
    ordnanceCartStart: [-9.0, -16.0],
    ordnanceCartStop: [-6.8, 0.8],
    ordnanceTargetLocal: [-2.55, 1.32, 0.75],
    leadStart: [-6.5, -16.0],
    leadStop: [-2.6, -10.5],
    leadLookAt: [0.0, -3.5],
    inspectStop: [4.8, -5.0],
    inspectLookAt: [0.0, -1.5],
  },
  f15: {
    fuelTruckStart: [12.5, -18.0],
    fuelTruckStop: [9.4, 2.2],
    fuelPortLocal: [6.0, 1.65, 0.2],
    ordnanceCartStart: [-10.0, -18.0],
    ordnanceCartStop: [-7.5, 0.6],
    ordnanceTargetLocal: [-2.2, 1.38, -0.2],
    leadStart: [-7.5, -20.0],
    leadStop: [-3.0, -12.5],
    leadLookAt: [0.0, -4.5],
    inspectStop: [5.8, -5.5],
    inspectLookAt: [0.0, -2.0],
  },
  f22: {
    fuelTruckStart: [12.5, -18.0],
    fuelTruckStop: [9.5, 2.0],
    fuelPortLocal: [5.5, 1.6, 0.4],
    ordnanceCartStart: [-10.0, -18.0],
    ordnanceCartStop: [-7.2, 0.5],
    ordnanceTargetLocal: [-0.95, 1.35, 0.0],
    leadStart: [-7.2, -19.0],
    leadStop: [-2.9, -11.5],
    leadLookAt: [0.0, -4.0],
    inspectStop: [5.6, -5.0],
    inspectLookAt: [0.0, -1.5],
  },
  a10: {
    fuelTruckStart: [13.5, -17.0],
    fuelTruckStop: [10.4, 2.0],
    fuelPortLocal: [6.5, 1.45, 0.1],
    ordnanceCartStart: [-11.0, -17.0],
    ordnanceCartStop: [-8.0, 0.6],
    ordnanceTargetLocal: [-3.3, 1.2, 0.15],
    leadStart: [-7.2, -18.0],
    leadStop: [-2.8, -10.5],
    leadLookAt: [0.0, -3.5],
    inspectStop: [5.5, -4.8],
    inspectLookAt: [0.0, -1.2],
  },
  b2: {
    fuelTruckStart: [19.5, -22.0],
    fuelTruckStop: [15.5, 4.0],
    fuelPortLocal: [11.5, 2.2, 2.0],
    ordnanceCartStart: [-12.0, -24.0],
    ordnanceCartStop: [-8.8, 0.5],
    ordnanceTargetLocal: [-1.1, 1.45, 0.2],
    leadStart: [-10.0, -26.0],
    leadStop: [-4.0, -16.5],
    leadLookAt: [0.0, -5.5],
    inspectStop: [9.0, -6.0],
    inspectLookAt: [0.0, -3.5],
  },
};

const SERVICE_LAYOUTS: Record<AircraftId, ServiceLayout> = {
  ...standardLayouts, baekho44:standardLayouts.b17, bulsae52:standardLayouts.b25, heukryong9:standardLayouts.b2,
};

const PHASE_LABELS: Record<GroundServicePhase, string> = {
  idle: '대기',
  approaching: '정비 차량 · 군인 투입 중',
  servicing: '급유 · 무장 재보급 작업 중',
  departing: '정비 완료 · 요원 철수 중',
};

const APPROACHING_SEC = 2.8;
const SERVICING_SEC = 6.8;
const DEPARTING_SEC = 2.4;
export const SERVICE_SECONDS = APPROACHING_SEC + SERVICING_SEC + DEPARTING_SEC;

type CrewRoleMode = 'marshal' | 'work_crouch' | 'work_high';

interface CrewAgent {
  rig: CharacterRig;
  roleMode: CrewRoleMode;
  startPos: THREE.Vector2;
  workPos: THREE.Vector2;
  lookAt: THREE.Vector2;
}

export interface GroundServiceStepCallbacks {
  onFuelChange: (fuelPct: number) => void;
  onAmmoIncrement: (newAmmoCount: number) => void;
  onComplete: () => void;
}

function yawFacing(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (dx * dx + dz * dz < 1e-6) return 0;
  return Math.atan2(-dx, -dz);
}

function easeOutCubic(t: number): number {
  const u = 1 - THREE.MathUtils.clamp(t, 0, 1);
  return 1 - u * u * u;
}

function easeInOutQuad(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/**
 * 기지 복귀/정지 시 JP-8 유조차 · 무장 카트 · 한국 공군 지상 요원 5명이 출동해
 * 호스 연결 급유 및 무장 재장착 애니메이션을 수행하는 3D 정비 매니저.
 */
export class GroundServiceManager {
  public readonly root = new THREE.Group();

  private active = false;
  private phase: GroundServicePhase = 'idle';
  private phaseElapsed = 0;
  private aircraftId: AircraftId | null = null;
  private weaponShortName = '';
  private startFuelPct = 100;
  private currentFuelPct = 100;
  private startAmmo = 0;
  private currentAmmo = 0;
  private maxAmmo = 0;

  // 3D 지상 장비
  private readonly fuelTruck = new THREE.Group();
  private readonly fuelWheels: THREE.Object3D[] = [];
  private readonly fuelReelAnchor = new THREE.Object3D();

  private readonly ordnanceCart = new THREE.Group();
  private readonly ordnanceWheels: THREE.Object3D[] = [];
  private readonly liftPlatform = new THREE.Group();
  private readonly cartWeaponMount = new THREE.Group();
  private readonly scissorArms: THREE.Object3D[] = [];

  private readonly hoseGroup = new THREE.Group();
  private readonly hoseSegments: THREE.Mesh[] = [];
  private readonly hoseNozzle: THREE.Mesh;
  private readonly beaconMat: THREE.MeshBasicMaterial;

  // 5명의 공군 지상 요원
  private readonly crew: CrewAgent[] = [];

  // 재사용 임시 벡터
  private readonly tmpStart = new THREE.Vector3();
  private readonly tmpEnd = new THREE.Vector3();
  private readonly tmpPtA = new THREE.Vector3();
  private readonly tmpPtB = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.root.visible = false;

    this.beaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    this.buildFuelTruck();
    this.buildOrdnanceCart();

    // 12구간 동적 급유 호스 & 노즐 헤드
    const hoseMat = new THREE.MeshStandardMaterial({
      color: 0x16191e,
      roughness: 0.55,
      metalness: 0.15,
    });
    const segGeo = new THREE.CylinderGeometry(0.065, 0.065, 1, 8);
    for (let i = 0; i < 12; i++) {
      const seg = new THREE.Mesh(segGeo, hoseMat);
      seg.castShadow = true;
      this.hoseSegments.push(seg);
      this.hoseGroup.add(seg);
    }
    this.hoseNozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.08, 0.34, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.55 })
    );
    this.hoseGroup.add(this.hoseNozzle);
    this.hoseGroup.visible = false;
    this.root.add(this.hoseGroup);

    this.buildGroundCrew();
  }

  private buildFuelTruck(): void {
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.25 });
    const tankMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.38, metalness: 0.35 });
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.08,
      metalness: 0.65,
      clearcoat: 1.0,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.85 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.3 });

    // 차대 프레임
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.35, 7.6), frameMat);
    chassis.position.set(0, 0.52, 0.2);
    chassis.castShadow = true;

    // 전방 운전실 (-Z 전방)
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.25, 1.75, 2.0), cabMat);
    cab.position.set(0, 1.52, -2.55);
    cab.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.75, 0.12), glassMat);
    windshield.position.set(0, 1.82, -3.52);

    // 경광등
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 10), this.beaconMat);
    beacon.position.set(0, 2.52, -2.4);

    // JP-8 대형 흰색 원통 연료 탱크 + 빨간 위험 띠
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.08, 4.9, 18), tankMat);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(0, 1.78, 1.15);
    tank.scale.set(1.05, 1.0, 0.88);
    tank.castShadow = true;

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.10, 1.10, 0.32, 18), hazardMat);
    stripe.rotation.x = Math.PI / 2;
    stripe.position.set(0, 1.78, 0.4);
    stripe.scale.set(1.05, 1.0, 0.88);

    // 후방/측면 호스 릴
    const reelBox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.95), frameMat);
    reelBox.position.set(-1.12, 1.15, 0.8);
    this.fuelReelAnchor.position.set(-1.45, 1.15, 0.8);

    // 6개 바퀴
    const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 14);
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.36, 10);
    for (const wz of [-2.4, 0.9, 2.5]) {
      for (const wx of [-1.18, 1.18]) {
        const wGroup = new THREE.Group();
        wGroup.position.set(wx, 0.46, wz);
        const tire = new THREE.Mesh(wheelGeo, tireMat);
        tire.rotation.z = Math.PI / 2;
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.rotation.z = Math.PI / 2;
        wGroup.add(tire, rim);
        this.fuelWheels.push(wGroup);
        this.fuelTruck.add(wGroup);
      }
    }

    this.fuelTruck.add(chassis, cab, windshield, beacon, tank, stripe, reelBox, this.fuelReelAnchor);
    this.root.add(this.fuelTruck);
  }

  private buildOrdnanceCart(): void {
    const tractorMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.2 });
    const trailerMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72, metalness: 0.35 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.7 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.85 });

    // 견인 트랙터 (-Z 전방)
    const tractorBody = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.85, 2.2), tractorMat);
    tractorBody.position.set(0, 0.65, -2.0);
    tractorBody.castShadow = true;

    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 10), this.beaconMat);
    beacon.position.set(0, 1.38, -1.6);

    const towBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 1.0), steelMat);
    towBar.position.set(0, 0.42, -0.5);

    // 탄약 적재 트레일러 베이스
    const trailerBase = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.24, 3.4), trailerMat);
    trailerBase.position.set(0, 0.45, 1.7);
    trailerBase.castShadow = true;

    // 유압 리프트 시저 암
    for (const sx of [-0.55, 0.55]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.5), steelMat);
      arm.position.set(sx, 0.72, 1.7);
      this.scissorArms.push(arm);
      this.ordnanceCart.add(arm);
    }

    // 상승 플랫폼 & 무장 거치대
    this.liftPlatform.position.set(0, 0.75, 1.7);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.14, 3.1), steelMat);
    const cradleF = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 0.25), tractorMat);
    cradleF.position.set(0, 0.14, -0.8);
    const cradleB = cradleF.clone();
    cradleB.position.set(0, 0.14, 0.8);
    this.cartWeaponMount.position.set(0, 0.36, 0);
    this.liftPlatform.add(deck, cradleF, cradleB, this.cartWeaponMount);

    // 바퀴 6개
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
    for (const wz of [-2.6, -1.4, 0.7, 2.7]) {
      for (const wx of [-0.82, 0.82]) {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.32, wz);
        this.ordnanceWheels.push(w);
        this.ordnanceCart.add(w);
      }
    }

    this.ordnanceCart.add(tractorBody, beacon, towBar, trailerBase, this.liftPlatform);
    this.root.add(this.ordnanceCart);
  }

  private buildGroundCrew(): void {
    const specs: Array<{
      preset: keyof typeof CHARACTER_PRESETS;
      vestColor: number;
      wands: boolean;
      roleMode: CrewRoleMode;
    }> = [
      // 0: 정비 반장 / 유도원 (노란 조끼 + 야광 유도봉)
      { preset: 'male_180', vestColor: 0xfacc15, wands: true, roleMode: 'marshal' },
      // 1: 급유 요원 (하늘색 조끼)
      { preset: 'female_180', vestColor: 0x38bdf8, wands: false, roleMode: 'work_crouch' },
      // 2: 무장 요원 A (빨간 조끼)
      { preset: 'male_180', vestColor: 0xef4444, wands: false, roleMode: 'work_high' },
      // 3: 무장 요원 B (빨간 조끼)
      { preset: 'male_180', vestColor: 0xef4444, wands: false, roleMode: 'work_high' },
      // 4: 기체 점검 요원 (노란 조끼)
      { preset: 'female_180', vestColor: 0xfacc15, wands: false, roleMode: 'work_crouch' },
    ];

    for (const s of specs) {
      const rig = new CharacterRig(CHARACTER_PRESETS[s.preset]);
      rig.attachGroundCrewGear(s.vestColor, s.wands);
      this.root.add(rig.root);
      this.crew.push({
        rig,
        roleMode: s.roleMode,
        startPos: new THREE.Vector2(),
        workPos: new THREE.Vector2(),
        lookAt: new THREE.Vector2(),
      });
    }
  }

  public isActive(): boolean {
    return this.active;
  }

  public getAircraftId(): AircraftId | null {
    return this.active ? this.aircraftId : null;
  }

  public getPhase(): GroundServicePhase {
    return this.phase;
  }

  public start(
    aircraftId: AircraftId,
    aircraftPos: THREE.Vector3,
    aircraftYawRad: number,
    weapon: WeaponSpec,
    currentAmmo: number,
    currentFuelPct: number
  ): void {
    const layout = SERVICE_LAYOUTS[aircraftId];

    this.active = true;
    this.phase = 'approaching';
    this.phaseElapsed = 0;
    this.aircraftId = aircraftId;
    this.weaponShortName = weapon.shortName;
    this.startFuelPct = THREE.MathUtils.clamp(currentFuelPct, 0, 100);
    this.currentFuelPct = this.startFuelPct;
    this.startAmmo = THREE.MathUtils.clamp(currentAmmo, 0, weapon.maxCount);
    this.currentAmmo = this.startAmmo;
    this.maxAmmo = weapon.maxCount;

    // 기체 중심 & 기수 방향에 맞춰 로컬 정비 구역 정렬
    this.root.position.set(aircraftPos.x, 0, aircraftPos.z);
    this.root.rotation.set(0, aircraftYawRad, 0);
    this.root.visible = true;

    // 무장 카트 위 미리보기 탄체 교체 (트레일러 3.1m 데크에 맞도록 축척 보정)
    while (this.cartWeaponMount.children.length > 0) {
      this.cartWeaponMount.remove(this.cartWeaponMount.children[0]);
    }
    const wMesh = createWeaponMesh(weapon.id);
    const box = new THREE.Box3().setFromObject(wMesh);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 0.25);
    if (maxDim > 2.8) {
      wMesh.scale.setScalar(2.8 / maxDim);
    }
    this.cartWeaponMount.add(wMesh);
    this.cartWeaponMount.visible = true;
    this.liftPlatform.position.y = 0.75;
    this.hoseGroup.visible = false;

    // 요원 5명의 진입 시작 좌표 및 작업 지점 설정
    const [leadSx, leadSz] = layout.leadStart;
    const [leadWx, leadWz] = layout.leadStop;
    const [leadLx, leadLz] = layout.leadLookAt;
    this.crew[0].startPos.set(leadSx, leadSz);
    this.crew[0].workPos.set(leadWx, leadWz);
    this.crew[0].lookAt.set(leadLx, leadLz);

    const [fxStop, fzStop] = layout.fuelTruckStop;
    const [fPortX, , fPortZ] = layout.fuelPortLocal;
    this.crew[1].startPos.set(layout.fuelTruckStart[0] - 2.2, layout.fuelTruckStart[1] - 1.5);
    this.crew[1].workPos.set(fxStop - 2.3, fzStop - 0.8);
    this.crew[1].lookAt.set(fPortX, fPortZ);

    const [oxStop, ozStop] = layout.ordnanceCartStop;
    const [oTgtX, , oTgtZ] = layout.ordnanceTargetLocal;
    this.crew[2].startPos.set(layout.ordnanceCartStart[0] + 1.8, layout.ordnanceCartStart[1] - 1.4);
    this.crew[2].workPos.set(oxStop + 1.8, ozStop - 0.8);
    this.crew[2].lookAt.set(oTgtX, oTgtZ);

    this.crew[3].startPos.set(layout.ordnanceCartStart[0] + 1.9, layout.ordnanceCartStart[1] + 1.4);
    this.crew[3].workPos.set(oxStop + 1.9, ozStop + 0.9);
    this.crew[3].lookAt.set(oTgtX, oTgtZ);

    this.crew[4].startPos.set(layout.fuelTruckStart[0] - 4.0, layout.fuelTruckStart[1] - 3.5);
    this.crew[4].workPos.set(layout.inspectStop[0], layout.inspectStop[1]);
    this.crew[4].lookAt.set(layout.inspectLookAt[0], layout.inspectLookAt[1]);

    // 초기 위치 스냅
    this.fuelTruck.position.set(layout.fuelTruckStart[0], 0, layout.fuelTruckStart[1]);
    this.fuelTruck.rotation.y = yawFacing(
      layout.fuelTruckStart[0],
      layout.fuelTruckStart[1],
      fxStop,
      fzStop
    );
    this.ordnanceCart.position.set(layout.ordnanceCartStart[0], 0, layout.ordnanceCartStart[1]);
    this.ordnanceCart.rotation.y = yawFacing(
      layout.ordnanceCartStart[0],
      layout.ordnanceCartStart[1],
      oxStop,
      ozStop
    );

    for (const c of this.crew) {
      c.rig.root.position.set(c.startPos.x, 0, c.startPos.y);
      c.rig.root.rotation.y = yawFacing(c.startPos.x, c.startPos.y, c.workPos.x, c.workPos.y);
    }
  }

  public cancel(): void {
    this.active = false;
    this.phase = 'idle';
    this.phaseElapsed = 0;
    this.aircraftId = null;
    this.hoseGroup.visible = false;
    this.root.visible = false;
  }

  public rebase(shiftX: number, shiftZ: number): void {
    if (!this.active) return;
    this.root.position.x += shiftX;
    this.root.position.z += shiftZ;
  }

  public step(
    dt: number,
    timeSec: number,
    callbacks: GroundServiceStepCallbacks
  ): { finished: boolean } {
    if (!this.active || !this.aircraftId) {
      return { finished: false };
    }

    const layout = SERVICE_LAYOUTS[this.aircraftId];
    this.phaseElapsed += dt;

    // 경광등 주황색 점멸
    const blink = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(timeSec * 8.5));
    this.beaconMat.color.setRGB(blink, 0.58 * blink, 0.05 * blink);

    if (this.phase === 'approaching') {
      const t = Math.min(1, this.phaseElapsed / APPROACHING_SEC);
      const ease = easeOutCubic(t);

      // 차량 진입
      const fx = THREE.MathUtils.lerp(layout.fuelTruckStart[0], layout.fuelTruckStop[0], ease);
      const fz = THREE.MathUtils.lerp(layout.fuelTruckStart[1], layout.fuelTruckStop[1], ease);
      this.fuelTruck.position.set(fx, 0, fz);
      this.fuelTruck.rotation.y = yawFacing(
        layout.fuelTruckStart[0],
        layout.fuelTruckStart[1],
        layout.fuelTruckStop[0],
        layout.fuelTruckStop[1]
      );

      const ox = THREE.MathUtils.lerp(layout.ordnanceCartStart[0], layout.ordnanceCartStop[0], ease);
      const oz = THREE.MathUtils.lerp(layout.ordnanceCartStart[1], layout.ordnanceCartStop[1], ease);
      this.ordnanceCart.position.set(ox, 0, oz);
      this.ordnanceCart.rotation.y = yawFacing(
        layout.ordnanceCartStart[0],
        layout.ordnanceCartStart[1],
        layout.ordnanceCartStop[0],
        layout.ordnanceCartStop[1]
      );

      for (const w of this.fuelWheels) w.rotation.x -= dt * 7.5 * (1 - t * 0.7);
      for (const w of this.ordnanceWheels) w.rotation.x -= dt * 7.5 * (1 - t * 0.7);

      // 공군 5인 작업 위치로 구보 이동
      for (let i = 0; i < this.crew.length; i++) {
        const c = this.crew[i];
        const moveT = THREE.MathUtils.clamp(t * 1.15 - i * 0.04, 0, 1);
        const mEase = easeOutCubic(moveT);
        const cx = THREE.MathUtils.lerp(c.startPos.x, c.workPos.x, mEase);
        const cz = THREE.MathUtils.lerp(c.startPos.y, c.workPos.y, mEase);
        c.rig.root.position.set(cx, 0, cz);

        if (moveT < 0.96) {
          c.rig.root.rotation.y = yawFacing(c.startPos.x, c.startPos.y, c.workPos.x, c.workPos.y);
          c.rig.updateAnimation(6.2, true, false, timeSec + i * 0.4);
        } else {
          c.rig.root.rotation.y = yawFacing(c.workPos.x, c.workPos.y, c.lookAt.x, c.lookAt.y);
          if (i === 0) {
            c.rig.updateWorkPose('marshal', timeSec);
          } else {
            c.rig.updateWorkPose('idle', timeSec + i);
          }
        }
      }

      if (this.phaseElapsed + 1e-8 >= APPROACHING_SEC) {
        this.phase = 'servicing';
        this.phaseElapsed = Math.max(0, this.phaseElapsed - APPROACHING_SEC);
      }
      return { finished: false };
    }

    if (this.phase === 'servicing') {
      const t = Math.min(1, this.phaseElapsed / SERVICING_SEC);

      // 1. 급유 호스 신장/연결 및 카테너리 처짐 업데이트
      const hoseExtend = THREE.MathUtils.clamp(t / 0.18, 0, 1);
      this.updateRefuelHose(layout.fuelPortLocal, easeOutCubic(hoseExtend));

      // 2. 무장 리프트 상승 & 카트 위 무장 적재 처리
      const maxLift = Math.min(1.65, Math.max(0.95, layout.ordnanceTargetLocal[1] * 0.6));
      const liftPhase = t < 0.84 ? Math.min(1, t / 0.25) : 1 - (t - 0.84) / 0.16;
      const liftY = THREE.MathUtils.lerp(0.75, maxLift, easeInOutQuad(liftPhase));
      this.liftPlatform.position.y = liftY;
      for (const arm of this.scissorArms) {
        arm.position.y = 0.48 + (liftY - 0.75) * 0.45;
      }

      // 3. 연료 보급 (startFuelPct -> 100%)
      const nextFuel = THREE.MathUtils.lerp(this.startFuelPct, 100, t);
      if (Math.abs(nextFuel - this.currentFuelPct) >= 0.05 || t >= 1) {
        this.currentFuelPct = nextFuel;
        callbacks.onFuelChange(this.currentFuelPct);
      }

      // 4. 무장 순차 재장착 (startAmmo -> maxAmmo)
      const missing = Math.max(0, this.maxAmmo - this.startAmmo);
      let targetAmmo = this.currentAmmo;
      if (missing === 1) {
        targetAmmo = t >= 0.65 ? this.maxAmmo : this.startAmmo;
      } else if (missing > 1) {
        targetAmmo = Math.min(
          this.maxAmmo,
          this.startAmmo + Math.floor(t * missing + 0.0001)
        );
      }
      while (this.currentAmmo < targetAmmo) {
        this.currentAmmo += 1;
        callbacks.onAmmoIncrement(this.currentAmmo);
      }
      if (this.currentAmmo >= this.maxAmmo && t > 0.65) {
        this.cartWeaponMount.visible = false;
      }

      // 5. 요원 5인 작업 모션
      for (let i = 0; i < this.crew.length; i++) {
        const c = this.crew[i];
        c.rig.root.position.set(c.workPos.x, 0, c.workPos.y);
        c.rig.root.rotation.y = yawFacing(c.workPos.x, c.workPos.y, c.lookAt.x, c.lookAt.y);
        if (i === 0) {
          c.rig.updateWorkPose(t < 0.35 ? 'marshal' : 'idle', timeSec);
        } else {
          c.rig.updateWorkPose(c.roleMode, timeSec + i * 0.7);
        }
      }

      if (this.phaseElapsed + 1e-8 >= SERVICING_SEC) {
        this.currentFuelPct = 100;
        if (this.currentAmmo < this.maxAmmo) {
          this.currentAmmo = this.maxAmmo;
          callbacks.onAmmoIncrement(this.currentAmmo);
        }
        callbacks.onFuelChange(100);
        callbacks.onComplete();
        this.cartWeaponMount.visible = false;
        this.phase = 'departing';
        this.phaseElapsed = Math.max(0, this.phaseElapsed - SERVICING_SEC);
      }
      return { finished: false };
    }

    // 'departing' 철수 단계
    const t = Math.min(1, this.phaseElapsed / DEPARTING_SEC);
    const hoseRetract = 1 - Math.min(1, t / 0.25);
    if (hoseRetract > 0.02) {
      this.updateRefuelHose(layout.fuelPortLocal, hoseRetract);
    } else {
      this.hoseGroup.visible = false;
    }

    const departEase = easeInOutQuad(Math.max(0, (t - 0.22) / 0.78));

    // 차량 후진/이탈
    const fx = THREE.MathUtils.lerp(layout.fuelTruckStop[0], layout.fuelTruckStart[0], departEase);
    const fz = THREE.MathUtils.lerp(layout.fuelTruckStop[1], layout.fuelTruckStart[1], departEase);
    this.fuelTruck.position.set(fx, 0, fz);

    const ox = THREE.MathUtils.lerp(layout.ordnanceCartStop[0], layout.ordnanceCartStart[0], departEase);
    const oz = THREE.MathUtils.lerp(layout.ordnanceCartStop[1], layout.ordnanceCartStart[1], departEase);
    this.ordnanceCart.position.set(ox, 0, oz);

    if (t > 0.22) {
      for (const w of this.fuelWheels) w.rotation.x += dt * 7.0;
      for (const w of this.ordnanceWheels) w.rotation.x += dt * 7.0;
    }

    // 초반 반장 경례 -> 전원 시작 지점으로 복귀
    for (let i = 0; i < this.crew.length; i++) {
      const c = this.crew[i];
      if (t < 0.34) {
        c.rig.root.position.set(c.workPos.x, 0, c.workPos.y);
        c.rig.root.rotation.y = yawFacing(c.workPos.x, c.workPos.y, c.lookAt.x, c.lookAt.y);
        c.rig.updateWorkPose(i === 0 ? 'salute' : 'idle', timeSec + i * 0.5);
      } else {
        const walkT = Math.min(1, (t - 0.34) / 0.66);
        const cx = THREE.MathUtils.lerp(c.workPos.x, c.startPos.x, walkT);
        const cz = THREE.MathUtils.lerp(c.workPos.y, c.startPos.y, walkT);
        c.rig.root.position.set(cx, 0, cz);
        c.rig.root.rotation.y = yawFacing(c.workPos.x, c.workPos.y, c.startPos.x, c.startPos.y);
        c.rig.updateAnimation(5.4, true, false, timeSec + i * 0.4);
      }
    }

    if (this.phaseElapsed + 1e-8 >= DEPARTING_SEC) {
      this.cancel();
      return { finished: true };
    }
    return { finished: false };
  }

  private updateRefuelHose(
    fuelPortLocal: [number, number, number],
    extendRatio: number
  ): void {
    if (extendRatio <= 0.01) {
      this.hoseGroup.visible = false;
      return;
    }
    this.hoseGroup.visible = true;

    // 릴 원점을 root 로컬 공간으로 변환 (headless에서도 최신 행렬 보장)
    this.root.updateMatrixWorld(true);
    this.tmpStart.set(0, 0, 0).applyMatrix4(this.fuelReelAnchor.matrixWorld);
    this.root.worldToLocal(this.tmpStart);

    this.tmpEnd.set(
      THREE.MathUtils.lerp(this.tmpStart.x, fuelPortLocal[0], extendRatio),
      THREE.MathUtils.lerp(this.tmpStart.y, fuelPortLocal[1], extendRatio),
      THREE.MathUtils.lerp(this.tmpStart.z, fuelPortLocal[2], extendRatio)
    );

    const n = this.hoseSegments.length;
    const sagDepth = 0.85 * extendRatio;

    for (let i = 0; i < n; i++) {
      const f0 = i / n;
      const f1 = (i + 1) / n;
      this.tmpPtA.lerpVectors(this.tmpStart, this.tmpEnd, f0);
      this.tmpPtB.lerpVectors(this.tmpStart, this.tmpEnd, f1);

      this.tmpPtA.y = Math.max(0.08, this.tmpPtA.y - Math.sin(Math.PI * f0) * sagDepth);
      this.tmpPtB.y = Math.max(0.08, this.tmpPtB.y - Math.sin(Math.PI * f1) * sagDepth);

      this.tmpMid.addVectors(this.tmpPtA, this.tmpPtB).multiplyScalar(0.5);
      this.tmpDir.subVectors(this.tmpPtB, this.tmpPtA);
      const len = Math.max(0.02, this.tmpDir.length());
      this.tmpDir.divideScalar(len);

      const seg = this.hoseSegments[i];
      seg.position.copy(this.tmpMid);
      seg.scale.set(1, len + 0.04, 1);
      seg.quaternion.setFromUnitVectors(this.tmpUp, this.tmpDir);
    }

    this.hoseNozzle.position.copy(this.tmpEnd);
    this.hoseNozzle.quaternion.setFromUnitVectors(this.tmpUp, this.tmpDir);
  }

  public getSnapshot(): GroundServiceSnapshot {
    const totalCycle = SERVICE_SECONDS;
    let totalDone = 0;
    if (this.phase === 'approaching') totalDone = Math.min(APPROACHING_SEC, this.phaseElapsed);
    else if (this.phase === 'servicing') {
      totalDone = APPROACHING_SEC + Math.min(SERVICING_SEC, this.phaseElapsed);
    } else if (this.phase === 'departing') {
      totalDone = APPROACHING_SEC + SERVICING_SEC + Math.min(DEPARTING_SEC, this.phaseElapsed);
    }

    return {
      active: this.active,
      aircraftId: this.aircraftId,
      phase: this.phase,
      phaseLabel: PHASE_LABELS[this.phase],
      remainingSec: this.active ? Math.max(0, Math.ceil(totalCycle - totalDone - 1e-8)) : 0,
      progressPct: this.active ? Math.min(100, Math.round((totalDone / totalCycle) * 100)) : 0,
      fuelPct: this.currentFuelPct,
      ammoLoaded: this.currentAmmo,
      ammoMax: this.maxAmmo,
      weaponShortName: this.weaponShortName,
    };
  }

  public dispose(): void {
    this.cancel();
  }
}
