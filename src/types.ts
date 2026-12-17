export type NorthernOriginal = 'baekho44' | 'bulsae52' | 'heukryong9';
export type AircraftId = ClassicSlot | NorthernOriginal;
export type ClassicSlot =
  | 'b52'
  | 'c130'
  | 'sr71'
  | 'ju88'
  | 'f80'
  | 'b25'
  | 'b17'
  | 'p51d'
  | 'f86'
  | 'f16'
  | 'f15'
  | 'f22'
  | 'a10'
  | 'b2';

export type EnemyAircraftId =
  | 'bf109'
  | 'fw190'
  | 'a6m2'
  | 'he111'
  | 'me262'
  | 'mig15'
  | 'mig21'
  | 'mig31'
  | 'tu95'
  | 'su25'
  | 'su27'
  | 'su47'
  | 'mig29'
  | 'il2';

export type CombatEra = 'ww2' | 'korean' | 'modern';
export type CombatEraPreset = 'auto' | CombatEra | 'mixed';
export type EscortCommand = 'escort' | 'engage_air' | 'defend_base' | 'strike_base' | 'rtb';
export type DamageStage = 'healthy' | 'damaged' | 'critical' | 'downed';
export type SingleDifficulty = 'easy' | 'normal' | 'expert';

export type AuthenticityLevel = 'historical' | 'variant' | 'fictional';

export type DropBehavior =
  | 'freefall'
  | 'salvo'
  | 'guided'
  | 'moab_chute'
  | 'rapid_dragon'
  | 'recon_scan'
  | 'drone_launch'
  | 'ke_hypersonic';

export type CharacterId = 'male_180' | 'female_180' | 'male_130' | 'female_130';

export type PlayerMode = 'on_foot' | 'piloting';

export type CameraMode = 'first_person' | 'third_person' | 'bomb_cam';

export type UiModePreference = 'auto' | 'desktop' | 'touch';

export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'snow';

export interface EnvironmentSnapshot {
  weather: WeatherType;
  weatherLabel: string;
  autoWeather: boolean;
  timeOfDayHours: number;
  formattedTime: string;
  phaseLabel: string;
  timePaused: boolean;
}

export type GroundServicePhase = 'idle' | 'approaching' | 'servicing' | 'departing';

export interface GroundServiceSnapshot {
  active: boolean;
  aircraftId: AircraftId | null;
  phase: GroundServicePhase;
  phaseLabel: string;
  remainingSec: number;
  progressPct: number;
  fuelPct: number;
  ammoLoaded: number;
  ammoMax: number;
  weaponShortName: string;
}

export interface CharacterPreset {
  id: CharacterId;
  label: string;
  shortLabel: string;
  gender: 'male' | 'female';
  heightM: number;
  eyeHeightM: number;
  crouchEyeHeightM: number;
  shoulderWidthScale: number;
  hipWidthScale: number;
  torsoBulkScale: number;
  rankTitle: string;
}

export interface WalkableSurface {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yAtMinZ: number;
  yAtMaxZ: number;
  ceilingY: number;
  requiresBayOpen?: boolean;
  isInterior: boolean;
  aircraftId?: AircraftId;
  canBoardFromHere?: boolean;
}

export interface HardpointSpec {
  id: string;
  localPosition: [number, number, number];
  zone: 'bay' | 'wing' | 'dorsal' | 'cargo';
  pylonTopY?: number;
}

export interface FlightPhysicsParams {
  spoolRate?: number;
  stallSpeedMps: number;
  takeoffSpeedMps: number;
  cruiseSpeedMps: number;
  maxSpeedMps: number;
  afterburnerMaxSpeedMps: number;
  serviceCeilingM: number;
  dryAccelMps2: number;
  afterburnerAccelMps2: number;
  dragFactor: number;
  pitchRateRad: number;
  rollRateRad: number;
  yawRateRad: number;
  turnAuthority: number;
  hasAfterburner: boolean;
  hasPropellers: boolean;
  gearHeightM: number;
  brakeDecelMps2: number;
}

export interface AircraftSpec {
  id: AircraftId;
  name: string;
  shortName: string;
  manufacturer: string;
  role: string;
  lengthM: number;
  wingspanM: number;
  heightM: number;
  crewText: string;
  bayActionLabel: string;
  cockpitEyeLocal: [number, number, number];
  interiorViewLocal: [number, number, number];
  disembarkLocal: [number, number, number];
  parkedPosition: [number, number, number];
  parkedYawRad: number;
  boardingPointLocal: [number, number, number];
  boardingRadiusM: number;
  defaultWeaponId: string;
  hardpoints: HardpointSpec[];
  walkableSurfaces: WalkableSurface[];
  physics: FlightPhysicsParams;
}

export interface WeaponSpec {
  id: string;
  aircraftId: AircraftId;
  name: string;
  shortName: string;
  categoryLabel: string;
  authenticity: AuthenticityLevel;
  authenticityLabel: string;
  authenticityNote: string;
  dropBehavior: DropBehavior;
  maxCount: number;
  salvoIntervalSec: number;
  massKg: number;
  dragCoeff: number;
  blastRadiusM: number;
  guided: boolean;
  thrustMps2: number;
  maxSpeedMps: number;
  preferredZone: 'bay' | 'wing' | 'dorsal' | 'cargo';
  description: string;
}

export interface ControlState {
  moveX: number;
  moveY: number;
  lookDeltaX: number;
  lookDeltaY: number;
  pitch: number;
  roll: number;
  yaw: number;
  throttleDelta: number;
  throttleAbsolute: number | null;
  sprint: boolean;
  jump: boolean;
  crouch: boolean;
  fireHeld: boolean;
  brakeHeld: boolean;
  gunHeld?: boolean;
}

