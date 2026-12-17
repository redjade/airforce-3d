import type { AircraftId, CombatEra, CombatEraPreset, EnemyAircraftId } from '../../types';

export interface FriendlyCombatSpec {
  id: AircraftId;
  era: CombatEra;
  role: 'bomber' | 'transport' | 'recon' | 'fighter';
  maxHp: number;
  cannonDamage: number;
  cannonIntervalSec: number;
  a2aMissiles: number;
  maxFlares: number;
  hasDefensiveTurret: boolean;
  turretRangeM: number;
  turretDps: number;
  cruiseSpeedMps: number;
  turnRateRad: number;
}

export interface EnemyAircraftSpec {
  id: EnemyAircraftId;
  name: string;
  shortName: string;
  era: CombatEra;
  role: 'fighter' | 'interceptor' | 'bomber' | 'attacker';
  isBomber: boolean;
  bombsFriendlyBase: boolean;
  maxHp: number;
  cruiseSpeedMps: number;
  maxSpeedMps: number;
  turnRateRad: number;
  wingspanM: number;
  lengthM: number;
  hasPropellers: boolean;
  glbFile: string;
  cannonDps: number;
  hasMissiles: boolean;
  missileCooldownSec: number;
  primaryColorHex: number;
}

const classic: Record<Exclude<AircraftId, import("../../types").NorthernOriginal>, FriendlyCombatSpec> = {
  b52: {
    id: 'b52',
    era: 'modern',
    role: 'bomber',
    maxHp: 320,
    cannonDamage: 16,
    cannonIntervalSec: 0.08,
    a2aMissiles: 4,
    maxFlares: 24,
    hasDefensiveTurret: true,
    turretRangeM: 1250,
    turretDps: 26,
    cruiseSpeedMps: 225,
    turnRateRad: 0.45,
  },
  c130: {
    id: 'c130',
    era: 'modern',
    role: 'transport',
    maxHp: 260,
    cannonDamage: 24,
    cannonIntervalSec: 0.1,
    a2aMissiles: 2,
    maxFlares: 24,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 155,
    turnRateRad: 0.55,
  },
  sr71: {
    id: 'sr71',
    era: 'modern',
    role: 'recon',
    maxHp: 170,
    cannonDamage: 22,
    cannonIntervalSec: 0.075,
    a2aMissiles: 6,
    maxFlares: 20,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 520,
    turnRateRad: 0.6,
  },
  ju88: {
    id: 'ju88',
    era: 'ww2',
    role: 'bomber',
    maxHp: 185,
    cannonDamage: 18,
    cannonIntervalSec: 0.085,
    a2aMissiles: 2,
    maxFlares: 8,
    hasDefensiveTurret: true,
    turretRangeM: 1000,
    turretDps: 18,
    cruiseSpeedMps: 112,
    turnRateRad: 0.72,
  },
  f80: {
    id: 'f80',
    era: 'korean',
    role: 'fighter',
    maxHp: 130,
    cannonDamage: 24,
    cannonIntervalSec: 0.075,
    a2aMissiles: 4,
    maxFlares: 12,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 215,
    turnRateRad: 1.05,
  },
  b25: {
    id: 'b25',
    era: 'ww2',
    role: 'bomber',
    maxHp: 195,
    cannonDamage: 22,
    cannonIntervalSec: 0.08,
    a2aMissiles: 2,
    maxFlares: 8,
    hasDefensiveTurret: true,
    turretRangeM: 1050,
    turretDps: 22,
    cruiseSpeedMps: 108,
    turnRateRad: 0.72,
  },
  b17: {
    id: 'b17',
    era: 'ww2',
    role: 'bomber',
    maxHp: 280,
    cannonDamage: 18,
    cannonIntervalSec: 0.085,
    a2aMissiles: 2,
    maxFlares: 8,
    hasDefensiveTurret: true,
    turretRangeM: 1200,
    turretDps: 30,
    cruiseSpeedMps: 102,
    turnRateRad: 0.56,
  },
  p51d: {
    id: 'p51d',
    era: 'ww2',
    role: 'fighter',
    maxHp: 125,
    cannonDamage: 24,
    cannonIntervalSec: 0.07,
    a2aMissiles: 4,
    maxFlares: 10,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 175,
    turnRateRad: 1.18,
  },
  f86: {
    id: 'f86',
    era: 'korean',
    role: 'fighter',
    maxHp: 140,
    cannonDamage: 26,
    cannonIntervalSec: 0.07,
    a2aMissiles: 4,
    maxFlares: 14,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 255,
    turnRateRad: 1.22,
  },
  f16: {
    id: 'f16',
    era: 'modern',
    role: 'fighter',
    maxHp: 155,
    cannonDamage: 30,
    cannonIntervalSec: 0.065,
    a2aMissiles: 8,
    maxFlares: 24,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 310,
    turnRateRad: 1.38,
  },
  f15: {
    id: 'f15',
    era: 'modern',
    role: 'fighter',
    maxHp: 185,
    cannonDamage: 32,
    cannonIntervalSec: 0.065,
    a2aMissiles: 10,
    maxFlares: 28,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 345,
    turnRateRad: 1.3,
  },
  f22: {
    id: 'f22',
    era: 'modern',
    role: 'fighter',
    maxHp: 195,
    cannonDamage: 30,
    cannonIntervalSec: 0.06,
    a2aMissiles: 10,
    maxFlares: 30,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 360,
    turnRateRad: 1.48,
  },
  a10: {
    id: 'a10',
    era: 'modern',
    role: 'fighter',
    maxHp: 260,
    cannonDamage: 42,
    cannonIntervalSec: 0.055,
    a2aMissiles: 4,
    maxFlares: 32,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 185,
    turnRateRad: 1.24,
  },
  b2: {
    id: 'b2',
    era: 'modern',
    role: 'bomber',
    maxHp: 270,
    cannonDamage: 20,
    cannonIntervalSec: 0.08,
    a2aMissiles: 4,
    maxFlares: 32,
    hasDefensiveTurret: false,
    turretRangeM: 0,
    turretDps: 0,
    cruiseSpeedMps: 245,
    turnRateRad: 0.62,
  },
};

