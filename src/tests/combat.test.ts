import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CannonSoundProfile } from '../audio/SoundManager';
import { AirDefenseSystem, SAM_REPAIR_DURATION_SEC } from '../sim/combat/AirDefenseSystem';
import {
  CombatSystem,
  ENEMY_RESPAWN_MAX_SEC,
  type CombatStepCallbacks,
} from '../sim/combat/CombatSystem';
import {
  ALL_ENEMY_IDS,
  ENEMY_COMBAT_CATALOG,
  FRIENDLY_COMBAT_SPECS,
  selectEnemyWaveRoster,
  selectEscortRoster,
} from '../sim/combat/combatCatalog';
import { AirbaseWorld, ENEMY_BASE_REPAIR_DURATION_SEC } from '../world/AirbaseWorld';
import type { CombatEraPreset, EscortCommand } from '../types';

function makeCallbacks(overrides: Partial<CombatStepCallbacks> = {}): CombatStepCallbacks {
  return {
    onExplosion: () => {},
    onDamageEnemyBase: () => false,
    onPlayerDowned: () => {},
    onPlayerRecovered: () => {},
    onToast: () => {},
    onPlayCannon: () => {},
    onPlayMissileLaunch: () => {},
    onPlayFlare: () => {},
    onPlayFlak: () => {},
    onPlayRwr: () => {},
    onPlayHit: () => {},
    onPlayKill: () => {},
    onPlayShootdown: () => {},
    onPlayPlayerCrash: () => {},
    onPlayFlyby: () => {},
    ...overrides,
  };
}

