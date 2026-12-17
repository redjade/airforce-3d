import type { AircraftId, EnemyAircraftId } from '../types.ts';

export const SINGLEPLAYER_REPAIR_DURATION_SEC = 20;
export const MULTIPLAYER_REPAIR_DURATION_SEC = 20;
export const MAX_HUMANS_PER_TEAM = 4;
export const AI_ESCORTS_PER_TEAM = 4;
export const AI_TAKEOVER_GRACE_SEC = 90;

export const CO_PILOT_RECOMMENDED_AIRCRAFT: AircraftId[] = [
  'b17',
  'b52',
  'c130',
  'b2',
  'b25',
  'ju88',
  'f15',
];

export type TeamId = 'A' | 'B';
export type MpGameMode = 'coop_pve' | 'pvp_4v4';
export type MpEraPreset = 'modern' | 'ww2' | 'mixed';
export type MpDifficulty = 'easy' | 'normal' | 'pro';
export type MpPlayerRole = 'sightseeing' | 'pilot' | 'gunner';
export type MpWingmanCommand = 'escort' | 'attack' | 'defend_base';
export type MpPhase = 'lobby' | 'playing' | 'ended';

export interface MpRoomConfig {
  mode: MpGameMode;
  era: MpEraPreset;
  roundDurationSec: number;
  voiceEnabled: boolean;
}

export interface MpPlaneState {
  id: string;
  ownerPlayerId: string | null;
  ownerName: string;
  team: TeamId;
  kind: 'human' | 'ai_takeover' | 'ai_escort' | 'ai_enemy';
  aircraftId: AircraftId | EnemyAircraftId;
  shortName: string;
  isBomber: boolean;
  hasPropellers: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  speedMps: number;
  throttle: number;
  afterburner: boolean;
  onGround: boolean;
  hp: number;
  maxHp: number;
  downedSec: number;
  wingmanOwnerId: string | null;
  taskLabel: string;
  gunnerCount: number;
}

export interface MpTurretState {
  id: string;
  team: TeamId;
  kind: 'aaa' | 'sam';
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  repairSec: number;
}

export interface MpPlayerSummary {
  playerId: string;
  name: string;
  team: TeamId;
  role: MpPlayerRole;
  difficulty: MpDifficulty;
  aircraftId: AircraftId;
  hostPilotId: string | null;
  hostPlaneId: string | null;
  wingmanCmd: MpWingmanCommand;
  connected: boolean;
  aiControlled: boolean;
  downedSec: number;
  kills: number;
  assists: number;
  baseDamage: number;
  deaths: number;
  assignedEscortCount: number;
}

export interface MpAwardCard {
  playerId: string;
  playerName: string;
  team: TeamId;
  title: string;
  badge: string;
  description: string;
  statText: string;
}

export interface MpBattleFeedItem {
  id: number;
  timeSec: number;
  team: TeamId | 'sys';
  text: string;
}

export interface MpRoomStateSnapshot {
  roomCode: string;
  hostPlayerId: string;
  phase: MpPhase;
  config: MpRoomConfig;
  elapsedSec: number;
  remainingSec: number;
  winnerTeam: TeamId | 'draw' | null;
  teamABaseHpPct: number;
  teamBBaseHpPct: number;
  teamAHumans: number;
  teamAEscorts: number;
  teamBHumans: number;
  teamBEscorts: number;
  players: MpPlayerSummary[];
  planes: MpPlaneState[];
  turrets: MpTurretState[];
  feed: MpBattleFeedItem[];
  awards: MpAwardCard[];
}

export interface MpEventPayload {
  kind:
    | 'explosion'
    | 'shootdown'
    | 'hit'
    | 'flak'
    | 'flare'
    | 'cannon'
    | 'missile'
    | 'toast';
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  team?: TeamId;
  radiusM?: number;
  targetPlayerId?: string;
  actorPlayerId?: string;
  text?: string;
}

export interface LanInfoResponse {
  primaryUrl: string;
  lanUrls: string[];
  port: number;
  wsPath: string;
  qrDataUrl: string;
  activeRooms?: number;
}

export type ClientToServerMessage =
  | {
      type: 'create_room';
      name: string;
      team?: TeamId;
      difficulty?: MpDifficulty;
      aircraftId?: AircraftId;
      config?: Partial<MpRoomConfig>;
      sessionToken?: string;
    }
  | {
      type: 'join_room';
      resumeOnly?: boolean;
      inviteKey?: string;
      roomCode: string;
      name: string;
      team?: TeamId;
      difficulty?: MpDifficulty;
      aircraftId?: AircraftId;
      sessionToken?: string;
    }
  | {
      type: 'update_config';
      config: Partial<MpRoomConfig>;
    }
  | {
      type: 'start_match';
    }
  | {
      type: 'launch_sortie';
      team?: TeamId;
      aircraftId: AircraftId;
      difficulty: MpDifficulty;
      airStart?: boolean;
    }
  | {
      type: 'join_as_gunner';
      hostPilotId?: string;
      hostPlaneId?: string;
      spawnAiAircraftId?: AircraftId;
      difficulty?: MpDifficulty;
    }
  | {
      type: 'return_to_sightseeing';
    }
  | {
      type: 'pilot_state';
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      yaw: number;
      pitch: number;
      roll: number;
      speedMps: number;
      throttle: number;
      afterburner: boolean;
      onGround: boolean;
    }
  | {
      type: 'fire_cannon';
      x: number;
      y: number;
      z: number;
      dx: number;
      dy: number;
      dz: number;
      asGunner?: boolean;
    }
  | {
      type: 'fire_missile';
      x: number;
      y: number;
      z: number;
      dx: number;
      dy: number;
      dz: number;
      targetPlaneId?: string;
      asGunner?: boolean;
    }
  | {
      type: 'drop_bomb';
      x: number;
      y: number;
      z: number;
      damage: number;
      blastRadiusM: number;
      asGunner?: boolean;
    }
  | {
      type: 'deploy_flare';
      x: number;
      y: number;
      z: number;
    }
  | {
      type: 'wingman_cmd';
      cmd: MpWingmanCommand;
    }
  | {
      type: 'rtc_signal';
      toPlayerId: string;
      channel: 'team' | 'all';
      signal: unknown;
    }
  | {
      type: 'leave_room';
    }
  | {
      type: 'ping';
      t: number;
    };

export const DELTA_PROTOCOL = 'airforce.delta.v1';

export interface RoomDelta {
  type: 'room_delta';
  changes: Partial<MpRoomStateSnapshot>;
  planes?: [number, Partial<MpPlaneState>][];
}

export type ServerToClientMessage =
  | RoomDelta
  | {
      type: 'welcome';
      inviteKey?: string;
      playerId: string;
      sessionToken: string;
      roomCode: string;
      reconnected: boolean;
    }
  | {
      type: 'room_state';
      state: MpRoomStateSnapshot;
    }
  | {
      type: 'event';
      event: MpEventPayload;
    }
  | {
      type: 'rtc_signal';
      fromPlayerId: string;
      channel: 'team' | 'all';
      signal: unknown;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    }
  | {
      type: 'pong';
      t: number;
    };
