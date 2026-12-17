import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { InputManager } from '../input/InputManager';
import { AIRCRAFT_ORDER, AIRCRAFT_SPECS } from '../data/aircraftSpecs';
import { NORTH_ORDER, fleetSpec } from '../data/fleets';
import { CHARACTER_PRESETS } from '../data/characters';
import { getWeaponsForAircraft, WEAPONS } from '../data/weapons';
import { SoundManager } from '../audio/SoundManager';
import { CockpitRig, resolveCockpitVariant } from '../models/aircraft/CockpitRig';
import { B17Assembly } from '../models/aircraft/buildB17';
import { B25Assembly } from '../models/aircraft/buildB25';
import { B52Assembly } from '../models/aircraft/buildB52';
import { C130Assembly } from '../models/aircraft/buildC130';
import { F80Assembly } from '../models/aircraft/buildF80';
import {
  A10Assembly,
  B2Assembly,
  F15Assembly,
  F16Assembly,
  F22Assembly,
  F86Assembly,
  P51DAssembly,
} from '../models/aircraft/buildFighterGlb';
import { Ju88Assembly } from '../models/aircraft/buildJu88';
import { SR71Assembly } from '../models/aircraft/buildSR71';
import {
  addNavLights,
  createJetExhaustPlume,
  updateJetExhaustPlume,
} from '../models/aircraft/aeroGeometry';
import { CharacterRig } from '../models/characterMesh';
import { createParachuteMesh, createWeaponMesh } from '../models/weaponsMesh';
import { AiPilotController } from '../sim/AiPilotController';
import { AutoLandController } from '../sim/AutoLandController';
import { BallisticsSystem, predictCCIP } from '../sim/Ballistics';
import { CharacterController, evaluateSurfaceAtLocal } from '../sim/CharacterController';
import { CameraRig } from '../sim/CameraRig';
import { CombatSystem } from '../sim/combat/CombatSystem';
import { ALL_ENEMY_IDS } from '../sim/combat/combatCatalog';
import { GUNNER_STATIONS } from '../multiplayer/gunnerStations';
import { GroundServiceManager, isInBaseServiceZone } from '../sim/GroundServiceManager';
import { SimcadeFlightModel } from '../sim/FlightPhysics';
import { projectToRadar } from '../ui/FlightMinimap';
import { AirbaseWorld } from '../world/AirbaseWorld';
import {
  AUTO_WEATHER_MAX_SEC,
  AUTO_WEATHER_MIN_SEC,
  EnvironmentCycle,
  REAL_SECONDS_PER_GAME_DAY,
} from '../world/EnvironmentCycle';
import { WeatherParticles } from '../world/WeatherParticles';
import type { ControlState } from '../types';

function neutralControls(overrides: Partial<ControlState> = {}): ControlState {
  return {
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttleDelta: 0,
    throttleAbsolute: null,
    sprint: false,
    jump: false,
    crouch: false,
    fireHeld: false,
    brakeHeld: false,
    ...overrides,
  };
}

describe('데이터 고증 및 1:1 치수 규약', () => {
  it('기체 14종의 실물 미터 치수가 정확히 정의되어 있다', () => {
    expect(AIRCRAFT_SPECS.b52.wingspanM).toBeCloseTo(56.4, 1);
    expect(AIRCRAFT_SPECS.b52.lengthM).toBeCloseTo(48.5, 1);
    expect(AIRCRAFT_SPECS.c130.wingspanM).toBeCloseTo(40.4, 1);
    expect(AIRCRAFT_SPECS.c130.lengthM).toBeCloseTo(29.8, 1);
    expect(AIRCRAFT_SPECS.sr71.lengthM).toBeCloseTo(32.7, 1);
    expect(AIRCRAFT_SPECS.sr71.wingspanM).toBeCloseTo(16.9, 1);
    expect(AIRCRAFT_SPECS.ju88.lengthM).toBeCloseTo(14.36, 2);
    expect(AIRCRAFT_SPECS.ju88.wingspanM).toBeCloseTo(20.08, 2);
    expect(AIRCRAFT_SPECS.ju88.heightM).toBeCloseTo(4.85, 2);
    expect(AIRCRAFT_SPECS.f80.lengthM).toBeCloseTo(10.49, 2);
    expect(AIRCRAFT_SPECS.f80.wingspanM).toBeCloseTo(11.81, 2);
    expect(AIRCRAFT_SPECS.f80.heightM).toBeCloseTo(3.43, 2);
    expect(AIRCRAFT_SPECS.b25.lengthM).toBeCloseTo(16.13, 2);
    expect(AIRCRAFT_SPECS.b25.wingspanM).toBeCloseTo(20.6, 2);
    expect(AIRCRAFT_SPECS.b25.heightM).toBeCloseTo(4.98, 2);
    expect(AIRCRAFT_SPECS.b17.lengthM).toBeCloseTo(22.66, 2);
    expect(AIRCRAFT_SPECS.b17.wingspanM).toBeCloseTo(31.62, 2);
    expect(AIRCRAFT_SPECS.b17.heightM).toBeCloseTo(5.82, 2);
    expect(AIRCRAFT_SPECS.p51d.lengthM).toBeCloseTo(9.83, 2);
    expect(AIRCRAFT_SPECS.p51d.wingspanM).toBeCloseTo(11.28, 2);
    expect(AIRCRAFT_SPECS.p51d.heightM).toBeCloseTo(4.08, 2);
    expect(AIRCRAFT_SPECS.f86.lengthM).toBeCloseTo(11.43, 2);
    expect(AIRCRAFT_SPECS.f86.wingspanM).toBeCloseTo(11.31, 2);
    expect(AIRCRAFT_SPECS.f86.heightM).toBeCloseTo(4.5, 2);
    expect(AIRCRAFT_SPECS.f16.lengthM).toBeCloseTo(15.06, 2);
    expect(AIRCRAFT_SPECS.f16.wingspanM).toBeCloseTo(9.96, 2);
    expect(AIRCRAFT_SPECS.f16.heightM).toBeCloseTo(4.88, 2);
    expect(AIRCRAFT_SPECS.f15.lengthM).toBeCloseTo(19.43, 2);
    expect(AIRCRAFT_SPECS.f15.wingspanM).toBeCloseTo(13.05, 2);
    expect(AIRCRAFT_SPECS.f15.heightM).toBeCloseTo(5.63, 2);
    expect(AIRCRAFT_SPECS.f22.lengthM).toBeCloseTo(18.92, 2);
    expect(AIRCRAFT_SPECS.f22.wingspanM).toBeCloseTo(13.56, 2);
    expect(AIRCRAFT_SPECS.f22.heightM).toBeCloseTo(5.08, 2);
    expect(AIRCRAFT_SPECS.a10.lengthM).toBeCloseTo(16.26, 2);
    expect(AIRCRAFT_SPECS.a10.wingspanM).toBeCloseTo(17.53, 2);
    expect(AIRCRAFT_SPECS.a10.heightM).toBeCloseTo(4.47, 2);
    expect(AIRCRAFT_SPECS.b2.lengthM).toBeCloseTo(21.0, 2);
    expect(AIRCRAFT_SPECS.b2.wingspanM).toBeCloseTo(52.4, 1);
    expect(AIRCRAFT_SPECS.b2.heightM).toBeCloseTo(5.18, 2);
  });

  it('한국 공군 캐릭터 프리셋이 1.3m 및 1.8m 남녀 4종으로 구성되어 있다', () => {
    expect(CHARACTER_PRESETS.male_180.heightM).toBe(1.8);
    expect(CHARACTER_PRESETS.female_180.heightM).toBe(1.8);
    expect(CHARACTER_PRESETS.male_130.heightM).toBe(1.3);
    expect(CHARACTER_PRESETS.female_130.heightM).toBe(1.3);
    expect(CHARACTER_PRESETS.male_130.eyeHeightM).toBeLessThan(
      CHARACTER_PRESETS.male_180.eyeHeightM
    );
  });

  it('모든 무장이 고증 3단계 배지와 설명을 갖추고 있으며, SR-71/C-130 게임적 허용 무장이 구분된다', () => {
    for (const id of AIRCRAFT_ORDER) {
      const list = getWeaponsForAircraft(id);
      expect(list.length).toBeGreaterThanOrEqual(5);
      for (const w of list) {
        expect(['historical', 'variant', 'fictional']).toContain(w.authenticity);
        expect(w.authenticityLabel.length).toBeGreaterThan(0);
        expect(w.authenticityNote.length).toBeGreaterThan(10);
      }
    }
    expect(WEAPONS.recon_pod.authenticity).toBe('historical');
    expect(WEAPONS.gbu39_sr71.authenticity).toBe('fictional');
    expect(WEAPONS.gbu39_sr71.authenticityLabel).toContain('게임적 허용');
    expect(WEAPONS.mk82_carpet_c130.authenticity).toBe('fictional');
  });
});