export const FRIENDLY_COMBAT_SPECS: Record<AircraftId, FriendlyCombatSpec> = {
  ...classic,
  baekho44: {...classic.b17, id:'baekho44'},
  bulsae52: {...classic.b25, id:'bulsae52', era:'korean'},
  heukryong9: {...classic.b2, id:'heukryong9'},
};

export const ENEMY_COMBAT_CATALOG: Record<EnemyAircraftId, EnemyAircraftSpec> = {
  bf109: {
    id: 'bf109',
    name: 'Messerschmitt Bf 109G-14',
    shortName: 'Bf 109',
    era: 'ww2',
    role: 'fighter',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 90,
    cruiseSpeedMps: 155,
    maxSpeedMps: 185,
    turnRateRad: 1.05,
    wingspanM: 9.9,
    lengthM: 8.95,
    hasPropellers: true,
    glbFile: 'bf109.glb',
    cannonDps: 11,
    hasMissiles: false,
    missileCooldownSec: 999,
    primaryColorHex: 0x627060,
  },
  fw190: {
    id: 'fw190',
    name: 'Focke-Wulf Fw 190A-8',
    shortName: 'Fw 190',
    era: 'ww2',
    role: 'interceptor',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 110,
    cruiseSpeedMps: 162,
    maxSpeedMps: 190,
    turnRateRad: 1.0,
    wingspanM: 10.5,
    lengthM: 8.95,
    hasPropellers: true,
    glbFile: 'fw190.glb',
    cannonDps: 14,
    hasMissiles: false,
    missileCooldownSec: 999,
    primaryColorHex: 0x68726e,
  },
  a6m2: {
    id: 'a6m2',
    name: 'Mitsubishi A6M2 Zero',
    shortName: 'Zero',
    era: 'ww2',
    role: 'fighter',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 78,
    cruiseSpeedMps: 140,
    maxSpeedMps: 165,
    turnRateRad: 1.25,
    wingspanM: 12.0,
    lengthM: 9.06,
    hasPropellers: true,
    glbFile: 'a6m2.glb',
    cannonDps: 9,
    hasMissiles: false,
    missileCooldownSec: 999,
    primaryColorHex: 0x5c7258,
  },
  he111: {
    id: 'he111',
    name: 'Heinkel He 111',
    shortName: 'He 111',
    era: 'ww2',
    role: 'bomber',
    isBomber: true,
    bombsFriendlyBase: true,
    maxHp: 210,
    cruiseSpeedMps: 112,
    maxSpeedMps: 126,
    turnRateRad: 0.52,
    wingspanM: 22.6,
    lengthM: 16.4,
    hasPropellers: true,
    glbFile: 'he111.glb',
    cannonDps: 8,
    hasMissiles: false,
    missileCooldownSec: 999,
    primaryColorHex: 0x4e5b49,
  },
  me262: {
    id: 'me262',
    name: 'Messerschmitt Me 262',
    shortName: 'Me 262',
    era: 'ww2',
    role: 'interceptor',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 115,
    cruiseSpeedMps: 210,
    maxSpeedMps: 245,
    turnRateRad: 0.92,
    wingspanM: 12.5,
    lengthM: 10.6,
    hasPropellers: false,
    glbFile: 'me262.glb',
    cannonDps: 16,
    hasMissiles: false,
    missileCooldownSec: 999,
    primaryColorHex: 0x5e6960,
  },
  mig15: {
    id: 'mig15',
    name: 'Mikoyan-Gurevich MiG-15bis',
    shortName: 'MiG-15',
    era: 'korean',
    role: 'fighter',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 120,
    cruiseSpeedMps: 245,
    maxSpeedMps: 295,
    turnRateRad: 1.12,
    wingspanM: 10.08,
    lengthM: 10.1,
    hasPropellers: false,
    glbFile: 'mig15.glb',
    cannonDps: 15,
    hasMissiles: false,
    missileCooldownSec: 999,
    primaryColorHex: 0xc2ccd6,
  },
  mig21: {
    id: 'mig21',
    name: 'Mikoyan-Gurevich MiG-21bis',
    shortName: 'MiG-21',
    era: 'modern',
    role: 'fighter',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 125,
    cruiseSpeedMps: 290,
    maxSpeedMps: 420,
    turnRateRad: 1.15,
    wingspanM: 7.15,
    lengthM: 15.76,
    hasPropellers: false,
    glbFile: 'mig21.glb',
    cannonDps: 15,
    hasMissiles: true,
    missileCooldownSec: 16,
    primaryColorHex: 0x9aa4ae,
  },
  mig31: {
    id: 'mig31',
    name: 'Mikoyan MiG-31 Foxhound',
    shortName: 'MiG-31',
    era: 'modern',
    role: 'interceptor',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 175,
    cruiseSpeedMps: 360,
    maxSpeedMps: 560,
    turnRateRad: 0.9,
    wingspanM: 13.46,
    lengthM: 22.69,
    hasPropellers: false,
    glbFile: 'mig31.glb',
    cannonDps: 18,
    hasMissiles: true,
    missileCooldownSec: 13,
    primaryColorHex: 0x828e9b,
  },
  tu95: {
    id: 'tu95',
    name: 'Tupolev Tu-95 Bear',
    shortName: 'Tu-95',
    era: 'modern',
    role: 'bomber',
    isBomber: true,
    bombsFriendlyBase: true,
    maxHp: 340,
    cruiseSpeedMps: 195,
    maxSpeedMps: 245,
    turnRateRad: 0.42,
    wingspanM: 50.1,
    lengthM: 46.2,
    hasPropellers: true,
    glbFile: 'tu95.glb',
    cannonDps: 14,
    hasMissiles: false,
    missileCooldownSec: 999,
    primaryColorHex: 0xb0bac4,
  },
  su25: {
    id: 'su25',
    name: 'Sukhoi Su-25 Frogfoot',
    shortName: 'Su-25',
    era: 'modern',
    role: 'attacker',
    isBomber: true,
    bombsFriendlyBase: true,
    maxHp: 195,
    cruiseSpeedMps: 215,
    maxSpeedMps: 265,
    turnRateRad: 0.95,
    wingspanM: 14.36,
    lengthM: 15.53,
    hasPropellers: false,
    glbFile: 'su25.glb',
    cannonDps: 18,
    hasMissiles: true,
    missileCooldownSec: 20,
    primaryColorHex: 0x6b715c,
  },
  su27: {
    id: 'su27',
    name: 'Sukhoi Su-27 Flanker',
    shortName: 'Su-27',
    era: 'modern',
    role: 'fighter',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 165,
    cruiseSpeedMps: 315,
    maxSpeedMps: 470,
    turnRateRad: 1.32,
    wingspanM: 14.7,
    lengthM: 21.9,
    hasPropellers: false,
    glbFile: 'su27.glb',
    cannonDps: 19,
    hasMissiles: true,
    missileCooldownSec: 12,
    primaryColorHex: 0x6e8fa8,
  },
  su47: {
    id: 'su47',
    name: 'Sukhoi Su-47 Berkut',
    shortName: 'Su-47',
    era: 'modern',
    role: 'fighter',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 175,
    cruiseSpeedMps: 335,
    maxSpeedMps: 495,
    turnRateRad: 1.42,
    wingspanM: 15.88,
    lengthM: 22.6,
    hasPropellers: false,
    glbFile: 'su47.glb',
    cannonDps: 20,
    hasMissiles: true,
    missileCooldownSec: 11,
    primaryColorHex: 0x262b33,
  },
  mig29: {
    id: 'mig29',
    name: 'Mikoyan MiG-29 Fulcrum',
    shortName: 'MiG-29',
    era: 'modern',
    role: 'fighter',
    isBomber: false,
    bombsFriendlyBase: false,
    maxHp: 155,
    cruiseSpeedMps: 310,
    maxSpeedMps: 460,
    turnRateRad: 1.36,
    wingspanM: 11.4,
    lengthM: 17.3,
    hasPropellers: false,
    glbFile: 'mig29.glb',
    cannonDps: 18,
    hasMissiles: true,
    missileCooldownSec: 12,
    primaryColorHex: 0x70808c,
  },
  il2: {
    id: 'il2',
    name: 'Ilyushin Il-2 Shturmovik',
    shortName: 'Il-2',
    era: 'ww2',
    role: 'attacker',
    isBomber: true,
    bombsFriendlyBase: true,
    maxHp: 210,
    cruiseSpeedMps: 118,
    maxSpeedMps: 145,
    turnRateRad: 0.72,
    wingspanM: 14.6,
    lengthM: 11.6,
    hasPropellers: true,
    glbFile: 'il2.glb',
    cannonDps: 14,
    hasMissiles: false,
    missileCooldownSec: 99,
    primaryColorHex: 0x4f6342,
  },
};

