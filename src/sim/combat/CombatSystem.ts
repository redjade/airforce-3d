import * as THREE from 'three';
import type { TeamId } from '../../multiplayer/protocol';
import { BASES } from '../../data/airbases';
import type { CannonSoundProfile } from '../../audio/SoundManager';
import { fleetEra, fleetSlot, fleetSpec, modelId } from '../../data/fleets';
import { SINGLEPLAYER_REPAIR_DURATION_SEC } from '../../multiplayer/protocol';
import { CharacterPresetsFallback, buildCrewCluster } from './combatCrewHelper';
import {
  AirDefenseSite,
  AirDefenseSystem,
  DefenseTrackTarget,
} from './AirDefenseSystem';
import { CombatModelCache } from './CombatModelCache';
import {
  ENEMY_COMBAT_CATALOG,
  FRIENDLY_COMBAT_SPECS,
  getEscortCommandLabel,
  resolveActiveEra,
  selectEnemyWaveRoster,
  selectEscortRoster,
} from './combatCatalog';
import type {
  AiUnitStatus,
  AircraftId,
  BattleLogEntry,
  CombatEraPreset,
  CombatSnapshot,
  DamageStage,
  EnemyAircraftId,
  EscortCommand,
  IffMarkerInfo,
  MinimapSnapshot,
  RepairStatusItem,
  SingleDifficulty,
  TargetLockScreenInfo,
} from '../../types';

interface AiPlaneEntity {
  id: string;
  faction: 'friendly' | 'enemy';
  specId: AircraftId | EnemyAircraftId;
  shortName: string;
  isBomber: boolean;
  bombsFriendlyBase: boolean;
  group: THREE.Group;
  props: THREE.Object3D[];
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  headingRad: number;
  pitchRad: number;
  rollRad: number;
  speedMps: number;
  cruiseSpeedMps: number;
  maxSpeedMps: number;
  turnRateRad: number;
  wingspanM: number;
  hp: number;
  maxHp: number;
  cannonCooldown: number;
  cannonDps: number;
  missileCooldown: number;
  flybyCooldown: number;
  hasMissiles: boolean;
  bombDropped: boolean;
  rtbTimerSec: number;
  taskLabel: string;
}

interface TracerBolt {
  mesh: THREE.Mesh;
  faction: 'friendly' | 'enemy';
  fromPlayer: boolean;
  position: THREE.Vector3;
  prevPosition: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  ageSec: number;
  maxAgeSec: number;
}

interface GuidedMissile {
  mesh: THREE.Group;
  faction: 'friendly' | 'enemy';
  fromPlayer?: boolean;
  kind: 'a2a' | 'sam';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  speedMps: number;
  turnRateRad: number;
  targetId: string;
  spoofed: boolean;
  damage: number;
  ageSec: number;
  maxAgeSec: number;
}

interface FlareOrb {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  ageSec: number;
}

interface FlakCloud {
  mesh: THREE.Mesh;
  ageSec: number;
}

interface AiStrikeBomb {
  mesh: THREE.Mesh;
  faction: 'friendly' | 'enemy';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  blastRadiusM: number;
}

interface DamageSmokePuff {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  ageSec: number;
  maxAgeSec: number;
  scaleRate: number;
}

export interface CombatStepCallbacks {
  onExplosion: (pos: THREE.Vector3, blastRadiusM: number, isBaseHit?: boolean, suppressSound?: boolean) => void;
  onDamageEnemyBase: (targetId: string, damage: number) => boolean;
  onPlayerDowned: (pos: THREE.Vector3) => void;
  onPlayerRecovered: () => void;
  onToast: (msg: string, durationSec?: number) => void;
  onPlayCannon: (rapid: boolean, profile?: CannonSoundProfile) => void;
  onPlayMissileLaunch: () => void;
  onPlayFlare: () => void;
  onPlayFlak: (distanceM?: number) => void;
  onPlayRwr: (urgent: boolean) => void;
  onPlayHit: () => void;
  onPlayKill: () => void;
  onPlayerHitEnemy?: (targetName: string, isKill: boolean, scoreDelta: number) => void;
  onPlayShootdown?: (pos: THREE.Vector3, isFriendly: boolean) => void;
  onPlayPlayerCrash?: () => void;
  onPlayFlyby?: (isProp: boolean, speedMps: number) => void;
}

export { SINGLEPLAYER_REPAIR_DURATION_SEC };
export const ESCORT_RESPAWN_MIN_SEC = 24;
export const ESCORT_RESPAWN_MAX_SEC = 34;
export const ENEMY_RESPAWN_MIN_SEC = 20;
export const ENEMY_RESPAWN_MAX_SEC = 30;
export const FRIENDLY_BASE_EMERGENCY_REPAIR_SEC = 60;

export function computeLeadPoint(
  shooterPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  targetVel: THREE.Vector3,
  projectileSpeedMps: number
): THREE.Vector3 {
  const dist = shooterPos.distanceTo(targetPos);
  const tof = Math.min(2.4, dist / Math.max(200, projectileSpeedMps));
  return new THREE.Vector3(
    targetPos.x + targetVel.x * tof,
    targetPos.y + targetVel.y * tof,
    targetPos.z + targetVel.z * tof
  );
}

export function computeScreenIffMarker(
  camera: THREE.Camera,
  worldPos: THREE.Vector3,
  playerPos: THREE.Vector3,
  meta: {
    id: string;
    faction: 'friendly' | 'enemy';
    name: string;
    hpPct: number;
    statusTag?: string;
    isLocked: boolean;
    isBomber: boolean;
  }
): IffMarkerInfo {
  const viewPos = worldPos.clone().applyMatrix4(camera.matrixWorldInverse);
  const inFront = viewPos.z < -0.5;
  const ndc = worldPos.clone().project(camera);
  const distanceM = Math.round(worldPos.distanceTo(playerPos));

  if (inFront && Math.abs(ndc.x) <= 0.94 && Math.abs(ndc.y) <= 0.9) {
    return {
      ...meta,
      distanceM,
      xPct: (ndc.x * 0.5 + 0.5) * 100,
      yPct: (-ndc.y * 0.5 + 0.5) * 100,
      offScreen: false,
      edgeAngleDeg: 0,
    };
  }

  let dx = inFront ? ndc.x : viewPos.x;
  let dy = inFront ? ndc.y : viewPos.y;
  if (Math.hypot(dx, dy) < 1e-4) {
    dx = 0;
    dy = -1;
  }
  const scale = 1 / Math.max(Math.abs(dx) / 0.9, Math.abs(dy) / 0.82, 1e-5);
  const edgeX = dx * scale;
  const edgeY = dy * scale;
  const edgeAngleDeg = (Math.atan2(-dy, dx) * 180) / Math.PI;

  return {
    ...meta,
    distanceM,
    xPct: (edgeX * 0.5 + 0.5) * 100,
    yPct: (-edgeY * 0.5 + 0.5) * 100,
    offScreen: true,
    edgeAngleDeg,
  };
}

export function capIffMarkers(markers: IffMarkerInfo[]): IffMarkerInfo[] {
  const onScreen: IffMarkerInfo[] = [];
  const offFriendly: IffMarkerInfo[] = [];
  const offEnemy: IffMarkerInfo[] = [];
  for (const m of markers) {
    if (!m.offScreen) {
      onScreen.push(m);
    } else if (m.faction === 'friendly') {
      offFriendly.push(m);
    } else {
      offEnemy.push(m);
    }
  }
  offFriendly.sort((a, b) => a.distanceM - b.distanceM);
  offEnemy.sort((a, b) => {
    if (a.isLocked !== b.isLocked) return a.isLocked ? -1 : 1;
    return a.distanceM - b.distanceM;
  });
  return [...onScreen, ...offFriendly.slice(0, 1), ...offEnemy.slice(0, 2)];
}

export class CombatSystem {
  public readonly group = new THREE.Group();
  public readonly airDefense = new AirDefenseSystem();
  private homeTeam: TeamId = 'A';
  public readonly modelCache = new CombatModelCache();

  public combatEnabled = true;
  public difficulty: SingleDifficulty = 'normal';
  public eraPreset: CombatEraPreset = 'auto';
  private get selectedEra() {
    return this.eraPreset === 'auto' ? fleetEra(this.homeTeam,this.activePlayerId) : this.eraPreset;
  }
  public escortCommand: EscortCommand = 'escort';

  public playerHp = 185;
  public playerMaxHp = 185;
  public downedRemainingSec = 0;
  public cannonAmmo = 600;
  public cannonMaxAmmo = 600;
  public a2aAmmo = 6;
  public a2aMaxAmmo = 6;
  public flares = 20;
  public maxFlares = 20;
  public kills = 0;
  public friendlyBaseHpPct = 100;
  public friendlyBaseRepairRemainingSec = 0;
  private friendlyBaseRepairDelaySec = 0;
  private friendlyBaseWasZero = false;
  public lockedTargetId: string | null = null;
  public rwrWarning = false;
  public rwrLocked = false;

  public readonly escorts: AiPlaneEntity[] = [];
  public readonly enemies: AiPlaneEntity[] = [];
  public readonly pendingEscortRespawns: number[] = [];
  public readonly pendingEnemyRespawns: number[] = [];
  private readonly battleLog: BattleLogEntry[] = [];
  private nextLogId = 1;
  private readonly tracers: TracerBolt[] = [];
  private readonly missiles: GuidedMissile[] = [];
  private readonly flareOrbs: FlareOrb[] = [];
  private readonly flaks: FlakCloud[] = [];
  private readonly aiBombs: AiStrikeBomb[] = [];
  private readonly smokePuffs: DamageSmokePuff[] = [];

  private repairCrewGroup: THREE.Group | null = null;
  private repairCrewWorkers: Array<{ mesh: THREE.Object3D; phase: number; baseOffset: THREE.Vector3 }> = [];
  private repairSpark: THREE.Mesh | null = null;
  private friendlyBaseRepairGroup: THREE.Group | null = null;
  private friendlyBaseRepairSpark: THREE.Mesh | null = null;

  private home: typeof BASES[TeamId] = BASES.A;
  private away: typeof BASES[TeamId] = BASES.B;
  private worldOffsetX = 0;
  private worldOffsetZ = 0;
  private activePlayerId: AircraftId = 'c130';
  private playerCannonCooldown = 0;
  private playerTurretCooldown = 0;
  private playerSmokeCooldown = 0;
  private rwrBeepCooldown = 0;
  private nextEntitySeq = 1;
  private elapsed = 0;

  // 재사용 임시 벡터
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpFwd = new THREE.Vector3();