describe('비행 물리 · 탄도 CCIP · 내부 보행 표면', () => {
  it.each(NORTH_ORDER)('북부 %s 기체가 활주로 끝에 도달하기 전에 이륙한다', slot => {
    const spec = fleetSpec('B',slot);
    const plane = new SimcadeFlightModel();
    plane.reset(new THREE.Vector3(300,0,-18200),Math.PI,true,0);
    plane.bayOpen = false;
    for (let i=0;i<400 && plane.onGround;i++) {
      const pitch = plane.speedMps >= spec.physics.takeoffSpeedMps ? .7 : 0;
      plane.step(.05, neutralControls({ throttleAbsolute:1, pitch }),spec);
    }
    expect(plane.onGround).toBe(false);
    expect(plane.position.z).toBeGreaterThan(-18200);
    expect(plane.position.z).toBeLessThan(-17100);
  });

  it('지상 활주 시 로컬 -Z 방향으로 전진하고, 이륙 속도 이상에서 피치업하면 상승 이륙한다', () => {
    const model = new SimcadeFlightModel();
    model.reset(new THREE.Vector3(60, 0, 340), 0, true, 0);

    // 풀 스로틀로 가속 후 피치 업
    for (let i = 0; i < 320; i++) {
      const pitchCmd = model.speedMps >= AIRCRAFT_SPECS.c130.physics.takeoffSpeedMps ? 0.8 : 0;
      model.step(
        0.05,
        neutralControls({ throttleAbsolute: 1, pitch: pitchCmd }),
        AIRCRAFT_SPECS.c130
      );
    }

    expect(model.position.z).toBeLessThan(340);
    expect(model.onGround).toBe(false);
    expect(model.position.y).toBeGreaterThan(20);
  });

  it('키보드 스로틀 증감(throttleDelta)으로 스로틀과 속도가 정상적으로 증감한다', () => {
    const model = new SimcadeFlightModel();
    model.reset(new THREE.Vector3(60, 0, 340), 0, true, 0);

    // Shift(throttleDelta: +1) 입력 시 스로틀 및 속도 상승
    for (let i = 0; i < 30; i++) {
      model.step(
        0.05,
        neutralControls({ throttleAbsolute: null, throttleDelta: 1 }),
        AIRCRAFT_SPECS.c130
      );
    }
    expect(model.throttle).toBeGreaterThan(0.9);
    expect(model.speedMps).toBeGreaterThan(5);

    // Ctrl(throttleDelta: -1) 입력 시 스로틀 감소
    const peakThrottle = model.throttle;
    for (let i = 0; i < 15; i++) {
      model.step(
        0.05,
        neutralControls({ throttleAbsolute: null, throttleDelta: -1 }),
        AIRCRAFT_SPECS.c130
      );
    }
    expect(model.throttle).toBeLessThan(peakThrottle);
  });

  it('SR-71은 풀 애프터버너 가속 시 마하 2.5 이상의 초음속에 도달한다', () => {
    const model = new SimcadeFlightModel();
    model.reset(new THREE.Vector3(0, 18000, 0), 0, false, 450);

    for (let i = 0; i < 600; i++) {
      model.step(
        0.05,
        neutralControls({ throttleAbsolute: 1 }),
        AIRCRAFT_SPECS.sr71
      );
    }

    const tel = model.getTelemetry(AIRCRAFT_SPECS.sr71);
    expect(tel.afterburner).toBe(true);
    expect(tel.mach).toBeGreaterThan(2.5);
  });

  it('CCIP 예측은 무저항 자유낙하 해석해와 일치하며 기체 속도가 빠를수록 전방 착탄한다', () => {
    const zeroDragWeapon = {
      dragCoeff: 0,
      thrustMps2: 0,
      maxSpeedMps: 500,
      dropBehavior: 'freefall' as const,
    };

    const h = 500;
    const vSlow = new THREE.Vector3(0, 0, -100);
    const vFast = new THREE.Vector3(0, 0, -250);

    const hitSlow = predictCCIP(new THREE.Vector3(0, h, 0), vSlow, zeroDragWeapon, 0);
    const hitFast = predictCCIP(new THREE.Vector3(0, h, 0), vFast, zeroDragWeapon, 0);

    expect(hitSlow).not.toBeNull();
    expect(hitFast).not.toBeNull();

    // 해석해: t = sqrt(2h/g) ≈ 10.097s -> z ≈ -1009.7m
    const expectedZ = -100 * Math.sqrt((2 * h) / 9.81);
    expect(hitSlow!.z).toBeCloseTo(expectedZ, -1); // 10m 오차 이내
    expect(hitFast!.z).toBeLessThan(hitSlow!.z - 1200);
  });

  it('C-130 후방 화물 램프 경사로가 지면(y=0)에서 화물칸 바닥(y=1.35m)까지 부드럽게 보간된다', () => {
    const ramp = AIRCRAFT_SPECS.c130.walkableSurfaces.find((s) => s.id === 'c130_rear_ramp')!;
    const tip = evaluateSurfaceAtLocal(ramp, 0, ramp.maxZ);
    const mid = evaluateSurfaceAtLocal(ramp, 0, (ramp.minZ + ramp.maxZ) * 0.5);
    const top = evaluateSurfaceAtLocal(ramp, 0, ramp.minZ);

    expect(tip?.yLocal).toBeCloseTo(0, 2);
    expect(mid?.yLocal).toBeCloseTo(0.675, 2);
    expect(top?.yLocal).toBeCloseTo(1.35, 2);
    expect(evaluateSurfaceAtLocal(ramp, 5, ramp.minZ)).toBeNull();
  });

  it('기체 14종 어셈블리가 3D 씬 노드를 생성하고 무장을 하드포인트에 장착한다', () => {
    const b52 = new B52Assembly();
    const c130 = new C130Assembly();
    const sr71 = new SR71Assembly();
    const ju88 = new Ju88Assembly();
    const f80 = new F80Assembly();
    const b25 = new B25Assembly();
    const b17 = new B17Assembly();
    const p51d = new P51DAssembly();
    const f86 = new F86Assembly();
    const f16 = new F16Assembly();
    const f15 = new F15Assembly();
    const f22 = new F22Assembly();
    const a10 = new A10Assembly();
    const b2 = new B2Assembly();

    b52.mountWeapons(WEAPONS.mk82, 18);
    c130.mountWeapons(WEAPONS.gbu43_moab, 1);
    sr71.mountWeapons(WEAPONS.d21_drone, 1);
    ju88.mountWeapons(WEAPONS.fritz_x_ju88, 2);
    f80.mountWeapons(WEAPONS.hvar_5in_f80, 8);
    b25.mountWeapons(WEAPONS.hvar_5in_b25, 8);
    b17.mountWeapons(WEAPONS.azon_vb1_b17, 2);
    p51d.mountWeapons(WEAPONS.hvar_5in_p51d, 6);
    f86.mountWeapons(WEAPONS.aim9b_f86, 2);
    f16.mountWeapons(WEAPONS.mk82_f16, 6);
    f15.mountWeapons(WEAPONS.jdam_f15, 4);
    f22.mountWeapons(WEAPONS.jdam_f22, 4);
    a10.mountWeapons(WEAPONS.agm65_a10, 6);
    b2.mountWeapons(WEAPONS.jdam_b2, 8);
    ju88.setGroundStance(true, 0, 0.05);
    ju88.setGroundStance(false, 80, 0.05);
    b25.setBayOpen(0.8);
    b25.setThrottle(0.9, false, 0.05);
    b25.setControlSurfaces(0.3, -0.4, 0.2);
    b25.setGearDeployed(1);
    b17.setGroundStance(true, 0, 0.05);
    b17.setGroundStance(false, 80, 0.05);
    b17.setThrottle(0.9, false, 0.05);
    b17.setControlSurfaces(0.2, 0.3, -0.2);
    b17.setGearDeployed(0);
    p51d.setGroundStance(true, 0, 0.05);
    f86.setThrottle(0.9, false, 0.05);
    f16.setControlSurfaces(0.3, -0.3, 0.2);
    f15.setGearDeployed(0);
    f22.setThrottle(1.0, true, 0.05);
    f22.setGearDeployed(0);
    f22.setBayOpen(1);
    a10.setThrottle(0.85, false, 0.05);
    a10.setGearDeployed(1);
    a10.setBayOpen(0.5);
    b2.setThrottle(0.8, false, 0.05);
    b2.setGearDeployed(0);
    b2.setBayOpen(1);

    expect(b52.hardpointMounts.get('bay_01')?.children.length).toBe(1);
    expect(c130.hardpointMounts.get('cargo_center')?.children.length).toBe(1);
    expect(sr71.hardpointMounts.get('dorsal_m21')?.children.length).toBe(1);
    expect(ju88.hardpointMounts.get('wing_L1')?.children.length).toBe(1);
    expect(ju88.hardpointMounts.get('wing_L2')?.children.length).toBe(1);
    expect(f80.hardpointMounts.get('wing_L1')?.children.length).toBe(1);
    expect(f80.hardpointMounts.get('wing_R4')?.children.length).toBe(1);
    expect(b25.hardpointMounts.get('wing_L1')?.children.length).toBe(1);
    expect(b25.hardpointMounts.get('wing_R4')?.children.length).toBe(1);
    expect(b17.hardpointMounts.get('bay_01')?.children.length).toBe(1);
    expect(b17.hardpointMounts.get('bay_02')?.children.length).toBe(1);
    expect(p51d.hardpointMounts.get('wing_L1')?.children.length).toBe(1);
    expect(p51d.hardpointMounts.get('wing_R3')?.children.length).toBe(1);
    expect(f86.hardpointMounts.get('wing_L1')?.children.length).toBe(1);
    expect(f16.hardpointMounts.get('wing_L1')?.children.length).toBe(1);
    expect(f16.hardpointMounts.get('wing_R3')?.children.length).toBe(1);
    expect(f15.hardpointMounts.get('bay_01')?.children.length).toBe(1);
    expect(f15.hardpointMounts.get('bay_02')?.children.length).toBe(1);
    f15.mountWeapons(WEAPONS.agm158_f15, 4);
    expect(f15.hardpointMounts.get('wing_L1')?.children.length).toBe(1);
    expect(f15.hardpointMounts.get('wing_R2')?.children.length).toBe(1);
    expect(f22.hardpointMounts.get('bay_01')?.children.length).toBe(1);
    expect(a10.hardpointMounts.get('wing_L1')?.children.length).toBe(1);
    expect(b2.hardpointMounts.get('bay_01')?.children.length).toBe(1);
  });

  it('캐릭터 달리기 모드 시 걷기(3.8m/s)보다 훨씬 빠른 질주 속도(9m/s+)에 도달한다', () => {
    const ctrl = new CharacterController();
    const emptyMap = new Map();
    const preset = CHARACTER_PRESETS.male_180;

    for (let i = 0; i < 30; i++) {
      ctrl.update(0.05, neutralControls({ moveY: 1, sprint: false }), preset, emptyMap);
    }
    const walkSpeed = ctrl.currentSpeedMps;
    expect(walkSpeed).toBeCloseTo(3.8, 1);
    expect(ctrl.isSprinting).toBe(false);

    for (let i = 0; i < 30; i++) {
      ctrl.update(0.05, neutralControls({ moveY: 1, sprint: true }), preset, emptyMap);
    }
    expect(ctrl.isSprinting).toBe(true);
    expect(ctrl.currentSpeedMps).toBeGreaterThan(9.5);
  });

  it('엔진 스풀업, 기어/에어브레이크 항력, 무장 중량, 뱅크 G-Load가 사실적으로 반영된다', () => {
    const clean = new SimcadeFlightModel();
    clean.reset(new THREE.Vector3(0, 2000, 0), 0, false, 160);
    clean.gearDeployed = false;
    clean.bayOpen = false;
    clean.throttle = 0.2;
    clean.actualThrottle = 0.2;

    // 스풀업 지연 확인: 즉시 100% 지령 시 actualThrottle 은 1보다 작다가 점차 수렴
    clean.step(0.05, neutralControls({ throttleAbsolute: 1 }), AIRCRAFT_SPECS.b52, 0);
    expect(clean.throttle).toBe(1);
    expect(clean.actualThrottle).toBeLessThan(0.5);

    const draggy = new SimcadeFlightModel();
    draggy.reset(new THREE.Vector3(0, 2000, 0), 0, false, 160);
    draggy.gearDeployed = true;
    draggy.bayOpen = true;

    for (let i = 0; i < 60; i++) {
      clean.step(0.05, neutralControls({ throttleAbsolute: 0.7 }), AIRCRAFT_SPECS.c130, 0);
      draggy.step(0.05, neutralControls({ throttleAbsolute: 0.7, brakeHeld: true }), AIRCRAFT_SPECS.c130, 12000);
    }
    expect(draggy.speedMps).toBeLessThan(clean.speedMps);

    // 급선회(Roll) 시 G-Load 1.3G 이상 상승
    const bankModel = new SimcadeFlightModel();
    bankModel.reset(new THREE.Vector3(0, 3000, 0), 0, false, 200);
    for (let i = 0; i < 25; i++) {
      bankModel.step(0.05, neutralControls({ roll: 0.85, pitch: 0.4 }), AIRCRAFT_SPECS.ju88);
    }
    expect(bankModel.gLoad).toBeGreaterThan(1.3);
  });

  it('비행 미니맵 좌표 투영(projectToRadar)이 HDG-UP 및 N-UP 모드에서 정확히 회전한다', () => {
    // 북쪽(relZ = -3000)에 있는 표적을 기수 북쪽(0°)에서 HDG-UP 투영 시 화면 상단(y < 84)
    const northAhead = projectToRadar(0, -3000, 0, 12000, 84, true);
    expect(northAhead.x).toBeCloseTo(84, 1);
    expect(northAhead.y).toBeLessThan(84);
    expect(northAhead.inRange).toBe(true);

    // 기수를 동쪽(90°)으로 돌리면 동쪽 표적(+3000, 0)이 상단, 북쪽 표적(0, -3000)은 좌측(x < 84)
    const eastAhead = projectToRadar(3000, 0, 90, 12000, 84, true);
    const northOnLeft = projectToRadar(0, -3000, 90, 12000, 84, true);
    expect(eastAhead.x).toBeCloseTo(84, 1);
    expect(eastAhead.y).toBeLessThan(84);
    expect(northOnLeft.x).toBeLessThan(84);
    expect(northOnLeft.y).toBeCloseTo(84, 1);

    // N-UP 모드에서는 기수가 90°여도 북쪽 표적은 항상 상단
    const northUp = projectToRadar(0, -3000, 90, 12000, 84, false);
    expect(northUp.x).toBeCloseTo(84, 1);
    expect(northUp.y).toBeLessThan(84);
  });

  it('자동 착륙 컨트롤러가 북쪽 공중(Floating Origin 포함)에서 활주로 착륙 후 원래 주기장 자리로 복귀한다', () => {
    const offX = 1200;
    const offZ = -3400;
    const model = new SimcadeFlightModel();
    model.reset(new THREE.Vector3(400 + offX, 800, -5200 + offZ), 0, false, 150);

    const autoLand = new AutoLandController();
    autoLand.start(model.position, offX, offZ, AIRCRAFT_SPECS.c130, false);

    let completed = false;
    for (let i = 0; i < 4000; i++) {
      const res = autoLand.step(0.05, model, AIRCRAFT_SPECS.c130, offX, offZ);
      if (res.completed) {
        completed = true;
        break;
      }
    }

    expect(completed).toBe(true);
    expect(model.onGround).toBe(true);
    expect(model.gearDeployed).toBe(true);
    expect(model.speedMps).toBe(0);
    expect(model.position.x - offX).toBeCloseTo(AIRCRAFT_SPECS.c130.parkedPosition[0], 0);
    expect(model.position.z - offZ).toBeCloseTo(AIRCRAFT_SPECS.c130.parkedPosition[2], 0);
    expect(model.getYawRad()).toBeCloseTo(AIRCRAFT_SPECS.c130.parkedYawRad, 2);
  });

  it('자동 착륙 컨트롤러가 남쪽 공중에서도 활주로 36 착륙 후 SR-71 원래 자리로 복귀한다', () => {
    const model = new SimcadeFlightModel();
    model.reset(new THREE.Vector3(-600, 1200, 1500), -0.4, false, 240);

    const autoLand = new AutoLandController();
    autoLand.start(model.position, 0, 0, AIRCRAFT_SPECS.sr71, false);

    let completed = false;
    for (let i = 0; i < 4500; i++) {
      const res = autoLand.step(0.05, model, AIRCRAFT_SPECS.sr71, 0, 0);
      if (res.completed) {
        completed = true;
        break;
      }
    }

    expect(completed).toBe(true);
    expect(model.position.x).toBeCloseTo(AIRCRAFT_SPECS.sr71.parkedPosition[0], 0);
    expect(model.position.z).toBeCloseTo(AIRCRAFT_SPECS.sr71.parkedPosition[2], 0);
  });

  it('BallisticsSystem.clearAll()이 투사체와 씬 오브젝트를 전부 초기화한다', () => {
    const ballistics = new BallisticsSystem();
    ballistics.tryFire(
      0.05,
      true,
      false,
      new THREE.Vector3(0, 500, 0),
      new THREE.Vector3(0, 0, -150),
      new THREE.Quaternion(),
      WEAPONS.mk82,
      10,
      [],
      () => {},
      () => {},
      () => {}
    );
    expect(ballistics.projectiles.length).toBe(1);
    expect(ballistics.group.children.length).toBe(1);

    ballistics.clearAll();
    expect(ballistics.projectiles.length).toBe(0);
    expect(ballistics.group.children.length).toBe(0);
  });

  it('모든 무장 3D 메시, 낙하산, 4종 한국 공군 캐릭터 리그는 오류 없이 생성된다', () => {
    for (const id of Object.keys(WEAPONS)) {
      const mesh = createWeaponMesh(id);
      expect(mesh.children.length).toBeGreaterThan(0);
    }
    const chute = createParachuteMesh();
    expect(chute.children.length).toBeGreaterThan(5);

    for (const preset of Object.values(CHARACTER_PRESETS)) {
      const rig = new CharacterRig(preset);
      rig.updateAnimation(10.0, true, false, 1.0);
      rig.setHelmet(false, preset);
      rig.setHelmet(true, preset);
      expect(rig.root.children.length).toBeGreaterThan(0);
    }
  });

  it('조종사 질주·보행 시 목-칼라 밀착, 상체 전경, 해부학적 무릎 굴곡, 속도 전환 연속성을 유지한다', () => {
    for (const pid of ['male_180', 'female_130'] as const) {
      const rig = new CharacterRig(CHARACTER_PRESETS[pid]);
      let time = 0;
      for (let i = 0; i < 40; i++) {
        time += 0.05;
        rig.updateAnimation(10.5, true, false, time);
        const diag = rig.getJointDiagnostics();
        expect(diag.collarToNeckBaseGapM).toBeLessThan(0.02);
        expect(diag.torsoPitchRad).toBeLessThan(-0.10);
        expect(diag.headPitchRad).toBeGreaterThan(0.05);
        expect(diag.leftKneeRad).toBeLessThanOrEqual(0.0001);
        expect(diag.rightKneeRad).toBeLessThanOrEqual(0.0001);
      }
    }

    // 걷기(3.8m/s) -> 달리기(10.5m/s) 가속 구간에서도 위상 튐 없이 연속 회전
    const smoothRig = new CharacterRig(CHARACTER_PRESETS.male_180);
    smoothRig.updateAnimation(3.8, true, false, 1.0);
    let prevHip = smoothRig.getJointDiagnostics().leftHipRad;
    for (let i = 1; i <= 30; i++) {
      const t = 1.0 + i * 0.016;
      const spd = 3.8 + (10.5 - 3.8) * (i / 30);
      smoothRig.updateAnimation(spd, true, false, t);
      const curHip = smoothRig.getJointDiagnostics().leftHipRad;
      expect(Math.abs(curHip - prevHip)).toBeLessThan(0.28);
      prevHip = curHip;
    }
  });

  it('제트 배기 플룸과 슬림 항법등은 아이들 숨김 및 개방형 지오메트리를 사용한다', () => {
    const plume = createJetExhaustPlume({
      radius: 0.45,
      length: 3.4,
      hasAfterburner: true,
      shockDiamondCount: 2,
    });
    expect(plume.group.visible).toBe(false);
    plume.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        expect(obj.geometry).not.toBeInstanceOf(THREE.CircleGeometry);
      }
    });

    updateJetExhaustPlume(plume, 0, false, 0);
    expect(plume.group.visible).toBe(false);

    updateJetExhaustPlume(plume, 0.65, false, 1.2);
    expect(plume.group.visible).toBe(true);
    expect(plume.shockDiamonds.every((d) => !d.visible)).toBe(true);

    updateJetExhaustPlume(plume, 1.0, true, 2.4);
    expect(plume.group.visible).toBe(true);
    expect(plume.shockDiamonds.every((d) => d.visible)).toBe(true);

    const g = new THREE.Group();
    addNavLights(g, [-5, 1, 0], [5, 1, 0]);
    expect(g.children.length).toBe(2);

    const assemblies = [
      new B52Assembly(),
      new C130Assembly(),
      new SR71Assembly(),
      new Ju88Assembly(),
      new F80Assembly(),
      new B17Assembly(),
      new B25Assembly(),
      new P51DAssembly(),
      new F86Assembly(),
      new F16Assembly(),
      new F15Assembly(),
      new F22Assembly(),
      new A10Assembly(),
      new B2Assembly(),
    ];
    for (const a of assemblies) {
      a.setThrottle(0, false, 0.016);
      a.setThrottle(0.7, false, 0.016);
      a.setThrottle(1.0, true, 0.016);
    }
  });
});

