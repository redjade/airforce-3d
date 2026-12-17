import { drawingRatio } from './renderQuality';
import * as THREE from 'three';
import { FlightClub, type Course } from '../sim/FlightClub';
import { mountainHeight } from '../world/CoastalScenery';
import { BASES, apronPoint, departure, onRunway, parking } from '../data/airbases';
import { NorthernAssembly } from '../models/aircraft/NorthernAssembly';
import { NORTH_ORDER } from '../data/fleets';
import type { ClassicSlot } from '../types';
import { AIRCRAFT_ORDER, AIRCRAFT_SPECS } from '../data/aircraftSpecs';
import { CHARACTER_ORDER, CHARACTER_PRESETS } from '../data/characters';
import { WEAPONS, getWeaponsForAircraft } from '../data/weapons';
import { SoundManager } from '../audio/SoundManager';
import { InputManager } from '../input/InputManager';
import { BaseAircraftAssembly } from '../models/aircraft/AircraftAssembly';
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
import { CharacterRig } from '../models/characterMesh';
import { CockpitRig } from '../models/aircraft/CockpitRig';
import { BallisticsSystem, predictCCIP } from '../sim/Ballistics';
import {
  AI_PILOT_MISSION_LABELS,
  AiPilotController,
  type AiPilotMission,
} from '../sim/AiPilotController';
import { AutoLandController } from '../sim/AutoLandController';
import { CameraRig } from '../sim/CameraRig';
import { CharacterController } from '../sim/CharacterController';
import {
  CombatSystem,
  capIffMarkers,
  computeScreenIffMarker,
  type CombatStepCallbacks,
} from '../sim/combat/CombatSystem';
import { getEscortCommandLabel } from '../sim/combat/combatCatalog';
import { MultiplayerClient } from '../multiplayer/MultiplayerClient';
import {
  type CrewStationMode,
  getCrewStationCycle,
  getCrewStationLabel,
  getCrewStationLocalPos,
  getGunnerStation,
} from '../multiplayer/gunnerStations';
import { RemoteEntitiesRenderer } from '../multiplayer/RemoteEntitiesRenderer';
import { VoiceChatManager } from '../multiplayer/VoiceChatManager';
import type {
  MpDifficulty,
  MpEventPayload,
  MpPlayerRole,
  MpRoomConfig,
  MpRoomStateSnapshot,
  MpWingmanCommand,
  TeamId,
} from '../multiplayer/protocol';
import { FlightEffects } from '../sim/FlightEffects';
import { SimcadeFlightModel } from '../sim/FlightPhysics';
import { GroundServiceManager, isInBaseServiceZone } from '../sim/GroundServiceManager';
import type {
  AircraftId,
  CameraMode,
  CharacterId,
  CombatEraPreset,
  CombatSnapshot,
  EnvironmentSnapshot,
  EscortCommand,
  FlightTelemetry,
  GroundServiceSnapshot,
  HitMarkerEvent,
  HitReport,
  IffMarkerInfo,
  MinimapSnapshot,
  PlayerMode,
  ScorePopupItem,
  SingleCrewSnapshot,
  SingleDifficulty,
  WeaponSpec,
  WeatherType,
} from '../types';
import { AirbaseWorld } from '../world/AirbaseWorld';
import {
  EnvironmentCycle,
  WEATHER_LABELS,
  type EnvironmentState,
} from '../world/EnvironmentCycle';
import { WeatherParticles } from '../world/WeatherParticles';

export interface AircraftRuntime {
  id: AircraftId;
  assembly: BaseAircraftAssembly;
  physics: SimcadeFlightModel;
  equippedWeaponId: string;
  ammoRemaining: number;
  fuelPct: number;
  needsBaseService: boolean;
  bayOpenTarget: number;
  bayOpenAnim: number;
  gearAnim: number;
}

export interface MultiplayerSnapshot {
  sessionMode: 'single' | 'multiplayer';
  connected: boolean;
  playerId: string | null;
  roomCode: string | null;
  role: MpPlayerRole;
  difficulty: MpDifficulty;
  team: TeamId;
  hostPilotId: string | null;
  hostPlaneId: string | null;
  crewStation: CrewStationMode;
  spectatePlaneId: string | null;
  downedRemainingSec: number;
  voiceEnabled: boolean;
  voiceMuted: boolean;
  voiceStatus: string;
  mobileLightGraphics: boolean;
  errorMessage: string | null;
  state: MpRoomStateSnapshot | null;
}

export interface EngineSnapshot {
  playerMode: PlayerMode;
  cameraMode: CameraMode;
  characterId: CharacterId;
  helmetEnabled: boolean;
  selectedAircraftId: AircraftId;
  nearbyAircraftId: AircraftId | null;
  surfaceLabel: string;
  isInterior: boolean;
  isSprinting: boolean;
  runToggled: boolean;
  onFootSpeedKmh: number;
  equippedWeapon: WeaponSpec;
  ammoRemaining: number;
  fuelPct: number;
  telemetry: FlightTelemetry;
  minimap: MinimapSnapshot;
  autoLevelAssist: boolean;
  autoLandActive: boolean;
  autoLandPhaseLabel: string | null;
  groundService: GroundServiceSnapshot;
  canRequestGroundService: boolean;
  lastHitReport: HitReport | null;
  destroyedCount: number;
  totalTargets: number;
  ccipScreenPos: { x: number; y: number; visible: boolean } | null;
  toastMessage: string | null;
  environment: EnvironmentSnapshot;
  combat: CombatSnapshot;
  singleCrew: SingleCrewSnapshot;
  singleDifficulty: SingleDifficulty;
  sortieCount: number;
  totalScore: number;
  hitMarker: HitMarkerEvent | null;
  scorePopups: ScorePopupItem[];
  mpIffMarkers: IffMarkerInfo[];
  mpGunnerCooldowns: { missile: number; bomb: number; flare: number };
  multiplayer: MultiplayerSnapshot;
  paused: boolean;
  dtSec: number;
}