  private readonly tracerFriendlyGeo = new THREE.BoxGeometry(0.16, 0.16, 4.2);
  private readonly tracerFriendlyMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private readonly tracerEnemyMat = new THREE.MeshBasicMaterial({ color: 0xf87171 });

  constructor() {
    this.group.add(this.airDefense.group);
    this.buildEmergencyRepairCrew();
    this.applyPlayerAircraftStats('c130', true);
    this.spawnInitialSquads();
  }

  private buildEmergencyRepairCrew(): void {
    const { root, workers, spark } = buildCrewCluster(CharacterPresetsFallback);
    root.visible = false;
    this.repairCrewGroup = root;
    this.repairCrewWorkers = workers;
    this.repairSpark = spark;
    this.group.add(root);

    // 아군 기지 피격 시 출동하는 공병 복구반(주기장 북쪽 활주로 변)
    const fb = buildCrewCluster(CharacterPresetsFallback);
    fb.root.position.set(this.home.x - 40, 0, this.home.z + 1250);
    fb.root.visible = false;
    this.friendlyBaseRepairGroup = fb.root;
    this.friendlyBaseRepairSpark = fb.spark;
    this.group.add(fb.root);
  }

  public pushBattleEvent(faction: 'friendly' | 'enemy' | 'system', text: string): void {
    this.battleLog.push({
      id: this.nextLogId++,
      timeSec: Math.round(this.elapsed),
      faction,
      text,
    });
    while (this.battleLog.length > 10) {
      this.battleLog.shift();
    }
  }

  public setCombatEnabled(enabled: boolean): void {
    if (this.combatEnabled === enabled) return;
    this.combatEnabled = enabled;
    if (!enabled) {
      this.clearProjectiles();
      for (const e of this.escorts) this.group.remove(e.group);
      for (const e of this.enemies) this.group.remove(e.group);
      this.escorts.length = 0;
      this.enemies.length = 0;
      this.pendingEscortRespawns.length = 0;
      this.pendingEnemyRespawns.length = 0;
      this.lockedTargetId = null;
      this.rwrWarning = false;
      this.rwrLocked = false;
    } else {
      this.spawnInitialSquads();
    }
  }

  public setEraPreset(preset: CombatEraPreset): void {
    this.eraPreset = preset;
    if (this.combatEnabled) {
      this.rebuildSquadsForEra();
    }
  }

  public setDifficulty(diff: SingleDifficulty): void {
    this.difficulty = diff;
  }

  public applySortieBonus(sortieCompletedCount: number): {
    extraMissiles: number;
    extraFlares: number;
    reinforcedEscortName: string | null;
  } {
    const extraMissiles = 2;
    const extraFlares = 4;
    this.a2aAmmo = Math.min(this.a2aMaxAmmo + 4, this.a2aAmmo + extraMissiles);
    this.flares = Math.min(this.maxFlares + 8, this.flares + extraFlares);

    let reinforcedEscortName: string | null = null;
    if (sortieCompletedCount >= 2 && this.combatEnabled) {
      const roster = selectEscortRoster(this.selectedEra, this.activePlayerId);
      const id = roster[this.escorts.length % roster.length];
      if (this.pendingEscortRespawns.length > 0) {
        this.pendingEscortRespawns.shift();
        this.spawnEscort(id, this.escorts.length, true);
        reinforcedEscortName = fleetSpec(this.homeTeam, id).shortName;
      } else if (this.escorts.length < 5) {
        this.spawnEscort(id, this.escorts.length, true);
        reinforcedEscortName = fleetSpec(this.homeTeam, id).shortName;
      }
      if (reinforcedEscortName) {
        this.pushBattleEvent(
          'friendly',
          `✈ 연속 출격 증원: [${reinforcedEscortName}] 이륙 합류!`
        );
      }
    }

    return { extraMissiles, extraFlares, reinforcedEscortName };
  }

  public setEscortCommand(cmd: EscortCommand): void {
    this.escortCommand = cmd;
  }

  public applyPlayerAircraftStats(id: AircraftId, refillHp: boolean): void {
    this.activePlayerId = id;
    const cs = FRIENDLY_COMBAT_SPECS[id];
    const ratio = this.playerMaxHp > 0 ? this.playerHp / this.playerMaxHp : 1;
    this.playerMaxHp = cs.maxHp;
    this.playerHp = refillHp ? cs.maxHp : Math.max(1, Math.round(cs.maxHp * ratio));
    this.cannonMaxAmmo = 600;
    this.a2aMaxAmmo = cs.a2aMissiles;
    this.maxFlares = cs.maxFlares;
    if (refillHp) {
      this.cannonAmmo = this.cannonMaxAmmo;
      this.a2aAmmo = this.a2aMaxAmmo;
      this.flares = this.maxFlares;
    }
  }

  public restorePlayerService(): void {
    this.playerHp = this.playerMaxHp;
    this.downedRemainingSec = 0;
    if (this.repairCrewGroup) this.repairCrewGroup.visible = false;
    this.cannonAmmo = this.cannonMaxAmmo;
    this.a2aAmmo = this.a2aMaxAmmo;
    this.flares = this.maxFlares;
  }

  public getDamageStage(): DamageStage {
    if (this.downedRemainingSec > 0 || this.playerHp <= 0) return 'downed';
    const pct = (this.playerHp / Math.max(1, this.playerMaxHp)) * 100;
    if (pct <= 30) return 'critical';
    if (pct <= 60) return 'damaged';
    return 'healthy';
  }

  public getThrottleCap(): number {
    const stage = this.getDamageStage();
    if (stage === 'downed') return 0;
    if (stage === 'critical') return 0.65;
    return 1.0;
  }

  public isPlayerDowned(): boolean {
    return this.downedRemainingSec > 0;
  }

  public reset(playerAircraftId: AircraftId, team: TeamId = 'A'): void {
    this.homeTeam = team;
    this.home = BASES[team];
    this.away = team === 'A' ? BASES.B : BASES.A;
    this.worldOffsetX = 0;
    this.worldOffsetZ = 0;
    this.kills = 0;
    this.friendlyBaseHpPct = 100;
    this.friendlyBaseRepairRemainingSec = 0;
    this.friendlyBaseRepairDelaySec = 0;
    this.friendlyBaseWasZero = false;
    this.downedRemainingSec = 0;
    this.lockedTargetId = null;
    this.rwrWarning = false;
    this.rwrLocked = false;
    this.escortCommand = 'escort';
    this.pendingEscortRespawns.length = 0;
    this.pendingEnemyRespawns.length = 0;
    this.battleLog.length = 0;
    if (this.repairCrewGroup) this.repairCrewGroup.visible = false;
    if (this.friendlyBaseRepairGroup) {
      this.friendlyBaseRepairGroup.visible = false;
      this.friendlyBaseRepairGroup.position.set(this.home.x - 40, 0, this.home.z + 1250);
    }
    this.clearProjectiles();
    this.airDefense.reset(team);
    this.applyPlayerAircraftStats(playerAircraftId, true);
    for (const e of this.escorts) this.group.remove(e.group);
    for (const e of this.enemies) this.group.remove(e.group);
    this.escorts.length = 0;
    this.enemies.length = 0;
    if (this.combatEnabled) {
      this.spawnInitialSquads();
    }
  }

  public rebuildSquadsForEra(): void {
    for (const e of this.escorts) this.group.remove(e.group);
    for (const e of this.enemies) this.group.remove(e.group);
    this.escorts.length = 0;
    this.enemies.length = 0;
    this.pendingEscortRespawns.length = 0;
    this.pendingEnemyRespawns.length = 0;
    this.lockedTargetId = null;
    this.spawnInitialSquads();
  }

  private spawnInitialSquads(): void {
    if (!this.combatEnabled) return;
    const escortTypes = selectEscortRoster(this.selectedEra, this.activePlayerId);
    for (let i = 0; i < Math.min(4, escortTypes.length); i++) {
      this.spawnEscort(escortTypes[i], i);
    }
    const enemyTypes = selectEnemyWaveRoster(this.selectedEra, this.activePlayerId);
    for (let i = 0; i < Math.min(7, enemyTypes.length); i++) {
      // 선봉 요격기 2기는 북쪽 10.5km 전방 초계, 나머지 5기는 적 기지(18.5km) 상공에서 순차 남하
      this.spawnEnemy(enemyTypes[i], i, i < 2);
    }
  }

  private spawnEscort(id: AircraftId, slotIdx: number, climbingReinforcement = false): void {
    const spec = fleetSpec(this.homeTeam, id);
    const cSpec = FRIENDLY_COMBAT_SPECS[id];
    const x = this.home.x - 240 + slotIdx * 160 + this.worldOffsetX;
    const z = climbingReinforcement
      ? this.home.z + 120 + this.worldOffsetZ
      : this.home.z + 250 - slotIdx * 180 + this.worldOffsetZ;
    const y = climbingReinforcement ? 210 + slotIdx * 20 : 380 + slotIdx * 45;
    const props: THREE.Object3D[] = [];

    const group = this.modelCache.instantiate(
      `${modelId(this.homeTeam, id)}.glb`,
      spec.wingspanM,
      spec.lengthM,
      0x7c8a96,
      spec.physics.hasPropellers,
      (p) => props.push(...p)
    );
    group.position.set(x, y, z);
    this.group.add(group);

    this.escorts.push({
      id: `escort_${this.nextEntitySeq++}`,
      faction: 'friendly',
      specId: id,
      shortName: spec.shortName,
      isBomber: cSpec.role === 'bomber',
      bombsFriendlyBase: false,
      group,
      props,
      position: new THREE.Vector3(x, y, z),
      velocity: new THREE.Vector3(0, 0, -cSpec.cruiseSpeedMps),
      headingRad: 0,
      pitchRad: 0,
      rollRad: 0,
      speedMps: cSpec.cruiseSpeedMps,
      cruiseSpeedMps: cSpec.cruiseSpeedMps,
      maxSpeedMps: spec.physics.maxSpeedMps,
      turnRateRad: cSpec.turnRateRad,
      wingspanM: spec.wingspanM,
      hp: cSpec.maxHp,
      maxHp: cSpec.maxHp,
      cannonCooldown: 0.4 + slotIdx * 0.15,
      cannonDps: 18,
      missileCooldown: 8,
      flybyCooldown: 2,
      hasMissiles: cSpec.era === 'modern',
      bombDropped: false,
      rtbTimerSec: 0,
      taskLabel: climbingReinforcement ? '기지 출격' : '호위 중',
    });
  }