describe('날씨(맑음/흐림/비/눈) · 30분=24시간 밤낮 주기', () => {
  it('실제 30분(1800초) 경과 시 24시간이 순환하고 75초당 1시간 진행하며 일시정지가 동작한다', () => {
    const cycle = new EnvironmentCycle('clear', 9.5);
    expect(REAL_SECONDS_PER_GAME_DAY).toBe(1800);

    // 75초 경과 -> 10.5시 (정확히 1시간)
    cycle.update(75);
    expect(cycle.getTimeOfDay()).toBeCloseTo(10.5, 4);

    // 나머지 1725초 경과(총 1800초 = 30분) -> 원래 시각 9.5시로 한 바퀴 순환
    cycle.update(1725);
    expect(cycle.getTimeOfDay()).toBeCloseTo(9.5, 4);

    // 일시정지 시 시간 정지
    expect(cycle.togglePaused()).toBe(true);
    cycle.update(120);
    expect(cycle.getTimeOfDay()).toBeCloseTo(9.5, 4);
    expect(cycle.getSnapshot().timePaused).toBe(true);
  });

  it('정오·자정·노을 시간대에 따라 태양 고도와 낮/밤/노을 가중치 및 시간대 라벨이 정확하다', () => {
    const cycle = new EnvironmentCycle('clear', 12.0);
    const noon = cycle.update(0);
    expect(noon.sunDir.y).toBeGreaterThan(0.8);
    expect(noon.dayFactor).toBeCloseTo(1, 3);
    expect(noon.nightFactor).toBeCloseTo(0, 3);
    expect(cycle.getSnapshot().phaseLabel).toBe('오후');

    cycle.setTimeOfDay(0.0);
    const midnight = cycle.update(0);
    expect(midnight.sunDir.y).toBeLessThan(-0.8);
    expect(midnight.dayFactor).toBeCloseTo(0, 3);
    expect(midnight.nightFactor).toBeCloseTo(1, 3);
    expect(midnight.nightLightsIntensity).toBeCloseTo(1, 3);
    expect(cycle.getSnapshot().phaseLabel).toBe('야간');

    cycle.setTimeOfDay(18.0);
    const dusk = cycle.update(0);
    expect(dusk.twilightFactor).toBeGreaterThan(0.75);
    expect(cycle.getSnapshot().phaseLabel).toBe('노을');
  });

  it('날씨 4종(맑음/흐림/비/눈) 전환 시 구름량·강수 강도·안개 밀도가 올바르게 수렴한다', () => {
    const cycle = new EnvironmentCycle('clear', 12.0);
    expect(cycle.state.rainIntensity).toBe(0);
    expect(cycle.state.snowIntensity).toBe(0);

    cycle.setWeather('cloudy');
    for (let i = 0; i < 60; i++) cycle.update(0.1);
    expect(cycle.state.cloudCover).toBeGreaterThan(0.8);
    expect(cycle.state.rainIntensity).toBe(0);

    cycle.setWeather('rain');
    for (let i = 0; i < 60; i++) cycle.update(0.1);
    expect(cycle.state.rainIntensity).toBeGreaterThan(0.95);
    expect(cycle.state.groundWetness).toBeGreaterThan(0.95);
    expect(cycle.state.fogDensity).toBeGreaterThan(0.00018);

    cycle.setWeather('snow');
    for (let i = 0; i < 60; i++) cycle.update(0.1);
    expect(cycle.state.snowIntensity).toBeGreaterThan(0.95);
    expect(cycle.state.rainIntensity).toBeLessThan(0.05);
    expect(cycle.getSnapshot().weatherLabel).toBe('눈');
  });

  it('자동 랜덤 기상 변화(기본 ON)가 주기마다 자연스럽게 다른 날씨로 전환되고 부드럽게 보간된다', () => {
    const seq = [0.5, 0.7, 0.2, 0.9, 0.35, 0.05, 0.8, 0.45];
    let idx = 0;
    const rng = () => seq[idx++ % seq.length];

    const cycle = new EnvironmentCycle('clear', 9.5, rng);
    expect(cycle.isAutoWeatherEnabled()).toBe(true);
    expect(cycle.getSnapshot().autoWeather).toBe(true);

    // 0.5 -> 초기 대기시간 120초: MIN 미만 경과 시 유지
    cycle.update(AUTO_WEATHER_MIN_SEC - 1);
    expect(cycle.getWeather()).toBe('clear');
    expect(cycle.consumeAutoWeatherChange()).toBeNull();

    // 119초까지 유지 후 121초 도달 시 전환 ('clear' + rng 0.7 -> 'rain')
    cycle.update(119 - (AUTO_WEATHER_MIN_SEC - 1));
    expect(cycle.getWeather()).toBe('clear');
    cycle.update(2);
    expect(cycle.getWeather()).toBe('rain');
    expect(cycle.consumeAutoWeatherChange()).toEqual({ from: 'clear', to: 'rain' });
    expect(cycle.consumeAutoWeatherChange()).toBeNull();
    // 자동 전환 시 한 번에 튀지 않고 서서히 비가 증가
    expect(cycle.state.rainIntensity).toBeGreaterThan(0.4);
    expect(cycle.state.rainIntensity).toBeLessThan(0.9);

    // 연속 전환 시 이전과 다른 기상으로 순환하며 다양한 기상이 등장
    const seen = new Set<string>(['rain']);
    for (let k = 0; k < 8; k++) {
      const prev = cycle.getWeather();
      let change = null;
      for (let t = 0; t <= AUTO_WEATHER_MAX_SEC + 1; t++) {
        cycle.update(1);
        change = cycle.consumeAutoWeatherChange();
        if (change) break;
      }
      expect(change).not.toBeNull();
      expect(change!.from).toBe(prev);
      expect(change!.to).not.toBe(prev);
      seen.add(change!.to);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it('수동 기상 고정·자동 토글·시간 일시정지·전체 초기화가 자동 기상과 올바르게 연동된다', () => {
    const cycle = new EnvironmentCycle('clear', 9.5, () => 0.5);

    // 수동 선택 시 자동 기상 OFF
    cycle.setWeather('rain');
    expect(cycle.isAutoWeatherEnabled()).toBe(false);
    expect(cycle.getSnapshot().autoWeather).toBe(false);
    for (let t = 0; t < AUTO_WEATHER_MAX_SEC * 2; t++) {
      cycle.update(1);
    }
    expect(cycle.getWeather()).toBe('rain');
    expect(cycle.consumeAutoWeatherChange()).toBeNull();

    // 자동 재개 후 일시정지 시 타이머 정지
    expect(cycle.toggleAutoWeather()).toBe(true);
    expect(cycle.togglePaused()).toBe(true);
    for (let t = 0; t < AUTO_WEATHER_MAX_SEC * 2; t++) {
      cycle.update(1);
    }
    expect(cycle.getWeather()).toBe('rain');
    expect(cycle.consumeAutoWeatherChange()).toBeNull();

    // 초기화 시 맑음 + 자동 기상 ON + 일시정지 해제
    cycle.reset();
    expect(cycle.getWeather()).toBe('clear');
    expect(cycle.isAutoWeatherEnabled()).toBe(true);
    expect(cycle.isTimePaused()).toBe(false);
    expect(cycle.getSnapshot().autoWeather).toBe(true);
  });

  it('바다·모래사장·평지가 같은 경계 정점을 공유하고 양 기지의 활주로가 지표 위에 그려진다', () => {
    const world = new AirbaseWorld();
    const layer = (name:string) => world.worldGroup.getObjectByName(name) as THREE.Mesh<THREE.PlaneGeometry,THREE.Material>;
    const sea = layer('Sea'), beach = layer('Beach'), land = layer('Mainland');
    const edge = (mesh: typeof sea, last: boolean) => {
      const {widthSegments, heightSegments} = mesh.geometry.parameters;
      const n = widthSegments + 1;
      return Array.from({length:n}, (_,i) => new THREE.Vector3().fromBufferAttribute(
        mesh.geometry.attributes.position, (last ? heightSegments*n : 0) + i
      ).toArray());
    };
    expect(edge(sea,true)).toEqual(edge(beach,false));
    expect(edge(beach,true)).toEqual(edge(land,false));
    const island = layer('NorthIsland');
    expect(world.skyDome.renderOrder).toBeLessThan(sea.renderOrder);
    expect(sea.renderOrder).toBeLessThan(island.renderOrder);
    for (const team of ['A','B'] as const) {
      world.setHomeTeam(team);
      for (const [surface,runway] of [[land,layer('SouthRunway')],[island,layer('NorthRunway')]]) {
        expect(surface.renderOrder).toBeLessThan(runway.renderOrder);
        expect(runway.renderOrder).toBeLessThan(0);
        expect(runway.material.depthFunc).toBe(THREE.AlwaysDepth);
        expect(runway.material.depthWrite).toBe(true);
      }
    }
  });

  it('Headless 환경에서 AirbaseWorld와 WeatherParticles가 오류 없이 생성·갱신된다', () => {
    const world = new AirbaseWorld();
    const particles = new WeatherParticles(false);
    const cycle = new EnvironmentCycle('rain', 23.0);
    const env = cycle.update(0.5);
    const camPos = new THREE.Vector3(10, 4, 20);

    world.updateEnvironment(env, camPos, camPos.y, 1.0);
    particles.update(0.05, camPos, env, 1.0);

    cycle.setWeather('snow', true);
    const snowEnv = cycle.update(0.5);
    world.updateEnvironment(snowEnv, camPos, camPos.y, 2.0);
    particles.update(0.05, camPos, snowEnv, 2.0);
    particles.rebase(-2500, 0);
    particles.dispose();

    expect(world.targets.length).toBe(7);
    expect(particles.group.children.length).toBe(2);
  });
});

describe('기지 복귀 급유 · 재무장 3D 이벤트', () => {
  it('isInBaseServiceZone이 주기장·본 기지 활주로와 사격장·먼 바다를 정확히 구분한다', () => {
    // 주기장 & 활주로 구역 -> true
    expect(isInBaseServiceZone(-82, 128)).toBe(true);
    expect(isInBaseServiceZone(60, 340)).toBe(true);
    expect(isInBaseServiceZone(60, -1150)).toBe(true);

    // 북쪽 사격장 & 먼 바다 -> false
    expect(isInBaseServiceZone(60, -4200)).toBe(false);
    expect(isInBaseServiceZone(60, -9000)).toBe(false);
    expect(isInBaseServiceZone(-600, 120)).toBe(false);
  });

  it('GroundServiceManager가 다탄수 무장(mk82 0/18)을 한 발씩 18/18까지 재장착하고 연료를 100%로 채운다', () => {
    const srv = new GroundServiceManager();
    const increments: number[] = [];
    let latestFuel = 45;
    let completeCount = 0;

    srv.start('b52', new THREE.Vector3(-155, 0, 120), -0.35, WEAPONS.mk82, 0, 45);
    expect(srv.isActive()).toBe(true);
    expect(srv.getPhase()).toBe('approaching');

    for (let i = 0; i < 300; i++) {
      srv.step(0.05, i * 0.05, {
        onFuelChange: (f) => {
          latestFuel = f;
        },
        onAmmoIncrement: (n) => {
          increments.push(n);
        },
        onComplete: () => {
          completeCount += 1;
        },
      });
    }

    expect(increments).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(latestFuel).toBeCloseTo(100, 1);
    expect(completeCount).toBe(1);
    expect(srv.isActive()).toBe(false);
    expect(srv.getPhase()).toBe('idle');
    expect(srv.root.visible).toBe(false);
  });

  it('단발 무장(MOAB 0/1) 재무장과 도중 cancel() 취소가 정상 동작한다', () => {
    const srv = new GroundServiceManager();
    const increments: number[] = [];
    let completed = 0;

    srv.start('c130', new THREE.Vector3(-82, 0, 128), 0, WEAPONS.gbu43_moab, 0, 62);
    expect(srv.root.visible).toBe(true);

    for (let i = 0; i < 240; i++) {
      srv.step(0.05, i * 0.05, {
        onFuelChange: () => {},
        onAmmoIncrement: (n) => increments.push(n),
        onComplete: () => {
          completed += 1;
        },
      });
    }
    expect(increments).toEqual([1]);
    expect(completed).toBe(1);

    // 도중 취소 & rebase 검증 (Headless 환경에서 오류 없이 처리)
    srv.start('sr71', new THREE.Vector3(-22, 0, 134), 0.1, WEAPONS.gbu39_sr71, 2, 50);
    srv.rebase(-2500, 100);
    expect(srv.root.position.x).toBeCloseTo(-2522, 1);
    srv.step(0.5, 1.0, {
      onFuelChange: () => {},
      onAmmoIncrement: () => {},
      onComplete: () => {},
    });
    srv.cancel();
    expect(srv.isActive()).toBe(false);
    expect(srv.root.visible).toBe(false);

    // F-80C / B-25J / B-17G 지상 정비 호환 확인
    let f80Complete = 0;
    srv.start('f80', new THREE.Vector3(-114.5, 0, 152), -0.28, WEAPONS.hvar_5in_f80, 0, 55);
    for (let i = 0; i < 250; i++) {
      srv.step(0.05, i * 0.05, {
        onFuelChange: () => {},
        onAmmoIncrement: () => {},
        onComplete: () => {
          f80Complete += 1;
        },
      });
    }
    expect(f80Complete).toBe(1);

    let b25Complete = 0;
    srv.start('b25', new THREE.Vector3(-54, 0, 66), 0.12, WEAPONS.anm64_500lb_b25, 0, 60);
    for (let i = 0; i < 250; i++) {
      srv.step(0.05, i * 0.05, {
        onFuelChange: () => {},
        onAmmoIncrement: () => {},
        onComplete: () => {
          b25Complete += 1;
        },
      });
    }
    expect(b25Complete).toBe(1);

    let b17Complete = 0;
    srv.start('b17', new THREE.Vector3(-106, 0, 62), -0.12, WEAPONS.anm64_500lb_b17, 0, 60);
    for (let i = 0; i < 250; i++) {
      srv.step(0.05, i * 0.05, {
        onFuelChange: () => {},
        onAmmoIncrement: () => {},
        onComplete: () => {
          b17Complete += 1;
        },
      });
    }
    expect(b17Complete).toBe(1);

    for (const [eid, pos, wid] of [
      ['p51d', new THREE.Vector3(-142, 0, 68), 'hvar_5in_p51d'],
      ['f86', new THREE.Vector3(-26, 0, 68), 'hvar_5in_f86'],
      ['f16', new THREE.Vector3(-2, 0, 68), 'mk82_f16'],
      ['f15', new THREE.Vector3(-108, 0, 198), 'jdam_f15'],
      ['f22', new THREE.Vector3(-18, 0, 196), 'jdam_f22'],
      ['a10', new THREE.Vector3(-145, 0, 196), 'agm65_a10'],
      ['b2', new THREE.Vector3(-72, 0, -14), 'jdam_b2'],
    ] as const) {
      let done = 0;
      srv.start(eid, pos, 0, WEAPONS[wid], 0, 65);
      for (let i = 0; i < 250; i++) {
        srv.step(0.05, i * 0.05, {
          onFuelChange: () => {},
          onAmmoIncrement: () => {},
          onComplete: () => {
            done += 1;
          },
        });
      }
      expect(done).toBe(1);
    }

    srv.dispose();
  });
});

describe('외부 28종 기체 GLB 모델 애셋 검증', () => {
  it('public/models/ 아래 아군 14종 + 적군 14종 .glb 파일(총 28개)이 유효한 glTF 2.0 바이너리 헤더를 가진다', async () => {
    const fsMod = 'node:fs';
    const fs = (await import(/* @vite-ignore */ fsMod)) as {
      readFileSync: (path: URL) => Uint8Array;
    };
    const allIds = [...AIRCRAFT_ORDER, ...ALL_ENEMY_IDS];
    expect(AIRCRAFT_ORDER.length).toBe(14);
    expect(ALL_ENEMY_IDS.length).toBe(14);
    expect(allIds.length).toBe(28);
    for (const id of allIds) {
      const bytes = fs.readFileSync(new URL(`../../public/models/${id}.glb`, import.meta.url));
      expect(bytes.byteLength).toBeGreaterThan(100_000);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      expect(view.getUint32(0, true)).toBe(0x46546c67); // 'glTF'
      expect(view.getUint32(4, true)).toBe(2); // glTF 2.0
      expect(view.getUint32(8, true)).toBe(bytes.byteLength);
    }
  });
});

describe('1인칭 조종석 인테리어 · 헤드 다이나믹스 · 다층 오디오', () => {
  it('CockpitRig가 기종별 4종 콕핏 아키텍처를 전환하고 스틱/스로틀을 구동한다', () => {
    expect(resolveCockpitVariant('f15')).toBe('modern_jet');
    expect(resolveCockpitVariant('f16')).toBe('modern_jet');
    expect(resolveCockpitVariant('f22')).toBe('modern_jet');
    expect(resolveCockpitVariant('a10')).toBe('modern_jet');
    expect(resolveCockpitVariant('f86')).toBe('early_jet');
    expect(resolveCockpitVariant('p51d')).toBe('prop_fighter');
    expect(resolveCockpitVariant('c130')).toBe('heavy_cockpit');
    expect(resolveCockpitVariant('b2')).toBe('heavy_cockpit');

    const rig = new CockpitRig();
    expect(rig.root.visible).toBe(false);

    const sampleTel = {
      aircraftId: 'f16' as const,
      speedMps: 280,
      speedKmh: 1008,
      iasKmh: 980,
      mach: 0.85,
      altitudeM: 1200,
      verticalSpeedMps: 12,
      headingDeg: 0,
      pitchDeg: 5,
      rollDeg: 15,
      gLoad: 2.1,
      throttle: 0.85,
      actualThrottle: 0.85,
      afterburner: true,
      airbrake: false,
      payloadMassKg: 900,
      onGround: false,
      stalling: false,
      gearDeployed: false,
      bayOpen: false,
    };
    const ctrl = neutralControls({ pitch: 0.5, roll: -0.4 });
    rig.update(0.1, 'f16', sampleTel, ctrl, null, true);
    expect(rig.root.visible).toBe(true);

    rig.update(0.1, 'p51d', { ...sampleTel, aircraftId: 'p51d', afterburner: false }, ctrl, null, true);
    expect(rig.root.visible).toBe(true);
    rig.update(0.1, 'b52', { ...sampleTel, aircraftId: 'b52', afterburner: false }, ctrl, null, false);
    expect(rig.root.visible).toBe(false);
  });

  it('CameraRig 1인칭 파일럿 시점과 SoundManager 일시정지/다층 효과가 Headless에서 오류 없이 동작한다', () => {
    const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.22, 50000);
    const camRig = new CameraRig();
    const f15 = new F15Assembly();
    f15.root.position.set(0, 600, -1000);
    const ballistics = new BallisticsSystem();

    camRig.addPilotingLookDelta(4000, 0);
    expect(camRig.lookOffsetYaw).toBe(-2.2);

    camRig.update(
      cam,
      0.05,
      'piloting',
      'first_person',
      new THREE.Vector3(),
      1.68,
      0,
      0,
      false,
      f15,
      'f15',
      350,
      ballistics,
      0,
      0,
      2.5,
      4.5,
      false,
      false,
      true,
      false,
      0.6,
      0.4
    );
    expect(cam.near).toBeCloseTo(0.08, 3);
    expect(Number.isFinite(cam.position.x)).toBe(true);
    expect(Number.isFinite(cam.position.y)).toBe(true);
    expect(Number.isFinite(cam.position.z)).toBe(true);

    const sound = new SoundManager();
    sound.setPaused(true);
    expect(sound.isPaused()).toBe(true);
    sound.setPaused(false);
    expect(sound.isPaused()).toBe(false);
    sound.updateEngine(true, 'p51d', 0.8, false, 0, 160, true);
    sound.updateEngine(true, 'a10', 0.8, false, 0, 45, true, true);
    sound.updateEngine(true, 'b2', 0.7, false, 0, 210, false, false);
    sound.updateEngine(true, 'f22', 1.0, true, 0, 400, true, false);
    sound.playCannonShot(true, 'brrrt');
    sound.playCannonShot(true, 'vulcan');
    sound.playCannonShot(false, 'autocannon');
    sound.playAircraftShootdown(650, false);
    sound.playAircraftShootdown(400, true);
    sound.playPlayerCrash();
    sound.playJetFlyby(false, 260);
    sound.playJetFlyby(true, 130);
    sound.playRwrBeep(true);
    sound.playStallBeep();
    sound.playHitImpact();
    sound.playTouchdown();
    sound.playBayToggle();
    sound.playKillConfirm();
    sound.playMissileLaunch();
    sound.playFlakBurst(420);
    sound.playFlarePop();
  });

  it('아군 14종 기체의 1인칭 조종석 좌표(cockpitEyeLocal)가 기체·캐노피 범위 안에 있고 CameraRig가 앵커 회전을 추종한다', () => {
    for (const id of AIRCRAFT_ORDER) {
      const spec = AIRCRAFT_SPECS[id];
      const [ex, ey, ez] = spec.cockpitEyeLocal;
      expect(Math.abs(ex)).toBeLessThan(2.5);
      expect(ey).toBeGreaterThanOrEqual(2.4);
      expect(ey).toBeLessThanOrEqual(spec.heightM);
      expect(ez).toBeGreaterThan(-spec.lengthM * 0.52);
      expect(ez).toBeLessThan(0);
    }
    // 수정된 주요 문제 기체(b2 전방 조종석, f15 캐노피 내부, f22 시트 위, sr71 중앙프레임 회피)
    expect(AIRCRAFT_SPECS.b2.cockpitEyeLocal[2]).toBeLessThan(-6.8);
    expect(AIRCRAFT_SPECS.f15.cockpitEyeLocal[2]).toBeGreaterThan(-6.0);
    expect(AIRCRAFT_SPECS.f22.cockpitEyeLocal[1]).toBeGreaterThanOrEqual(3.2);
    expect(Math.abs(AIRCRAFT_SPECS.sr71.cockpitEyeLocal[0])).toBeGreaterThan(0.1);

    // 테일드래거(B-17/Ju 88)처럼 cockpitEyeAnchor가 피치 회전할 때 CameraRig도 동일 회전을 따르는지 검증
    const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.22, 50000);
    const camRig = new CameraRig();
    const ju88 = new Ju88Assembly();
    ju88.cockpitEyeAnchor.rotation.x = 0.2;
    camRig.update(
      cam,
      0.05,
      'piloting',
      'first_person',
      new THREE.Vector3(),
      1.68,
      0,
      0,
      false,
      ju88,
      'ju88',
      0,
      new BallisticsSystem(),
      0
    );
    const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    expect(camForward.y).toBeGreaterThan(0.15);
  });

  it('싱글플레이 AiPilotController가 지상 자동 이륙 · 4종 항로 · 폭격수 하방 조준석 · 포탑 조준 사격을 수행한다', () => {
    const model = new SimcadeFlightModel();
    model.reset(new THREE.Vector3(60, 0, 340), 0, true, 0);
    const ai = new AiPilotController();
    ai.start('strike', model.position, 0, 0);
    expect(ai.isActive()).toBe(true);

    // 1. 활주로 지상에서 자동 가속 후 이륙 및 기어 수납 확인
    for (let i = 0; i < 180; i++) {
      ai.step(0.05, model, AIRCRAFT_SPECS.b17, 0, 0, 1);
    }
    expect(model.onGround).toBe(false);
    expect(model.gearDeployed).toBe(false);
    expect(model.position.y).toBeGreaterThan(30);
    expect(model.position.z).toBeLessThan(0);

    // 2. 4종 항로(strike / range / orbit / rtb) 전환 후 좌표 유한성 확인
    for (const mission of ['range', 'orbit', 'rtb', 'strike'] as const) {
      ai.setMission(mission, model.position, 0, 0);
      for (let i = 0; i < 20; i++) {
        ai.step(0.05, model, AIRCRAFT_SPECS.b17, 0, 0, 1);
      }
      expect(Number.isFinite(model.position.x)).toBe(true);
      expect(Number.isFinite(model.position.y)).toBe(true);
      expect(Number.isFinite(model.position.z)).toBe(true);
    }

    ai.cancel();
    expect(ai.isActive()).toBe(false);

    // 3. 14종 폭격수(bombardierLocalPos) 좌표 검증 및 포탑 조준 사격 명중 확인
    for (const id of AIRCRAFT_ORDER) {
      const st = GUNNER_STATIONS[id];
      expect(st.bombardierLocalPos[1]).toBeGreaterThanOrEqual(0.3);
      expect(st.bombardierLocalPos[2]).toBeLessThan(0);
      expect(st.bombardierLabel.length).toBeGreaterThan(3);
    }

    const combat = new CombatSystem();
    const target = combat.enemies[0];
    target.position.set(0, 600, -2500);
    target.velocity.set(0, 0, 0);
    const initialHp = target.hp;
    const beforeAmmo = combat.cannonAmmo;
    let played = false;
    const cb = {
      onExplosion: () => {},
      onDamageEnemyBase: () => false,
      onPlayerDowned: () => {},
      onPlayerRecovered: () => {},
      onToast: () => {},
      onPlayCannon: () => {
        played = true;
      },
      onPlayMissileLaunch: () => {},
      onPlayFlare: () => {},
      onPlayFlak: () => {},
      onPlayRwr: () => {},
      onPlayHit: () => {},
      onPlayKill: () => {},
    };
    combat.firePlayerTurretAim(
      new THREE.Vector3(0, 600, -1900),
      new THREE.Vector3(0, 0, -1),
      120,
      cb
    );
    expect(played).toBe(true);
    expect(combat.cannonAmmo).toBe(beforeAmmo - 1);
    for (let s = 0; s < 30; s++) {
      combat.step(0.04, true, 'b17', new THREE.Vector3(0, 600, -1900), new THREE.Vector3(0, 0, -120), new THREE.Quaternion(), false, false, 120, cb);
    }
    expect(target.hp).toBeLessThan(initialHp);
  });

  it('전 기종(14종) 무장 하드포인트 좌표가 유한하며 날개·등판 장착대 파일런 규격을 충족한다', () => {
    for (const id of AIRCRAFT_ORDER) {
      const spec = AIRCRAFT_SPECS[id];
      expect(spec.hardpoints.length).toBeGreaterThan(0);
      for (const hp of spec.hardpoints) {
        expect(hp.localPosition.every((v) => Number.isFinite(v))).toBe(true);
        if (hp.zone === 'wing') {
          expect(typeof hp.pylonTopY).toBe('number');
          expect(hp.pylonTopY!).toBeGreaterThan(hp.localPosition[1]);
        } else if (hp.zone === 'dorsal') {
          expect(typeof hp.pylonTopY).toBe('number');
          expect(hp.pylonTopY!).toBeLessThan(hp.localPosition[1]);
        }
      }
    }
  });

  it('InputManager는 피치반전(arcadePitchInvert)에 따라 터치 스틱 피치 부호를 전환한다', () => {
    const noop = () => {};
    vi.stubGlobal('window', { addEventListener: noop, removeEventListener: noop });
    vi.stubGlobal('document', { addEventListener: noop, removeEventListener: noop });
    vi.stubGlobal('navigator', { getGamepads: () => [] });
    const fakeCanvas = { addEventListener: noop, removeEventListener: noop } as unknown as HTMLCanvasElement;
    const mgr = new InputManager(fakeCanvas);
    try {
      mgr.touchPitch = -0.8; // 스틱 위로 밀기 (-ny)
      mgr.arcadePitchInvert = false;
      expect(mgr.sampleControlState('piloting').pitch).toBeCloseTo(-0.8, 4);

      mgr.arcadePitchInvert = true;
      expect(mgr.sampleControlState('piloting').pitch).toBeCloseTo(0.8, 4);
    } finally {
      mgr.dispose();
      vi.unstubAllGlobals();
    }
  });
});