describe('14v14 공중전 · 호위기 · 방공망 시스템', () => {
  it('기본값이 교전 ON이며 아군 호위기 4기 및 적군 편대 7기(총 14+14 카탈로그)가 편성된다', () => {
    const combat = new CombatSystem();
    expect(combat.combatEnabled).toBe(true);
    expect(combat.eraPreset).toBe('auto');
    expect(combat.escorts.length).toBe(4);
    expect(combat.enemies.length).toBe(7);
    expect(ALL_ENEMY_IDS.length).toBe(14);

    // 시대별 프리셋(ww2, korean, modern, mixed) 모두 정상 편성
    const presets: CombatEraPreset[] = ['ww2', 'korean', 'modern', 'mixed'];
    for (const preset of presets) {
      combat.setEraPreset(preset);
      expect(combat.escorts.length).toBe(4);
      expect(combat.enemies.length).toBe(7);
    }

    // 평화 모드 토글 시 AI 편대 제거, 재활성화 시 복구
    combat.setCombatEnabled(false);
    expect(combat.escorts.length).toBe(0);
    expect(combat.enemies.length).toBe(0);
    combat.setCombatEnabled(true);
    expect(combat.escorts.length).toBe(4);
    expect(combat.enemies.length).toBe(7);
  });

  it('호위기 5대 명령(F1~F5) 전환 시 모든 AI 기체 좌표와 속도가 유한한 값(NaN 없음)을 유지한다', () => {
    const combat = new CombatSystem();
    const cb = makeCallbacks();
    const playerPos = new THREE.Vector3(0, 650, -1200);
    const playerVel = new THREE.Vector3(0, 0, -180);
    const playerQuat = new THREE.Quaternion();

    const commands: EscortCommand[] = ['escort', 'engage_air', 'defend_base', 'strike_base', 'rtb'];
    for (const cmd of commands) {
      combat.setEscortCommand(cmd);
      expect(combat.escortCommand).toBe(cmd);
      for (let i = 0; i < 15; i++) {
        combat.step(0.05, true, 'f16', playerPos, playerVel, playerQuat, false, false, 180, cb);
      }
      for (const e of combat.escorts) {
        expect(Number.isFinite(e.position.x)).toBe(true);
        expect(Number.isFinite(e.position.y)).toBe(true);
        expect(Number.isFinite(e.position.z)).toBe(true);
        expect(Number.isFinite(e.velocity.length())).toBe(true);
      }
      for (const e of combat.enemies) {
        expect(Number.isFinite(e.position.x)).toBe(true);
        expect(Number.isFinite(e.position.y)).toBe(true);
        expect(Number.isFinite(e.position.z)).toBe(true);
      }
    }
  });

  it('플레이어 HP 3단계 손상(60% 연기 · 30% 출력 65% 제한 · 0% 추락) 및 20초 정비병 복구를 처리한다', () => {
    const combat = new CombatSystem();
    let downedCalls = 0;
    let recoveredCalls = 0;
    let crashSoundCalls = 0;
    const cb = makeCallbacks({
      onPlayerDowned: () => {
        downedCalls += 1;
      },
      onPlayerRecovered: () => {
        recoveredCalls += 1;
      },
      onPlayPlayerCrash: () => {
        crashSoundCalls += 1;
      },
    });
    const playerPos = new THREE.Vector3(0, 400, -500);
    const playerQuat = new THREE.Quaternion();

    combat.applyPlayerAircraftStats('c130', true);
    expect(combat.playerMaxHp).toBe(260);
    expect(combat.getDamageStage()).toBe('healthy');
    expect(combat.getThrottleCap()).toBe(1.0);

    // HP 60% 이하 -> damaged (연기)
    combat.damagePlayer(120, playerPos, cb);
    expect(combat.playerHp).toBe(140);
    expect(combat.getDamageStage()).toBe('damaged');
    expect(combat.getThrottleCap()).toBe(1.0);

    // HP 30% 이하 -> critical (최대 스로틀 65% 제한)
    combat.damagePlayer(75, playerPos, cb);
    expect(combat.playerHp).toBe(65);
    expect(combat.getDamageStage()).toBe('critical');
    expect(combat.getThrottleCap()).toBe(0.65);

    // 소모 상태 만들기
    combat.cannonAmmo = 120;
    combat.a2aAmmo = 0;
    combat.flares = 3;

    // HP 0 -> downed (추락 & 20초 정비병 출동)
    combat.damagePlayer(100, playerPos, cb);
    expect(downedCalls).toBe(1);
    expect(crashSoundCalls).toBe(1);
    expect(combat.getDamageStage()).toBe('downed');
    expect(combat.getThrottleCap()).toBe(0);
    expect(combat.downedRemainingSec).toBe(20);

    // 20초(= 400프레임 x 0.05s) 경과 후 100% 복구
    const groundedPos = new THREE.Vector3(0, 0, -500);
    for (let i = 0; i < 402; i++) {
      combat.step(0.05, true, 'c130', groundedPos, new THREE.Vector3(), playerQuat, true, false, 0, cb);
    }
    expect(recoveredCalls).toBe(1);
    expect(combat.downedRemainingSec).toBe(0);
    expect(combat.getDamageStage()).toBe('healthy');
    expect(combat.playerHp).toBe(combat.playerMaxHp);
    expect(combat.cannonAmmo).toBe(combat.cannonMaxAmmo);
    expect(combat.a2aAmmo).toBe(combat.a2aMaxAmmo);
    expect(combat.flares).toBe(combat.maxFlares);
  });

  it('전방 기총 및 공대공 미사일 발사가 적기를 격추하고 플레어가 적 미사일을 기만한다', () => {
    const combat = new CombatSystem();
    let shootdownsNotified = 0;
    let missileLaunches = 0;
    let flaresPopped = 0;
    const cannonProfiles: Array<CannonSoundProfile | undefined> = [];
    const cb = makeCallbacks({
      onPlayShootdown: () => {
        shootdownsNotified += 1;
      },
      onPlayMissileLaunch: () => {
        missileLaunches += 1;
      },
      onPlayFlare: () => {
        flaresPopped += 1;
      },
      onPlayCannon: (_rapid, profile) => {
        cannonProfiles.push(profile);
      },
    });

    combat.applyPlayerAircraftStats('a10', true);
    combat.firePlayerCannon(new THREE.Vector3(0, 500, 0), new THREE.Quaternion(), 150, cb);
    for (let i = 0; i < 6; i++) {
      combat.step(0.05, false, 'a10', new THREE.Vector3(0, 500, 0), new THREE.Vector3(), new THREE.Quaternion(), false, false, 150, cb);
    }
    combat.applyPlayerAircraftStats('f22', true);
    combat.firePlayerCannon(new THREE.Vector3(0, 500, 0), new THREE.Quaternion(), 250, cb);
    for (let i = 0; i < 6; i++) {
      combat.step(0.05, false, 'f22', new THREE.Vector3(0, 500, 0), new THREE.Vector3(), new THREE.Quaternion(), false, false, 250, cb);
    }
    combat.applyPlayerAircraftStats('p51d', true);
    combat.firePlayerCannon(new THREE.Vector3(0, 500, 0), new THREE.Quaternion(), 140, cb);
    expect(cannonProfiles).toEqual(['brrrt', 'vulcan', 'autocannon']);
    for (let i = 0; i < 6; i++) {
      combat.step(0.05, false, 'p51d', new THREE.Vector3(0, 500, 0), new THREE.Vector3(), new THREE.Quaternion(), false, false, 140, cb);
    }

    combat.applyPlayerAircraftStats('f16', true);
    const enemy = combat.enemies[0];
    enemy.hp = 20;
    // 적기 바로 뒤 55m 위치에서 -Z 조준 사격
    const shooterPos = enemy.position.clone().add(new THREE.Vector3(0, 0, 55));
    const enemyHeadingDir = enemy.position.clone().sub(shooterPos).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), enemyHeadingDir);

    combat.firePlayerCannon(shooterPos, quat, 260, cb);
    expect(combat.cannonAmmo).toBe(combat.cannonMaxAmmo - 1);
    for (let i = 0; i < 6; i++) {
      combat.step(0.05, true, 'f16', shooterPos, new THREE.Vector3(0, 0, -260), quat, false, false, 260, cb);
    }
    expect(combat.kills).toBeGreaterThanOrEqual(1);
    expect(shootdownsNotified).toBeGreaterThanOrEqual(1);

    // 남은 적기 1기 지정 후 공대공 미사일 발사
    const target2 = combat.enemies[0];
    target2.position.copy(shooterPos).add(new THREE.Vector3(0, 0, -320));
    target2.velocity.set(0, 0, 0);
    target2.hp = 100;
    const beforeKills = combat.kills;
    combat.firePlayerA2AMissile(shooterPos, new THREE.Quaternion(), 280, cb);
    expect(missileLaunches).toBe(1);
    expect(combat.a2aAmmo).toBe(combat.a2aMaxAmmo - 1);

    for (let i = 0; i < 20; i++) {
      combat.step(0.05, true, 'f16', shooterPos, new THREE.Vector3(), new THREE.Quaternion(), false, false, 280, cb);
    }
    expect(combat.kills).toBeGreaterThan(beforeKills);

    // 적 SAM(고도 >= 90m, AAA 사거리/고도 4600m 초과) 유도 중 플레어로 기만
    const playerHigh = new THREE.Vector3(140, 4800, -15500);
    for (let i = 0; i < 65; i++) {
      combat.step(0.05, true, 'f16', playerHigh, new THREE.Vector3(0, 0, -240), new THREE.Quaternion(), false, false, 240, cb);
    }
    expect(combat.playerHp).toBeGreaterThan(0);
    expect(combat.rwrLocked).toBe(true);
    const hpRightAfterLaunch = combat.playerHp;
    combat.deployPlayerFlares(playerHigh, new THREE.Quaternion(), new THREE.Vector3(0, 0, -240), cb);
    expect(flaresPopped).toBe(1);
    expect(combat.flares).toBe(combat.maxFlares - 1);
    for (let i = 0; i < 20; i++) {
      combat.step(0.05, true, 'f16', playerHigh, new THREE.Vector3(0, 0, -240), new THREE.Quaternion(), false, false, 240, cb);
    }
    expect(combat.playerHp).toBe(hpRightAfterLaunch);
  });

  it('2계층 방공망(SAM 고도 90m 차폐 및 포대 파괴), 적 기지 폭격 피해, 부동소수점 rebase를 정확히 처리한다', () => {
    const ads = new AirDefenseSystem();
    expect(ads.sites.length).toBe(8);

    // 고도 50m 초저공 -> SAM(최저 90m) 락온 불가
    let samLaunches = 0;
    for (let i = 0; i < 70; i++) {
      ads.step(
        0.05,
        true,
        [
          {
            id: 'player',
            faction: 'friendly',
            position: new THREE.Vector3(140, 50, -18900),
            velocity: new THREE.Vector3(0, 0, -200),
            altitudeM: 50,
            isPlayer: true,
          },
        ],
        () => {},
        () => {
          samLaunches += 1;
        }
      );
    }
    expect(samLaunches).toBe(0);

    // 고도 240m -> SAM 2.6초 추적 후 발사
    let rwrLockSeen = false;
    for (let i = 0; i < 70; i++) {
      const res = ads.step(
        0.05,
        true,
        [
          {
            id: 'player',
            faction: 'friendly',
            position: new THREE.Vector3(140, 240, -18900),
            velocity: new THREE.Vector3(0, 0, -200),
            altitudeM: 240,
            isPlayer: true,
          },
        ],
        () => {},
        () => {
          samLaunches += 1;
        }
      );
      if (res.playerRwrWarning) rwrLockSeen = true;
    }
    expect(rwrLockSeen).toBe(true);
    expect(samLaunches).toBeGreaterThanOrEqual(1);

    // 적 SAM 포대 근접 폭격 파괴
    const destroyedSites = ads.applyDamageNear(new THREE.Vector3(140, 0, -19350), 90, 400, 'enemy');
    expect(destroyedSites.some((s) => s.id === 'e_sam_n')).toBe(true);

    // AirbaseWorld 적 기지 시설 피해 반영
    const world = new AirbaseWorld();
    expect(world.getEnemyBaseHpPct()).toBe(100);
    world.damageEnemyBaseTarget('enemy_base_runway', 260);
    expect(world.getEnemyBaseHpPct()).toBeLessThan(100);

    // CombatSystem 원점 rebase 일치성 확인
    const combat = new CombatSystem();
    const firstEscortX = combat.escorts[0].position.x;
    const firstEnemyZ = combat.enemies[0].position.z;
    const firstSiteX = combat.airDefense.sites[0].position.x;
    combat.rebase(-2500, 1200);
    expect(combat.escorts[0].position.x).toBeCloseTo(firstEscortX - 2500, 3);
    expect(combat.enemies[0].position.z).toBeCloseTo(firstEnemyZ + 1200, 3);
    expect(combat.airDefense.sites[0].position.x).toBeCloseTo(firstSiteX - 2500, 3);
  });

  it('적기 격추 시 즉시 리스폰하지 않고 인터벌 경과 후 증원 출격하며 battleLog에 기록된다', () => {
    const combat = new CombatSystem();
    const cb = makeCallbacks();
    combat.applyPlayerAircraftStats('f16', true);
    const enemy = combat.enemies[0];
    enemy.hp = 10;

    const shooterPos = enemy.position.clone().add(new THREE.Vector3(0, 0, 55));
    const dir = enemy.position.clone().sub(shooterPos).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);

    combat.firePlayerCannon(shooterPos, quat, 250, cb);
    for (let i = 0; i < 6; i++) {
      combat.step(0.05, true, 'f16', shooterPos, new THREE.Vector3(0, 0, -250), quat, false, false, 250, cb);
    }

    expect(combat.enemies.length).toBe(6);
    expect(combat.pendingEnemyRespawns.length).toBe(1);
    const snapMid = combat.getSnapshot(null, shooterPos, 100);
    expect(snapMid.nextEnemyRespawnSec).not.toBeNull();
    expect(snapMid.battleLog.some((b) => b.text.includes('격추'))).toBe(true);

    // 나머지 적기가 호위기/대공망에 의해 추가 격추되지 않도록 격리하여 순수 리스폰 타이머 검증
    combat.setEscortCommand('rtb');
    for (const e of combat.enemies) {
      e.hp = 99999;
    }

    // 1초 경과 시점에는 아직 6기 유지 (즉시 리스폰 방지)
    for (let i = 0; i < 20; i++) {
      combat.step(0.05, false, 'f16', shooterPos, new THREE.Vector3(), quat, false, false, 250, cb);
    }
    expect(combat.enemies.length).toBe(6);

    // 최대 리스폰 인터벌 경과 후 7기로 복구
    const stepsNeeded = Math.ceil((ENEMY_RESPAWN_MAX_SEC + 2) / 0.05);
    for (let i = 0; i < stepsNeeded; i++) {
      combat.step(0.05, false, 'f16', shooterPos, new THREE.Vector3(), quat, false, false, 250, cb);
    }
    expect(combat.enemies.length).toBe(7);
    expect(combat.pendingEnemyRespawns.length).toBe(0);
    const snapAfter = combat.getSnapshot(null, shooterPos, 100);
    expect(snapAfter.battleLog.some((b) => b.text.includes('증원 출격'))).toBe(true);
  });

  it('파괴된 대공 포대와 적 기지 시설이 복구 이벤트 및 시간 경과 후 다시 가동된다', () => {
    const ads = new AirDefenseSystem();
    const killed = ads.applyDamageNear(new THREE.Vector3(140, 0, -19350), 90, 400, 'enemy');
    const sam = killed.find((s) => s.id === 'e_sam_n')!;
    expect(sam).toBeDefined();
    expect(sam.destroyed).toBe(true);
    expect(sam.repairGroup.visible).toBe(true);
    expect(ads.getRepairStatuses().length).toBe(1);

    let repairedName = '';
    const stepsForSam = Math.ceil((SAM_REPAIR_DURATION_SEC + 1) / 0.05);
    for (let i = 0; i < stepsForSam; i++) {
      ads.step(0.05, true, [], () => {}, () => {}, (s) => {
        repairedName = s.name;
      });
    }
    expect(repairedName).toBe(sam.name);
    expect(sam.destroyed).toBe(false);
    expect(sam.hp).toBe(sam.maxHp);
    expect(sam.repairGroup.visible).toBe(false);
    expect(ads.getRepairStatuses().length).toBe(0);

    // 적 기지 주 활주로 파괴 -> 복구 진행 -> 복구 완료
    const world = new AirbaseWorld();
    const dest = world.damageEnemyBaseTarget('enemy_base_runway', 600);
    expect(dest).toBe(true);
    expect(world.isEnemyRunwayDestroyed()).toBe(true);
    expect(world.getEnemyBaseRepairStatuses().length).toBe(1);

    let completedCount = 0;
    const stepsForBase = Math.ceil((ENEMY_BASE_REPAIR_DURATION_SEC + 1) / 0.05);
    for (let i = 0; i < stepsForBase; i++) {
      const ev = world.stepBaseRepairs(0.05, i * 0.05);
      completedCount += ev.completed.length;
    }
    expect(completedCount).toBe(1);
    expect(world.isEnemyRunwayDestroyed()).toBe(false);
    expect(world.getEnemyBaseHpPct()).toBe(100);
  });

  it('추락 복구 중 스냅샷에 실시간 아군/적군 교전 현황과 복구 상태가 포함된다', () => {
    const combat = new CombatSystem();
    const cb = makeCallbacks();
    const playerPos = new THREE.Vector3(0, 400, -500);
    const playerQuat = new THREE.Quaternion();

    combat.applyPlayerAircraftStats('f15', true);
    combat.step(0.05, true, 'f15', playerPos, new THREE.Vector3(0, 0, -240), playerQuat, false, false, 240, cb);
    combat.damagePlayer(999, playerPos, cb);

    const snap = combat.getSnapshot(null, playerPos, 100);
    expect(snap.damageStage).toBe('downed');
    expect(snap.downedRemainingSec).toBe(20);
    expect(snap.escortStatuses.length).toBe(4);
    expect(snap.enemyStatuses.length).toBe(7);
    expect(snap.friendlyTurretsTotal).toBe(4);
    expect(snap.enemyTurretsTotal).toBe(4);
    expect(snap.battleLog.some((b) => b.text.includes('추락'))).toBe(true);
  });

  it('신규 3+3 인기 기종(F-22A·A-10C·B-2 / Su-47·MiG-29·Il-2) 로스터와 근접 도플러 플라이바이를 지원한다', () => {
    expect(FRIENDLY_COMBAT_SPECS.f22).toBeDefined();
    expect(FRIENDLY_COMBAT_SPECS.a10).toBeDefined();
    expect(FRIENDLY_COMBAT_SPECS.b2).toBeDefined();
    expect(ENEMY_COMBAT_CATALOG.su47).toBeDefined();
    expect(ENEMY_COMBAT_CATALOG.mig29).toBeDefined();
    expect(ENEMY_COMBAT_CATALOG.il2).toBeDefined();

    const modernEscorts = selectEscortRoster('modern', 'f22');
    expect(modernEscorts).toContain('f22');
    expect(modernEscorts).toContain('a10');
    const mixedEscorts = selectEscortRoster('mixed', 'b2');
    expect(mixedEscorts).toContain('f22');
    expect(mixedEscorts).toContain('a10');

    const modernEnemies = selectEnemyWaveRoster('modern', 'f22');
    expect(modernEnemies).toContain('su47');
    expect(modernEnemies).toContain('mig29');
    const ww2Enemies = selectEnemyWaveRoster('ww2', 'b17');
    expect(ww2Enemies).toContain('il2');
    const mixedEnemies = selectEnemyWaveRoster('mixed', 'b2');
    expect(mixedEnemies).toContain('su47');
    expect(mixedEnemies).toContain('mig29');
    expect(mixedEnemies).toContain('il2');

    // 적기가 220m 이내를 고속 스쳐 지나갈 때 플라이바이 사운드 콜백 호출
    const combat = new CombatSystem();
    const flybys: Array<{ isProp: boolean; speedMps: number }> = [];
    const cb = makeCallbacks({
      onPlayFlyby: (isProp, speedMps) => {
        flybys.push({ isProp, speedMps });
      },
    });
    const playerPos = new THREE.Vector3(0, 600, -1200);
    const playerVel = new THREE.Vector3(0, 0, -240);
    const enemy = combat.enemies[0];
    enemy.position.copy(playerPos).add(new THREE.Vector3(80, 0, -40));
    enemy.hp = 9999;

    combat.step(0.05, true, 'f22', playerPos, playerVel, new THREE.Quaternion(), false, false, 240, cb);
    expect(flybys.length).toBeGreaterThanOrEqual(1);
    expect(flybys[0].speedMps).toBeGreaterThan(50);
  });

  it('화면 IFF 투영(아군·적군·화면 밖 화살표), 난이도 보정, 평화 사수 사격, 출격 보너스를 지원한다', () => {
    const combat = new CombatSystem();
    const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.2, 50000);
    const playerPos = new THREE.Vector3(0, 600, 0);
    camera.position.copy(playerPos);
    camera.lookAt(0, 600, -1000);
    camera.updateMatrixWorld();

    // 화면 앞 아군 1기 + 화면 앞 적기 1기 + 화면 뒤(시야 밖) 적기 1기 배치
    combat.escorts[0].position.set(-180, 600, -1200);
    combat.enemies[0].position.set(160, 600, -1200);
    combat.enemies[1].position.set(320, 600, 900);

    const snap = combat.getSnapshot(camera, playerPos, 100);
    expect(snap.iffMarkers.some((m) => m.faction === 'friendly' && !m.offScreen)).toBe(true);
    expect(snap.iffMarkers.some((m) => m.faction === 'enemy' && !m.offScreen)).toBe(true);
    expect(snap.iffMarkers.some((m) => m.faction === 'enemy' && m.offScreen)).toBe(true);

    // 난이도별 피해량 배율 (easy 62% vs expert 125%)
    const cb = makeCallbacks();
    combat.applyPlayerAircraftStats('f16', true);
    const maxHp = combat.playerMaxHp;
    combat.setDifficulty('easy');
    combat.damagePlayer(40, playerPos, cb);
    const easyLost = maxHp - combat.playerHp;

    combat.applyPlayerAircraftStats('f16', true);
    combat.setDifficulty('expert');
    combat.damagePlayer(40, playerPos, cb);
    const expertLost = maxHp - combat.playerHp;
    expect(easyLost).toBeLessThan(expertLost);
    expect(easyLost).toBeCloseTo(24.8, 1);
    expect(expertLost).toBeCloseTo(50, 1);

    // 전투 모드 포탑 명중 -> onPlayerHitEnemy 콜백 + 평화 모드 시각 사격 확인
    const hitEvents: Array<{ name: string; isKill: boolean; scoreDelta: number }> = [];
    const hitCb = makeCallbacks({
      onPlayerHitEnemy: (name, isKill, scoreDelta) => {
        hitEvents.push({ name, isKill, scoreDelta });
      },
    });
    combat.setDifficulty('normal');
    combat.enemies[0].position.set(0, 600, -1800);
    combat.enemies[0].velocity.set(0, 0, 0);
    combat.enemies[0].hp = 15;
    combat.firePlayerTurretAim(
      new THREE.Vector3(0, 600, -1400),
      new THREE.Vector3(0, 0, -1),
      150,
      hitCb
    );
    for (let s = 0; s < 20; s++) {
      combat.step(0.03, true, 'b17', new THREE.Vector3(0, 600, -1400), new THREE.Vector3(0, 0, -150), new THREE.Quaternion(), false, false, 150, hitCb);
    }
    expect(hitEvents.some((h) => h.isKill && h.scoreDelta > 0)).toBe(true);

    let peaceShotPlayed = false;
    combat.setCombatEnabled(false);
    const ammoBeforePeace = combat.cannonAmmo;
    combat.firePlayerTurretAim(
      new THREE.Vector3(0, 600, 0),
      new THREE.Vector3(0, 0, -1),
      140,
      makeCallbacks({
        onPlayCannon: () => {
          peaceShotPlayed = true;
        },
      })
    );
    expect(peaceShotPlayed).toBe(true);
    expect(combat.cannonAmmo).toBe(ammoBeforePeace);

    // 연속 출격 재보급 보너스 (1회차 탄약 보너스 + 2회차 호위기 증원)
    combat.setCombatEnabled(true);
    combat.a2aAmmo = 2;
    combat.flares = 4;
    const b1 = combat.applySortieBonus(1);
    expect(b1.extraMissiles).toBe(2);
    expect(b1.extraFlares).toBe(4);
    expect(combat.a2aAmmo).toBe(4);
    expect(combat.flares).toBe(8);

    const removedEscort = combat.escorts.pop();
    expect(removedEscort).toBeDefined();
    const escortsBefore = combat.escorts.length;
    const b2 = combat.applySortieBonus(2);
    expect(b2.reinforcedEscortName).not.toBeNull();
    expect(combat.escorts.length).toBe(escortsBefore + 1);
  });
});