export const ALL_ENEMY_IDS: EnemyAircraftId[] = Object.keys(ENEMY_COMBAT_CATALOG) as EnemyAircraftId[];

export function resolveActiveEra(playerAircraftId: AircraftId, preset: CombatEraPreset): CombatEra {
  if (preset === 'ww2' || preset === 'korean' || preset === 'modern') {
    return preset;
  }
  return FRIENDLY_COMBAT_SPECS[playerAircraftId].era;
}

export function selectEscortRoster(preset: CombatEraPreset, playerAircraftId: AircraftId): AircraftId[] {
  if (preset === 'mixed') {
    return ['f22', 'a10', 'f86', 'p51d'];
  }
  const era = resolveActiveEra(playerAircraftId, preset);
  if (era === 'ww2') return ['p51d', 'p51d', 'p51d', 'f80'];
  if (era === 'korean') return ['f86', 'f86', 'p51d', 'f80'];
  return ['f22', 'f15', 'f16', 'a10'];
}

export function selectEnemyWaveRoster(
  preset: CombatEraPreset,
  playerAircraftId: AircraftId
): EnemyAircraftId[] {
  if (preset === 'mixed') {
    // 전체 14종 중 인기 기종 포함 균형 편성 (전투기 5 + 폭격/공격기 2)
    return ['su47', 'mig29', 'bf109', 'mig15', 'su27', 'il2', 'tu95'];
  }
  const era = resolveActiveEra(playerAircraftId, preset);
  if (era === 'ww2') {
    return ['bf109', 'fw190', 'a6m2', 'bf109', 'fw190', 'he111', 'il2'];
  }
  if (era === 'korean') {
    return ['mig15', 'mig15', 'me262', 'mig15', 'me262', 'he111', 'su25'];
  }
  return ['su47', 'mig29', 'su27', 'mig31', 'mig21', 'su25', 'tu95'];
}

export function getEscortCommandLabel(cmd: string): string {
  switch (cmd) {
    case 'escort':
      return '근접 호위 [F1]';
    case 'engage_air':
      return '적기 요격 [F2]';
    case 'defend_base':
      return '기지 방어 [F3]';
    case 'strike_base':
      return '적기지 타격 [F4]';
    case 'rtb':
      return '귀환 정비 [F5]';
    default:
      return cmd;
  }
}