  private spawnEnemy(
    id: EnemyAircraftId,
    slotIdx: number,
    forwardPatrol = false,
    climbingReinforcement = false
  ): void {
    const spec = ENEMY_COMBAT_CATALOG[id];
    const awayTeam = this.homeTeam === 'A' ? 'B' : 'A';
    const slot = fleetSlot(id);
    const appearance = fleetSpec(awayTeam, slot);
    const baseZ = forwardPatrol
      ? -10800 - slotIdx * 700
      : climbingReinforcement
      ? this.away.z - 600
      : this.away.z - (slotIdx % 4) * 320;
    const x = this.away.x + (slotIdx - 3) * 260 + this.worldOffsetX;
    const z = baseZ + this.worldOffsetZ;
    const y = climbingReinforcement
      ? 240 + (slotIdx % 3) * 40
      : spec.isBomber
      ? 720 + (slotIdx % 3) * 110
      : 540 + (slotIdx % 4) * 140;
    const props: THREE.Object3D[] = [];

    const group = this.modelCache.instantiate(
      `${modelId(awayTeam, slot)}.glb`,
      appearance.wingspanM,
      appearance.lengthM,
      awayTeam === 'B' ? spec.primaryColorHex : 0x7c8a96,
      appearance.physics.hasPropellers,
      (p) => props.push(...p)
    );
    group.position.set(x, y, z);
    this.group.add(group);

    // 남쪽(아군 기지 방향, +Z -> heading = Math.PI) 비행
    this.enemies.push({
      id: `enemy_${this.nextEntitySeq++}`,
      faction: 'enemy',
      specId: id,
      shortName: appearance.shortName,
      isBomber: spec.isBomber,
      bombsFriendlyBase: spec.bombsFriendlyBase,
      group,
      props,
      position: new THREE.Vector3(x, y, z),
      velocity: new THREE.Vector3(0, 0, spec.cruiseSpeedMps),
      headingRad: Math.PI,
      pitchRad: 0,
      rollRad: 0,
      speedMps: spec.cruiseSpeedMps,
      cruiseSpeedMps: spec.cruiseSpeedMps,
      maxSpeedMps: spec.maxSpeedMps,
      turnRateRad: spec.turnRateRad,
      wingspanM: spec.wingspanM,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      cannonCooldown: 0.6 + slotIdx * 0.2,
      cannonDps: spec.cannonDps,
      missileCooldown: 6 + slotIdx * 2,
      flybyCooldown: 0,
      hasMissiles: spec.hasMissiles,
      bombDropped: false,
      rtbTimerSec: 0,
      taskLabel: spec.bombsFriendlyBase ? '기지 공습' : '초계 출격',
    });
  }

  public rebase(shiftX: number, shiftZ: number): void {
    this.worldOffsetX += shiftX;
    this.worldOffsetZ += shiftZ;
    this.airDefense.rebase(shiftX, shiftZ);

    const shiftVec = (v: THREE.Vector3, mesh: THREE.Object3D) => {
      v.x += shiftX;
      v.z += shiftZ;
      mesh.position.x += shiftX;
      mesh.position.z += shiftZ;
    };

    for (const e of this.escorts) shiftVec(e.position, e.group);
    for (const e of this.enemies) shiftVec(e.position, e.group);
    for (const b of this.tracers) {
      b.position.x += shiftX;
      b.position.z += shiftZ;
      b.prevPosition.x += shiftX;
      b.prevPosition.z += shiftZ;
      b.mesh.position.x += shiftX;
      b.mesh.position.z += shiftZ;
    }
    for (const m of this.missiles) shiftVec(m.position, m.mesh);
    for (const f of this.flareOrbs) shiftVec(f.position, f.mesh);
    for (const fl of this.flaks) {
      fl.mesh.position.x += shiftX;
      fl.mesh.position.z += shiftZ;
    }
    for (const ab of this.aiBombs) shiftVec(ab.position, ab.mesh);
    for (const sp of this.smokePuffs) {
      sp.mesh.position.x += shiftX;
      sp.mesh.position.z += shiftZ;
    }
    if (this.repairCrewGroup?.visible) {
      this.repairCrewGroup.position.x += shiftX;
      this.repairCrewGroup.position.z += shiftZ;
    }
    if (this.friendlyBaseRepairGroup) {
      this.friendlyBaseRepairGroup.position.x += shiftX;
      this.friendlyBaseRepairGroup.position.z += shiftZ;
    }
  }

  private clearProjectiles(): void {
    const clearList = (arr: Array<{ mesh: THREE.Object3D }>) => {
      for (const item of arr) this.group.remove(item.mesh);
      arr.length = 0;
    };
    clearList(this.tracers);
    clearList(this.missiles);
    clearList(this.flareOrbs);
    clearList(this.flaks);
    clearList(this.aiBombs);
    clearList(this.smokePuffs);
  }

  public firePlayerCannon(
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    speedMps: number,
    cb: CombatStepCallbacks
  ): void {
    if (!this.combatEnabled || this.isPlayerDowned() || this.cannonAmmo <= 0) return;
    if (this.playerCannonCooldown > 0) return;
    const cs = FRIENDLY_COMBAT_SPECS[this.activePlayerId];
    this.playerCannonCooldown = cs.cannonIntervalSec;
    this.cannonAmmo = Math.max(0, this.cannonAmmo - 1);

    this.tmpFwd.set(0, 0, -1).applyQuaternion(quat).normalize();
    let bestDir = this.tmpFwd.clone();
    const muzzle = pos.clone().addScaledVector(this.tmpFwd, 6.5).add(new THREE.Vector3(0, 1.4, 0));
    const muzzleSpeed = Math.max(880, speedMps + 720);

    if (this.difficulty === 'easy') {
      let bestDot = 0.94;
      for (const e of this.enemies) {
        const to = this.tmpVecA.subVectors(e.position, muzzle);
        const dist = to.length();
        if (dist < 15 || dist > 1850) continue;
        to.divideScalar(dist);
        const dot = to.dot(this.tmpFwd);
        if (dot > bestDot) {
          bestDot = dot;
          const lead = computeLeadPoint(muzzle, e.position, e.velocity, muzzleSpeed);
          bestDir = lead.sub(muzzle).normalize();
        }
      }
    }

    const vel = bestDir.clone().multiplyScalar(muzzleSpeed);
    const dmgScale = this.difficulty === 'easy' ? 1.25 : 1.0;
    this.spawnMuzzleFlash(muzzle);
    this.spawnTracer('friendly', true, muzzle, vel, cs.cannonDamage * dmgScale);
    const profile: CannonSoundProfile =
      this.activePlayerId === 'a10'
        ? 'brrrt'
        : this.activePlayerId === 'f22' ||
          this.activePlayerId === 'f16' ||
          this.activePlayerId === 'f15' ||
          this.activePlayerId === 'sr71' ||
          this.activePlayerId === 'b52'
        ? 'vulcan'
        : 'autocannon';
    cb.onPlayCannon(true, profile);
  }

  /**
   * 싱글플레이 AI 조종사 / 자동 착륙 중 사수석에서 포탑/건포드로 직접 조준 사격합니다.
   * 평화 모드에서도 연습용 예광탄·총구 섬광·사격음이 동작합니다.
   */
  public firePlayerTurretAim(
    origin: THREE.Vector3,
    rawDir: THREE.Vector3,
    carrierSpeedMps: number,
    cb: CombatStepCallbacks,
    soundProfile: CannonSoundProfile = 'autocannon'
  ): void {
    if (this.isPlayerDowned()) return;
    if (this.combatEnabled && this.cannonAmmo <= 0) return;
    if (this.playerCannonCooldown > 0) return;
    const cs = FRIENDLY_COMBAT_SPECS[this.activePlayerId];
    this.playerCannonCooldown = 0.085;
    if (this.combatEnabled) {
      this.cannonAmmo = Math.max(0, this.cannonAmmo - 1);
    }

    const dir = rawDir.clone().normalize();
    let bestDir = dir;
    let bestDot =
      this.difficulty === 'easy' ? 0.87 : this.difficulty === 'expert' ? 0.975 : 0.93;
    const muzzleSpeed = Math.max(900, carrierSpeedMps + 740);

    for (const e of this.enemies) {
      const to = this.tmpVecA.subVectors(e.position, origin);
      const dist = to.length();
      if (dist < 15 || dist > 1850) continue;
      to.divideScalar(dist);
      const dot = to.dot(dir);
      if (dot > bestDot) {
        bestDot = dot;
        const lead = computeLeadPoint(origin, e.position, e.velocity, muzzleSpeed);
        bestDir = lead.sub(origin).normalize();
      }
    }

    const muzzle = origin.clone().addScaledVector(bestDir, 2.2);
    const vel = bestDir.clone().multiplyScalar(muzzleSpeed);
    const dmgScale = this.difficulty === 'easy' ? 1.25 : 1.0;
    this.spawnMuzzleFlash(muzzle);
    this.spawnTracer('friendly', true, muzzle, vel, Math.max(24, cs.cannonDamage * dmgScale));
    cb.onPlayCannon(true, soundProfile);
  }

  public firePlayerA2AMissile(
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    speedMps: number,
    cb: CombatStepCallbacks
  ): void {
    if (!this.combatEnabled || this.isPlayerDowned()) return;
    if (this.a2aAmmo <= 0) {
      cb.onToast('공대공 미사일을 모두 소모했습니다 (기지 귀환 시 재장착).', 2.0);
      return;
    }
    const target = this.pickLockedEnemy(pos);
    if (!target) {
      cb.onToast('유도 가능한 적기가 없습니다 (16km 내 적기 필요).', 2.0);
      return;
    }
    this.a2aAmmo -= 1;
    this.tmpFwd.set(0, 0, -1).applyQuaternion(quat).normalize();
    const origin = pos.clone().addScaledVector(this.tmpFwd, 4.5).add(new THREE.Vector3(0, 1.2, 0));
    this.spawnMissile('friendly', 'a2a', origin, this.tmpFwd.clone(), Math.max(580, speedMps + 280), target.id, 145, true);
    cb.onPlayMissileLaunch();
    cb.onToast(`🚀 공대공 미사일 발사 → ${target.shortName}`, 1.8);
  }