export interface ActionTriggers {
  toggleCamera: boolean;
  toggleBay: boolean;
  toggleGear: boolean;
  boardOrExit: boolean;
  firePress: boolean;
  toggleBombCam: boolean;
  toggleAutoLand: boolean;
  fireA2AMissile?: boolean;
  deployFlare?: boolean;
  cycleTarget?: boolean;
  toggleAiPilot?: boolean;
  toggleCrewStation?: boolean;
}

export interface SingleCrewSnapshot {
  active: boolean;
  autopilotMode: 'ai_mission' | 'auto_land';
  mission: 'strike' | 'range' | 'orbit' | 'rtb';
  missionLabel: string;
  phaseLabel: string;
  station: 'gunner' | 'tail_gunner' | 'bombardier';
  stationLabel: string;
  hasTailTurret: boolean;
  isGameAllowance: boolean;
}

export interface FlightTelemetry {
  aircraftId: AircraftId;
  speedMps: number;
  speedKmh: number;
  iasKmh: number;
  mach: number;
  altitudeM: number;
  verticalSpeedMps: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  gLoad: number;
  throttle: number;
  actualThrottle: number;
  afterburner: boolean;
  airbrake: boolean;
  payloadMassKg: number;
  onGround: boolean;
  stalling: boolean;
  gearDeployed: boolean;
  bayOpen: boolean;
}

export interface MinimapSnapshot {
  headingDeg: number;
  planeWorldX: number;
  planeWorldZ: number;
  homeTeam?: 'A' | 'B';
  runwayCenterRelX: number;
  runwayCenterRelZ: number;
  coastlineRelZ: number;
  targets: Array<{ name: string; relX: number; relZ: number; destroyed: boolean; faction?: 'range' | 'enemy_base' }>;
  projectiles: Array<{ relX: number; relZ: number }>;
  ccipRel: { relX: number; relZ: number } | null;
  baseDistM: number;
  enemyBaseRel?: { relX: number; relZ: number } | null;
  escorts?: Array<{ relX: number; relZ: number; alive: boolean }>;
  enemies?: Array<{ relX: number; relZ: number; isBomber: boolean; isLocked: boolean }>;
  incomingMissiles?: Array<{ relX: number; relZ: number }>;
}

export interface TargetInfo {
  id: string;
  name: string;
  kind: 'bullseye' | 'runway' | 'bunker' | 'ship';
  faction?: 'range' | 'enemy_base';
  hp?: number;
  maxHp?: number;
  repairRemainingSec?: number;
  repairTotalSec?: number;
  x: number;
  y: number;
  z: number;
  radiusM: number;
  destroyed: boolean;
}

export interface BattleLogEntry {
  id: number;
  timeSec: number;
  faction: 'friendly' | 'enemy' | 'system';
  text: string;
}

export interface AiUnitStatus {
  id: string;
  name: string;
  hpPct: number;
  taskLabel: string;
  isBomber: boolean;
}

export interface RepairStatusItem {
  id: string;
  name: string;
  faction: 'friendly' | 'enemy';
  kind: 'turret' | 'base';
  remainingSec: number;
  totalSec: number;
}

export interface IffMarkerInfo {
  id: string;
  faction: 'friendly' | 'enemy';
  name: string;
  distanceM: number;
  hpPct: number;
  statusTag?: string;
  xPct: number;
  yPct: number;
  offScreen: boolean;
  edgeAngleDeg: number;
  isLocked: boolean;
  isBomber: boolean;
}

export interface ScorePopupItem {
  id: number;
  text: string;
  kind: 'hit' | 'kill' | 'bonus';
  createdAtMs: number;
}

export interface HitMarkerEvent {
  id: number;
  kind: 'hit' | 'kill';
  timestampMs: number;
}

export interface TargetLockScreenInfo {
  name: string;
  xPct: number;
  yPct: number;
  distanceM: number;
  hpPct: number;
  pipX: number;
  pipY: number;
  pipVisible: boolean;
}

export interface CombatSnapshot {
  combatEnabled: boolean;
  eraPreset: CombatEraPreset;
  activeEra: CombatEra;
  playerHp: number;
  playerMaxHp: number;
  playerHpPct: number;
  damageStage: DamageStage;
  throttleCap: number;
  downedRemainingSec: number;
  cannonAmmo: number;
  cannonMaxAmmo: number;
  a2aAmmo: number;
  a2aMaxAmmo: number;
  flares: number;
  maxFlares: number;
  rwrWarning: boolean;
  rwrLocked: boolean;
  escortCommand: EscortCommand;
  escortCommandLabel: string;
  friendlyEscortsAlive: number;
  friendlyEscortsTotal: number;
  enemiesAlive: number;
  enemiesTotal: number;
  kills: number;
  friendlyBaseHpPct: number;
  enemyBaseHpPct: number;
  lockedTarget: TargetLockScreenInfo | null;
  iffMarkers: IffMarkerInfo[];
  nextEscortRespawnSec: number | null;
  nextEnemyRespawnSec: number | null;
  friendlyTurretsAlive: number;
  friendlyTurretsTotal: number;
  enemyTurretsAlive: number;
  enemyTurretsTotal: number;
  friendlyBaseRepairRemainingSec: number;
  escortStatuses: AiUnitStatus[];
  enemyStatuses: AiUnitStatus[];
  activeRepairs: RepairStatusItem[];
  battleLog: BattleLogEntry[];
}

export interface HitReport {
  weaponName: string;
  targetName: string | null;
  cepMeters: number;
  destroyedCount: number;
  totalTargets: number;
  isRecon?: boolean;
  timestampMs: number;
}