function wrapAngleRad(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

export class GameEngine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly club = new FlightClub();
  private beforeTour: { combat: boolean; time: number; auto: boolean; weather: WeatherType } | null = null;
  private autoTakeoff = false;
  private readonly visitors = new THREE.Group();
  private readonly southernFleet = new Map<AircraftId, AircraftRuntime>();
  private readonly northernFleet = new Map<AircraftId, AircraftRuntime>();
  private readonly gate = new THREE.Mesh(new THREE.TorusGeometry(210, 8, 8, 64),
    new THREE.MeshBasicMaterial({color: 0xffdf72, transparent: true, opacity: .84, fog: false}));
  public readonly world = new AirbaseWorld();
  public readonly ballistics = new BallisticsSystem();
  public readonly sound = new SoundManager();
  public readonly input: InputManager;

  public get aircrafts() { return this.fleet(this.homeTeam); }
  public readonly characterCtrl = new CharacterController();
  public readonly cameraRig = new CameraRig();
  public readonly flightEffects = new FlightEffects();
  public readonly autoLand = new AutoLandController();
  public readonly aiPilot = new AiPilotController();
  public readonly groundService = new GroundServiceManager();
  public readonly combat = new CombatSystem();
  public readonly cockpitRig = new CockpitRig();
  public readonly envCycle = new EnvironmentCycle();
  public readonly weatherParticles: WeatherParticles;
  public readonly mpClient = new MultiplayerClient();
  public readonly mpRenderer = new RemoteEntitiesRenderer(this.combat.modelCache);
  public readonly voiceChat: VoiceChatManager;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly sunTarget = new THREE.Object3D();
  private readonly skyFillLight: THREE.DirectionalLight;
  private readonly fog = new THREE.FogExp2(0x88b4d8, 0.000042);
  private readonly sunShadowMapSize: number;

  private readonly playerRig: CharacterRig;
  private readonly npcRigs: Array<{ presetId: CharacterId; rig: CharacterRig }> = [];
  private readonly ccipRing: THREE.Mesh;

  private playerMode: PlayerMode = 'on_foot';
  private cameraMode: CameraMode = 'third_person';
  private characterId: CharacterId = 'male_180';
  private activeAircraftId: AircraftId = 'c130';

  private lastHitReport: HitReport | null = null;
  private toastMessage: string | null = null;
  private toastTimer = 0;

  private worldOriginOffsetX = 0;
  private worldOriginOffsetZ = 0;
  private stoppedAtBaseTimer = 0;

  private animFrameId = 0;
  private lastTimeMs = 0;
  private elapsedTime = 0;
  private footstepAccum = 0;
  private paused = false;
  private sessionMode: 'single' | 'multiplayer' = 'single';
  private mpRole: MpPlayerRole = 'sightseeing';
  private mpDifficulty: MpDifficulty = 'normal';
  private mpTeam: TeamId = 'A';
  private singleTeam: TeamId = 'A';
  private previousCombat = true;
  private fade = 0;
  public get homeTeam(): TeamId {
    return this.sessionMode === 'single' ? this.singleTeam : this.mpTeam;
  }
  private mpHostPilotId: string | null = null;
  private mpHostPlaneId: string | null = null;
  private mpSpectatePlaneId: string | null = null;
  private mpState: MpRoomStateSnapshot | null = null;
  private mpErrorMessage: string | null = null;
  private mpSyncAccum = 0;
  private mpCannonCooldown = 0;
  private mpDownedRemainingSec = 0;
  private mpGunnerYaw = 0;
  private mpGunnerPitch = 0.08;
  private crewStation: CrewStationMode = 'gunner';
  private spTurretYaw = 0;
  private spTurretPitch = 0.02;
  private spCrewCannonCooldown = 0;
  private spCrewSeatActive = false;
  public singleDifficulty: SingleDifficulty = 'normal';
  private sortieCount = 0;
  private airborneSinceLastService = false;
  private totalScore = 0;
  private hitMarkerEvent: HitMarkerEvent | null = null;
  private nextHitMarkerId = 1;
  private scorePopups: ScorePopupItem[] = [];
  private nextScorePopupId = 1;
  private combatShakeImpulse = 0;
  private mpGunnerCooldowns = { missile: 0, bomb: 0, flare: 0 };
  private cachedMpIffMarkers: IffMarkerInfo[] = [];
  private shadowRefreshAccum = 0;
  private prevShadowSnapX = Number.NaN;
  private prevShadowSnapZ = Number.NaN;
  private lastRenderTimeMs = 0;
  private pausedRenderedOnce = false;
  private readonly touchScreen = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  private mpLightGraphics = this.touchScreen;
  private lastCcipWorld: THREE.Vector3 | null = null;
  private lastCcipScreenPos: { x: number; y: number; visible: boolean } | null = null;
  private readonly tmpCockpitPos = new THREE.Vector3();
  private readonly tmpCockpitQuat = new THREE.Quaternion();
  private onSnapshot?: (snap: EngineSnapshot) => void;

  constructor(container: HTMLElement, onToggleLoadout?: () => void) {
    const isCoarse = this.touchScreen;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !isCoarse,
      powerPreference: 'high-performance',
      logarithmicDepthBuffer: true,
    });
    this.sizeRenderer(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      68,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.22,
      125000
    );

    this.scene.fog = this.fog;

    // 조명 & 절차적 IBL 환경 반사 설정 (PMREM)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.HemisphereLight(0x9dd4ff, 0x5c5344, 2.2));
    const envSky = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x6ea8df, side: THREE.BackSide })
    );
    const envSun = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff3d4 })
    );
    envSun.position.set(8, 12, 7);
    const envGround = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.MeshBasicMaterial({ color: 0x6c7262, side: THREE.DoubleSide })
    );
    envGround.rotation.x = -Math.PI / 2;
    envGround.position.y = -4;
    envScene.add(envSky, envSun, envGround);
    const envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = envRT.texture;
    pmrem.dispose();

    this.mpLightGraphics = isCoarse;
    this.mpRenderer.mobileLightMode = isCoarse;
    this.mpRenderer.group.visible = false;
    this.scene.add(this.mpRenderer.group);
    this.voiceChat = new VoiceChatManager(this.mpClient);
    this.setupMultiplayerHandlers();

    this.sunShadowMapSize = isCoarse ? 1024 : 2048;
    this.hemiLight = new THREE.HemisphereLight(0xd4ecff, 0x4b5340, 1.0);
    this.sunLight = new THREE.DirectionalLight(0xfff4dd, 2.35);
    this.sunLight.position.set(220, 340, 180);
    this.sunLight.target = this.sunTarget;
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.sunShadowMapSize, this.sunShadowMapSize);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 950;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.06;
    const d = 220;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;

    this.skyFillLight = new THREE.DirectionalLight(0x9bc9ff, 0.45);
    this.skyFillLight.position.set(-180, 140, -160);
    this.scene.add(this.hemiLight, this.sunLight, this.sunTarget, this.skyFillLight);

    this.weatherParticles = new WeatherParticles(isCoarse);

    this.scene.add(this.world.skyDome);
    this.gate.visible = false;
    this.world.worldGroup.add(this.gate, this.visitors);
    this.scene.add(this.world.worldGroup);
    this.scene.add(this.ballistics.group);
    this.scene.add(this.flightEffects.effectsGroup);
    this.scene.add(this.groundService.root);
    this.scene.add(this.combat.group);
    this.scene.add(this.cockpitRig.root);
    this.scene.add(this.weatherParticles.group);

    // CCIP 지상 조준 링
    this.ccipRing = new THREE.Mesh(
      new THREE.RingGeometry(18, 25, 32),
      new THREE.MeshBasicMaterial({
        color: 0x22ff88,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.ccipRing.rotation.x = -Math.PI / 2;
    this.ccipRing.visible = false;
    this.scene.add(this.ccipRing);

    // 14종 항공기 생성 & 주기장 배치
    const assemblies: Record<ClassicSlot, BaseAircraftAssembly> = {
      b52: new B52Assembly(),
      c130: new C130Assembly(),
      sr71: new SR71Assembly(),
      ju88: new Ju88Assembly(),
      f80: new F80Assembly(),
      b25: new B25Assembly(),
      b17: new B17Assembly(),
      p51d: new P51DAssembly(),
      f86: new F86Assembly(),
      f16: new F16Assembly(),
      f15: new F15Assembly(),
      f22: new F22Assembly(),
      a10: new A10Assembly(),
      b2: new B2Assembly(),
    };

    for (const id of AIRCRAFT_ORDER) {
      const rt = this.createAircraft(assemblies[id]);
      this.southernFleet.set(id, rt);
      this.scene.add(rt.assembly.root);
      this.park(rt);
    }

    // 플레이어 한국 공군 캐릭터
    this.playerRig = new CharacterRig(CHARACTER_PRESETS[this.characterId]);
    this.playerRig.root.position.copy(this.characterCtrl.position);
    this.scene.add(this.playerRig.root);

    // 비교용 동료 공군 NPC 3명 (나머지 신장·성별 조합을 스케일 비교판 옆에 배치)
    this.spawnScaleNpcCrew();

    // 입력 매니저 연결
    this.input = new InputManager(this.renderer.domElement, {
      onFirstGesture: () => this.sound.unlock(),
      onSelectCharacter: (cid) => this.setCharacter(cid),
      onToggleLoadout,
      onEscortCommand: (cmd) => this.setEscortCommand(cmd),
      onTogglePause: () => this.togglePause(),
    });

    window.addEventListener('resize', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    this.applyEnvironment(this.envCycle.state, this.characterCtrl.position);
    this.world.updateEnvironment(this.envCycle.state, this.camera.position, 0, 0);
    this.showToast('주기장에서 1.3m / 1.8m 공군으로 기체 안팎을 걷고 [F]로 탑승하세요!', 5.0);
  }

  private spawnScaleNpcCrew(): void {
    const npcSpots: Array<[number, number, number]> = [
      [-69.2, 0, 178.5],
      [-67.2, 0, 178.3],
      [-61.5, 0, 178.0],
    ];
    let idx = 0;
    for (const id of CHARACTER_ORDER) {
      if (id === this.characterId) continue;
      const rig = new CharacterRig(CHARACTER_PRESETS[id]);
      const spot = npcSpots[idx % npcSpots.length];
      rig.root.position.set(
        spot[0] + this.worldOriginOffsetX,
        spot[1],
        spot[2] + this.worldOriginOffsetZ
      );
      rig.root.rotation.y = Math.PI * 0.88;
      this.world.worldGroup.add(rig.root);
      this.npcRigs.push({ presetId: id, rig });
      idx++;
    }
  }

  private refreshNpcCrewVisibility(): void {
    // 플레이어 캐릭터가 바뀌어도 항상 다른 프리셋이 보이도록 동기화
    const remaining = CHARACTER_ORDER.filter((id) => id !== this.characterId);
    for (let i = 0; i < this.npcRigs.length && i < remaining.length; i++) {
      const targetId = remaining[i];
      this.npcRigs[i].presetId = targetId;
      this.npcRigs[i].rig.applyPreset(CHARACTER_PRESETS[targetId]);
    }
  }

  public start(onSnapshot: (snap: EngineSnapshot) => void): void {
    this.onSnapshot = onSnapshot;
    this.lastTimeMs = performance.now();
    this.lastRenderTimeMs = this.lastTimeMs;
    const tick = (now: number) => {
      this.animFrameId = requestAnimationFrame(tick);
      if (this.paused) {
        if (!this.pausedRenderedOnce) {
          this.renderer.render(this.scene, this.camera);
          this.pausedRenderedOnce = true;
        }
        return;
      }
      if (now - this.lastRenderTimeMs < (this.touchScreen && this.mpLightGraphics ? 32 : 15.5)) {
        return;
      }
      this.lastRenderTimeMs = now;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
      this.lastTimeMs = now;
      this.step(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.animFrameId = requestAnimationFrame(tick);
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public setPaused(nextPaused: boolean): void {
    if (this.paused === nextPaused) return;
    this.paused = nextPaused;
    this.pausedRenderedOnce = false;
    this.sound.setPaused(nextPaused);
    if (nextPaused) {
      if (document.pointerLockElement === this.renderer.domElement) {
        try {
          document.exitPointerLock?.();
        } catch {
          // ignore
        }
      }
      this.input.resetHeldControls();
      this.showToast('⏸ 시뮬레이션 일시정지 ([P]로 재개)', 2.4);
    } else {
      this.lastTimeMs = performance.now();
      this.lastRenderTimeMs = this.lastTimeMs;
      this.input.resetHeldControls();
      this.showToast('▶ 시뮬레이션 재개', 1.8);
    }
    this.emitSnapshot(0);
  }

  public togglePause(): void {
    this.setPaused(!this.paused);
  }

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    this.voiceChat.stopAll();
    this.mpClient.disconnect();
    this.mpRenderer.clear();
    this.input.dispose();
    this.groundService.dispose();
    this.weatherParticles.dispose();
    this.renderer.dispose();
  }

  public chooseCourse(course: Course | null): void {
    if (this.beforeTour) {
      const saved = this.beforeTour;
      this.beforeTour = null;
      this.combat.setCombatEnabled(saved.combat);
      this.envCycle.setTimeOfDay(saved.time);
      this.envCycle.setWeather(saved.weather, true);
      this.envCycle.setAutoWeather(saved.auto);
    }
    this.club.start(course);
    this.gate.visible = false;
    if (course === 'tour' && this.sessionMode === 'single') {
      this.beforeTour = { combat: this.combat.combatEnabled, time: this.envCycle.getTimeOfDay(),
        auto: this.envCycle.isAutoWeatherEnabled(), weather: this.envCycle.getWeather() };
      this.combat.setCombatEnabled(false);
      this.envCycle.setTimeOfDay(17.65);
      this.envCycle.setAutoWeather(false);
      this.envCycle.setWeather('clear',true);
    }
    if (course && this.playerMode === 'on_foot') this.showToast('기체를 고른 뒤 활주로에서 이륙하세요.',3);
  }

  public toggleTakeoffAssist(): void {
    if (this.singleDifficulty !== 'easy' || this.playerMode !== 'piloting' || this.sessionMode !== 'single') return;
    this.autoTakeoff = !this.autoTakeoff;
    this.showToast(this.autoTakeoff ? '자동 이륙 중 · 고도 60m에서 직접 조종' : '자동 이륙 해제',2);
  }

  // The other base only needs static displays. Share GLB buffers and textures with
  // the interactive fleet. Do not duplicate interiors, simulations or audio.
  private createAircraft(assembly: BaseAircraftAssembly): AircraftRuntime {
    const spec = assembly.spec;
    const defaultWeapon = WEAPONS[spec.defaultWeaponId];
    assembly.mountWeapons(defaultWeapon, defaultWeapon.maxCount);
    return {
      id: spec.id, assembly, physics: new SimcadeFlightModel(),
      equippedWeaponId: defaultWeapon.id, ammoRemaining: defaultWeapon.maxCount,
      fuelPct: 100, needsBaseService: false, bayOpenTarget: 1, bayOpenAnim: 1, gearAnim: 1,
    };
  }

  private fleet(team: TeamId) {
    if (team === 'A') return this.southernFleet;
    if (!this.northernFleet.size) {
      for (const slot of NORTH_ORDER) {
        const assembly = new NorthernAssembly(slot, this.combat.modelCache);
        this.northernFleet.set(slot, this.createAircraft(assembly));
      }
    }
    return this.northernFleet;
  }

  private updateVisitingApron(focus: THREE.Vector3): void {
    const other = this.homeTeam === 'A' ? 'B' : 'A';
    const b = BASES[other];
    const nearby = Math.hypot(focus.x - this.worldOriginOffsetX - b.x,
      focus.z - this.worldOriginOffsetZ - b.z) < 5400;
    if (!nearby) {
      if (this.visitors.children.length) this.visitors.clear();
      return;
    }
    if (this.visitors.children.length) return;
    // The inactive fleet is detached when far away. Reuse its existing models,
    // including late-loading meshes, and keep scenery coordinates independent of rebasing.
    for (const rt of this.fleet(other).values()) {
      const p = parking(other, rt.assembly.spec);
      const assembly = rt.assembly;
      assembly.setGearDeployed(1);
      assembly.setBayOpen(0);
      assembly.setThrottle(0, false, 0);
      assembly.root.position.set(p.x, 0, p.z);
      assembly.root.rotation.set(0, p.yaw, 0);
      this.visitors.add(assembly.root);
    }
  }

  private park(rt: AircraftRuntime): void {
    const stand = parking(this.homeTeam, rt.assembly.spec);
    const pos = new THREE.Vector3(stand.x + this.worldOriginOffsetX, 0, stand.z + this.worldOriginOffsetZ);
    rt.physics.reset(pos, stand.yaw, true);
    rt.physics.bayOpen = true;
    rt.bayOpenAnim = rt.gearAnim = rt.bayOpenTarget = 1;
    rt.assembly.setBayOpen(1);
    rt.assembly.setGearDeployed(1);
    rt.assembly.root.position.copy(pos);
    rt.assembly.root.rotation.set(0, stand.yaw, 0);
    rt.assembly.root.updateMatrixWorld(true);
  }

  private arriveOnFoot(): void {
    const point = apronPoint(this.homeTeam, -68, 196);
    const c = this.characterCtrl;
    c.position.set(point.x + this.worldOriginOffsetX, 0, point.z + this.worldOriginOffsetZ);
    c.yaw = BASES[this.homeTeam].yaw + 0.08;
    c.pitch = 0.04;
    c.velocityY = c.currentSpeedMps = 0;
    c.currentAircraftId = c.nearbyAircraftId = null;
    c.currentIsInterior = false;
    c.isGrounded = true;
    this.playerMode = 'on_foot';
    this.cameraMode = 'third_person';
    this.playerRig.root.visible = true;
    this.playerRig.root.position.copy(c.position);
    this.cameraRig.snap();
    this.input.resetHeldControls();
    this.input.touchThrottle = null;
    this.sound.updateEngine(false, this.activeAircraftId, 0, false);
  }

  private walkCamera() {
    return this.playerMode === 'on_foot' && this.homeTeam === 'B' && this.characterCtrl.currentAircraftId
      ? 'first_person' : this.cameraMode;
  }

  private moveToHome(): void {
    if (!this.aircrafts.has(this.activeAircraftId)) this.activeAircraftId = 'c130';
    this.chooseCourse(null);
    this.autoTakeoff = false;
    this.autoLand.cancel();
    this.aiPilot.cancel();
    this.groundService.cancel();
    this.sound.updateServiceAudio(false);
    this.stoppedAtBaseTimer = 0;
    this.spCrewSeatActive = false;
    this.visitors.clear();
    const inactive = this.homeTeam === 'A' ? this.northernFleet : this.southernFleet;
    for (const rt of inactive.values()) {
      if (rt.assembly instanceof NorthernAssembly) rt.assembly.setExploring(false);
      rt.assembly.root.removeFromParent();
    }
    this.world.setHomeTeam(this.homeTeam);
    for (const rt of this.aircrafts.values()) {
      if (!rt.assembly.root.parent) this.scene.add(rt.assembly.root);
      this.park(rt);
    }
    this.arriveOnFoot();
  }

  public selectTeam(team: TeamId): void {
    if (this.sessionMode !== 'single' || this.playerMode !== 'on_foot' || this.singleTeam === team) return;
    if (this.groundService.isActive()) {
      this.showToast('보급을 마친 뒤 연합을 변경할 수 있습니다.', 2);
      return;
    }
    this.singleTeam = team;
    this.mpTeam = team;
    this.moveToHome();
    this.resetTeamWorld();
    this.showToast(team + '연합 · ' + BASES[team].label + ' 주기장에 도착했습니다.', 3);
  }

  private resetTeamWorld(): void {
    this.ballistics.clearAll();
    this.flightEffects.clearAll();
    this.world.resetTargets();
    this.combat.reset(this.activeAircraftId, this.homeTeam);
    this.airborneSinceLastService = false;
    this.combat.rebase(this.worldOriginOffsetX, this.worldOriginOffsetZ);
    this.aiPilot.team = this.homeTeam;
  }

  private setupMultiplayerHandlers(): void {
    let restoring = false;
    this.mpClient.setHandlers({
      onWelcome: (_playerId, roomCode, reconnected) => {
        restoring = reconnected;
        this.sessionMode = 'multiplayer';
        this.mpRenderer.group.visible = true;
        this.combat.setCombatEnabled(false);
        this.mpErrorMessage = null;
        this.showToast(
          reconnected
            ? `🔌 방 [${roomCode}] 재접속! 기존 기체 제어권을 복구했습니다.`
            : `🌐 방 [${roomCode}] 입장 완료 (기지 구경 또는 출격 가능)`,
          3.4
        );
      },
      onState: (state) => {
        const myPid = this.mpClient.playerId;
        const me = myPid ? state.players.find((p) => p.playerId === myPid) : undefined;
        const myPlane = myPid ? state.planes.find((pl) => pl.ownerPlayerId === myPid) : undefined;
        const prevDowned = this.mpDownedRemainingSec;

        if (me) {
          const changeBase = !this.mpState || this.mpTeam !== me.team;
          this.mpTeam = me.team;
          if (changeBase || (restoring && me.role === 'sightseeing')) this.moveToHome();
          if (restoring && me.role === 'pilot' && myPlane) {
            this.activeAircraftId = me.aircraftId;
            const rt = this.aircrafts.get(me.aircraftId)!;
            this.playerMode = 'piloting';
            this.playerRig.root.visible = false;
            this.autoLand.cancel();
            this.autoTakeoff = false;
            this.input.resetHeldControls();
            this.input.touchThrottle = null;
            rt.physics.restoreFlight(myPlane, this.worldOriginOffsetX, this.worldOriginOffsetZ);
            rt.bayOpenTarget = 0;
            rt.physics.bayOpen = false;
            rt.physics.easyAssist = me.difficulty === 'easy';
            rt.physics.autoLevelAssist = me.difficulty !== 'pro';
            this.cameraRig.snap();
          }
          restoring = false;
          this.mpDifficulty = me.difficulty;
          this.mpRole = me.role;
          this.mpHostPilotId = me.hostPilotId;
          this.mpHostPlaneId = me.hostPlaneId;
          this.mpDownedRemainingSec = myPlane?.downedSec ?? me.downedSec ?? 0;

          if (me.role === 'gunner' && this.playerMode === 'piloting') {
            this.playerMode = 'on_foot';
            this.playerRig.root.visible = false;
          }
          // 20초 정비 완료 직후 기지 활주로/주기장 위치 복구
          if (me.role === 'pilot' && myPlane && prevDowned > 0 && myPlane.downedSec === 0) {
            const rt = this.aircrafts.get(this.activeAircraftId);
            if (rt) {
              const respawnPos = new THREE.Vector3(
                myPlane.x + this.worldOriginOffsetX,
                myPlane.y,
                myPlane.z + this.worldOriginOffsetZ
              );
              rt.physics.reset(respawnPos, myPlane.yaw, myPlane.onGround, myPlane.speedMps);
              rt.fuelPct = 100;
              const w = WEAPONS[rt.equippedWeaponId];
              rt.ammoRemaining = w.maxCount;
              rt.assembly.mountWeapons(w, w.maxCount);
            }
          }
        }
        this.mpState = state;
        if (!state.config.voiceEnabled && this.voiceChat.enabled) this.voiceChat.stopAll();
        if (this.voiceChat.enabled) {
          void this.voiceChat.syncPeers(myPid, this.mpTeam, state.players);
        }
      },
      onEvent: (ev) => this.handleMpEvent(ev),
      onRtcSignal: (fromId, _channel, signal) => {
        void this.voiceChat.handleSignal(fromId, signal);
      },
      onError: (msg) => {
        if (!this.mpClient.roomCode && this.mpState) this.exitMultiplayerToSingle();
        this.mpErrorMessage = msg;
        this.showToast(`⚠ ${msg}`, 3.5);
      },
      onConnectionChange: (connected) => {
        if (!connected && this.sessionMode === 'multiplayer' && this.mpClient.roomCode) {
          if (!this.mpErrorMessage) this.showToast('서버 연결이 끊겨 자동으로 재접속하고 있습니다.', 3.4);
          this.mpErrorMessage = '재접속 중입니다. 90초 동안 자리를 유지합니다.';
        }
      },
    });
  }

  private handleMpEvent(ev: MpEventPayload): void {
    const worldPos = new THREE.Vector3(
      ev.x + this.worldOriginOffsetX,
      ev.y,
      ev.z + this.worldOriginOffsetZ
    );
    const dist = worldPos.distanceTo(this.camera.position);
    const myPid = this.mpClient.playerId;

    if (ev.kind === 'cannon') {
      if (ev.actorPlayerId && ev.actorPlayerId === myPid) return;
      this.mpRenderer.spawnTracer(
        ev.team ?? 'A',
        worldPos,
        new THREE.Vector3(ev.vx ?? 0, ev.vy ?? 0, ev.vz ?? 0)
      );
    } else if (ev.kind === 'explosion') {
      this.ballistics.spawnExplosionEffect(worldPos, ev.radiusM ?? 45);
      this.sound.playExplosionDelayed(dist, ev.radiusM ?? 45);
    } else if (ev.kind === 'shootdown') {
      this.ballistics.spawnExplosionEffect(worldPos, 52);
      if (ev.targetPlayerId && ev.targetPlayerId === myPid) {
        this.sound.playPlayerCrash();
      } else {
        this.sound.playAircraftShootdown(dist, ev.team === this.mpTeam);
      }
    } else if (ev.kind === 'hit') {
      if (ev.targetPlayerId === myPid) {
        this.sound.playHitImpact();
      }
    } else if (ev.kind === 'flak') {
      if (ev.targetPlayerId === myPid) {
        this.sound.playFlakBurst(260);
      }
    } else if (ev.kind === 'flare') {
      this.sound.playFlarePop();
    } else if (ev.kind === 'missile') {
      if (ev.targetPlayerId === myPid) {
        this.sound.playRwrBeep(true);
        this.showToast('⚠ 적 공대공/지대공 미사일 접근! [X] 플레어 회피!', 2.6);
      }
    } else if (ev.kind === 'toast' && ev.text) {
      if (!ev.targetPlayerId || ev.targetPlayerId === myPid) {
        this.showToast(ev.text, 3.2);
      }
    }
  }

  public enterMultiplayerMode(): void {
    if (this.sessionMode === 'single') {
      this.chooseCourse(null);
      this.previousCombat = this.combat.combatEnabled;
      this.mpTeam = this.singleTeam;
    }
    this.aiPilot.cancel();
    this.spCrewSeatActive = false;
    this.sessionMode = 'multiplayer';
    this.mpRole = 'sightseeing';
    this.mpHostPlaneId = null;
    this.crewStation = 'gunner';
    this.mpErrorMessage = null;
    this.mpRenderer.group.visible = true;
    this.combat.setCombatEnabled(false);
    this.showToast('🌐 멀티플레이 대기 중 · 기지를 자유롭게 둘러보세요.', 3.0);
  }

  public exitMultiplayerToSingle(): void {
    this.voiceChat.stopAll();
    this.mpClient.disconnect();
    this.mpRenderer.clear();
    this.mpRenderer.group.visible = false;
    this.mpState = null;
    this.mpRole = 'sightseeing';
    this.mpHostPilotId = null;
    this.mpHostPlaneId = null;
    this.crewStation = 'gunner';
    this.mpSpectatePlaneId = null;
    this.mpDownedRemainingSec = 0;
    this.mpErrorMessage = null;
    this.sessionMode = 'single';
    this.spCrewSeatActive = false;
    this.mpTeam = this.singleTeam;
    this.moveToHome();
    this.resetTeamWorld();
    this.combat.setCombatEnabled(this.previousCombat);
    this.applySingleDifficultyToPhysics();
    this.showToast('싱글플레이 · ' + this.homeTeam + '연합으로 복귀했습니다.', 3);
  }

  public async mpCreateRoom(opts: {
    name: string;
    team: TeamId;
    difficulty: MpDifficulty;
    aircraftId: AircraftId;
    config: Partial<MpRoomConfig>;
  }): Promise<void> {
    this.enterMultiplayerMode();
    this.mpDifficulty = opts.difficulty;
    this.mpErrorMessage = null;
    try {
      await this.mpClient.createRoom(opts);
    } catch (err) {
      this.mpErrorMessage = err instanceof Error ? err.message : '방 생성 실패';
    }
  }

  public async mpJoinRoom(opts: {
    inviteKey?: string;
    roomCode: string;
    name: string;
    team: TeamId;
    difficulty: MpDifficulty;
    aircraftId: AircraftId;
  }): Promise<void> {
    this.enterMultiplayerMode();
    this.mpDifficulty = opts.difficulty;
    this.mpErrorMessage = null;
    try {
      await this.mpClient.joinRoom(opts);
    } catch (err) {
      this.mpErrorMessage = err instanceof Error ? err.message : '방 참가 실패';
    }
  }

  public mpUpdateConfig(config: Partial<MpRoomConfig>): void {
    this.mpClient.updateConfig(config);
  }

  public mpStartMatch(): void {
    this.mpClient.startMatch();
  }

  public mpLaunchSortie(
    aircraftId: AircraftId,
    difficulty: MpDifficulty,
    airStart = false
  ): void {
    if (this.sessionMode !== 'multiplayer') this.enterMultiplayerMode();
    this.autoLand.cancel();
    this.autoTakeoff = false;
    this.mpDifficulty = difficulty;
    if (!this.mpState) {
      this.showToast('먼저 멀티플레이 방에 입장하세요.', 2);
      return;
    }
    this.groundService.cancel();
    this.mpRole = 'pilot';
    this.club.start(this.club.course);
    this.mpHostPilotId = null;
    this.mpHostPlaneId = null;
    this.mpSpectatePlaneId = null;
    this.mpDownedRemainingSec = 0;

    const rt = this.aircrafts.get(aircraftId)!;
    const base = BASES[this.mpTeam];
    const slot = this.mpState.players.filter(p => p.team === this.mpTeam).findIndex(p => p.playerId === this.mpClient.playerId);
    const lane = departure(this.mpTeam, slot, airStart);
    const alt = airStart ? 540 : 0;
    const startSpeed = airStart ? rt.assembly.spec.physics.maxSpeedMps * 0.65 : 0;
    const startPos = new THREE.Vector3(
      lane.x + this.worldOriginOffsetX,
      alt,
      lane.z + this.worldOriginOffsetZ
    );
    this.input.resetHeldControls();
    this.input.touchThrottle = null;
    this.cameraRig.snap();

    rt.physics.reset(startPos, base.yaw, !airStart, startSpeed);
    rt.physics.gearDeployed = !airStart;
    rt.physics.bayOpen = false;
    rt.bayOpenTarget = 0;
    rt.physics.easyAssist = difficulty === 'easy';
    rt.physics.autoLevelAssist = difficulty !== 'pro';
    rt.fuelPct = 100;
    const w = WEAPONS[rt.equippedWeaponId];
    rt.ammoRemaining = w.maxCount;
    rt.assembly.mountWeapons(w, w.maxCount);

    this.activeAircraftId = aircraftId;
    this.playerMode = 'piloting';
    this.playerRig.root.visible = false;
    this.cameraRig.resetLookOffset();
    this.mpClient.launchSortie({ team: this.mpTeam, aircraftId, difficulty, airStart });
  }

  public mpJoinAsGunner(hostPilotId: string, difficulty = this.mpDifficulty): void {
    this.mpJoinPlaneAsGunner(`p_${hostPilotId}`, difficulty, hostPilotId);
  }

  public mpJoinPlaneAsGunner(
    hostPlaneId: string,
    difficulty = this.mpDifficulty,
    hostPilotId: string | null = null
  ): void {
    if (this.sessionMode !== 'multiplayer') return;
    this.autoLand.cancel();
    this.mpDifficulty = difficulty;
    this.mpRole = 'gunner';
    this.mpHostPilotId = hostPilotId;
    this.mpHostPlaneId = hostPlaneId;
    this.mpSpectatePlaneId = null;
    this.crewStation = 'gunner';
    this.mpGunnerYaw = 0;
    this.mpGunnerPitch = 0.02;
    this.playerMode = 'on_foot';
    this.cameraMode = 'first_person';
    this.playerRig.root.visible = false;
    this.sound.updateEngine(false, this.activeAircraftId, 0, false);
    this.mpClient.joinAsGunner({ hostPlaneId, difficulty });
  }

  public mpLaunchAiCrewGunner(aircraftId: AircraftId, difficulty = this.mpDifficulty): void {
    if (this.sessionMode !== 'multiplayer') this.enterMultiplayerMode();
    this.autoLand.cancel();
    this.mpDifficulty = difficulty;
    this.mpRole = 'gunner';
    this.mpHostPilotId = null;
    this.mpHostPlaneId = this.mpClient.playerId ? `ai_crew_${this.mpClient.playerId}` : null;
    this.mpSpectatePlaneId = null;
    this.crewStation = 'gunner';
    this.mpGunnerYaw = 0;
    this.mpGunnerPitch = 0.02;
    this.playerMode = 'on_foot';
    this.cameraMode = 'first_person';
    this.playerRig.root.visible = false;
    this.sound.updateEngine(false, this.activeAircraftId, 0, false);
    this.mpClient.joinAsGunner({ spawnAiAircraftId: aircraftId, difficulty });
    this.showToast(
      `🤖 AI 조종 ${this.aircrafts.get(aircraftId)!.assembly.spec.shortName} 사수·폭격석 탑승! [K] 포탑↔하방 CCIP 전환`,
      3.4
    );
  }

  public mpReturnToSightseeing(): void {
    if (this.sessionMode !== 'multiplayer') return;
    this.autoLand.cancel();
    this.moveToHome();
    this.mpRole = 'sightseeing';
    this.mpHostPilotId = null;
    this.mpHostPlaneId = null;
    this.crewStation = 'gunner';
    this.mpSpectatePlaneId = null;
    this.mpDownedRemainingSec = 0;
    this.playerMode = 'on_foot';
    this.cameraMode = 'third_person';
    this.playerRig.root.visible = true;
    this.mpClient.returnToSightseeing();
  }

  public mpSetWingmanCommand(cmd: MpWingmanCommand): void {
    this.mpClient.sendWingmanCommand(cmd);
    const label = cmd === 'escort' ? '호위(따라와)' : cmd === 'attack' ? '공격' : '기지 방어';
    this.showToast(`📡 내 AI 윙맨 명령: ${label}`, 2.0);
  }

  public mpCycleSpectate(): void {
    if (!this.mpState) return;
    const candidates = this.mpState.planes.filter(
      (pl) => pl.team === this.mpTeam && pl.ownerPlayerId !== this.mpClient.playerId && pl.downedSec <= 0
    );
    if (candidates.length === 0) {
      this.mpSpectatePlaneId = null;
      this.showToast('관전 가능한 비행 중인 아군 기체가 없습니다.', 2.0);
      return;
    }
    const idx = candidates.findIndex((c) => c.id === this.mpSpectatePlaneId);
    const next = candidates[(idx + 1) % candidates.length];
    this.mpSpectatePlaneId = next.id;
    this.showToast(`👁 관전 중: ${next.ownerName} (${next.shortName})`, 2.2);
  }

  public async mpToggleVoice(): Promise<void> {
    if (!this.mpState?.config.voiceEnabled) return;
    const next = !this.voiceChat.enabled;
    await this.voiceChat.setEnabled(
      next,
      this.mpClient.playerId,
      this.mpTeam,
      this.mpState?.players ?? []
    );
    this.showToast(this.voiceChat.statusText, 2.8);
  }

  public mpToggleMuteVoice(): void {
    this.voiceChat.setMuted(!this.voiceChat.muted);
    this.showToast(this.voiceChat.muted ? '🔇 무전 마이크 음소거' : '🎙 무전 마이크 켜짐', 1.8);
  }

  public setMobileLightGraphics(on: boolean): void {
    this.mpLightGraphics = on;
    this.mpRenderer.mobileLightMode = on;
    this.handleResize();
    this.renderer.shadowMap.needsUpdate = true;
    this.showToast(
      on ? '⚡ 경량 그래픽 ON (그림자 해제 · 해상도/원거리 LOD 절감)' : '💻 고품질 그래픽 ON',
      2.2
    );
  }

  private getActiveMpGunnerPlaneId(): string | null {
    if (this.mpHostPlaneId) return this.mpHostPlaneId;
    if (this.mpHostPilotId) return `p_${this.mpHostPilotId}`;
    return null;
  }

  public mpGunnerFire(kind: 'cannon' | 'missile' | 'bomb' | 'flare'): void {
    const planeId = this.getActiveMpGunnerPlaneId();
    if (this.sessionMode !== 'multiplayer' || this.mpRole !== 'gunner' || !planeId) return;
    if (this.mpDownedRemainingSec > 0) {
      this.showToast('🔧 긴급 정비 중에는 무장을 발사할 수 없습니다.', 1.8);
      return;
    }
    const tr = this.mpRenderer.getInterpolatedTransform(planeId);
    if (!tr) return;
    const localOffset = getCrewStationLocalPos(tr.aircraftId, this.crewStation);
    const muzzleWorld = tr.position
      .clone()
      .add(new THREE.Vector3(...localOffset).applyQuaternion(tr.quaternion));
    const logicalPos = {
      x: muzzleWorld.x - this.worldOriginOffsetX,
      y: muzzleWorld.y,
      z: muzzleWorld.z - this.worldOriginOffsetZ,
    };
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const aimDir = this.applyEasyAimAssist(logicalPos, camDir, true);

    if (kind === 'flare') {
      this.mpClient.sendDeployFlare(logicalPos);
      this.mpGunnerCooldowns.flare = 2.0;
      this.sound.playFlarePop();
    } else if (kind === 'missile') {
      this.mpClient.sendFireMissile(logicalPos, aimDir, undefined, true);
      this.mpGunnerCooldowns.missile = 2.5;
      this.sound.playMissileLaunch();
    } else if (kind === 'bomb') {
      const hostSpec = AIRCRAFT_SPECS[tr.aircraftId as AircraftId];
      const hostWeapon = hostSpec ? WEAPONS[hostSpec.defaultWeaponId] : WEAPONS.mk82;
      const ccip = predictCCIP(tr.position, tr.velocity, hostWeapon, 0);
      const impactX = ccip ? ccip.x - this.worldOriginOffsetX : tr.position.x - this.worldOriginOffsetX;
      const impactZ = ccip ? ccip.z - this.worldOriginOffsetZ : tr.position.z - this.worldOriginOffsetZ;
      this.mpClient.sendDropBomb({ x: impactX, y: 0, z: impactZ }, 280, 145, true);
      this.mpGunnerCooldowns.bomb = 1.0;
      this.sound.playBombRelease();
    } else {
      this.mpClient.sendFireCannon(logicalPos, aimDir, true);
      const tracerStart = muzzleWorld
        .clone()
        .addScaledVector(new THREE.Vector3(aimDir.x, aimDir.y, aimDir.z), 2.5);
      this.mpRenderer.spawnTracer(
        this.mpTeam,
        tracerStart,
        new THREE.Vector3(aimDir.x, aimDir.y, aimDir.z).multiplyScalar(860)
      );
      const profile =
        this.crewStation === 'tail_gunner' && tr.aircraftId === 'b52' ? 'vulcan' : 'autocannon';
      this.sound.playCannonShot(true, profile);
    }
  }

  private applyEasyAimAssist(
    originLogical: { x: number; y: number; z: number },
    rawDir: THREE.Vector3,
    isEasyOrGunner: boolean
  ): { x: number; y: number; z: number } {
    if (!isEasyOrGunner || !this.mpState) {
      return { x: rawDir.x, y: rawDir.y, z: rawDir.z };
    }
    let bestDir: THREE.Vector3 | null = null;
    let bestDot = 0.92;
    for (const pl of this.mpState.planes) {
      if (pl.team === this.mpTeam || pl.downedSec > 0) continue;
      const to = new THREE.Vector3(
        pl.x - originLogical.x,
        pl.y - originLogical.y,
        pl.z - originLogical.z
      );
      const dist = to.length();
      if (dist > 1700 || dist < 15) continue;
      to.divideScalar(dist);
      const dot = to.dot(rawDir);
      if (dot > bestDot) {
        bestDot = dot;
        bestDir = to;
      }
    }
    if (bestDir) return { x: bestDir.x, y: bestDir.y, z: bestDir.z };
    return { x: rawDir.x, y: rawDir.y, z: rawDir.z };
  }

  public setWeather(weather: WeatherType): void {
    this.envCycle.setWeather(weather);
    this.showToast(`기상 고정: ${WEATHER_LABELS[weather]} (자동 변화 OFF)`, 2.5);
  }

  public toggleAutoWeather(): void {
    const enabled = this.envCycle.toggleAutoWeather();
    const curLabel = WEATHER_LABELS[this.envCycle.getWeather()];
    this.showToast(
      enabled
        ? '날씨 자동 랜덤 변화 ON (약 1.3~2.8분 간격)'
        : `날씨 자동 변화 OFF (${curLabel} 유지)`,
      2.6
    );
  }

  public cycleTimePreset(): void {
    const p = this.envCycle.cycleNextTimePreset();
    const snap = this.envCycle.getSnapshot();
    this.showToast(`시간대 이동: ${p.label} (${snap.formattedTime})`, 2.2);
  }

  public toggleTimePaused(): void {
    const paused = this.envCycle.togglePaused();
    this.showToast(
      paused ? '시간 흐름 일시정지' : '밤낮 주기 재개 (실제 30분 = 24시간)',
      2.2
    );
  }

  private sizeRenderer(w: number, h: number) {
    const ratio = drawingRatio(w, h, window.devicePixelRatio, this.touchScreen, this.mpLightGraphics);
    this.renderer.setDrawingBufferSize(w, h, ratio);
  }

  private handleResize = (): void => {
    const parent = this.renderer.domElement.parentElement;
    if (!parent) return;
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.sizeRenderer(w, h);
    this.pausedRenderedOnce = false;
  };

  private updateTurretAngles(
    yaw: number,
    pitch: number,
    lookDeltaX: number,
    lookDeltaY: number,
    aircraftId: string
  ): { yaw: number; pitch: number } {
    const station = getGunnerStation(aircraftId);
    let nextYaw = yaw - lookDeltaX * 0.004;
    let nextPitch = pitch - lookDeltaY * 0.003;

    if (this.crewStation === 'bombardier') {
      nextYaw = THREE.MathUtils.clamp(nextYaw, -0.85, 0.85);
      nextPitch = THREE.MathUtils.clamp(nextPitch, -1.42, -0.18);
    } else if (this.crewStation === 'tail_gunner') {
      const relYaw = THREE.MathUtils.clamp(wrapAngleRad(nextYaw - Math.PI), -1.25, 1.25);
      nextYaw = Math.PI + relYaw;
      nextPitch = THREE.MathUtils.clamp(nextPitch, -0.55, 0.85);
    } else {
      if (this.cameraMode === 'first_person' && station.yawLimitRad !== null) {
        nextYaw = THREE.MathUtils.clamp(nextYaw, -station.yawLimitRad, station.yawLimitRad);
      }
      const pitchMin = this.cameraMode === 'first_person' ? station.pitchMinRad : -0.75;
      const pitchMax = this.cameraMode === 'first_person' ? station.pitchMaxRad : 0.95;
      nextPitch = THREE.MathUtils.clamp(nextPitch, pitchMin, pitchMax);
    }
    return { yaw: nextYaw, pitch: nextPitch };
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'first_person' ? 'third_person' : 'first_person';
    this.cameraRig.resetLookOffset();
    const isCrewView =
      (this.sessionMode === 'multiplayer' && this.mpRole === 'gunner') ||
      (this.sessionMode === 'single' &&
        this.playerMode === 'piloting' &&
        this.spCrewSeatActive &&
        (this.aiPilot.isActive() || this.autoLand.isActive()));
    if (isCrewView) {
      if (
        (this.crewStation === 'bombardier' || this.crewStation === 'tail_gunner') &&
        this.cameraMode === 'third_person'
      ) {
        this.crewStation = 'gunner';
      }
      if (this.sessionMode === 'multiplayer') {
        this.mpGunnerYaw = 0;
        this.mpGunnerPitch = this.cameraMode === 'first_person' ? 0.02 : 0.08;
      } else {
        this.spTurretYaw = 0;
        this.spTurretPitch = this.cameraMode === 'first_person' ? 0.02 : 0.08;
      }
      this.showToast(
        this.cameraMode === 'first_person'
          ? '👁 동승 1인칭 포탑/부조종 시점 전환'
          : '👁 동승 3인칭 후방 추적 시점 전환',
        2.0
      );
    }
  }

  public setCrewStation(mode: CrewStationMode): void {
    this.crewStation = mode;
    if (mode === 'bombardier' || mode === 'tail_gunner') {
      this.cameraMode = 'first_person';
    }
    const initYaw = mode === 'tail_gunner' ? Math.PI : 0;
    const initPitch = mode === 'bombardier' ? -0.82 : 0.02;
    if (this.sessionMode === 'multiplayer') {
      this.mpGunnerYaw = initYaw;
      this.mpGunnerPitch = initPitch;
    } else {
      this.spTurretYaw = initYaw;
      this.spTurretPitch = initPitch;
    }
    const refId =
      this.sessionMode === 'multiplayer'
        ? this.mpRenderer.getInterpolatedTransform(this.getActiveMpGunnerPlaneId() ?? '')?.aircraftId ?? this.activeAircraftId
        : this.activeAircraftId;
    const label = getCrewStationLabel(refId, mode);
    this.showToast(
      mode === 'bombardier'
        ? `💣 ${label} ([Space] 투하 · 드래그 조준)`
        : mode === 'tail_gunner'
        ? `🔫 ${label} (후방 엄호 · [J]/[Space] 사격)`
        : `🎯 ${label} (드래그 조준 · [J]/[Space] 포탑 사격)`,
      2.6
    );
  }

  public toggleCrewStation(): void {
    const refId =
      this.sessionMode === 'multiplayer'
        ? this.mpRenderer.getInterpolatedTransform(this.getActiveMpGunnerPlaneId() ?? '')?.aircraftId ?? this.activeAircraftId
        : this.activeAircraftId;
    const cycle = getCrewStationCycle(refId);
    const idx = cycle.indexOf(this.crewStation);
    const next = cycle[(idx + 1) % cycle.length];
    this.setCrewStation(next);
  }

  public toggleSingleAiPilot(aircraftId?: AircraftId): void {
    if (this.sessionMode === 'multiplayer') return;

    // 자동 착륙 중에는 착륙을 취소하지 않고 조종석 ↔ 사수석 시점만 전환 (후방 엄호 가능)
    if (this.autoLand.isActive() && (!aircraftId || aircraftId === this.activeAircraftId)) {
      if (this.spCrewSeatActive) {
        this.spCrewSeatActive = false;
        this.crewStation = 'gunner';
        this.cameraRig.resetLookOffset();
        this.showToast('✈ 조종석 시점 복귀 (자동 착륙 유지 중 · [L]로 해제)', 2.4);
      } else {
        this.spCrewSeatActive = true;
        const st = getGunnerStation(this.activeAircraftId);
        this.setCrewStation(st.tailTurretLocalPos ? 'tail_gunner' : 'gunner');
        this.cameraMode = 'first_person';
        this.showToast(
          `🛬 자동 착륙 유지 · ${getCrewStationLabel(this.activeAircraftId, this.crewStation)}! 추격 적기를 엄호하세요 ([K] 좌석 · [H] 조종석)`,
          3.8
        );
      }
      return;
    }

    if (this.aiPilot.isActive() && (!aircraftId || aircraftId === this.activeAircraftId)) {
      this.aiPilot.cancel();
      this.spCrewSeatActive = false;
      this.crewStation = 'gunner';
      this.cameraRig.resetLookOffset();
      this.showToast('✈ 수동 직접 조종 모드로 복귀했습니다!', 2.4);
      return;
    }

    const targetId = aircraftId ?? this.activeAircraftId;
    if (this.playerMode !== 'piloting' || this.activeAircraftId !== targetId) {
      this.prepareRunwayTakeoff(targetId);
      if (this.activeAircraftId !== targetId || this.playerMode !== 'piloting') return;
    }
    this.autoLand.cancel();
    if (this.groundService.getAircraftId() === targetId) {
      this.groundService.cancel();
      this.sound.updateServiceAudio(false);
    }
    const rt = this.aircrafts.get(targetId)!;
    const defaultMission: AiPilotMission = this.combat.combatEnabled ? 'strike' : 'range';
    this.aiPilot.start(
      defaultMission,
      rt.physics.position,
      this.worldOriginOffsetX,
      this.worldOriginOffsetZ
    );
    this.spCrewSeatActive = true;
    this.crewStation = 'gunner';
    this.cameraMode = 'first_person';
    this.spTurretYaw = 0;
    this.spTurretPitch = 0.02;
    this.showToast(
      `🤖 AI 조종사 이양 (${getCrewStationLabel(targetId, 'gunner')})! [K] 좌석 전환 · [H] 직접 조종 복귀`,
      3.8
    );
  }

  public setSingleAiMission(mission: AiPilotMission): void {
    const rt = this.aircrafts.get(this.activeAircraftId)!;
    if (this.autoLand.isActive() && this.spCrewSeatActive) {
      this.autoLand.cancel();
      this.aiPilot.start(
        mission,
        rt.physics.position,
        this.worldOriginOffsetX,
        this.worldOriginOffsetZ
      );
      this.showToast(`🤖 자동 착륙 해제 → AI 항로 전환: ${AI_PILOT_MISSION_LABELS[mission]}`, 2.4);
      return;
    }
    if (!this.aiPilot.isActive()) return;
    this.aiPilot.setMission(
      mission,
      rt.physics.position,
      this.worldOriginOffsetX,
      this.worldOriginOffsetZ
    );
    this.showToast(`🤖 AI 항로 변경: ${AI_PILOT_MISSION_LABELS[mission]}`, 2.2);
  }

  public spCrewFire(kind: 'cannon' | 'missile' | 'bomb' | 'flare'): void {
    if (
      this.sessionMode !== 'single' ||
      this.playerMode !== 'piloting' ||
      !this.spCrewSeatActive ||
      (!this.aiPilot.isActive() && !this.autoLand.isActive())
    ) {
      return;
    }
    const rt = this.aircrafts.get(this.activeAircraftId)!;
    const cbs = this.makeCombatCallbacks(rt);
    if (kind === 'flare') {
      this.combat.deployPlayerFlares(
        rt.physics.position,
        rt.physics.quaternion,
        rt.physics.velocity,
        cbs
      );
      return;
    }
    if (kind === 'missile') {
      this.combat.firePlayerA2AMissile(
        rt.physics.position,
        rt.physics.quaternion,
        rt.physics.speedMps,
        cbs
      );
      return;
    }
    if (kind === 'bomb') {
      const weapon = WEAPONS[rt.equippedWeaponId];
      if (rt.physics.onGround && weapon.dropBehavior !== 'recon_scan') {
        this.showToast('AI 이륙 완료 후 공중에서 폭탄을 투하할 수 있습니다!', 2.2);
        return;
      }
      this.ballistics.tryFire(
        0.02,
        true,
        false,
        rt.physics.position,
        rt.physics.velocity,
        rt.physics.quaternion,
        weapon,
        rt.ammoRemaining,
        this.world.targets,
        () => {
          rt.ammoRemaining = Math.max(0, rt.ammoRemaining - 1);
          rt.needsBaseService = true;
          rt.assembly.mountWeapons(weapon, rt.ammoRemaining);
          if (rt.bayOpenTarget < 0.5) {
            rt.bayOpenTarget = 1;
            rt.physics.bayOpen = true;
          }
        },
        (_d, _b, report) => {
          if (report) {
            this.lastHitReport = report;
            if (report.targetName) {
              this.triggerHitMarker('kill', 250, `${report.targetName} 직격!`);
            }
            this.showToast(`${report.weaponName}: ${report.targetName ?? '스캔 완료'}`, 3.0);
          }
        },
        (isRecon) => {
          if (isRecon) this.sound.playReconShutter();
          else this.sound.playBombRelease();
        }
      );
      return;
    }
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const profile =
      this.crewStation === 'tail_gunner' && rt.id === 'b52' ? 'vulcan' : 'autocannon';
    this.combat.firePlayerTurretAim(
      this.camera.position,
      dir,
      rt.physics.speedMps,
      cbs,
      profile
    );
    this.combatShakeImpulse = Math.max(this.combatShakeImpulse, 0.08);
  }

  private pushScorePopup(text: string, kind: 'hit' | 'kill' | 'bonus'): void {
    this.scorePopups.push({
      id: this.nextScorePopupId++,
      text,
      kind,
      createdAtMs: Date.now(),
    });
    while (this.scorePopups.length > 4) {
      this.scorePopups.shift();
    }
  }

  private triggerHitMarker(kind: 'hit' | 'kill', scoreDelta = 0, label?: string): void {
    this.hitMarkerEvent = {
      id: this.nextHitMarkerId++,
      kind,
      timestampMs: Date.now(),
    };
    this.sound.playHitMarker(kind === 'kill');
    if (scoreDelta > 0) {
      const mult = this.singleDifficulty === 'expert' ? 1.5 : 1.0;
      const pts = Math.round(scoreDelta * mult);
      this.totalScore += pts;
      this.pushScorePopup(label ? `+${pts} ${label}` : `+${pts}`, kind === 'kill' ? 'kill' : 'hit');
    }
  }

  private applySingleDifficultyToPhysics(): void {
    this.combat.setDifficulty(this.singleDifficulty);
    for (const rt of this.aircrafts.values()) {
      rt.physics.easyAssist = this.singleDifficulty === 'easy';
      rt.physics.autoLevelAssist = this.singleDifficulty !== 'expert';
    }
  }

  public setSingleDifficulty(diff: SingleDifficulty): void {
    this.singleDifficulty = diff;
    if (this.sessionMode === 'single') {
      this.applySingleDifficultyToPhysics();
    }
    const labelMap: Record<SingleDifficulty, string> = {
      easy: '🐣 쉬움 (자동수평 · 조준보조 · 피격 62%)',
      normal: '🦅 보통 (균형 심케이드)',
      expert: '🎖 전문 (수동 자세제어 · 적 화력 강화 · 점수 1.5x)',
    };
    this.showToast(`난이도: ${labelMap[diff]}`, 2.6);
  }

  public cycleSingleDifficulty(): void {
    const order: SingleDifficulty[] = ['easy', 'normal', 'expert'];
    const next = order[(order.indexOf(this.singleDifficulty) + 1) % order.length];
    this.setSingleDifficulty(next);
  }

  public showToast(msg: string, sec = 3.2): void {
    this.toastMessage = msg;
    this.toastTimer = sec;
  }

  public setCharacter(id: CharacterId): void {
    this.characterId = id;
    const preset = CHARACTER_PRESETS[id];
    this.playerRig.applyPreset(preset);
    this.playerRig.setHelmet(this.playerRig.isHelmetEnabled(), preset);
    this.refreshNpcCrewVisibility();
    this.showToast(`캐릭터 변경: ${preset.label} (눈높이 ${preset.eyeHeightM}m)`, 2.5);
  }

  public toggleHelmet(): void {
    const preset = CHARACTER_PRESETS[this.characterId];
    const next = !this.playerRig.isHelmetEnabled();
    this.playerRig.setHelmet(next, preset);
    this.showToast(next ? '비행 헬멧 착용' : '비행 헬멧 벗음', 2.0);
  }

  public selectWeapon(aircraftId: AircraftId, weaponId: string): void {
    const rt = this.aircrafts.get(aircraftId);
    const w = WEAPONS[weaponId];
    if (!rt || !w || w.aircraftId !== aircraftId) return;
    if (this.groundService.getAircraftId() === aircraftId) {
      this.groundService.cancel();
      this.sound.updateServiceAudio(false);
    }
    rt.equippedWeaponId = w.id;
    rt.ammoRemaining = w.maxCount;
    rt.assembly.mountWeapons(w, w.maxCount);
    this.showToast(`${this.aircrafts.get(aircraftId)!.assembly.spec.shortName} 무장 장착: ${w.name}`, 3.0);
  }

  public reloadWeapons(): void {
    const rt = this.aircrafts.get(this.activeAircraftId);
    if (!rt) return;
    const w = WEAPONS[rt.equippedWeaponId];
    rt.ammoRemaining = w.maxCount;
    rt.assembly.mountWeapons(w, w.maxCount);
    this.showToast(`${w.shortName} 재보급 완료`, 2.2);
  }

  public teleportNearAircraft(id: AircraftId): void {
    this.autoLand.cancel();
    if (this.playerMode === 'piloting') {
      this.disembarkOrReset();
      if (this.playerMode === 'piloting') return;
    }
    const rt = this.aircrafts.get(id);
    if (!rt) return;
    if (this.activeAircraftId !== id) {
      this.combat.applyPlayerAircraftStats(id, true);
      if (this.combat.combatEnabled && this.combat.eraPreset === 'auto') {
        this.combat.rebuildSquadsForEra();
      }
    }
    this.activeAircraftId = id;
    const spec = rt.assembly.spec;
    rt.assembly.root.updateMatrixWorld(true);
    const bp = new THREE.Vector3(...spec.boardingPointLocal).applyMatrix4(rt.assembly.root.matrixWorld);

    // 기체별 기수·사다리·화물 램프가 한눈에 들어오는 깔끔한 관찰/탑승 접근 위치
    const localOffset =
      this.homeTeam === 'B' ? new THREE.Vector3(0, 0, 2.7) :
      id === 'b52'
        ? new THREE.Vector3(-5.8, 0, 4.2)
        : id === 'sr71'
        ? new THREE.Vector3(-4.2, 0, 2.2)
        : id === 'ju88'
        ? new THREE.Vector3(-3.8, 0, 3.6)
        : id === 'f80' ||
          id === 'p51d' ||
          id === 'f86' ||
          id === 'f16' ||
          id === 'f15' ||
          id === 'f22' ||
          id === 'a10'
        ? new THREE.Vector3(-3.3, 0, 2.8)
        : id === 'b2'
        ? new THREE.Vector3(-4.2, 0, 3.2)
        : id === 'b25'
        ? new THREE.Vector3(-4.5, 0, 3.8)
        : id === 'b17'
        ? new THREE.Vector3(-6.2, 0, 4.8)
        : new THREE.Vector3(-2.6, 0, 4.8);
    const worldSpot = localOffset.clampLength(0, spec.boardingRadiusM * .86)
      .applyQuaternion(rt.physics.quaternion).add(bp);
    this.cameraRig.snap();

    this.characterCtrl.position.set(worldSpot.x, 0, worldSpot.z);
    this.characterCtrl.currentSpeedMps = 0;
    this.characterCtrl.velocityY = 0;
    this.characterCtrl.yaw = Math.atan2(worldSpot.x - bp.x, worldSpot.z - bp.z);
    this.characterCtrl.pitch = 0.08;
    rt.bayOpenTarget = 1;
    this.showToast(spec.shortName + ' 탑승 구역으로 이동했습니다. ' +
      (spec.walkableSurfaces.length ? '내부로 걸어 들어가 보세요!' : 'F 또는 탑승을 누르세요.'), 3.2);
  }

  public prepareRunwayTakeoff(id: AircraftId): void {
    if (this.sessionMode === 'multiplayer') {
      this.mpLaunchSortie(id, this.mpDifficulty, false);
      return;
    }
    if (this.playerMode === 'piloting') {
      const current = this.aircrafts.get(this.activeAircraftId)!;
      if (!current.physics.onGround || current.physics.speedMps > 2.2) {
        this.showToast('기체가 정지한 뒤 활주로 이동을 선택하세요.', 2);
        return;
      }
    }
    if (this.groundService.getAircraftId() === id || this.combat.isPlayerDowned()) {
      this.showToast('정비가 끝나면 출발할 수 있습니다.', 2);
      return;
    }
    this.aiPilot.cancel();
    this.spCrewSeatActive = false;
    this.autoLand.cancel();
    const rt = this.aircrafts.get(id);
    if (!rt) return;
    for (const other of this.aircrafts.values()) {
      if (other === rt || !other.physics.onGround) continue;
      const p = other.physics.position;
      if (!onRunway(this.homeTeam, p.x - this.worldOriginOffsetX, p.z - this.worldOriginOffsetZ)) continue;
      if (this.groundService.getAircraftId() === other.id) {
        this.showToast('활주로에서 보급 중입니다. 잠시 기다려 주세요.', 2);
        return;
      }
      this.park(other);
    }
    const spec = rt.assembly.spec;
    const b = BASES[this.homeTeam];
    const runwayStart = new THREE.Vector3(b.x + this.worldOriginOffsetX, 0, b.spawnZ + this.worldOriginOffsetZ);
    rt.physics.reset(runwayStart, b.yaw, true);
    rt.assembly.root.position.copy(runwayStart);
    rt.assembly.root.quaternion.copy(rt.physics.quaternion);
    rt.assembly.root.updateMatrixWorld(true);
    this.cameraRig.snap();
    this.input.resetHeldControls();
    this.fade = 1;
    const keepClosed = this.homeTeam === 'B' ||
      id === 'sr71' ||
      id === 'ju88' ||
      id === 'f80' ||
      id === 'b25' ||
      id === 'b17' ||
      id === 'p51d' ||
      id === 'f86' ||
      id === 'f16' ||
      id === 'f15' ||
      id === 'f22' ||
      id === 'a10' ||
      id === 'b2';
    rt.physics.bayOpen = !keepClosed;
    rt.bayOpenTarget = keepClosed ? 0 : 1;
    rt.gearAnim = 1;
    this.stoppedAtBaseTimer = 0;
    this.enterCockpit(id);
    this.showToast(spec.shortName + ' · ' + this.homeTeam + '연합 활주로 정렬 완료. 출력을 올려요!', 3);
  }

  public returnAllToBase(): void {
    this.resetSimulation();
  }

  public resetSimulation(): void {
    this.setPaused(false);
    this.aiPilot.cancel();
    this.spCrewSeatActive = false;
    this.crewStation = 'gunner';
    this.autoLand.cancel();
    this.groundService.cancel();
    this.sound.updateServiceAudio(false);
    this.stoppedAtBaseTimer = 0;
    this.ballistics.clearAll();
    this.flightEffects.clearAll();
    this.chooseCourse(null);
    this.envCycle.reset();
    this.worldOriginOffsetX = 0;
    this.worldOriginOffsetZ = 0;
    this.world.resetWorldOriginAndTargets();

    for (const rt of this.aircrafts.values()) {
      const spec = rt.assembly.spec;
      this.park(rt);
      rt.physics.autoLevelAssist = true;
      rt.fuelPct = 100;
      rt.needsBaseService = false;
      rt.equippedWeaponId = spec.defaultWeaponId;
      const defaultWeapon = WEAPONS[spec.defaultWeaponId];
      rt.ammoRemaining = defaultWeapon.maxCount;

      rt.assembly.mountWeapons(defaultWeapon, defaultWeapon.maxCount);
    }

    this.activeAircraftId = 'c130';
    this.characterId = 'male_180';
    const preset = CHARACTER_PRESETS.male_180;
    this.playerRig.applyPreset(preset);
    this.playerRig.setHelmet(true, preset);
    this.refreshNpcCrewVisibility();

    this.input.runToggle = false;
    this.input.arcadePitchInvert = false;
    this.input.touchThrottle = null;

    this.playerMode = 'on_foot';
    this.cameraMode = 'third_person';
    this.playerRig.root.visible = true;
    this.arriveOnFoot();
    this.lastHitReport = null;
    this.sortieCount = 0;
    this.airborneSinceLastService = false;
    this.totalScore = 0;
    this.hitMarkerEvent = null;
    this.scorePopups = [];
    this.combatShakeImpulse = 0;
    this.resetTeamWorld();
    this.applySingleDifficultyToPhysics();
    this.sound.updateEngine(false, this.activeAircraftId, 0, false);
    this.showToast('전체 초기화 완료: 모든 기체·무장·표적·원점이 초기 상태로 복원되었습니다.', 3.2);
  }

  public toggleCombatMode(): void {
    this.combat.setCombatEnabled(!this.combat.combatEnabled);
    this.showToast(
      this.combat.combatEnabled
        ? '⚔ 공중전 / 방공망 교전 모드 ON (아군 호위기 4 · 적군 편대 7)'
        : '🕊 평화 모드 ON (교전 중지 · 비행/폭격 연습)',
      3.0
    );
  }

  public cycleCombatEra(): void {
    const order: CombatEraPreset[] = ['auto', 'ww2', 'korean', 'modern', 'mixed'];
    const labels: Record<CombatEraPreset, string> = {
      auto: '시대 자동(기종 연동)',
      ww2: '2차대전(4v7)',
      korean: '6·25 제트(2v7)',
      modern: '현대(5v7)',
      mixed: '전시대 혼합(14종)',
    };
    const next = order[(order.indexOf(this.combat.eraPreset) + 1) % order.length];
    this.combat.setEraPreset(next);
    this.showToast(`편대 시대 프리셋: ${labels[next]}`, 2.6);
  }

  public setEscortCommand(cmd: EscortCommand): void {
    this.combat.setEscortCommand(cmd);
    this.showToast(`📡 아군 호위기 명령: ${getEscortCommandLabel(cmd)}`, 2.2);
  }

  public fireA2AMissileAction(): void {
    if (this.playerMode !== 'piloting') return;
    const rt = this.aircrafts.get(this.activeAircraftId)!;
    this.combat.firePlayerA2AMissile(
      rt.physics.position,
      rt.physics.quaternion,
      rt.physics.speedMps,
      this.makeCombatCallbacks(rt)
    );
  }

  public deployFlareAction(): void {
    if (this.playerMode !== 'piloting') return;
    const rt = this.aircrafts.get(this.activeAircraftId)!;
    this.combat.deployPlayerFlares(
      rt.physics.position,
      rt.physics.quaternion,
      rt.physics.velocity,
      this.makeCombatCallbacks(rt)
    );
  }

  public cycleTargetAction(): void {
    const rt = this.aircrafts.get(this.activeAircraftId)!;
    this.combat.cycleLockedTarget(rt.physics.position, this.makeCombatCallbacks(rt));
  }

  private makeCombatCallbacks(activeRt: AircraftRuntime): CombatStepCallbacks {
    return {
      onExplosion: (pos, blastRadiusM, _isBaseHit, suppressSound) => {
        this.ballistics.spawnExplosionEffect(pos, blastRadiusM);
        if (!suppressSound) {
          const dist = pos.distanceTo(this.camera.position);
          this.sound.playExplosionDelayed(dist, blastRadiusM);
        }
      },
      onDamageEnemyBase: (targetId, dmg) => {
        const dest = this.world.damageEnemyBaseTarget(targetId, dmg);
        this.world.syncTargetVisuals();
        return dest;
      },
      onPlayerDowned: (pos) => {
        this.autoLand.cancel();
        this.spCrewSeatActive = false;
        const groundedPos = new THREE.Vector3(pos.x, 0, pos.z);
        activeRt.physics.reset(groundedPos, activeRt.physics.getYawRad(), true, 0);
        activeRt.physics.throttle = 0;
        activeRt.physics.actualThrottle = 0;
        activeRt.assembly.root.position.copy(groundedPos);
      },
      onPlayerRecovered: () => {
        activeRt.fuelPct = 100;
        const w = WEAPONS[activeRt.equippedWeaponId];
        activeRt.ammoRemaining = w.maxCount;
        activeRt.assembly.mountWeapons(w, w.maxCount);
      },
      onToast: (msg, sec = 2.6) => this.showToast(msg, sec),
      onPlayCannon: (rapid, profile) => this.sound.playCannonShot(rapid, profile),
      onPlayMissileLaunch: () => this.sound.playMissileLaunch(),
      onPlayFlare: () => this.sound.playFlarePop(),
      onPlayFlak: (dist) => this.sound.playFlakBurst(dist),
      onPlayRwr: (urgent) => this.sound.playRwrBeep(urgent),
      onPlayHit: () => {
        this.combatShakeImpulse = Math.max(this.combatShakeImpulse, 0.45);
        this.sound.playHitImpact();
      },
      onPlayKill: () => this.sound.playKillConfirm(),
      onPlayerHitEnemy: (targetName, isKill, scoreDelta) => {
        this.triggerHitMarker(
          isKill ? 'kill' : 'hit',
          scoreDelta,
          isKill ? `${targetName} 격파!` : undefined
        );
        if (isKill) {
          this.combatShakeImpulse = Math.max(this.combatShakeImpulse, 0.35);
        }
      },
      onPlayShootdown: (pos, isFriendly) => {
        const dist = pos.distanceTo(this.camera.position);
        this.sound.playAircraftShootdown(dist, isFriendly);
      },
      onPlayPlayerCrash: () => this.sound.playPlayerCrash(),
      onPlayFlyby: (isProp, speedMps) => this.sound.playJetFlyby(isProp, speedMps),
    };
  }

  public boardInPlace(): void {
    const id = this.characterCtrl.nearbyAircraftId;
    if (id && this.sessionMode === 'single' && this.playerMode === 'on_foot') this.enterCockpit(id);
  }

  public enterCockpit(id: AircraftId): void {
    if (this.sessionMode === 'multiplayer') {
      this.mpLaunchSortie(id, this.mpDifficulty, false);
      return;
    }
    const rt = this.aircrafts.get(id);
    if (!rt) return;
    if (this.activeAircraftId !== id) {
      this.combat.applyPlayerAircraftStats(id, true);
      if (this.combat.combatEnabled && this.combat.eraPreset === 'auto') {
        this.combat.rebuildSquadsForEra();
      }
    }
    this.activeAircraftId = id;
    this.autoTakeoff = false;
    this.club.start(this.club.course);
    if (rt.assembly instanceof NorthernAssembly) {
      rt.bayOpenTarget = 0;
      rt.physics.bayOpen = false;
    }
    this.playerMode = 'piloting';
    this.playerRig.root.visible = false;
    this.cameraRig.resetLookOffset();
    this.input.touchThrottle = null;
    this.applySingleDifficultyToPhysics();
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (this.cameraMode === 'bomb_cam') {
      this.cameraMode = 'third_person';
    }
    this.showToast(`${rt.assembly.spec.shortName} 조종석 탑승! [B] 문/폭탄창 · [V] 1인칭/3인칭 · [Space] 투하`, 3.5);
  }

  public disembarkOrReset(): void {
    if (this.playerMode !== 'piloting') return;
    const rt = this.aircrafts.get(this.activeAircraftId)!;

    if (!rt.physics.onGround || rt.physics.speedMps > 12) {
      this.showToast('지상에서 속도를 40 km/h 이하로 감속한 뒤 하차하세요! (또는 [L] 자동 착륙)', 3.0);
      return;
    }

    if (this.sessionMode === 'multiplayer') {
      this.mpReturnToSightseeing();
      return;
    }

    this.aiPilot.cancel();
    this.spCrewSeatActive = false;
    this.crewStation = 'gunner';
    this.autoLand.cancel();

    rt.physics.throttle = 0;
    rt.physics.speedMps = 0;
    rt.bayOpenTarget = 1;
    this.playerMode = 'on_foot';
    this.cameraMode = 'third_person';
    this.playerRig.root.visible = true;
    this.sound.updateEngine(false, this.activeAircraftId, 0, false);

    // 기체 탑승 출입구/내부에 하차
    const spec = rt.assembly.spec;
    const exitPt = new THREE.Vector3(...spec.disembarkLocal).applyMatrix4(rt.assembly.root.matrixWorld);
    this.characterCtrl.position.set(exitPt.x, 0, exitPt.z);
    this.characterCtrl.velocityY = 0;
    this.characterCtrl.yaw = rt.physics.getYawRad();
    this.autoTakeoff = false;
    this.showToast(`${spec.shortName} 에서 하차했습니다.`, 2.5);
  }

  public toggleAutoLand(): void {
    if (this.playerMode !== 'piloting') {
      this.showToast('비행기에 탑승한 뒤 [L] 또는 자동 착륙 버튼을 누르세요.', 2.4);
      return;
    }
    const rt = this.aircrafts.get(this.activeAircraftId)!;
    if (this.autoLand.isActive()) {
      this.autoLand.cancel();
      this.spCrewSeatActive = false;
      this.crewStation = 'gunner';
      this.cameraRig.resetLookOffset();
      this.showToast('자동 착륙 해제 — 수동 조종으로 전환되었습니다.', 2.4);
      return;
    }
    const wasInCrew = this.spCrewSeatActive && this.aiPilot.isActive();
    this.aiPilot.cancel();
    if (this.groundService.getAircraftId() === rt.id) {
      this.groundService.cancel();
      this.sound.updateServiceAudio(false);
    }
    const { runwayName } = this.autoLand.start(
      rt.physics.position,
      this.worldOriginOffsetX,
      this.worldOriginOffsetZ,
      rt.assembly.spec,
      rt.physics.onGround,
      this.homeTeam
    );
    if (!rt.physics.onGround) {
      rt.bayOpenTarget = 0;
      rt.physics.bayOpen = false;
    }
    if (wasInCrew) {
      this.spCrewSeatActive = true;
      const st = getGunnerStation(rt.id);
      if (st.tailTurretLocalPos) {
        this.setCrewStation('tail_gunner');
      }
      this.showToast(
        `🛬 자동 착륙 시작 (${runwayName}) — 사수석 유지! 귀환 중 후방 엄호 가능!`,
        3.8
      );
    } else {
      this.spCrewSeatActive = false;
      this.showToast(
        `✈ 자동 착륙 시작 (${runwayName}) — [H]로 사수석 이동 시 귀환 중 후방 엄호 가능!`,
        3.8
      );
    }
  }

  public toggleAutoLevel(): void {
    const rt = this.aircrafts.get(this.activeAircraftId);
    if (!rt) return;
    rt.physics.autoLevelAssist = !rt.physics.autoLevelAssist;
    this.showToast(
      rt.physics.autoLevelAssist ? '자동 수평 보조 ON (심케이드)' : '자동 수평 보조 OFF (자유 기동)',
      2.4
    );
  }

  private startGroundService(rt: AircraftRuntime): void {
    const weapon = WEAPONS[rt.equippedWeaponId];
    this.stoppedAtBaseTimer = 0;
    rt.physics.throttle = 0;
    rt.physics.speedMps = 0;
    if (rt.id === 'b52' || rt.id === 'c130') {
      rt.bayOpenTarget = 1;
      rt.physics.bayOpen = true;
    }
    this.groundService.start(
      rt.id,
      rt.physics.position,
      rt.physics.getYawRad(),
      weapon,
      rt.ammoRemaining,
      rt.fuelPct
    );
    this.showToast(
      `⛽ ${rt.assembly.spec.shortName} 기지 정비 시작 — 유조차 · 무장 카트 · 공군 요원이 출동했습니다!`,
      3.6
    );
  }

  public requestGroundService(aircraftId?: AircraftId): void {
    const targetId =
      aircraftId ??
      (this.playerMode === 'piloting'
        ? this.activeAircraftId
        : this.characterCtrl.nearbyAircraftId ?? this.activeAircraftId);
    const rt = this.aircrafts.get(targetId);
    if (!rt) return;

    if (this.groundService.isActive()) {
      const busyId = this.groundService.getAircraftId();
      const label = busyId ? this.aircrafts.get(busyId)!.assembly.spec.shortName : '항공기';
      this.showToast(`현재 ${label} 급유 · 재무장 작업이 진행 중입니다.`, 2.4);
      return;
    }
    if (!rt.physics.onGround || rt.physics.speedMps > 3.5) {
      this.showToast('기지 활주로나 주기장에 완전히 정지한 뒤 요청하세요.', 2.5);
      return;
    }
    const lx = rt.physics.position.x - this.worldOriginOffsetX;
    const lz = rt.physics.position.z - this.worldOriginOffsetZ;
    if (!isInBaseServiceZone(lx, lz, this.homeTeam)) {
      this.showToast('기지(활주로 · 주기장) 구역에서만 지상 급유 · 재무장을 받을 수 있습니다.', 2.6);
      return;
    }
    if (this.autoLand.isActive()) {
      this.autoLand.cancel();
    }
    this.startGroundService(rt);
  }

  private step(dt: number): void {
    this.elapsedTime += dt;
    this.combatShakeImpulse = Math.max(0, this.combatShakeImpulse - dt * 2.6);
    this.mpGunnerCooldowns.missile = Math.max(0, this.mpGunnerCooldowns.missile - dt);
    this.mpGunnerCooldowns.bomb = Math.max(0, this.mpGunnerCooldowns.bomb - dt);
    this.mpGunnerCooldowns.flare = Math.max(0, this.mpGunnerCooldowns.flare - dt);
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastMessage = null;
    }

    const actions = this.input.consumeActions();
    const controls = this.input.sampleControlState(this.playerMode);

    // 1. 공통 액션 처리 (시점 전환 / 폭탄창·램프 개폐 / 기어 / 탑승·하차)
    if (actions.toggleCamera) {
      this.toggleCameraMode();
    }

    if (actions.toggleBombCam) {
      if (this.cameraMode === 'bomb_cam') {
        this.cameraMode = 'third_person';
      } else if (this.ballistics.getBombCamTarget()) {
        this.cameraMode = 'bomb_cam';
      } else {
        this.showToast('폭탄 투하 후 [C] 키나 폭탄캠 버튼을 누르면 탄도를 추적합니다.', 2.5);
      }
    }

    if (actions.toggleBay) {
      const targetId =
        this.playerMode === 'piloting'
          ? this.activeAircraftId
          : this.characterCtrl.nearbyAircraftId ?? this.activeAircraftId;
      const rt = this.aircrafts.get(targetId);
      if (rt && !(rt.assembly instanceof NorthernAssembly &&
          (this.playerMode === 'piloting' || this.characterCtrl.currentAircraftId === targetId))) {
        rt.bayOpenTarget = rt.bayOpenTarget > 0.5 ? 0 : 1;
        rt.physics.bayOpen = rt.bayOpenTarget > 0.5;
        this.sound.playBayToggle();
        this.showToast(
          `${rt.assembly.spec.shortName} ${rt.assembly.spec.bayActionLabel}: ${
            rt.bayOpenTarget > 0.5 ? '열림' : '닫힘'
          }`,
          2.0
        );
      }
    }

    if (actions.toggleGear && this.playerMode === 'piloting') {
      const rt = this.aircrafts.get(this.activeAircraftId)!;
      if (rt.physics.onGround) {
        this.showToast('지상에서는 랜딩기어를 접을 수 없습니다.', 2.0);
      } else {
        rt.physics.gearDeployed = !rt.physics.gearDeployed;
        this.sound.playBayToggle();
        this.showToast(rt.physics.gearDeployed ? '착륙장치 전개' : '착륙장치 수납', 2.0);
      }
    }

    if (actions.toggleAutoLand) {
      this.toggleAutoLand();
    }

    if (actions.toggleAiPilot && this.sessionMode === 'single') {
      this.toggleSingleAiPilot();
    }

    if (
      actions.toggleCrewStation &&
      ((this.sessionMode === 'single' &&
        this.playerMode === 'piloting' &&
        this.spCrewSeatActive &&
        (this.aiPilot.isActive() || this.autoLand.isActive())) ||
        (this.sessionMode === 'multiplayer' && this.mpRole === 'gunner'))
    ) {
      this.toggleCrewStation();
    }

    if (actions.boardOrExit) {
      if (this.playerMode === 'on_foot') {
        const near = this.characterCtrl.nearbyAircraftId;
        if (near) {
          const rt = this.aircrafts.get(near)!;
          const stand = parking(this.homeTeam, rt.assembly.spec);
          const p = rt.physics.position;
          const parked = Math.hypot(p.x - this.worldOriginOffsetX - stand.x, p.z - this.worldOriginOffsetZ - stand.z) < 8;
          if (parked) this.prepareRunwayTakeoff(near);
          else this.enterCockpit(near);
        } else {
          this.showToast('기체 입구/화물칸/조종석 근처에서 [F]를 누르면 탑승합니다.', 2.2);
        }
      } else {
        this.disembarkOrReset();
      }
    }

    if (this.playerMode === 'piloting') {
      if (this.sessionMode === 'multiplayer') {
        const activeRtForActions = this.aircrafts.get(this.activeAircraftId)!;
        const logPos = {
          x: activeRtForActions.physics.position.x - this.worldOriginOffsetX,
          y: activeRtForActions.physics.position.y,
          z: activeRtForActions.physics.position.z - this.worldOriginOffsetZ,
        };
        const fwd = new THREE.Vector3(0, 0, -1)
          .applyQuaternion(activeRtForActions.physics.quaternion)
          .normalize();
        if (actions.fireA2AMissile && this.mpDownedRemainingSec <= 0) {
          const aim = this.applyEasyAimAssist(logPos, fwd, this.mpDifficulty === 'easy');
          this.mpClient.sendFireMissile(logPos, aim, undefined, false);
          this.sound.playMissileLaunch();
        }
        if (actions.deployFlare && this.mpDownedRemainingSec <= 0) {
          this.mpClient.sendDeployFlare(logPos);
          this.sound.playFlarePop();
        }
      } else {
        const activeRtForActions = this.aircrafts.get(this.activeAircraftId)!;
        const combatCbs = this.makeCombatCallbacks(activeRtForActions);
        if (actions.fireA2AMissile) {
          this.combat.firePlayerA2AMissile(
            activeRtForActions.physics.position,
            activeRtForActions.physics.quaternion,
            activeRtForActions.physics.speedMps,
            combatCbs
          );
        }
        if (actions.deployFlare) {
          this.combat.deployPlayerFlares(
            activeRtForActions.physics.position,
            activeRtForActions.physics.quaternion,
            activeRtForActions.physics.velocity,
            combatCbs
          );
        }
        if (actions.cycleTarget) {
          this.combat.cycleLockedTarget(activeRtForActions.physics.position, combatCbs);
        }
      }
    }

    // 2. 모든 항공기 애니메이션 및 활성 기체 비행 물리 갱신
    for (const rt of this.aircrafts.values()) {
      const isActivePlane = this.playerMode === 'piloting' && rt.id === this.activeAircraftId;
      if (rt.assembly instanceof NorthernAssembly && this.playerMode !== 'on_foot') rt.assembly.setExploring(false);
      const prevBay = rt.bayOpenAnim;
      const prevGear = rt.gearAnim;
      rt.bayOpenAnim = THREE.MathUtils.lerp(rt.bayOpenAnim, rt.bayOpenTarget, Math.min(1, dt * 3.5));
      rt.gearAnim = THREE.MathUtils.lerp(
        rt.gearAnim,
        rt.physics.gearDeployed ? 1 : 0,
        Math.min(1, dt * 3.5)
      );

      if (isActivePlane || Math.abs(rt.bayOpenAnim - prevBay) > 0.0005) {
        rt.assembly.setBayOpen(rt.bayOpenAnim);
      }
      if (isActivePlane || Math.abs(rt.gearAnim - prevGear) > 0.0005) {
        rt.assembly.setGearDeployed(rt.gearAnim);
      }
      rt.assembly.setGroundStance?.(rt.physics.onGround, rt.physics.speedMps, dt);

      if (isActivePlane) {
        const previousSink = rt.physics.verticalSpeedMps;
        const guided = this.autoLand.isActive() || this.aiPilot.isActive();
        if (guided || rt.physics.position.y > 60 || this.singleDifficulty !== 'easy' || controls.brakeHeld) {
          if (this.autoTakeoff && rt.physics.position.y > 60) this.showToast('이륙 성공! 이제 직접 조종하세요.', 3);
          this.autoTakeoff = false;
        }
        if (this.autoTakeoff) {
          controls.throttleAbsolute = 1;
          controls.pitch = rt.physics.speedMps >= rt.assembly.spec.physics.takeoffSpeedMps && rt.physics.getPitchRad() < .17 ? .7 : 0;
        }
        const wMass = WEAPONS[rt.equippedWeaponId]?.massKg ?? 0;
        const payloadMassKg = rt.ammoRemaining * wMass;
        const throttleCap =
          this.sessionMode === 'multiplayer'
            ? this.mpDownedRemainingSec > 0
              ? 0
              : 1
            : this.combat.getThrottleCap();

        if (this.autoLand.isActive()) {
          const res = this.autoLand.step(
            dt,
            rt.physics,
            rt.assembly.spec,
            this.worldOriginOffsetX,
            this.worldOriginOffsetZ
          );
          if (res.completed) {
            this.fade = 1;
            this.cameraRig.snap();
            this.spCrewSeatActive = false;
            this.crewStation = 'gunner';
            rt.bayOpenTarget = 1;
            rt.physics.bayOpen = true;
            rt.physics.throttle = 0;
            rt.physics.speedMps = 0;
            const wMax = WEAPONS[rt.equippedWeaponId]?.maxCount ?? 0;
            if (rt.needsBaseService || rt.ammoRemaining < wMax || rt.fuelPct < 99) {
              this.startGroundService(rt);
            } else {
              this.showToast(
                `✅ ${rt.assembly.spec.shortName} 자동 착륙 및 원래 주기장 복귀 완료! [F]로 하차할 수 있습니다.`,
                4.2
              );
            }
          }
        } else if (this.sessionMode === 'single' && this.aiPilot.isActive()) {
          this.aiPilot.step(
            dt,
            rt.physics,
            rt.assembly.spec,
            this.worldOriginOffsetX,
            this.worldOriginOffsetZ,
            throttleCap
          );
        } else {
          if (
            (this.sessionMode === 'single' && this.combat.isPlayerDowned()) ||
            (this.sessionMode === 'multiplayer' && this.mpDownedRemainingSec > 0)
          ) {
            controls.throttleAbsolute = 0;
          }
          // The low-altitude assist would lift the plane off the runway during the manual challenge.
          const easy = rt.physics.easyAssist;
          if (this.club.course === 'landing' && this.club.hasDeparted && !rt.physics.onGround) {
            const home = BASES[this.homeTeam];
            const p = rt.physics.position;
            if (Math.abs(p.x-this.worldOriginOffsetX-home.x) < 120 &&
              Math.abs(p.z-this.worldOriginOffsetZ-home.z) < home.halfLength + 800) rt.physics.easyAssist = false;
          }
          rt.physics.step(dt, controls, rt.assembly.spec, payloadMassKg, throttleCap);
          rt.physics.easyAssist = easy;
        }

        const pos = rt.physics.position;
        const ridge = mountainHeight(pos.x - this.worldOriginOffsetX, pos.z - this.worldOriginOffsetZ);
        if (ridge > 0 && pos.y < ridge + 12) {
          pos.y = ridge + 12;
          rt.physics.onGround = false;
        }
        // 비행 중 연료 소모(최저 8% 하한) 및 출격 기록
        const burnRate =
          0.14 + rt.physics.actualThrottle * 0.42 + (rt.physics.afterburner ? 0.48 : 0);
        if (rt.physics.actualThrottle > 0.04 || !rt.physics.onGround) {
          rt.fuelPct = Math.max(8, rt.fuelPct - burnRate * dt);
        }
        if (!rt.physics.onGround && rt.physics.position.y > 8) {
          rt.needsBaseService = true;
          if (rt.physics.position.y > 25) {
            this.airborneSinceLastService = true;
          }
        }
        rt.assembly.root.position.copy(rt.physics.position);
        rt.assembly.root.quaternion.copy(rt.physics.quaternion);
        rt.assembly.setThrottle(rt.physics.actualThrottle, rt.physics.afterburner, dt);
        rt.assembly.setControlSurfaces(controls.pitch, controls.roll, controls.yaw);

        const downed = this.sessionMode === 'single' ? this.combat.isPlayerDowned() : this.mpDownedRemainingSec > 0;
        if (downed) {
          this.autoTakeoff = false;
          this.club.start(this.club.course);
        } else {
          const course = this.club.course;
          const message = this.club.step({ team: this.homeTeam, id: rt.id, x: pos.x - this.worldOriginOffsetX,
            z: pos.z - this.worldOriginOffsetZ, altitude: pos.y, ground: rt.physics.onGround, manual: !guided,
            heading: -rt.physics.getYawRad()*180/Math.PI, sink: previousSink,
            peers: this.mpState?.planes ?? [], playerId: this.mpClient.playerId });
          if (course && !this.club.course) this.chooseCourse(null);
          if (message) this.showToast(message, 4);
        }
        if (rt.physics.consumeTouchdown()) {
          this.sound.playTouchdown();
          this.flightEffects.spawnTouchdownSmoke(rt.physics.position, rt.physics.quaternion, rt.id);
        }
        if (rt.physics.consumeSonicBoom()) {
          this.sound.playSonicBoom();
          this.flightEffects.triggerMachCone();
          this.showToast('⚡ 마하 1.0 음속 돌파 (소닉 붐)!', 2.5);
        }
      } else if (rt.assembly.spec.physics.hasPropellers) {
        // 주기장 프로펠러 아이들 저속 회전(시각적 생동감)
        rt.assembly.setThrottle(0.08, false, dt);
      }
    }

    // 3. 도보 이동 vs 사수 동승 vs 비행 조종 분기
    const activeRt = this.aircrafts.get(this.activeAircraftId)!;
    const preset = CHARACTER_PRESETS[this.characterId];
    const isMpGunner = this.sessionMode === 'multiplayer' && this.mpRole === 'gunner';
    const isSpCrew =
      this.sessionMode === 'single' &&
      this.playerMode === 'piloting' &&
      this.spCrewSeatActive &&
      (this.aiPilot.isActive() || this.autoLand.isActive());

    if (isMpGunner) {
      const planeId = this.getActiveMpGunnerPlaneId();
      const hostTr = planeId ? this.mpRenderer.getInterpolatedTransform(planeId) : null;
      const angled = this.updateTurretAngles(
        this.mpGunnerYaw,
        this.mpGunnerPitch,
        controls.lookDeltaX,
        controls.lookDeltaY,
        hostTr?.aircraftId ?? 'b2'
      );
      this.mpGunnerYaw = angled.yaw;
      this.mpGunnerPitch = angled.pitch;
      this.mpCannonCooldown = Math.max(0, this.mpCannonCooldown - dt);
      if (controls.gunHeld && this.mpCannonCooldown <= 0) {
        this.mpCannonCooldown = 0.09;
        this.mpGunnerFire('cannon');
      }
      if (actions.firePress || controls.fireHeld) {
        if (this.crewStation === 'bombardier' && actions.firePress) {
          this.mpGunnerFire('bomb');
        } else if (this.crewStation !== 'bombardier' && this.mpCannonCooldown <= 0) {
          this.mpCannonCooldown = 0.09;
          this.mpGunnerFire('cannon');
        }
      }
      if (actions.fireA2AMissile) this.mpGunnerFire('missile');
      if (actions.deployFlare) this.mpGunnerFire('flare');
      this.sound.updateEngine(false, this.activeAircraftId, 0, false);
    } else if (this.playerMode === 'on_foot') {
      const surfaceInputs = new Map<
        AircraftId,
        { assembly: BaseAircraftAssembly; bayOpen: boolean; onGround: boolean }
      >();
      for (const [id, rt] of this.aircrafts) {
        surfaceInputs.set(id, {
          assembly: rt.assembly,
          bayOpen: rt.bayOpenAnim > 0.65,
          onGround: rt.physics.onGround,
        });
      }

      this.characterCtrl.update(dt, controls, preset, surfaceInputs);
      if (this.homeTeam === 'B') {
        const slot = this.characterCtrl.currentAircraftId;
        for (const rt of this.aircrafts.values()) {
          if (rt.assembly instanceof NorthernAssembly) rt.assembly.setExploring(rt.id === slot);
        }
        if (slot && this.characterCtrl.currentIsInterior && this.club.explore(slot)) {
          this.showToast('실내 탐험 성공 · 북부기지 ' + this.club.visitedCabins + '/' + NORTH_ORDER.length, 3);
        }
      }
      this.playerRig.root.position.copy(this.characterCtrl.position);
      this.playerRig.root.rotation.y = this.characterCtrl.yaw;
      this.playerRig.setFirstPersonHidden(this.walkCamera() === 'first_person');
      this.playerRig.updateAnimation(
        this.characterCtrl.currentSpeedMps,
        this.characterCtrl.isGrounded,
        this.characterCtrl.isCrouching,
        this.elapsedTime
      );
      if (this.characterCtrl.isGrounded && this.characterCtrl.currentSpeedMps > 1.2) {
        const interval = this.characterCtrl.isSprinting ? 0.23 : 0.42;
        this.footstepAccum += dt;
        if (this.footstepAccum >= interval) {
          this.footstepAccum = 0;
          this.sound.playFootstep(this.characterCtrl.isSprinting);
        }
      } else {
        this.footstepAccum = 0.2;
      }
      this.sound.updateEngine(false, this.activeAircraftId, 0, false);
    } else {
      if (isSpCrew) {
        const angled = this.updateTurretAngles(
          this.spTurretYaw,
          this.spTurretPitch,
          controls.lookDeltaX,
          controls.lookDeltaY,
          activeRt.id
        );
        this.spTurretYaw = angled.yaw;
        this.spTurretPitch = angled.pitch;
        this.spCrewCannonCooldown = Math.max(0, this.spCrewCannonCooldown - dt);
        const crewFireGun =
          controls.gunHeld ||
          (this.crewStation !== 'bombardier' && (actions.firePress || controls.fireHeld));
        if (crewFireGun && this.spCrewCannonCooldown <= 0) {
          this.spCrewCannonCooldown = 0.085;
          this.spCrewFire('cannon');
        }
      } else if (Math.abs(controls.lookDeltaX) > 0.01 || Math.abs(controls.lookDeltaY) > 0.01) {
        // 비행 중 시선 오프셋(마우스/터치 드래그 시)
        this.cameraRig.addPilotingLookDelta(controls.lookDeltaX, controls.lookDeltaY);
      }
      // 캐릭터 위치는 조종 중인 항공기와 동기화
      this.characterCtrl.position.copy(activeRt.physics.position);
      const speedNorm = Math.min(1, activeRt.physics.speedMps / 200);
      const dragNoise =
        !activeRt.physics.onGround
          ? speedNorm *
            ((activeRt.physics.gearDeployed ? 0.35 : 0) +
              (activeRt.physics.bayOpen ? 0.2 : 0) +
              (activeRt.physics.airbrake ? 0.55 : 0))
          : 0;
      this.sound.updateEngine(
        true,
        activeRt.id,
        activeRt.physics.actualThrottle,
        activeRt.physics.afterburner,
        dragNoise,
        activeRt.physics.speedMps,
        this.cameraMode === 'first_person',
        activeRt.physics.onGround
      );
      if (!activeRt.physics.onGround && activeRt.physics.speedMps < activeRt.assembly.spec.physics.stallSpeedMps) {
        this.sound.playStallBeep();
      }

      // 폭격 / 무장 투하 처리 (사수석에서는 폭격수석일 때만 Space 투하, 포탑 좌석에서는 Space=기관총)
      const weapon = WEAPONS[activeRt.equippedWeaponId];
      if (!isSpCrew || this.crewStation === 'bombardier') {
        if ((actions.firePress || controls.fireHeld) && activeRt.physics.onGround && weapon.dropBehavior !== 'recon_scan') {
          if (actions.firePress) {
            this.showToast('이륙 후 공중에서 폭탄을 투하할 수 있습니다!', 2.2);
          }
        } else {
          this.ballistics.tryFire(
            dt,
            actions.firePress,
            controls.fireHeld,
            activeRt.physics.position,
            activeRt.physics.velocity,
            activeRt.physics.quaternion,
            weapon,
            activeRt.ammoRemaining,
            this.world.targets,
            () => {
              activeRt.ammoRemaining = Math.max(0, activeRt.ammoRemaining - 1);
              activeRt.needsBaseService = true;
              activeRt.assembly.mountWeapons(weapon, activeRt.ammoRemaining);
              // 투하 시 폭탄창/램프가 닫혀있으면 자동으로 열어줌
              if (activeRt.bayOpenTarget < 0.5) {
                activeRt.bayOpenTarget = 1;
                activeRt.physics.bayOpen = true;
              }
            },
            (_distM, _blastM, report) => {
              if (report) {
                this.lastHitReport = report;
                if (report.targetName) {
                  this.triggerHitMarker('kill', 250, `${report.targetName} 직격!`);
                }
                this.showToast(`${report.weaponName}: ${report.targetName ?? '스캔 완료'}`, 3.0);
              }
            },
            (isRecon) => {
              if (isRecon) this.sound.playReconShutter();
              else this.sound.playBombRelease();
            }
          );
        }
      }
    }

    // 4. 투사체 및 폭발 업데이트 (싱글 전투 vs 멀티플레이 동기화 분기)
    const playerPos =
      this.playerMode === 'piloting'
        ? activeRt.physics.position
        : this.characterCtrl.position;

    if (this.sessionMode === 'multiplayer') {
      const myPlaneId =
        this.mpRole === 'pilot' && this.mpClient.playerId
          ? `p_${this.mpClient.playerId}`
          : null;
      this.mpRenderer.setHostPlaneId(
        isMpGunner ? this.getActiveMpGunnerPlaneId() : null
      );
      this.mpRenderer.syncPlanes(
        this.mpState?.planes ?? [],
        myPlaneId,
        this.worldOriginOffsetX,
        this.worldOriginOffsetZ
      );
      this.mpRenderer.step(dt, this.camera.position);

      if (this.mpRole === 'pilot') {
        this.mpCannonCooldown = Math.max(0, this.mpCannonCooldown - dt);
        if (controls.gunHeld && this.mpCannonCooldown <= 0 && this.mpDownedRemainingSec <= 0) {
          this.mpCannonCooldown = 0.075;
          const logPos = {
            x: activeRt.physics.position.x - this.worldOriginOffsetX,
            y: activeRt.physics.position.y,
            z: activeRt.physics.position.z - this.worldOriginOffsetZ,
          };
          const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(activeRt.physics.quaternion).normalize();
          const aim = this.applyEasyAimAssist(logPos, fwd, this.mpDifficulty === 'easy');
          this.mpClient.sendFireCannon(logPos, aim, false);
          this.mpRenderer.spawnTracer(
            this.mpTeam,
            activeRt.physics.position.clone().addScaledVector(fwd, 7),
            new THREE.Vector3(aim.x * 880, aim.y * 880, aim.z * 880)
          );
          const profile =
            activeRt.id === 'a10'
              ? 'brrrt'
              : activeRt.id === 'f22' || activeRt.id === 'f16' || activeRt.id === 'f15' || activeRt.id === 'sr71' || activeRt.id === 'b52'
              ? 'vulcan'
              : 'autocannon';
          this.sound.playCannonShot(true, profile);
        }

        this.mpSyncAccum += dt;
        if (this.mpSyncAccum >= 0.05) {
          this.mpSyncAccum = 0;
          this.mpClient.sendPilotState({
            x: activeRt.physics.position.x - this.worldOriginOffsetX,
            y: activeRt.physics.position.y,
            z: activeRt.physics.position.z - this.worldOriginOffsetZ,
            vx: activeRt.physics.velocity.x,
            vy: activeRt.physics.velocity.y,
            vz: activeRt.physics.velocity.z,
            yaw: activeRt.physics.getYawRad(),
            pitch: activeRt.physics.getPitchRad(),
            roll: activeRt.physics.getRollRad(),
            speedMps: activeRt.physics.speedMps,
            throttle: activeRt.physics.actualThrottle,
            afterburner: activeRt.physics.afterburner,
            onGround: activeRt.physics.onGround,
          });
        }
      }
    }

    const combatCallbacks = this.makeCombatCallbacks(activeRt);
    this.ballistics.update(dt, playerPos, this.world.targets, (distM, blastM, report, impactPos) => {
      this.world.syncTargetVisuals();
      this.sound.playExplosionDelayed(distM, blastM);
      if (impactPos) {
        if (this.sessionMode === 'multiplayer' && this.mpRole === 'pilot') {
          this.mpClient.sendDropBomb(
            {
              x: impactPos.x - this.worldOriginOffsetX,
              y: impactPos.y,
              z: impactPos.z - this.worldOriginOffsetZ,
            },
            Math.max(120, blastM * 2.2),
            blastM,
            false
          );
        } else {
          this.combat.applySplashDamageToEnemyEntities(
            impactPos,
            blastM,
            Math.max(120, blastM * 2),
            combatCallbacks
          );
        }
      }
      if (report) {
        this.lastHitReport = report;
        if (report.targetName) {
          this.triggerHitMarker('kill', 250, `${report.targetName} 직격!`);
          this.combatShakeImpulse = Math.max(
            this.combatShakeImpulse,
            distM < 2500 ? 0.42 : 0.16
          );
        }
        const targetLabel = report.targetName
          ? `${report.targetName} (오차 ${report.cepMeters}m)`
          : `지상 착탄 (최근접 표적까지 ${report.cepMeters}m)`;
        this.showToast(`💥 ${report.weaponName} → ${targetLabel}`, 3.8);
      }
    });

    const baseRepairEvents = this.world.stepBaseRepairs(dt, this.elapsedTime);
    for (const startedTarget of baseRepairEvents.started) {
      this.combat.pushBattleEvent('enemy', `🔧 ${startedTarget.name} 파괴 — 적 공병대 복구 시작 (75초)`);
    }
    for (const completedTarget of baseRepairEvents.completed) {
      this.combat.pushBattleEvent('enemy', `✅ ${completedTarget.name} 복구 완료 — 적 기지 재가동!`);
      this.showToast(`⚠ 적 공병대가 [${completedTarget.name}] 복구를 완료했습니다!`, 3.2);
    }

    this.combat.step(
      dt,
      this.playerMode === 'piloting',
      activeRt.id,
      activeRt.physics.position,
      activeRt.physics.velocity,
      activeRt.physics.quaternion,
      activeRt.physics.onGround,
      isSpCrew ? false : Boolean(controls.gunHeld),
      activeRt.physics.speedMps,
      combatCallbacks,
      this.world.isEnemyRunwayDestroyed()
    );

    // 폭탄캠 종료 시 자동 복귀
    if (this.cameraMode === 'bomb_cam' && !this.ballistics.getBombCamTarget()) {
      this.cameraMode = 'third_person';
    }

    // 5-B. 수동 착륙 후 기지 정지 자동 트리거 & 진행 중 급유/재무장 업데이트
    if (
      this.playerMode === 'piloting' &&
      !this.autoLand.isActive() &&
      !this.groundService.isActive()
    ) {
      const lx = activeRt.physics.position.x - this.worldOriginOffsetX;
      const lz = activeRt.physics.position.z - this.worldOriginOffsetZ;
      const maxAmmo = WEAPONS[activeRt.equippedWeaponId]?.maxCount ?? 0;
      const needsReload =
        activeRt.needsBaseService || activeRt.ammoRemaining < maxAmmo || activeRt.fuelPct < 98;
      if (
        needsReload &&
        activeRt.physics.onGround &&
        activeRt.physics.speedMps < 2.2 &&
        activeRt.physics.throttle < 0.15 &&
        isInBaseServiceZone(lx, lz, this.homeTeam)
      ) {
        this.stoppedAtBaseTimer += dt;
        if (this.stoppedAtBaseTimer >= 0.55) {
          this.startGroundService(activeRt);
        }
      } else {
        this.stoppedAtBaseTimer = 0;
      }
    } else {
      this.stoppedAtBaseTimer = 0;
    }

    if (this.groundService.isActive()) {
      const srvId = this.groundService.getAircraftId()!;
      const srvRt = this.aircrafts.get(srvId);
      if (!srvRt || !srvRt.physics.onGround || srvRt.physics.speedMps > 4.5) {
        this.groundService.cancel();
        this.sound.updateServiceAudio(false);
        this.showToast('정비 중단 — 기체 이동으로 지상 정비 요원이 대피했습니다.', 2.6);
      } else {
        const srvWeapon = WEAPONS[srvRt.equippedWeaponId];
        this.groundService.step(dt, this.elapsedTime, {
          onFuelChange: (fuel) => {
            srvRt.fuelPct = fuel;
          },
          onAmmoIncrement: (newAmmo) => {
            srvRt.ammoRemaining = newAmmo;
            srvRt.assembly.mountWeapons(srvWeapon, newAmmo);
            this.sound.playOrdnanceLatch();
          },
          onComplete: () => {
            srvRt.fuelPct = 100;
            srvRt.ammoRemaining = srvWeapon.maxCount;
            srvRt.assembly.mountWeapons(srvWeapon, srvWeapon.maxCount);
            srvRt.needsBaseService = false;
            this.combat.restorePlayerService();
            this.sound.playServiceComplete();
            if (this.airborneSinceLastService) {
              this.airborneSinceLastService = false;
              this.sortieCount += 1;
              const bonus = this.combat.applySortieBonus(this.sortieCount);
              const bonusPts = this.sortieCount >= 2 ? 350 : 200;
              this.totalScore += bonusPts;
              this.pushScorePopup(`+${bonusPts} 출격 #${this.sortieCount} 귀환 보너스!`, 'bonus');
              const reinforceMsg = bonus.reinforcedEscortName
                ? ` · ✈ 호위기 [${bonus.reinforcedEscortName}] 추가 증원!`
                : '';
              this.showToast(
                `🏆 출격 ${this.sortieCount}회 무사 귀환 보너스! (+${bonus.extraMissiles} 미사일 · +${bonus.extraFlares} 플레어${reinforceMsg})`,
                4.8
              );
            } else {
              this.showToast(
                `✅ ${srvRt.assembly.spec.shortName} 급유 · 수리(HP 100%) · ${srvWeapon.shortName} 재장착 완료!`,
                4.2
              );
            }
          },
        });
        this.sound.updateServiceAudio(this.groundService.getPhase() === 'servicing');
      }
    } else {
      this.sound.updateServiceAudio(false);
    }

    // 6. 비행 이펙트(비행운·와류·연기·마하콘) & 부동 원점(Floating Origin) 재기준화
    this.flightEffects.update(
      dt,
      this.playerMode === 'piloting',
      this.activeAircraftId,
      activeRt.physics.position,
      activeRt.physics.quaternion,
      activeRt.physics.position.y,
      activeRt.physics.speedMps,
      activeRt.physics.gLoad,
      activeRt.physics.onGround
    );
    this.rebaseOriginIfNeeded();
    const dest = this.club.destination;
    this.gate.visible = !!dest && this.playerMode === 'piloting' && !this.autoLand.isActive();
    if (dest && this.gate.visible) {
      this.gate.position.set(dest.x, 420, dest.z);
      this.gate.rotation.y = Math.atan2(activeRt.physics.position.x - this.worldOriginOffsetX - dest.x,
        activeRt.physics.position.z - this.worldOriginOffsetZ - dest.z);
    }

    // 7. 카메라 · 밤낮 주기 · 기상 환경 업데이트 (Rebase 이후 좌표 기준)
    const tel = activeRt.physics.getTelemetry(activeRt.assembly.spec);
    const totalShake = this.ballistics.consumeCameraShake() + this.combatShakeImpulse;
    this.cameraRig.update(
      this.camera,
      dt,
      this.playerMode,
      this.walkCamera(),
      this.characterCtrl.position,
      this.characterCtrl.getEyeHeight(preset),
      this.characterCtrl.yaw,
      this.characterCtrl.pitch,
      this.characterCtrl.currentIsInterior,
      activeRt.assembly,
      this.activeAircraftId,
      tel.speedMps,
      this.ballistics,
      totalShake,
      this.characterCtrl.currentSpeedMps,
      this.elapsedTime,
      tel.gLoad,
      tel.onGround,
      tel.stalling,
      tel.afterburner,
      tel.airbrake,
      controls.roll,
      controls.pitch
    );

    const crewShakeX = totalShake > 0 ? (Math.random() - 0.5) * totalShake * 0.65 : 0;
    const crewShakeY = totalShake > 0 ? (Math.random() - 0.5) * totalShake * 0.65 : 0;

    // 싱글플레이 AI 조종/자동착륙 + 인간 사수/테일포탑/폭격수 카메라 덮어쓰기 (폭탄캠 제외)
    if (isSpCrew && this.cameraMode !== 'bomb_cam') {
      if (
        this.crewStation === 'bombardier' ||
        this.crewStation === 'tail_gunner' ||
        this.cameraMode === 'first_person'
      ) {
        const localPos = getCrewStationLocalPos(activeRt.id, this.crewStation);
        const offset = new THREE.Vector3(...localPos).applyQuaternion(activeRt.physics.quaternion);
        this.camera.position.set(
          activeRt.physics.position.x + offset.x + crewShakeX,
          activeRt.physics.position.y + offset.y + crewShakeY,
          activeRt.physics.position.z + offset.z
        );
        const lookQuat = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(this.spTurretPitch, this.spTurretYaw, 0, 'YXZ')
        );
        this.camera.quaternion.copy(activeRt.physics.quaternion).multiply(lookQuat);
        const targetFov = this.crewStation === 'bombardier' ? 66 : 72;
        if (Math.abs(this.camera.fov - targetFov) > 0.01 || Math.abs(this.camera.near - 0.08) > 0.001) {
          this.camera.fov = targetFov;
          this.camera.near = 0.08;
          this.camera.updateProjectionMatrix();
        }
      } else {
        const lookOff = new THREE.Vector3(0, 6.2, 13.5)
          .applyAxisAngle(new THREE.Vector3(1, 0, 0), -this.spTurretPitch)
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.spTurretYaw)
          .applyQuaternion(activeRt.physics.quaternion);
        this.camera.position.copy(activeRt.physics.position).add(lookOff);
        const lookTarget = activeRt.physics.position
          .clone()
          .add(
            new THREE.Vector3(0, 4.0, -24)
              .applyAxisAngle(new THREE.Vector3(1, 0, 0), -this.spTurretPitch)
              .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.spTurretYaw)
              .applyQuaternion(activeRt.physics.quaternion)
          );
        this.camera.lookAt(lookTarget);
        if (Math.abs(this.camera.fov - 62) > 0.01 || Math.abs(this.camera.near - 0.35) > 0.001) {
          this.camera.fov = 62;
          this.camera.near = 0.35;
          this.camera.updateProjectionMatrix();
        }
      }
    }

    // 멀티플레이 동승 사수 또는 20초 정비 중 팀원 관전 카메라 덮어쓰기
    if (this.sessionMode === 'multiplayer') {
      const followId =
        this.mpRole === 'gunner'
          ? this.getActiveMpGunnerPlaneId()
          : this.mpDownedRemainingSec > 0 && this.mpSpectatePlaneId
          ? this.mpSpectatePlaneId
          : null;
      if (followId) {
        const tr = this.mpRenderer.getInterpolatedTransform(followId);
        if (tr) {
          if (this.mpRole === 'gunner') {
            if (
              this.crewStation === 'bombardier' ||
              this.crewStation === 'tail_gunner' ||
              this.cameraMode === 'first_person'
            ) {
              const localPos = getCrewStationLocalPos(tr.aircraftId, this.crewStation);
              const stationOffset = new THREE.Vector3(...localPos).applyQuaternion(tr.quaternion);
              this.camera.position.copy(tr.position).add(stationOffset);
              const lookQuat = new THREE.Quaternion().setFromEuler(
                new THREE.Euler(this.mpGunnerPitch, this.mpGunnerYaw, 0, 'YXZ')
              );
              this.camera.quaternion.copy(tr.quaternion).multiply(lookQuat);
              const targetFov = this.crewStation === 'bombardier' ? 66 : 72;
              if (Math.abs(this.camera.fov - targetFov) > 0.01 || Math.abs(this.camera.near - 0.08) > 0.001) {
                this.camera.fov = targetFov;
                this.camera.near = 0.08;
                this.camera.updateProjectionMatrix();
              }
            } else {
              const lookOff = new THREE.Vector3(0, 6.2, 13.5)
                .applyAxisAngle(new THREE.Vector3(1, 0, 0), -this.mpGunnerPitch)
                .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.mpGunnerYaw)
                .applyQuaternion(tr.quaternion);
              this.camera.position.copy(tr.position).add(lookOff);
              const lookTarget = tr.position
                .clone()
                .add(
                  new THREE.Vector3(0, 4.0, -24)
                    .applyAxisAngle(new THREE.Vector3(1, 0, 0), -this.mpGunnerPitch)
                    .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.mpGunnerYaw)
                    .applyQuaternion(tr.quaternion)
                );
              this.camera.lookAt(lookTarget);
              if (Math.abs(this.camera.fov - 62) > 0.01 || Math.abs(this.camera.near - 0.35) > 0.001) {
                this.camera.fov = 62;
                this.camera.near = 0.35;
                this.camera.updateProjectionMatrix();
              }
            }
          } else {
            const chase = new THREE.Vector3(0, 6.5, 24).applyQuaternion(tr.quaternion).add(tr.position);
            this.camera.position.copy(chase);
            this.camera.lookAt(tr.position);
          }
        }
      }
    }

    // 최종 카메라 확정 후 투영 계산 (1프레임 지연 없는 IFF / CCIP / 조종석 HUD)
    this.camera.updateMatrixWorld();

    let ccipScreenPos: { x: number; y: number; visible: boolean } | null = null;
    let ccipWorld: THREE.Vector3 | null = null;
    const mpBombTr =
      isMpGunner && this.crewStation === 'bombardier'
        ? this.mpRenderer.getInterpolatedTransform(this.getActiveMpGunnerPlaneId() ?? '')
        : null;
    if (this.playerMode === 'piloting' && !activeRt.physics.onGround) {
      const weapon = WEAPONS[activeRt.equippedWeaponId];
      ccipWorld = predictCCIP(
        activeRt.physics.position,
        activeRt.physics.velocity,
        weapon,
        0
      );
    } else if (mpBombTr && mpBombTr.position.y > 12) {
      const hostSpec = AIRCRAFT_SPECS[mpBombTr.aircraftId as AircraftId];
      const hostWeapon = hostSpec ? WEAPONS[hostSpec.defaultWeaponId] : WEAPONS.mk82;
      ccipWorld = predictCCIP(mpBombTr.position, mpBombTr.velocity, hostWeapon, 0);
    }
    if (ccipWorld) {
      this.ccipRing.visible = true;
      this.ccipRing.position.set(ccipWorld.x, 0.25, ccipWorld.z);
      const refAlt = mpBombTr ? mpBombTr.position.y : activeRt.physics.position.y;
      const scale = THREE.MathUtils.clamp(1 + refAlt / 2500, 1, 10);
      this.ccipRing.scale.setScalar(scale);

      const ccipView = ccipWorld.clone().applyMatrix4(this.camera.matrixWorldInverse);
      const proj = ccipWorld.clone().project(this.camera);
      if (ccipView.z < -0.5 && proj.z < 1) {
        ccipScreenPos = {
          x: (proj.x * 0.5 + 0.5) * 100,
          y: (-proj.y * 0.5 + 0.5) * 100,
          visible: true,
        };
      }
    } else {
      this.ccipRing.visible = false;
    }

    // 멀티플레이 IFF 화면 마커 투영
    if (this.sessionMode === 'multiplayer' && this.mpState && (this.playerMode === 'piloting' || isMpGunner)) {
      const myPlaneId =
        this.mpRole === 'pilot' && this.mpClient.playerId ? `p_${this.mpClient.playerId}` : null;
      const hostPlaneId = isMpGunner ? this.getActiveMpGunnerPlaneId() : null;
      const refPos = isMpGunner
        ? (hostPlaneId ? this.mpRenderer.getInterpolatedTransform(hostPlaneId)?.position : null) ??
          this.camera.position
        : activeRt.physics.position;
      const rawMpMarkers: IffMarkerInfo[] = [];
      for (const pl of this.mpState.planes) {
        if (pl.downedSec > 0) continue;
        if (pl.id === myPlaneId || pl.id === hostPlaneId) continue;
        const wPos = new THREE.Vector3(
          pl.x + this.worldOriginOffsetX,
          pl.y,
          pl.z + this.worldOriginOffsetZ
        );
        rawMpMarkers.push(
          computeScreenIffMarker(this.camera, wPos, refPos, {
            id: pl.id,
            faction: pl.team === this.mpTeam ? 'friendly' : 'enemy',
            name: `${pl.ownerName} (${pl.shortName})`,
            hpPct: Math.max(0, Math.round((pl.hp / Math.max(1, pl.maxHp)) * 100)),
            statusTag: pl.kind === 'human' ? '파일럿' : pl.taskLabel,
            isLocked: false,
            isBomber: pl.isBomber,
          })
        );
      }
      this.cachedMpIffMarkers = capIffMarkers(rawMpMarkers);
    } else {
      this.cachedMpIffMarkers = [];
    }

    const showCockpit = this.playerMode === 'piloting' && this.cameraMode === 'first_person' && !isSpCrew;
    if (showCockpit) {
      activeRt.assembly.cockpitEyeAnchor.getWorldPosition(this.tmpCockpitPos);
      activeRt.assembly.cockpitEyeAnchor.getWorldQuaternion(this.tmpCockpitQuat);
      this.cockpitRig.root.position.copy(this.tmpCockpitPos);
      this.cockpitRig.root.quaternion.copy(this.tmpCockpitQuat);
    }
    const combatSnap = this.combat.getSnapshot(
      this.camera,
      activeRt.physics.position,
      this.world.getEnemyBaseHpPct(),
      this.world.getEnemyBaseRepairStatuses()
    );
    this.cockpitRig.update(dt, this.activeAircraftId, tel, controls, combatSnap, showCockpit, activeRt.assembly.spec.shortName);

    const currentPlayerPos =
      this.playerMode === 'piloting'
        ? activeRt.physics.position
        : this.characterCtrl.position;
    this.updateVisitingApron(currentPlayerPos);
    const envState = this.envCycle.update(dt);
    const weatherShift = this.envCycle.consumeAutoWeatherChange();
    if (weatherShift) {
      this.showToast(
        `🌦 기상 변화: ${WEATHER_LABELS[weatherShift.from]} → ${WEATHER_LABELS[weatherShift.to]}`,
        3.0
      );
    }
    this.applyEnvironment(envState, currentPlayerPos, dt);
    this.world.updateEnvironment(
      envState,
      this.camera.position,
      Math.max(0, this.camera.position.y),
      this.elapsedTime
    );
    this.weatherParticles.update(dt, this.camera.position, envState, this.elapsedTime);
    this.sound.updateWeatherAudio(
      envState.rainIntensity,
      envState.snowIntensity,
      Math.max(0, this.camera.position.y)
    );

    this.lastCcipWorld = ccipWorld;
    this.lastCcipScreenPos = ccipScreenPos;
    this.fade = Math.max(this.autoLand.transferFade, this.fade - dt * 3.5, 0);
    const opacity = String(1 - this.fade);
    if (this.renderer.domElement.style.opacity !== opacity) this.renderer.domElement.style.opacity = opacity;
    this.emitSnapshot(dt, combatSnap);
  }

  private emitSnapshot(dt: number, cachedCombat?: CombatSnapshot): void {
    if (!this.onSnapshot) return;
    const activeRt = this.aircrafts.get(this.activeAircraftId)!;
    const tel = activeRt.physics.getTelemetry(activeRt.assembly.spec);
    const equippedWeapon = WEAPONS[activeRt.equippedWeaponId];
    const destroyedCount = this.world.targets.filter((t) => t.destroyed).length;
    const pPos = activeRt.physics.position;
    const home = BASES[this.homeTeam];
    const center = apronPoint(this.homeTeam, -75, 130);
    const rwyX = home.x + this.worldOriginOffsetX;
    const rwyZ = home.z + this.worldOriginOffsetZ;
    const coastZ = -7800 + this.worldOriginOffsetZ;

    const minimap: MinimapSnapshot = {
      homeTeam: this.homeTeam,
      headingDeg: tel.headingDeg,
      planeWorldX: pPos.x - this.worldOriginOffsetX,
      planeWorldZ: pPos.z - this.worldOriginOffsetZ,
      runwayCenterRelX: rwyX - pPos.x,
      runwayCenterRelZ: rwyZ - pPos.z,
      coastlineRelZ: coastZ - pPos.z,
      targets: this.world.targets.map((t) => ({
        name: t.name,
        relX: t.x - pPos.x,
        relZ: t.z - pPos.z,
        destroyed: t.destroyed,
        faction: t.faction,
      })),
      projectiles: this.ballistics.projectiles.map((pr) => ({
        relX: pr.position.x - pPos.x,
        relZ: pr.position.z - pPos.z,
      })),
      ccipRel: this.lastCcipWorld
        ? { relX: this.lastCcipWorld.x - pPos.x, relZ: this.lastCcipWorld.z - pPos.z }
        : null,
      baseDistM: Math.hypot(
        center.x + this.worldOriginOffsetX - pPos.x,
        center.z + this.worldOriginOffsetZ - pPos.z
      ),
    };
    if (this.sessionMode === 'multiplayer' && this.mpState) {
      const escorts: Array<{ relX: number; relZ: number; alive: boolean }> = [];
      const enemies: Array<{ relX: number; relZ: number; isBomber: boolean; isLocked: boolean }> = [];
      for (const pl of this.mpState.planes) {
        if (pl.downedSec > 0) continue;
        const wx = pl.x + this.worldOriginOffsetX;
        const wz = pl.z + this.worldOriginOffsetZ;
        if (pl.team === this.mpTeam) {
          escorts.push({ relX: wx - pPos.x, relZ: wz - pPos.z, alive: true });
        } else {
          enemies.push({ relX: wx - pPos.x, relZ: wz - pPos.z, isBomber: pl.isBomber, isLocked: false });
        }
      }
      minimap.escorts = escorts;
      minimap.enemies = enemies;
      minimap.enemyBaseRel =
        this.mpTeam === 'A'
          ? { relX: 300 + this.worldOriginOffsetX - pPos.x, relZ: -18500 + this.worldOriginOffsetZ - pPos.z }
          : { relX: 60 + this.worldOriginOffsetX - pPos.x, relZ: -1150 + this.worldOriginOffsetZ - pPos.z };
    } else {
      this.combat.populateMinimap(pPos, minimap);
    }

    const checkId =
      this.playerMode === 'piloting'
        ? this.activeAircraftId
        : this.characterCtrl.nearbyAircraftId;
    const checkRt = checkId ? this.aircrafts.get(checkId) : null;
    const canRequestGroundService = Boolean(
      checkRt &&
        !this.groundService.isActive() &&
        checkRt.physics.onGround &&
        checkRt.physics.speedMps < 3.5 &&
        isInBaseServiceZone(
          checkRt.physics.position.x - this.worldOriginOffsetX,
          checkRt.physics.position.z - this.worldOriginOffsetZ, this.homeTeam
        )
    );

    this.onSnapshot({
      playerMode: this.playerMode,
      cameraMode: this.cameraMode,
      characterId: this.characterId,
      helmetEnabled: this.playerRig.isHelmetEnabled(),
      selectedAircraftId: this.activeAircraftId,
      nearbyAircraftId: this.characterCtrl.nearbyAircraftId,
      surfaceLabel: this.characterCtrl.currentSurfaceLabel,
      isInterior: this.characterCtrl.currentIsInterior,
      isSprinting: this.characterCtrl.isSprinting,
      runToggled: this.input.isRunToggled(),
      onFootSpeedKmh: Math.round(this.characterCtrl.currentSpeedMps * 3.6),
      equippedWeapon,
      ammoRemaining: activeRt.ammoRemaining,
      fuelPct: activeRt.fuelPct,
      telemetry: tel,
      minimap,
      autoLevelAssist: activeRt.physics.autoLevelAssist,
      autoLandActive: this.autoLand.isActive(),
      autoLandPhaseLabel: this.autoLand.getPhaseLabel(),
      groundService: this.groundService.getSnapshot(),
      canRequestGroundService,
      lastHitReport: this.lastHitReport,
      destroyedCount,
      totalTargets: this.world.targets.length,
      ccipScreenPos: this.lastCcipScreenPos,
      toastMessage: this.toastMessage,
      environment: this.envCycle.getSnapshot(),
      combat:
        cachedCombat ??
        this.combat.getSnapshot(
          this.camera,
          activeRt.physics.position,
          this.world.getEnemyBaseHpPct(),
          this.world.getEnemyBaseRepairStatuses()
        ),
      singleCrew: (() => {
        const spStation = getGunnerStation(this.activeAircraftId);
        const autopilotMode: 'ai_mission' | 'auto_land' = this.autoLand.isActive()
          ? 'auto_land'
          : 'ai_mission';
        const isActive =
          this.sessionMode === 'single' &&
          this.playerMode === 'piloting' &&
          this.spCrewSeatActive &&
          (this.aiPilot.isActive() || this.autoLand.isActive());
        return {
          active: isActive,
          autopilotMode,
          mission: this.aiPilot.mission,
          missionLabel: AI_PILOT_MISSION_LABELS[this.aiPilot.mission],
          phaseLabel:
            autopilotMode === 'auto_land'
              ? this.autoLand.getPhaseLabel() ?? '자동 착륙 귀환'
              : this.aiPilot.phaseLabel,
          station: this.crewStation,
          stationLabel: getCrewStationLabel(this.activeAircraftId, this.crewStation),
          hasTailTurret: Boolean(spStation.tailTurretLocalPos),
          isGameAllowance: spStation.isGameAllowance,
        };
      })(),
      singleDifficulty: this.singleDifficulty,
      sortieCount: this.sortieCount,
      totalScore: this.totalScore,
      hitMarker: this.hitMarkerEvent,
      scorePopups: this.scorePopups,
      mpIffMarkers: this.cachedMpIffMarkers,
      mpGunnerCooldowns: { ...this.mpGunnerCooldowns },
      multiplayer: {
        sessionMode: this.sessionMode,
        connected: this.mpClient.connected,
        playerId: this.mpClient.playerId,
        roomCode: this.mpClient.roomCode ?? this.mpState?.roomCode ?? null,
        role: this.mpRole,
        difficulty: this.mpDifficulty,
        team: this.mpTeam,
        hostPilotId: this.mpHostPilotId,
        hostPlaneId: this.mpHostPlaneId,
        crewStation: this.crewStation,
        spectatePlaneId: this.mpSpectatePlaneId,
        downedRemainingSec: this.mpDownedRemainingSec,
        voiceEnabled: this.voiceChat.enabled,
        voiceMuted: this.voiceChat.muted,
        voiceStatus: this.voiceChat.statusText,
        mobileLightGraphics: this.mpLightGraphics,
        errorMessage: this.mpErrorMessage,
        state: this.mpState,
      },
      paused: this.paused,
      dtSec: dt,
    });
  }

  private applyEnvironment(env: EnvironmentState, focusPos: THREE.Vector3, dt = 0.016): void {
    this.hemiLight.color.copy(env.hemiSkyColor);
    this.hemiLight.groundColor.copy(env.hemiGroundColor);
    this.hemiLight.intensity = env.hemiIntensity;

    this.sunLight.color.copy(env.sunColor);
    this.sunLight.intensity = env.sunIntensity;

    this.skyFillLight.intensity = env.fillIntensity;
    this.renderer.toneMappingExposure = env.exposure;

    const camAlt = Math.max(0, this.camera.position.y);
    const altFogAtten = camAlt > 4500 ? Math.max(0.08, 1 - (camAlt - 4500) / 14000) : 1;
    this.fog.color.copy(env.fogColor);
    this.fog.density = env.fogDensity * altFogAtten;

    // 텍셀 스냅 그림자 추적 + 12.5Hz 업데이트 스로틀링 (CPU/GPU 절감)
    const lowAlt = focusPos.y < 360;
    this.sunLight.castShadow = !this.mpLightGraphics && lowAlt && env.sunIntensity > 0.15;

    const lightDir = env.sunDir.y > -0.04 ? env.sunDir : env.moonDir;
    const d = 220;
    const texelSize = (2 * d) / this.sunShadowMapSize;
    const snapX = Math.round(focusPos.x / texelSize) * texelSize;
    const snapZ = Math.round(focusPos.z / texelSize) * texelSize;

    this.sunTarget.position.set(snapX, 0, snapZ);
    this.sunTarget.updateMatrixWorld();
    this.sunLight.position.set(
      snapX + lightDir.x * 380,
      Math.max(45, lightDir.y * 380),
      snapZ + lightDir.z * 380
    );

    if (this.sunLight.castShadow) {
      this.shadowRefreshAccum += dt;
      if (snapX !== this.prevShadowSnapX || snapZ !== this.prevShadowSnapZ || this.shadowRefreshAccum >= 0.08) {
        this.shadowRefreshAccum = 0;
        this.prevShadowSnapX = snapX;
        this.prevShadowSnapZ = snapZ;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
  }

  private rebaseOriginIfNeeded(): void {
    const refPos =
      this.playerMode === 'piloting'
        ? this.aircrafts.get(this.activeAircraftId)!.physics.position
        : this.characterCtrl.position;

    if (Math.hypot(refPos.x, refPos.z) < 2500) return;

    const shiftX = -refPos.x;
    const shiftZ = -refPos.z;
    this.worldOriginOffsetX += shiftX;
    this.worldOriginOffsetZ += shiftZ;

    this.world.worldGroup.position.x += shiftX;
    this.world.worldGroup.position.z += shiftZ;
    this.world.rebaseTargets(shiftX, shiftZ);

    for (const rt of this.aircrafts.values()) {
      rt.physics.position.x += shiftX;
      rt.physics.position.z += shiftZ;
      rt.assembly.root.position.x += shiftX;
      rt.assembly.root.position.z += shiftZ;
    }

    this.characterCtrl.position.x += shiftX;
    this.characterCtrl.position.z += shiftZ;
    this.playerRig.root.position.x += shiftX;
    this.playerRig.root.position.z += shiftZ;
    this.ballistics.rebase(shiftX, shiftZ);
    this.combat.rebase(shiftX, shiftZ);
    this.mpRenderer.rebase(shiftX, shiftZ);
    this.flightEffects.rebase(shiftX, shiftZ);
    this.groundService.rebase(shiftX, shiftZ);
    this.weatherParticles.rebase(shiftX, shiftZ);
  }

  public getAvailableWeapons(aircraftId: AircraftId): WeaponSpec[] {
    return getWeaponsForAircraft(aircraftId);
  }
}