  public deployPlayerFlares(
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    vel: THREE.Vector3,
    cb: CombatStepCallbacks
  ): void {
    if (!this.combatEnabled || this.isPlayerDowned()) return;
    if (this.flares <= 0) {
      cb.onToast('플레어/채프를 모두 소모했습니다.', 2.0);
      return;
    }
    this.flares -= 1;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.65, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0xfef08a })
        );
        const start = pos.clone().addScaledVector(right, side * 1.8).addScaledVector(back, 3.5);
        mesh.position.copy(start);
        this.group.add(mesh);
        const fVel = vel.clone().multiplyScalar(0.55).addScaledVector(right, side * (16 + i * 7)).add(new THREE.Vector3(0, -12, 0));
        this.flareOrbs.push({ mesh, position: start, velocity: fVel, ageSec: 0 });
      }
    }

    let spoofedCount = 0;
    for (const m of this.missiles) {
      if (m.faction === 'enemy' && m.targetId === 'player' && !m.spoofed) {
        if (m.position.distanceTo(pos) <= 520) {
          m.spoofed = true;
          spoofedCount += 1;
        }
      }
    }
    cb.onPlayFlare();
    cb.onToast(
      spoofedCount > 0
        ? `✨ 플레어/채프 방출! 미사일 ${spoofedCount}발 기만 성공!`
        : '✨ 플레어/채프 방출!',
      1.8
    );
  }

  public cycleLockedTarget(playerPos: THREE.Vector3, cb: CombatStepCallbacks): void {
    if (this.enemies.length === 0) {
      this.lockedTargetId = null;
      return;
    }
    const sorted = [...this.enemies].sort(
      (a, b) => a.position.distanceToSquared(playerPos) - b.position.distanceToSquared(playerPos)
    );
    const curIdx = sorted.findIndex((e) => e.id === this.lockedTargetId);
    const next = sorted[(curIdx + 1) % sorted.length];
    this.lockedTargetId = next.id;
    const distKm = (next.position.distanceTo(playerPos) / 1000).toFixed(1);
    cb.onToast(`🎯 표적 전환: ${next.shortName} (${distKm}km)`, 1.6);
  }

  private pickLockedEnemy(playerPos: THREE.Vector3): AiPlaneEntity | null {
    if (this.lockedTargetId) {
      const found = this.enemies.find((e) => e.id === this.lockedTargetId);
      if (found && found.position.distanceTo(playerPos) <= 16500) {
        return found;
      }
    }
    let best: AiPlaneEntity | null = null;
    let bestD = 16500;
    for (const e of this.enemies) {
      const d = e.position.distanceTo(playerPos);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    this.lockedTargetId = best?.id ?? null;
    return best;
  }

  public damagePlayer(amount: number, playerPos: THREE.Vector3, cb: CombatStepCallbacks): void {
    if (this.downedRemainingSec > 0) return;
    const prevStage = this.getDamageStage();
    const incomingMult =
      this.difficulty === 'easy' ? 0.62 : this.difficulty === 'expert' ? 1.25 : 1.0;
    this.playerHp = Math.max(0, this.playerHp - amount * incomingMult);
    cb.onPlayHit();

    if (this.playerHp <= 0) {
      this.downedRemainingSec = SINGLEPLAYER_REPAIR_DURATION_SEC;
      cb.onExplosion(playerPos, 65, false, true);
      cb.onPlayPlayerCrash?.();
      cb.onPlayerDowned(playerPos);
      if (this.repairCrewGroup) {
        this.repairCrewGroup.position.set(playerPos.x, 0, playerPos.z);
        this.repairCrewGroup.visible = true;
      }
      this.pushBattleEvent('system', `💥 플레이어 기체 피격 추락 — ROKAF 긴급 정비병 ${SINGLEPLAYER_REPAIR_DURATION_SEC}초 복구 개시`);
      cb.onToast(`💥 기체 피격 추락! 아군 긴급 정비병이 출동했습니다 (${SINGLEPLAYER_REPAIR_DURATION_SEC}초 후 복구 완료).`, 5.0);
      return;
    }

    const nextStage = this.getDamageStage();
    if (nextStage !== prevStage) {
      if (nextStage === 'damaged') {
        cb.onToast('⚠ 기체 피격 (HP 60% 이하): 엔진 연기 발생!', 3.2);
      } else if (nextStage === 'critical') {
        cb.onToast('🔥 중파 경고 (HP 30% 이하): 최대 스로틀 65% 제한!', 3.8);
      }
    }
  }

  public applySplashDamageToEnemyEntities(
    impactPos: THREE.Vector3,
    blastRadiusM: number,
    damage: number,
    cb: CombatStepCallbacks
  ): void {
    if (!this.combatEnabled) return;
    // 적 AAA/SAM 진지 파괴 판정
    const killedSites = this.airDefense.applyDamageNear(impactPos, blastRadiusM, damage, 'enemy');
    for (const s of killedSites) {
      cb.onPlayKill();
      cb.onPlayerHitEnemy?.(s.name, true, 120);
      this.pushBattleEvent('enemy', `🔧 ${s.name} 파괴 — 공병대 복구 개시 (${s.repairTotalSec}초)`);
      cb.onToast(`💥 ${s.name} 격파! (${s.repairTotalSec}초 후 적 공병대 복구 예정)`, 3.2);
    }

    // 저공 폭격 시 반경 내 적 항공기에도 폭압 피해
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.position.distanceTo(impactPos) <= Math.max(45, blastRadiusM * 0.45)) {
        this.damageEnemyPlane(i, damage * 0.65, cb, true);
      }
    }
  }

  private damageEnemyPlane(
    index: number,
    damage: number,
    cb: CombatStepCallbacks,
    fromPlayer = false
  ): void {
    const e = this.enemies[index];
    if (!e) return;
    e.hp -= damage;
    if (e.hp <= 0) {
      const killPos = e.position.clone();
      const name = e.shortName;
      this.group.remove(e.group);
      this.enemies.splice(index, 1);
      if (this.lockedTargetId === e.id) this.lockedTargetId = null;
      this.kills += 1;
      const delaySec = Math.round(
        ENEMY_RESPAWN_MIN_SEC +
          Math.random() * (ENEMY_RESPAWN_MAX_SEC - ENEMY_RESPAWN_MIN_SEC) +
          this.pendingEnemyRespawns.length * 5
      );
      this.pendingEnemyRespawns.push(delaySec);
      this.pushBattleEvent('enemy', `🔥 적 [${name}] 격추 (${delaySec}초 후 증원 출격)`);
      cb.onExplosion(killPos, 48, false, true);
      cb.onPlayShootdown?.(killPos, false);
      if (fromPlayer) {
        cb.onPlayerHitEnemy?.(name, true, 150);
      }
      cb.onToast(`🔥 적기 격추! [${name}] (총 ${this.kills}격추 · ${delaySec}초 후 적 증원)`, 2.8);
    } else if (fromPlayer) {
      cb.onPlayerHitEnemy?.(e.shortName, false, 0);
    }
  }

  private damageEscortPlane(index: number, damage: number, cb: CombatStepCallbacks): void {
    const f = this.escorts[index];
    if (!f) return;
    f.hp -= damage;
    if (f.hp <= 0) {
      const pos = f.position.clone();
      const name = f.shortName;
      this.group.remove(f.group);
      this.escorts.splice(index, 1);
      const delaySec = Math.round(
        ESCORT_RESPAWN_MIN_SEC +
          Math.random() * (ESCORT_RESPAWN_MAX_SEC - ESCORT_RESPAWN_MIN_SEC) +
          this.pendingEscortRespawns.length * 6
      );
      this.pendingEscortRespawns.push(delaySec);
      this.pushBattleEvent('friendly', `⚠ 아군 호위기 [${name}] 격추 (${delaySec}초 후 재출격)`);
      cb.onExplosion(pos, 42, false, true);
      cb.onPlayShootdown?.(pos, true);
      cb.onToast(`⚠ 아군 호위기 [${name}] 격추됨 (${delaySec}초 후 재출격)`, 2.8);
    }
  }

  private triggerFriendlyBaseRepair(destroyed: boolean, cb: CombatStepCallbacks): void {
    if (destroyed) {
      this.friendlyBaseWasZero = true;
      this.friendlyBaseRepairDelaySec = 0;
      this.friendlyBaseRepairRemainingSec = FRIENDLY_BASE_EMERGENCY_REPAIR_SEC;
      this.pushBattleEvent(
        'friendly',
        `🚨 아군 기지 대파! ROKAF 공병대 긴급 복구 시작 (${FRIENDLY_BASE_EMERGENCY_REPAIR_SEC}초)`
      );
      cb.onToast(
        `🚨 아군 기지 대파! 공병대가 ${FRIENDLY_BASE_EMERGENCY_REPAIR_SEC}초 후 기지를 재가동합니다.`,
        4.2
      );
    } else if (this.friendlyBaseHpPct < 100 && this.friendlyBaseRepairRemainingSec <= 0) {
      this.friendlyBaseWasZero = false;
      this.friendlyBaseRepairDelaySec = 6;
      this.friendlyBaseRepairRemainingSec = Math.max(
        15,
        Math.ceil((100 - this.friendlyBaseHpPct) * 0.6)
      );
      this.pushBattleEvent(
        'friendly',
        `🔧 아군 기지 피격 (HP ${Math.round(this.friendlyBaseHpPct)}%) — 공병대 복구 투입`
      );
    }
  }

  public step(
    dt: number,
    piloting: boolean,
    playerAircraftId: AircraftId,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    playerQuat: THREE.Quaternion,
    playerOnGround: boolean,
    gunHeld: boolean,
    speedMps: number,
    cb: CombatStepCallbacks,
    enemyRunwayDestroyed = false
  ): void {
    const clampedDt = Math.min(0.05, dt);
    this.elapsed += clampedDt;
    this.playerCannonCooldown = Math.max(0, this.playerCannonCooldown - clampedDt);
    this.playerTurretCooldown = Math.max(0, this.playerTurretCooldown - clampedDt);
    this.playerSmokeCooldown = Math.max(0, this.playerSmokeCooldown - clampedDt);
    this.rwrBeepCooldown = Math.max(0, this.rwrBeepCooldown - clampedDt);

    if (this.activePlayerId !== playerAircraftId) {
      this.applyPlayerAircraftStats(playerAircraftId, false);
    }

    // 1. 플레이어 추락 후 20초 정비병 복구 이벤트 처리
    if (this.downedRemainingSec > 0) {
      this.downedRemainingSec = Math.max(0, this.downedRemainingSec - clampedDt);
      if (this.repairCrewGroup) {
        this.repairCrewGroup.visible = true;
        this.repairCrewGroup.position.set(playerPos.x, 0, playerPos.z);
        for (const w of this.repairCrewWorkers) {
          w.mesh.position.x = w.baseOffset.x + Math.sin(this.elapsed * 2.2 + w.phase) * 0.45;
          w.mesh.position.z = w.baseOffset.z + Math.cos(this.elapsed * 2.0 + w.phase) * 0.45;
        }
        if (this.repairSpark) {
          this.repairSpark.visible = Math.sin(this.elapsed * 24) > 0.2;
        }
      }
      if (this.downedRemainingSec === 0) {
        this.restorePlayerService();
        cb.onPlayerRecovered();
        this.pushBattleEvent('system', '✅ 플레이어 기체 긴급 수리 완료 — 재이륙 가능');
        cb.onToast('✅ 정비병 수리 완료! 기체 HP · 연료 · 무장 100% 복구 (재이륙 가능)', 4.2);
      }
    } else if (this.repairCrewGroup?.visible) {
      this.repairCrewGroup.visible = false;
    }

    // 1-B. 아군 기지 피격 복구 이벤트 처리
    if (this.combatEnabled && this.friendlyBaseRepairRemainingSec > 0) {
      if (this.friendlyBaseRepairDelaySec > 0) {
        this.friendlyBaseRepairDelaySec = Math.max(0, this.friendlyBaseRepairDelaySec - clampedDt);
      } else {
        if (this.friendlyBaseRepairGroup) {
          this.friendlyBaseRepairGroup.visible = true;
          if (this.friendlyBaseRepairSpark) {
            this.friendlyBaseRepairSpark.visible = Math.sin(this.elapsed * 20) > 0.15;
          }
        }
        const prevRem = this.friendlyBaseRepairRemainingSec;
        this.friendlyBaseRepairRemainingSec = Math.max(0, prevRem - clampedDt);
        if (!this.friendlyBaseWasZero && this.friendlyBaseRepairRemainingSec > 0 && prevRem > 0) {
          const healPerSec = (100 - this.friendlyBaseHpPct) / prevRem;
          this.friendlyBaseHpPct = Math.min(100, this.friendlyBaseHpPct + healPerSec * clampedDt);
        }
        if (this.friendlyBaseRepairRemainingSec === 0) {
          this.friendlyBaseHpPct = 100;
          this.friendlyBaseWasZero = false;
          if (this.friendlyBaseRepairGroup) this.friendlyBaseRepairGroup.visible = false;
          this.pushBattleEvent('friendly', '✅ 아군 기지 복구 완료 — 정상 작전 재개');
          cb.onToast('✅ 아군 기지 시설 복구 완료! (기지 HP 100% 정상 가동)', 3.6);
        }
      }
    } else if (this.friendlyBaseRepairGroup?.visible) {
      this.friendlyBaseRepairGroup.visible = false;
    }

    // 2. 플레이어 기체 손상(연기/불꽃) 파티클
    const stage = this.getDamageStage();
    if (piloting && (stage === 'damaged' || stage === 'critical') && this.playerSmokeCooldown <= 0) {
      this.playerSmokeCooldown = stage === 'critical' ? 0.06 : 0.12;
      this.spawnSmokePuff(
        playerPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.5, 2)),
        stage === 'critical' ? 0x262626 : 0xd1d5db,
        stage === 'critical' ? 1.5 : 1.0
      );
      if (stage === 'critical') {
        this.spawnSmokePuff(playerPos.clone().add(new THREE.Vector3(0, 1.5, 2)), 0xf97316, 0.75);
      }
    }

    if (!this.combatEnabled) {
      this.stepTracers(clampedDt, piloting, playerPos, cb);
      this.updateTransientParticles(clampedDt);
      return;
    }

    // 3. 플레이어 전방 기총 & 폭격기 자동 방어 포탑
    if (piloting && !this.isPlayerDowned()) {
      if (gunHeld) {
        this.firePlayerCannon(playerPos, playerQuat, speedMps, cb);
      }
      const fSpec = FRIENDLY_COMBAT_SPECS[playerAircraftId];
      if (!playerOnGround && fSpec.hasDefensiveTurret && this.playerTurretCooldown <= 0 && this.enemies.length > 0) {
        let nearEnemy: AiPlaneEntity | null = null;
        let nearDist = fSpec.turretRangeM;
        for (const e of this.enemies) {
          const d = e.position.distanceTo(playerPos);
          if (d < nearDist) {
            nearDist = d;
            nearEnemy = e;
          }
        }
        if (nearEnemy) {
          this.playerTurretCooldown = 0.22;
          const aimPt = computeLeadPoint(playerPos, nearEnemy.position, nearEnemy.velocity, 820);
          const dir = aimPt.sub(playerPos).normalize();
          const muzzle = playerPos.clone().add(new THREE.Vector3(0, 2.2, 0));
          this.spawnTracer('friendly', true, muzzle, dir.multiplyScalar(820), fSpec.turretDps * 0.22);
          cb.onPlayCannon(false, 'autocannon');
        }
      }
    }

    // 4. 호위기 / 적군기 슬롯별 인터벌 리스폰 유지 (최대 4 / 7)
    const missingEscorts = Math.max(0, 4 - this.escorts.length);
    while (this.pendingEscortRespawns.length < missingEscorts) {
      this.pendingEscortRespawns.push(
        Math.round(
          ESCORT_RESPAWN_MIN_SEC +
            Math.random() * (ESCORT_RESPAWN_MAX_SEC - ESCORT_RESPAWN_MIN_SEC) +
            this.pendingEscortRespawns.length * 6
        )
      );
    }
    const escortDt = this.friendlyBaseHpPct <= 0 ? clampedDt * 0.5 : clampedDt;
    for (let qi = this.pendingEscortRespawns.length - 1; qi >= 0; qi--) {
      this.pendingEscortRespawns[qi] -= escortDt;
      if (this.pendingEscortRespawns[qi] <= 0 && this.escorts.length < 4) {
        this.pendingEscortRespawns.splice(qi, 1);
        const roster = selectEscortRoster(this.selectedEra, this.activePlayerId);
        const id = roster[this.escorts.length % roster.length];
        this.spawnEscort(id, this.escorts.length, true);
        const name = fleetSpec(this.homeTeam, id).shortName;
        this.pushBattleEvent('friendly', `✈ 아군 호위기 [${name}] 기지 재출격`);
        cb.onToast(`✈ 아군 호위기 [${name}] 이륙 합류!`, 2.6);
      }
    }

    const missingEnemies = Math.max(0, 7 - this.enemies.length);
    while (this.pendingEnemyRespawns.length < missingEnemies) {
      this.pendingEnemyRespawns.push(
        Math.round(
          ENEMY_RESPAWN_MIN_SEC +
            Math.random() * (ENEMY_RESPAWN_MAX_SEC - ENEMY_RESPAWN_MIN_SEC) +
            this.pendingEnemyRespawns.length * 5
        )
      );
    }
    const enemyDt = enemyRunwayDestroyed ? clampedDt * 0.5 : clampedDt;
    for (let qi = this.pendingEnemyRespawns.length - 1; qi >= 0; qi--) {
      this.pendingEnemyRespawns[qi] -= enemyDt;
      if (this.pendingEnemyRespawns[qi] <= 0 && this.enemies.length < 7) {
        this.pendingEnemyRespawns.splice(qi, 1);
        const roster = selectEnemyWaveRoster(this.selectedEra, this.activePlayerId);
        const eid = roster[this.enemies.length % roster.length];
        this.spawnEnemy(eid, this.enemies.length, false, true);
        const name = fleetSpec(this.homeTeam === 'A' ? 'B' : 'A', fleetSlot(eid)).shortName;
        this.pushBattleEvent('enemy', `⚠ 적군 [${name}] 증원 출격`);
      }
    }

    // 5. AI 호위기(4기) & 적군기(7기) 비행 및 교전 업데이트
    this.stepEscorts(clampedDt, piloting, playerPos, playerVel, playerQuat, cb);
    this.stepEnemies(clampedDt, piloting, playerPos, playerVel, playerOnGround, cb);

    // 6. 아군/적군 기지 대공포(AAA) & 지대공 미사일(SAM) 업데이트
    const trackList: DefenseTrackTarget[] = [];
    if (piloting && !this.isPlayerDowned()) {
      trackList.push({
        id: 'player',
        faction: 'friendly',
        position: playerPos,
        velocity: playerVel,
        altitudeM: playerPos.y,
        isPlayer: true,
      });
    }
    for (const f of this.escorts) {
      trackList.push({
        id: f.id,
        faction: 'friendly',
        position: f.position,
        velocity: f.velocity,
        altitudeM: f.position.y,
        isPlayer: false,
      });
    }
    for (const e of this.enemies) {
      trackList.push({
        id: e.id,
        faction: 'enemy',
        position: e.position,
        velocity: e.velocity,
        altitudeM: e.position.y,
        isPlayer: false,
      });
    }

    const rwr = this.airDefense.step(
      clampedDt,
      this.combatEnabled,
      trackList,
      (site, target) => this.handleAaaShot(site, target, cb),
      (site, target) => this.handleSamLaunch(site, target, cb),
      (repairedSite) => {
        this.pushBattleEvent(repairedSite.faction, `✅ ${repairedSite.name} 복구 완료 — 포대 재가동!`);
        cb.onToast(`✅ ${repairedSite.name} 복구 완료 — 포대 재가동!`, 3.0);
      }
    );
    const incomingEnemyMissile = this.missiles.some(
      (m) => m.faction === 'enemy' && m.targetId === 'player' && !m.spoofed
    );
    this.rwrWarning = rwr.playerRwrWarning || incomingEnemyMissile;
    this.rwrLocked = rwr.playerRwrLocked || incomingEnemyMissile;
    if ((this.rwrWarning || this.rwrLocked) && piloting && this.rwrBeepCooldown <= 0) {
      this.rwrBeepCooldown = this.rwrLocked ? 0.35 : 0.9;
      cb.onPlayRwr(this.rwrLocked);
    }

    // 7. 탄환, 미사일, 적/아군 AI 폭탄, 플레어, 연기 갱신
    this.stepTracers(clampedDt, piloting, playerPos, cb);
    this.stepMissiles(clampedDt, piloting, playerPos, cb);
    this.stepAiBombs(clampedDt, cb);
    this.updateTransientParticles(clampedDt);
  }

  private stepEscorts(
    dt: number,
    piloting: boolean,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    playerQuat: THREE.Quaternion,
    cb: CombatStepCallbacks
  ): void {
    const enemyBasePos = new THREE.Vector3(
      this.away.x + this.worldOffsetX,
      620,
      this.away.z + this.worldOffsetZ
    );
    const friendlyBasePos = new THREE.Vector3(
      this.home.x + this.worldOffsetX,
      460,
      this.home.z + this.worldOffsetZ
    );

    for (let i = 0; i < this.escorts.length; i++) {
      const f = this.escorts[i];
      f.cannonCooldown = Math.max(0, f.cannonCooldown - dt);
      f.missileCooldown = Math.max(0, f.missileCooldown - dt);

      let goalPos = new THREE.Vector3();
      let fireTarget: AiPlaneEntity | null = null;
      let strikeSite: AirDefenseSite | null = null;

      if (this.escortCommand === 'rtb') {
        f.taskLabel = '기지 귀환';
        const ang = this.elapsed * 0.25 + i * 1.5;
        goalPos.set(
          friendlyBasePos.x + Math.cos(ang) * 900,
          480,
          friendlyBasePos.z + Math.sin(ang) * 900
        );
        if (f.position.distanceTo(friendlyBasePos) < 1600) {
          f.hp = Math.min(f.maxHp, f.hp + dt * 12);
        }
      } else if (this.escortCommand === 'strike_base') {
        f.taskLabel = '적기지 공격';
        strikeSite = this.airDefense.sites.find((s) => s.faction === 'enemy' && !s.destroyed) ?? null;
        goalPos.set(
          strikeSite ? strikeSite.position.x : enemyBasePos.x,
          650,
          strikeSite ? strikeSite.position.z : enemyBasePos.z
        );
        if (f.position.distanceTo(goalPos) <= 1300 && f.missileCooldown <= 0) {
          f.missileCooldown = 7.5;
          this.spawnAiBomb('friendly', f.position.clone(), f.velocity.clone(), 160, 140);
        }
        // 적 기지 상공에서도 근접 적기 요격 병행
        fireTarget = this.findNearestEntity(f.position, this.enemies, 3200);
      } else if (this.escortCommand === 'defend_base') {
        f.taskLabel = '기지 방어';
        const threatBomber = this.findNearestEntity(
          friendlyBasePos,
          this.enemies.filter((e) => e.isBomber),
          14000
        );
        fireTarget = threatBomber ?? this.findNearestEntity(friendlyBasePos, this.enemies, 9500);
        if (fireTarget) {
          goalPos.copy(fireTarget.position);
        } else {
          const ang = this.elapsed * 0.22 + i * 1.57;
          goalPos.set(friendlyBasePos.x + Math.cos(ang) * 1800, 480, friendlyBasePos.z - 1200 + Math.sin(ang) * 1400);
        }
      } else if (this.escortCommand === 'engage_air') {
        f.taskLabel = '적기 요격';
        fireTarget = this.findNearestEntity(f.position, this.enemies, 40000);
        if (fireTarget) {
          goalPos.copy(fireTarget.position);
        } else {
          goalPos.copy(enemyBasePos);
        }
      } else {
        // 'escort' 근접 호위 (다이아몬드 편대 유지 + 3.2km 내 적기 요격)
        const nearThreat = this.findNearestEntity(playerPos, this.enemies, 3200);
        if (nearThreat) {
          f.taskLabel = '교전 요격';
          fireTarget = nearThreat;
          goalPos.copy(nearThreat.position);
        } else {
          f.taskLabel = '근접 호위';
          const offsets: Array<[number, number, number]> = [
            [-110, 20, 95],
            [110, 20, 95],
            [-210, 40, 190],
            [210, 40, 190],
          ];
          const [ox, oy, oz] = offsets[i % offsets.length];
          goalPos.set(ox, oy, oz).applyQuaternion(playerQuat).add(playerPos);
          goalPos.y = Math.max(180, goalPos.y);
        }
      }

      this.steerAiPlane(f, goalPos, dt);
      this.checkAiFlyby(f, dt, piloting, playerPos, playerVel, cb);

      if (fireTarget) {
        const d = f.position.distanceTo(fireTarget.position);
        if (d <= 1250 && f.cannonCooldown <= 0) {
          f.cannonCooldown = 0.24;
          const aim = computeLeadPoint(f.position, fireTarget.position, fireTarget.velocity, 820);
          const dir = aim.sub(f.position).normalize();
          this.spawnTracer('friendly', false, f.position.clone(), dir.multiplyScalar(820), 12);
        } else if (f.hasMissiles && d <= 4800 && f.missileCooldown <= 0) {
          f.missileCooldown = 14;
          const fwd = f.velocity.clone().normalize();
          this.spawnMissile('friendly', 'a2a', f.position.clone(), fwd, 520, fireTarget.id, 95);
        }
      }
      void cb;
    }
  }

  private stepEnemies(
    dt: number,
    piloting: boolean,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    playerOnGround: boolean,
    cb: CombatStepCallbacks
  ): void {
    const friendlyBasePos = new THREE.Vector3(
      this.home.x + this.worldOffsetX,
      580,
      this.home.z + this.worldOffsetZ
    );
    const enemyBasePos = new THREE.Vector3(
      this.away.x + this.worldOffsetX,
      620,
      this.away.z + this.worldOffsetZ
    );

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      e.cannonCooldown = Math.max(0, e.cannonCooldown - dt);
      e.missileCooldown = Math.max(0, e.missileCooldown - dt);

      let goalPos = new THREE.Vector3();
      let attackVec: THREE.Vector3 | null = null;
      let attackVel: THREE.Vector3 | null = null;
      let attackId: string | null = null;

      if (e.bombsFriendlyBase) {
        if (!e.bombDropped) {
          e.taskLabel = '기지 공습';
          goalPos.copy(friendlyBasePos);
          const horizDist = Math.hypot(e.position.x - friendlyBasePos.x, e.position.z - friendlyBasePos.z);
          if (horizDist <= 550) {
            e.bombDropped = true;
            e.rtbTimerSec = 32;
            this.spawnAiBomb('enemy', e.position.clone(), e.velocity.clone(), 12, 110);
            this.pushBattleEvent('enemy', `🚨 적 ${e.shortName} 아군 기지 공습!`);
            cb.onToast(`🚨 적 ${e.shortName} 아군 기지 공습! 대공포·호위기 요격 개시!`, 3.2);
          }
        } else {
          e.taskLabel = '귀환 이탈';
          e.rtbTimerSec -= dt;
          goalPos.copy(enemyBasePos);
          if (e.rtbTimerSec <= 0 && e.position.distanceTo(enemyBasePos) <= 1800) {
            e.bombDropped = false;
          }
        }
      } else {
        // 적 전투기 / 요격기: 아군 호위기 또는 이륙한 플레이어 추격 교전
        const nearEscort = this.findNearestEntity(e.position, this.escorts, 24000);
        const playerAirborne = piloting && !playerOnGround && !this.isPlayerDowned() && playerPos.y > 25;
        const playerDist = playerAirborne ? e.position.distanceTo(playerPos) : Infinity;
        const escortDist = nearEscort ? e.position.distanceTo(nearEscort.position) : Infinity;

        if (playerDist < escortDist * 1.1 && playerDist < 22000) {
          e.taskLabel = '플레이어 추격';
          goalPos.copy(playerPos);
          attackVec = playerPos;
          attackVel = new THREE.Vector3();
          attackId = 'player';
        } else if (nearEscort) {
          e.taskLabel = '호위기 교전';
          goalPos.copy(nearEscort.position);
          attackVec = nearEscort.position;
          attackVel = nearEscort.velocity;
          attackId = nearEscort.id;
        } else {
          e.taskLabel = '공역 초계';
          // 아군 순항 대기 선회
          const ang = this.elapsed * 0.18 + i;
          goalPos.set(
            this.worldOffsetX + Math.cos(ang) * 2600,
            600,
            -9000 + this.worldOffsetZ + Math.sin(ang) * 2200
          );
        }
      }

      this.steerAiPlane(e, goalPos, dt);
      this.checkAiFlyby(e, dt, piloting, playerPos, playerVel, cb);

      const hpFrac = e.hp / Math.max(1, e.maxHp);
      if (hpFrac < 0.55 && Math.random() < dt * 8.5) {
        this.spawnSmokePuff(
          e.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.4, 0)),
          hpFrac < 0.3 ? 0x262626 : 0x64748b,
          hpFrac < 0.3 ? 1.35 : 0.95,
          1.2,
          2.0
        );
        if (hpFrac < 0.3) {
          this.spawnSmokePuff(e.position.clone(), 0xf97316, 0.72, 0.45, 1.4);
        }
      }

      if (attackVec && attackVel && attackId) {
        const d = e.position.distanceTo(attackVec);
        const aiPaceMult =
          this.difficulty === 'easy' ? 1.35 : this.difficulty === 'expert' ? 0.82 : 1.0;
        if (d <= 1150 && e.cannonCooldown <= 0) {
          e.cannonCooldown = 0.28 * aiPaceMult;
          const aim = computeLeadPoint(e.position, attackVec, attackVel, 780);
          const dir = aim.sub(e.position).normalize();
          // 기총 약간 산포(완벽한 스나이핑 방지)
          dir.x += (Math.random() - 0.5) * 0.04;
          dir.y += (Math.random() - 0.5) * 0.04;
          dir.normalize();
          this.spawnTracer('enemy', false, e.position.clone(), dir.multiplyScalar(780), e.cannonDps * 0.25);
        } else if (e.hasMissiles && d <= 4500 && e.missileCooldown <= 0) {
          e.missileCooldown = 16 * aiPaceMult;
          const fwd = e.velocity.clone().normalize();
          this.spawnMissile('enemy', 'a2a', e.position.clone(), fwd, 460, attackId, 38);
          if (attackId === 'player') {
            cb.onToast(`⚠ 적 ${e.shortName} 공대공 미사일 발사! [X] 플레어`, 2.6);
          }
        }
      }
    }
  }

  private checkAiFlyby(
    plane: AiPlaneEntity,
    dt: number,
    piloting: boolean,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    cb: CombatStepCallbacks
  ): void {
    plane.flybyCooldown = Math.max(0, plane.flybyCooldown - dt);
    if (!piloting || this.isPlayerDowned() || plane.flybyCooldown > 0) return;
    if (plane.position.y > 25 && plane.position.distanceTo(playerPos) <= 220) {
      if (plane.velocity.distanceTo(playerVel) < 45) return;
      plane.flybyCooldown = 4.5;
      const team = plane.faction === 'friendly' ? this.homeTeam : this.homeTeam === 'A' ? 'B' : 'A';
      const isProp = fleetSpec(team, fleetSlot(plane.specId)).physics.hasPropellers;
      cb.onPlayFlyby?.(isProp, plane.speedMps);
    }
  }

  private steerAiPlane(plane: AiPlaneEntity, goal: THREE.Vector3, dt: number): void {
    const toGoalX = goal.x - plane.position.x;
    const toGoalZ = goal.z - plane.position.z;
    const desiredHeading = Math.atan2(-toGoalX, -toGoalZ);
    let diff = desiredHeading - plane.headingRad;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    const maxTurn = plane.turnRateRad * dt;
    const turn = THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);
    plane.headingRad += turn;

    const distXZ = Math.max(1, Math.hypot(toGoalX, toGoalZ));
    const desiredPitch = THREE.MathUtils.clamp((goal.y - plane.position.y) / distXZ, -0.35, 0.35);
    plane.pitchRad = THREE.MathUtils.lerp(plane.pitchRad, desiredPitch, Math.min(1, dt * 3));
    const desiredRoll = THREE.MathUtils.clamp(-diff * 1.4, -0.95, 0.95);
    plane.rollRad = THREE.MathUtils.lerp(plane.rollRad, desiredRoll, Math.min(1, dt * 4));

    plane.velocity.set(
      -Math.sin(plane.headingRad) * Math.cos(plane.pitchRad),
      Math.sin(plane.pitchRad),
      -Math.cos(plane.headingRad) * Math.cos(plane.pitchRad)
    ).multiplyScalar(plane.speedMps);

    plane.position.addScaledVector(plane.velocity, dt);
    if (plane.position.y < 110) plane.position.y = 110;

    plane.group.position.copy(plane.position);
    plane.group.rotation.set(plane.pitchRad, plane.headingRad, plane.rollRad, 'YXZ');

    for (let i = 0; i < plane.props.length; i++) {
      plane.props[i].rotation.z += dt * 32 * (i % 2 === 0 ? 1 : -1);
    }
  }

  private findNearestEntity<T extends { position: THREE.Vector3 }>(
    origin: THREE.Vector3,
    list: T[],
    maxRangeM: number
  ): T | null {
    let best: T | null = null;
    let bestD = maxRangeM;
    for (const item of list) {
      const d = item.position.distanceTo(origin);
      if (d < bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  }

  private handleAaaShot(site: AirDefenseSite, target: DefenseTrackTarget, cb: CombatStepCallbacks): void {
    const aim = computeLeadPoint(site.position, target.position, target.velocity, 720);
    aim.x += (Math.random() - 0.5) * 42;
    aim.y += (Math.random() - 0.5) * 24;
    aim.z += (Math.random() - 0.5) * 42;
    const dir = aim.clone().sub(site.position).normalize();
    this.spawnTracer(site.faction, false, site.position.clone().add(new THREE.Vector3(0, 3, 0)), dir.multiplyScalar(720), 14);

    // 가시적인 대공포 폭발 Flak 구름 생성
    const flak = new THREE.Mesh(
      new THREE.SphereGeometry(4.5, 7, 6),
      new THREE.MeshBasicMaterial({ color: 0x262626, transparent: true, opacity: 0.72 })
    );
    flak.position.copy(aim);
    this.group.add(flak);
    this.flaks.push({ mesh: flak, ageSec: 0 });
    if (target.isPlayer) cb.onPlayFlak(site.position.distanceTo(target.position));
  }

  private handleSamLaunch(site: AirDefenseSite, target: DefenseTrackTarget, cb: CombatStepCallbacks): void {
    const dir = target.position.clone().sub(site.position).normalize();
    const start = site.position.clone().add(new THREE.Vector3(0, 4, 0));
    this.spawnMissile(site.faction, 'sam', start, dir, 440, target.id, 46);
    if (target.isPlayer) {
      cb.onPlayMissileLaunch();
      cb.onToast(`🚨 ${site.name} SAM 발사! 저고도 회피(<90m) 또는 [X] 플레어!`, 3.2);
    }
  }

  private spawnTracer(
    faction: 'friendly' | 'enemy',
    fromPlayer: boolean,
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    damage: number
  ): void {
    const mesh = new THREE.Mesh(
      this.tracerFriendlyGeo,
      faction === 'friendly' ? this.tracerFriendlyMat : this.tracerEnemyMat
    );
    mesh.position.copy(pos);
    this.tmpVecA.copy(pos).add(vel);
    mesh.lookAt(this.tmpVecA);
    this.group.add(mesh);
    this.tracers.push({
      mesh,
      faction,
      fromPlayer,
      position: pos,
      prevPosition: pos.clone(),
      velocity: vel,
      damage,
      ageSec: 0,
      maxAgeSec: 2.3,
    });
  }

  private spawnMissile(
    faction: 'friendly' | 'enemy',
    kind: 'a2a' | 'sam',
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    speedMps: number,
    targetId: string,
    damage: number,
    fromPlayer = false
  ): void {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 3.0, 8),
      new THREE.MeshStandardMaterial({ color: faction === 'friendly' ? 0xe2e8f0 : 0xef4444 })
    );
    body.rotation.x = Math.PI / 2;
    const plume = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xfb923c })
    );
    plume.position.z = 1.65;
    g.add(body, plume);
    g.position.copy(pos);
    this.group.add(g);

    this.missiles.push({
      mesh: g,
      faction,
      fromPlayer,
      kind,
      position: pos,
      velocity: dir.clone().normalize().multiplyScalar(speedMps),
      speedMps,
      turnRateRad: kind === 'sam' ? 1.8 : 2.5,
      targetId,
      spoofed: false,
      damage,
      ageSec: 0,
      maxAgeSec: kind === 'sam' ? 16 : 14,
    });
  }

  private spawnAiBomb(
    faction: 'friendly' | 'enemy',
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    damage: number,
    blastRadiusM: number
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155 })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.aiBombs.push({ mesh, faction, position: pos, velocity: vel, damage, blastRadiusM });
  }

  private spawnSmokePuff(
    pos: THREE.Vector3,
    colorHex: number,
    size: number,
    maxAgeSec = 1.5,
    scaleRate = 2.2
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(size, 6, 5),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.65 })
    );
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.smokePuffs.push({
      mesh,
      velocity: new THREE.Vector3((Math.random() - 0.5) * 3, 2.5, (Math.random() - 0.5) * 3),
      ageSec: 0,
      maxAgeSec,
      scaleRate,
    });
  }

  private spawnMuzzleFlash(pos: THREE.Vector3): void {
    this.spawnSmokePuff(pos.clone(), 0xfef08a, 0.42, 0.055, 0.5);
  }

  private stepTracers(
    dt: number,
    piloting: boolean,
    playerPos: THREE.Vector3,
    cb: CombatStepCallbacks
  ): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const b = this.tracers[i];
      b.ageSec += dt;
      b.prevPosition.copy(b.position);
      b.position.addScaledVector(b.velocity, dt);
      b.mesh.position.copy(b.position);

      let consumed = b.ageSec >= b.maxAgeSec || b.position.y <= 0;

      if (!consumed) {
        if (b.faction === 'friendly') {
          for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
            const e = this.enemies[ei];
            const hitRad = Math.max(12, e.wingspanM * 0.72);
            if (this.segmentDistSq(b.prevPosition, b.position, e.position) <= hitRad * hitRad) {
              this.damageEnemyPlane(ei, b.damage, cb, b.fromPlayer);
              consumed = true;
              break;
            }
          }
          if (!consumed && b.fromPlayer && this.combatEnabled) {
            const sites = this.airDefense.applyDamageNear(b.position, 14, b.damage, 'enemy');
            if (sites.length > 0) {
              cb.onPlayKill();
              cb.onPlayerHitEnemy?.(sites[0].name, true, 120);
              this.pushBattleEvent('enemy', `🔧 ${sites[0].name} 기총 파괴 — 공병대 복구 개시 (${sites[0].repairTotalSec}초)`);
              cb.onToast(`💥 ${sites[0].name} 기총 파괴!`, 2.6);
              consumed = true;
            }
          }
        } else {
          // 적군 탄환 -> 플레이어 또는 호위기 피격 판정
          if (piloting && !this.isPlayerDowned() && this.segmentDistSq(b.prevPosition, b.position, playerPos) <= 10 * 10) {
            this.damagePlayer(b.damage, playerPos, cb);
            consumed = true;
          } else {
            for (let fi = this.escorts.length - 1; fi >= 0; fi--) {
              const f = this.escorts[fi];
              if (this.segmentDistSq(b.prevPosition, b.position, f.position) <= 12 * 12) {
                this.damageEscortPlane(fi, b.damage, cb);
                consumed = true;
                break;
              }
            }
          }
        }
      }

      if (consumed) {
        this.group.remove(b.mesh);
        this.tracers.splice(i, 1);
      }
    }
  }

  private stepMissiles(
    dt: number,
    piloting: boolean,
    playerPos: THREE.Vector3,
    cb: CombatStepCallbacks
  ): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.ageSec += dt;

      let targetPos: THREE.Vector3 | null = null;
      if (!m.spoofed) {
        if (m.targetId === 'player' && piloting && !this.isPlayerDowned()) {
          targetPos = playerPos;
        } else if (m.faction === 'friendly') {
          targetPos = this.enemies.find((e) => e.id === m.targetId)?.position ?? null;
        } else {
          targetPos = this.escorts.find((f) => f.id === m.targetId)?.position ?? null;
        }
      }

      if (targetPos && !m.spoofed) {
        const curDir = this.tmpVecA.copy(m.velocity).normalize();
        const wantDir = this.tmpVecB.copy(targetPos).sub(m.position).normalize();
        const maxTurn = Math.min(1, m.turnRateRad * dt);
        curDir.lerp(wantDir, maxTurn).normalize();
        m.velocity.copy(curDir).multiplyScalar(m.speedMps);
      } else if (m.spoofed) {
        // 기만된 미사일은 엉뚱한 상공으로 회전 이탈
        m.velocity.y += 40 * dt;
      }

      m.position.addScaledVector(m.velocity, dt);
      m.mesh.position.copy(m.position);
      this.tmpVecA.copy(m.position).add(m.velocity);
      m.mesh.lookAt(this.tmpVecA);

      if (Math.random() < 0.55) {
        this.spawnSmokePuff(m.position.clone(), 0xe2e8f0, 0.7);
      }

      let detonate = m.ageSec >= m.maxAgeSec || m.position.y <= 0;
      if (!detonate && targetPos && !m.spoofed && m.position.distanceTo(targetPos) <= 26) {
        detonate = true;
        if (m.targetId === 'player' && piloting) {
          this.damagePlayer(m.damage, playerPos, cb);
        } else if (m.faction === 'friendly') {
          const ei = this.enemies.findIndex((e) => e.id === m.targetId);
          if (ei >= 0) this.damageEnemyPlane(ei, m.damage, cb, Boolean(m.fromPlayer));
        } else {
          const fi = this.escorts.findIndex((f) => f.id === m.targetId);
          if (fi >= 0) this.damageEscortPlane(fi, m.damage, cb);
        }
      }

      if (detonate) {
        cb.onExplosion(m.position.clone(), 24, false);
        this.group.remove(m.mesh);
        this.missiles.splice(i, 1);
      }
    }
  }

  private stepAiBombs(dt: number, cb: CombatStepCallbacks): void {
    for (let i = this.aiBombs.length - 1; i >= 0; i--) {
      const b = this.aiBombs[i];
      b.velocity.y -= 9.81 * dt;
      b.position.addScaledVector(b.velocity, dt);
      b.mesh.position.copy(b.position);

      if (b.position.y <= 0) {
        b.position.y = 0;
        if (b.faction === 'friendly') {
          // 아군 호위기가 적 기지/방공망 타격
          const killedEnemySites = this.airDefense.applyDamageNear(b.position, b.blastRadiusM, b.damage, 'enemy');
          for (const ks of killedEnemySites) {
            this.pushBattleEvent('enemy', `🔧 호위기 폭격으로 ${ks.name} 파괴 (${ks.repairTotalSec}초 복구)`);
          }
          const enemyIds = ['enemy_base_runway', 'enemy_base_hangars', 'enemy_base_command'];
          for (const tid of enemyIds) {
            if (cb.onDamageEnemyBase(tid, b.damage * 0.45)) {
              cb.onToast('💥 아군 편대 타격으로 상대 기지 시설 파괴!', 3.2);
            }
          }
        } else {
          // 적 폭격기가 아군 기지 타격
          const killedFriendlySites = this.airDefense.applyDamageNear(b.position, b.blastRadiusM, b.damage * 2.5, 'friendly');
          for (const ks of killedFriendlySites) {
            this.pushBattleEvent('friendly', `⚠ 적 공습으로 ${ks.name} 피격 파괴 (${ks.repairTotalSec}초 복구)`);
          }
          this.friendlyBaseHpPct = Math.max(0, this.friendlyBaseHpPct - b.damage);
          this.triggerFriendlyBaseRepair(this.friendlyBaseHpPct <= 0, cb);
        }
        cb.onExplosion(b.position.clone(), b.blastRadiusM, true);
        this.group.remove(b.mesh);
        this.aiBombs.splice(i, 1);
      }
    }
  }

  private updateTransientParticles(dt: number): void {
    for (let i = this.flareOrbs.length - 1; i >= 0; i--) {
      const f = this.flareOrbs[i];
      f.ageSec += dt;
      f.velocity.y -= 6.5 * dt;
      f.position.addScaledVector(f.velocity, dt);
      f.mesh.position.copy(f.position);
      if (f.ageSec >= 4.2 || f.position.y <= 0) {
        this.group.remove(f.mesh);
        this.flareOrbs.splice(i, 1);
      }
    }
    for (let i = this.flaks.length - 1; i >= 0; i--) {
      const fl = this.flaks[i];
      fl.ageSec += dt;
      const mat = fl.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.72 * (1 - fl.ageSec / 1.4));
      fl.mesh.scale.setScalar(1 + fl.ageSec * 1.4);
      if (fl.ageSec >= 1.4) {
        this.group.remove(fl.mesh);
        this.flaks.splice(i, 1);
      }
    }
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const sp = this.smokePuffs[i];
      sp.ageSec += dt;
      sp.mesh.position.addScaledVector(sp.velocity, dt);
      sp.mesh.scale.setScalar(1 + sp.ageSec * sp.scaleRate);
      const mat = sp.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.65 * (1 - sp.ageSec / sp.maxAgeSec));
      if (sp.ageSec >= sp.maxAgeSec) {
        this.group.remove(sp.mesh);
        this.smokePuffs.splice(i, 1);
      }
    }
  }

  private segmentDistSq(a: THREE.Vector3, b: THREE.Vector3, p: THREE.Vector3): number {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const lenSq = abx * abx + aby * aby + abz * abz;
    if (lenSq < 1e-6) return a.distanceToSquared(p);
    const t = THREE.MathUtils.clamp(
      ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq,
      0,
      1
    );
    const cx = a.x + abx * t - p.x;
    const cy = a.y + aby * t - p.y;
    const cz = a.z + abz * t - p.z;
    return cx * cx + cy * cy + cz * cz;
  }

  public getSnapshot(
    camera: THREE.Camera | null,
    playerPos: THREE.Vector3,
    enemyBaseHpPct: number,
    externalRepairs: RepairStatusItem[] = []
  ): CombatSnapshot {
    let lockedTarget: TargetLockScreenInfo | null = null;
    const rawIffMarkers: IffMarkerInfo[] = [];
    if (this.combatEnabled && camera) {
      camera.updateMatrixWorld();
      const target = this.pickLockedEnemy(playerPos);
      if (target) {
        const viewPos = target.position.clone().applyMatrix4(camera.matrixWorldInverse);
        const p = target.position.clone().project(camera);
        if (viewPos.z < -0.5 && p.z < 1 && p.x >= -1.05 && p.x <= 1.05 && p.y >= -1.05 && p.y <= 1.05) {
          const lead = computeLeadPoint(playerPos, target.position, target.velocity, 900);
          const lv = lead.clone().applyMatrix4(camera.matrixWorldInverse);
          const lp = lead.project(camera);
          lockedTarget = {
            name: target.shortName,
            xPct: (p.x * 0.5 + 0.5) * 100,
            yPct: (-p.y * 0.5 + 0.5) * 100,
            distanceM: Math.round(target.position.distanceTo(playerPos)),
            hpPct: Math.max(0, Math.round((target.hp / target.maxHp) * 100)),
            pipX: (lp.x * 0.5 + 0.5) * 100,
            pipY: (-lp.y * 0.5 + 0.5) * 100,
            pipVisible: lv.z < -0.5 && lp.z < 1,
          };
        }
      }

      for (const f of this.escorts) {
        const hpPct = Math.max(0, Math.round((f.hp / Math.max(1, f.maxHp)) * 100));
        rawIffMarkers.push(
          computeScreenIffMarker(camera, f.position, playerPos, {
            id: f.id,
            faction: 'friendly',
            name: f.shortName,
            hpPct,
            statusTag: f.taskLabel,
            isLocked: false,
            isBomber: f.isBomber,
          })
        );
      }
      for (const e of this.enemies) {
        const hpPct = Math.max(0, Math.round((e.hp / Math.max(1, e.maxHp)) * 100));
        rawIffMarkers.push(
          computeScreenIffMarker(camera, e.position, playerPos, {
            id: e.id,
            faction: 'enemy',
            name: e.shortName,
            hpPct,
            statusTag: e.taskLabel,
            isLocked: e.id === this.lockedTargetId,
            isBomber: e.isBomber,
          })
        );
      }
    }
    const iffMarkers = capIffMarkers(rawIffMarkers);

    const turretCounts = this.airDefense.getAliveCounts();
    const activeRepairs: RepairStatusItem[] = [
      ...this.airDefense.getRepairStatuses(),
      ...externalRepairs,
    ];
    if (this.friendlyBaseRepairRemainingSec > 0 && this.friendlyBaseRepairDelaySec <= 0) {
      activeRepairs.unshift({
        id: 'friendly_base',
        name: '아군 공군 기지 시설',
        faction: 'friendly',
        kind: 'base',
        remainingSec: Math.ceil(this.friendlyBaseRepairRemainingSec),
        totalSec: FRIENDLY_BASE_EMERGENCY_REPAIR_SEC,
      });
    }

    const escortStatuses: AiUnitStatus[] = this.escorts.map((f) => ({
      id: f.id,
      name: f.shortName,
      hpPct: Math.max(0, Math.round((f.hp / Math.max(1, f.maxHp)) * 100)),
      taskLabel: f.taskLabel,
      isBomber: f.isBomber,
    }));
    const enemyStatuses: AiUnitStatus[] = this.enemies.map((e) => ({
      id: e.id,
      name: e.shortName,
      hpPct: Math.max(0, Math.round((e.hp / Math.max(1, e.maxHp)) * 100)),
      taskLabel: e.taskLabel,
      isBomber: e.isBomber,
    }));

    return {
      combatEnabled: this.combatEnabled,
      eraPreset: this.eraPreset,
      activeEra: resolveActiveEra(this.activePlayerId, this.selectedEra),
      playerHp: Math.round(this.playerHp),
      playerMaxHp: this.playerMaxHp,
      playerHpPct: Math.round((this.playerHp / Math.max(1, this.playerMaxHp)) * 100),
      damageStage: this.getDamageStage(),
      throttleCap: this.getThrottleCap(),
      downedRemainingSec: Math.ceil(this.downedRemainingSec),
      cannonAmmo: this.cannonAmmo,
      cannonMaxAmmo: this.cannonMaxAmmo,
      a2aAmmo: this.a2aAmmo,
      a2aMaxAmmo: this.a2aMaxAmmo,
      flares: this.flares,
      maxFlares: this.maxFlares,
      rwrWarning: this.rwrWarning,
      rwrLocked: this.rwrLocked,
      escortCommand: this.escortCommand,
      escortCommandLabel: getEscortCommandLabel(this.escortCommand),
      friendlyEscortsAlive: this.escorts.length,
      friendlyEscortsTotal: 4,
      enemiesAlive: this.enemies.length,
      enemiesTotal: 7,
      kills: this.kills,
      friendlyBaseHpPct: Math.round(this.friendlyBaseHpPct),
      enemyBaseHpPct,
      lockedTarget,
      iffMarkers,
      nextEscortRespawnSec:
        this.pendingEscortRespawns.length > 0
          ? Math.max(1, Math.ceil(Math.min(...this.pendingEscortRespawns)))
          : null,
      nextEnemyRespawnSec:
        this.pendingEnemyRespawns.length > 0
          ? Math.max(1, Math.ceil(Math.min(...this.pendingEnemyRespawns)))
          : null,
      friendlyTurretsAlive: turretCounts.friendlyAlive,
      friendlyTurretsTotal: turretCounts.friendlyTotal,
      enemyTurretsAlive: turretCounts.enemyAlive,
      enemyTurretsTotal: turretCounts.enemyTotal,
      friendlyBaseRepairRemainingSec: Math.ceil(this.friendlyBaseRepairRemainingSec),
      escortStatuses,
      enemyStatuses,
      activeRepairs,
      battleLog: this.battleLog.slice(-8),
    };
  }

  public populateMinimap(playerPos: THREE.Vector3, out: MinimapSnapshot): void {
    const enemyBaseRelX = this.away.x + this.worldOffsetX - playerPos.x;
    const enemyBaseRelZ = this.away.z + this.worldOffsetZ - playerPos.z;
    out.enemyBaseRel = { relX: enemyBaseRelX, relZ: enemyBaseRelZ };
    out.escorts = this.escorts.map((f) => ({
      relX: f.position.x - playerPos.x,
      relZ: f.position.z - playerPos.z,
      alive: true,
    }));
    out.enemies = this.enemies.map((e) => ({
      relX: e.position.x - playerPos.x,
      relZ: e.position.z - playerPos.z,
      isBomber: e.isBomber,
      isLocked: e.id === this.lockedTargetId,
    }));
    out.incomingMissiles = this.missiles
      .filter((m) => m.faction === 'enemy' && !m.spoofed)
      .map((m) => ({
        relX: m.position.x - playerPos.x,
        relZ: m.position.z - playerPos.z,
      }));
  }
}
