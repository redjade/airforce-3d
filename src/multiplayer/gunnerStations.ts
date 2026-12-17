import type { AircraftId } from '../types';

export type GunnerStationKind = 'copilot' | 'dorsal_turret' | 'wso' | 'dorsal_pod';
export type CrewStationMode = 'gunner' | 'tail_gunner' | 'bombardier';

export interface GunnerStationSpec {
  kind: GunnerStationKind;
  localPos: [number, number, number];
  roleLabel: string;
  tailTurretLocalPos?: [number, number, number];
  tailTurretLabel?: string;
  bombardierLocalPos: [number, number, number];
  bombardierLabel: string;
  isGameAllowance: boolean;
  yawLimitRad: number | null; // null = 360도 전방향 포탑 회전
  pitchMinRad: number;
  pitchMaxRad: number;
}

/**
 * 아군 14종 기체별 동승 부조종사 · 사수 · 폭격수(하부 CCIP) 1인칭 탑승 위치 및 포탑 가동 각도 규격.
 * - 다인승/복좌기: 실제 부조종석(Co-Pilot), 상부 포탑(Dorsal Turret), 후방석(WSO), 기수/하부 폭격수석 시야 배치
 * - 단좌 전투·공격기: 동승·AI 조종 재미를 위한 기체 등판 상부 건포드 / 하부 광학 포드(게임적 허용)
 */
const classicStations: Record<import("../types").ClassicSlot, GunnerStationSpec> = {
  b2: {
    kind: 'copilot',
    localPos: [0.45, 3.24, -7.15],
    roleLabel: '우측 부조종석 (Co-Pilot)',
    bombardierLocalPos: [0, 0.35, -9.2],
    bombardierLabel: '하부 광학·CCIP 폭격 조준석',
    isGameAllowance: false,
    yawLimitRad: 1.55,
    pitchMinRad: -0.42,
    pitchMaxRad: 0.62,
  },
  b52: {
    kind: 'copilot',
    localPos: [0.55, 4.72, -20.2],
    roleLabel: '우측 부조종석 (Co-Pilot)',
    tailTurretLocalPos: [0.0, 4.15, 26.15],
    tailTurretLabel: '후미 원격 발칸 포탑 (M61 20mm Tail Turret)',
    bombardierLocalPos: [0, 0.85, -18.0],
    bombardierLabel: '하부 광학·CCIP 폭격 조준석',
    isGameAllowance: false,
    yawLimitRad: 1.55,
    pitchMinRad: -0.42,
    pitchMaxRad: 0.62,
  },
  c130: {
    kind: 'copilot',
    localPos: [0.52, 3.92, -11.7],
    roleLabel: '우측 부조종석 (Co-Pilot)',
    bombardierLocalPos: [0, 0.35, -11.5],
    bombardierLabel: '하부 공중투하·건쉽 조준석',
    isGameAllowance: false,
    yawLimitRad: 1.55,
    pitchMinRad: -0.42,
    pitchMaxRad: 0.55,
  },
  b17: {
    kind: 'dorsal_turret',
    localPos: [0.0, 5.1, -5.2],
    roleLabel: '상부 포탑 사수석 (Dorsal Turret)',
    tailTurretLocalPos: [0.0, 3.55, 11.75],
    tailTurretLabel: '후미 테일 포탑 (Tail Gunner · 쌍열 12.7mm)',
    bombardierLocalPos: [0, 1.15, -8.8],
    bombardierLabel: '기수 노르덴 폭격 조준석',
    isGameAllowance: false,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
  b25: {
    kind: 'dorsal_turret',
    localPos: [0.0, 3.95, -2.5],
    roleLabel: '상부 포탑 사수석 (Dorsal Turret)',
    tailTurretLocalPos: [0.0, 2.75, 8.65],
    tailTurretLabel: '후미 테일 포탑 (Tail Gunner · 쌍열 12.7mm)',
    bombardierLocalPos: [0, 0.45, -6.0],
    bombardierLabel: '기수 노르덴 폭격 조준석',
    isGameAllowance: false,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
  ju88: {
    kind: 'dorsal_turret',
    localPos: [0.0, 4.25, -3.2],
    roleLabel: '후상방 포탑 사수석 (Dorsal Gunner)',
    tailTurretLocalPos: [0.0, 3.25, 7.95],
    tailTurretLabel: '후방 방어 사수석 (Rear Defense Gunner)',
    bombardierLocalPos: [0, 1.15, -5.0],
    bombardierLabel: '기수 급강하 폭격 조준석',
    isGameAllowance: false,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
  f15: {
    kind: 'wso',
    localPos: [0.0, 3.6, -3.7],
    roleLabel: '후방 무장관제석 (WSO)',
    bombardierLocalPos: [0, 0.95, -6.8],
    bombardierLabel: '타겟팅 포드 폭격 조준석 (WSO)',
    isGameAllowance: false,
    yawLimitRad: 1.85,
    pitchMinRad: -0.35,
    pitchMaxRad: 0.85,
  },
  sr71: {
    kind: 'dorsal_turret',
    localPos: [0.0, 3.65, -8.5],
    roleLabel: '후방 정찰·방어 잠망 포탑 (RSO · 게임적 허용)',
    bombardierLocalPos: [0, 1.05, -11.2],
    bombardierLabel: '정찰·폭격 광학 조준석 (RSO)',
    isGameAllowance: true,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
  f22: {
    kind: 'dorsal_pod',
    localPos: [0.0, 3.85, -4.5],
    roleLabel: '상부 동승 건포드 (단좌기 게임적 허용)',
    bombardierLocalPos: [0, 0.65, -6.5],
    bombardierLabel: '하부 광학 타겟팅 포드 (게임적 허용)',
    isGameAllowance: true,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
  f16: {
    kind: 'dorsal_pod',
    localPos: [0.0, 3.45, -3.2],
    roleLabel: '상부 동승 건포드 (단좌기 게임적 허용)',
    bombardierLocalPos: [0, 0.95, -6.0],
    bombardierLabel: '하부 광학 타겟팅 포드 (게임적 허용)',
    isGameAllowance: true,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
  a10: {
    kind: 'dorsal_pod',
    localPos: [0.0, 3.3, -3.2],
    roleLabel: '상부 동승 건포드 (단좌기 게임적 허용)',
    bombardierLocalPos: [0, 0.35, -5.6],
    bombardierLabel: '하부 광학 타겟팅 포드 (게임적 허용)',
    isGameAllowance: true,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
  f86: {
    kind: 'dorsal_pod',
    localPos: [0.0, 3.55, -1.6],
    roleLabel: '상부 동승 건포드 (단좌기 게임적 허용)',
    bombardierLocalPos: [0, 0.35, -4.0],
    bombardierLabel: '하부 광학 폭격 조준석 (게임적 허용)',
    isGameAllowance: true,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
  f80: {
    kind: 'dorsal_pod',
    localPos: [0.0, 3.35, -1.1],
    roleLabel: '상부 동승 건포드 (단좌기 게임적 허용)',
    bombardierLocalPos: [0, 0.35, -3.8],
    bombardierLabel: '하부 광학 폭격 조준석 (게임적 허용)',
    isGameAllowance: true,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
  p51d: {
    kind: 'dorsal_pod',
    localPos: [0.0, 3.6, -0.7],
    roleLabel: '상부 동승 건포드 (단좌기 게임적 허용)',
    bombardierLocalPos: [0, 0.35, -3.4],
    bombardierLabel: '하부 광학 폭격 조준석 (게임적 허용)',
    isGameAllowance: true,
    yawLimitRad: null,
    pitchMinRad: -0.22,
    pitchMaxRad: 1.15,
  },
};

export const GUNNER_STATIONS: Record<AircraftId, GunnerStationSpec> = {
  ...classicStations, baekho44:classicStations.b17, bulsae52:classicStations.b25, heukryong9:classicStations.b2,
};

export function getGunnerStation(aircraftId: string): GunnerStationSpec {
  return GUNNER_STATIONS[aircraftId as AircraftId] ?? GUNNER_STATIONS.b2;
}

export function getCrewStationCycle(aircraftId: string): CrewStationMode[] {
  const st = getGunnerStation(aircraftId);
  return st.tailTurretLocalPos
    ? ['gunner', 'tail_gunner', 'bombardier']
    : ['gunner', 'bombardier'];
}

export function getCrewStationLocalPos(
  aircraftId: string,
  mode: CrewStationMode
): [number, number, number] {
  const st = getGunnerStation(aircraftId);
  if (mode === 'tail_gunner') return st.tailTurretLocalPos ?? st.localPos;
  if (mode === 'bombardier') return st.bombardierLocalPos;
  return st.localPos;
}

export function getCrewStationLabel(aircraftId: string, mode: CrewStationMode): string {
  const st = getGunnerStation(aircraftId);
  if (mode === 'tail_gunner') return st.tailTurretLabel ?? st.roleLabel;
  if (mode === 'bombardier') return st.bombardierLabel;
  return st.roleLabel;
}
