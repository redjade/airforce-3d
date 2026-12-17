import { installHelp, standalone } from '../install';
import { COURSES, type Course } from '../sim/FlightClub';
import { fleetSpec, isOriginal, fleetOrder, fleetEra, modelId, NORTH_ORDER, ERA_LABEL } from '../data/fleets';

import { CHARACTER_ORDER, CHARACTER_PRESETS } from '../data/characters';
import { AUTHENTICITY_META, getWeaponsForAircraft } from '../data/weapons';
import type { EngineSnapshot, GameEngine } from '../engine/GameEngine';
import { getCrewStationCycle } from '../multiplayer/gunnerStations';
import type { AiPilotMission } from '../sim/AiPilotController';
import {
  MULTIPLAYER_REPAIR_DURATION_SEC,
  SINGLEPLAYER_REPAIR_DURATION_SEC,
  type MpWingmanCommand,
} from '../multiplayer/protocol';
import type {
  AircraftId,
  CombatEraPreset,
  CombatSnapshot,
  EscortCommand,
  IffMarkerInfo,
  PlayerMode,
  SingleDifficulty,
  UiModePreference,
  WeatherType,
} from '../types';
import { WEATHER_LABELS, WEATHER_ORDER } from '../world/EnvironmentCycle';
import { FlightMinimap } from './FlightMinimap';
import { MultiplayerOverlay } from './MultiplayerOverlay';

export class HudController {
  private readonly root: HTMLElement;
  private readonly engine: GameEngine;

  private uiPref: UiModePreference = 'auto';
  private detectedTouch = false;
  private drawerOpen = false;
  private drawerTab: AircraftId = 'c130';
  private helpOpen = false;
  private openTopMenu: 'none' | 'avatar' | 'env' | 'aircraft' = 'none';
  private onFootAircraftExpanded = true;
  private lastPlayerMode: PlayerMode = 'on_foot';
  private weaponCardExpanded = false;
  private touchStickRight = false;
  private touchAuxOpen = false;
  private flightMoreOpen = false;
  private syncTopBarLayoutFn: (() => void) | null = null;

  // 주요 DOM 요소 캐시
  private statusEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private onfootPromptEl!: HTMLElement;
  private promptTextEl!: HTMLElement;
  private flightHudEl!: HTMLElement;
  private speedValEl!: HTMLElement;
  private throtValEl!: HTMLElement;
  private altValEl!: HTMLElement;
  private hdgValEl!: HTMLElement;
  private targetValEl!: HTMLElement;
  private horizonLineEl!: HTMLElement;
  private ccipEl!: HTMLElement;
  private weaponCardEl!: HTMLElement;
  private drawerEl!: HTMLElement;
  private weaponListEl!: HTMLElement;
  private helpModalEl!: HTMLElement;
  private touchLayerEl!: HTMLElement;
  private touchOnFootGroup!: HTMLElement;
  private touchPilotGroup!: HTMLElement;
  private touchThrottleFill!: HTMLElement;
  private touchThrottleText!: HTMLElement;
  private uiModeBtn!: HTMLButtonElement;
  private lightGfxBtn!: HTMLButtonElement;
  private camBtn!: HTMLButtonElement;
  private helmetBtn!: HTMLButtonElement;
  private soundBtn!: HTMLButtonElement;
  private invertBtn!: HTMLButtonElement;
  private autoLevelBtn!: HTMLButtonElement;
  private autoLandBtn!: HTMLButtonElement;
  private aiPilotBtn!: HTMLButtonElement;
  private spCrewHudEl!: HTMLElement;
  private spCrewInfoEl!: HTMLElement;
  private spCrewCrosshairEl!: HTMLElement;
  private spCrewStationBtn!: HTMLButtonElement;
  private spCrewCamBtn!: HTMLButtonElement;
  private spCrewMissionButtons = new Map<AiPilotMission, HTMLButtonElement>();
  private flightBottomBarEl!: HTMLElement;
  private flightSecondaryActionsEl!: HTMLElement;
  private flightMoreBtn!: HTMLButtonElement;
  private autoLandBannerEl!: HTMLElement;
  private gyroBtn!: HTMLButtonElement;
  private touchAuxDrawerEl!: HTMLElement;
  private touchAuxToggleBtn!: HTMLButtonElement;
  private touchSwapHandBtn!: HTMLButtonElement;
  private touchPitchFlipBtn!: HTMLButtonElement;
  private stickFlightLabelEl!: HTMLElement;
  private runBtn!: HTMLButtonElement;
  private touchRunBtn!: HTMLElement;
  private minimap = new FlightMinimap();
  private compassBarEl!: HTMLElement;
  private compassTapeEl!: HTMLElement;
  private topBarEl!: HTMLElement;
  private aircraftBarItemsEl!: HTMLElement;
  private aircraftMenuBtn!: HTMLButtonElement;
  private avatarMenuBtn!: HTMLButtonElement;
  private envMenuBtn!: HTMLButtonElement;
  private avatarPopoverEl!: HTMLElement;
  private envPopoverEl!: HTMLElement;
  private fullscreenBtn!: HTMLButtonElement;
  private hudRightEl!: HTMLElement;
  private downedCollapsed = false;
  private downedBodyEl!: HTMLElement;
  private downedCollapseBtn!: HTMLButtonElement;
  private gVignetteEl!: HTMLElement;
  private iasValEl!: HTMLElement;
  private vsiValEl!: HTMLElement;
  private fuelValEl!: HTMLElement;
  private serviceBannerEl!: HTMLElement;
  private serviceBannerTextEl!: HTMLElement;
  private serviceProgressFillEl!: HTMLElement;
  private servicePromptBtn!: HTMLButtonElement;
  private serviceFlightBtn!: HTMLButtonElement;
  private combatToggleBtn!: HTMLButtonElement;
  private eraCycleBtn!: HTMLButtonElement;
  private spDiffBtn!: HTMLButtonElement;
  private combatPanelEl!: HTMLElement;
  private hpTextEl!: HTMLElement;
  private hpStageEl!: HTMLElement;
  private hpFillEl!: HTMLElement;
  private combatTelemetryEl!: HTMLElement;
  private combatActionsEl!: HTMLElement;
  private cannonFlightBtn!: HTMLButtonElement;
  private a2aFlightBtn!: HTMLButtonElement;
  private flareFlightBtn!: HTMLButtonElement;
  private targetFlightBtn!: HTMLButtonElement;
  private rwrBannerEl!: HTMLElement;
  private cockpitVisorEl!: HTMLElement;
  private pauseBtn!: HTMLButtonElement;
  private pauseOverlayEl!: HTMLElement;
  private pauseSummaryEl!: HTMLElement;
  private battleFeedEl!: HTMLElement;
  private downedPanelEl!: HTMLElement;
  private downedTitleEl!: HTMLElement;
  private downedProgressFillEl!: HTMLElement;
  private downedGridEl!: HTMLElement;
  private downedRepairsEl!: HTMLElement;
  private downedFeedEl!: HTMLElement;
  private targetLockBoxEl!: HTMLElement;
  private targetLockLabelEl!: HTMLElement;
  private targetLeadPipEl!: HTMLElement;
  private iffLayerEl!: HTMLElement;
  private iffPool: Array<{ el: HTMLElement; iconEl: HTMLElement; tagEl: HTMLElement }> = [];
  private hitmarkerEl!: HTMLElement;
  private hitmarkerHideTimer = 0;
  private lastHitMarkerId = 0;
  private scorePopupStackEl!: HTMLElement;
  private lastScorePopupKey = '';
  private flightAmmoStripEl!: HTMLElement;
  private lastFlightAmmoKey = '';
  private spCrewAmmoStripEl!: HTMLElement;
  private lastSpCrewAmmoKey = '';
  private spCrewCannonBtn!: HTMLButtonElement;
  private spCrewBombBtn!: HTMLButtonElement;
  private spCrewMissileBtn!: HTMLButtonElement;
  private spCrewFlareBtn!: HTMLButtonElement;
  private spCrewAutolandBtn!: HTMLButtonElement;
  private spCrewManualBtn!: HTMLButtonElement;
  private lastSpDiffKey: SingleDifficulty | '' = '';
  private lastSpCrewBtnsKey = '';
  private escortCmdButtons = new Map<EscortCommand, HTMLButtonElement>();
  private mpWingmanButtons = new Map<MpWingmanCommand, HTMLButtonElement>();
  private mpBtn!: HTMLButtonElement;
  private escortCmdBarEl!: HTMLElement;
  private mpWingmanBarEl!: HTMLElement;
  private mpSpectateBtn!: HTMLButtonElement;
  private mpOverlay!: MultiplayerOverlay;

  private charButtons = new Map<string, HTMLButtonElement>();
  private tabButtons = new Map<AircraftId, HTMLButtonElement>();
  private weatherButtons = new Map<WeatherType, HTMLButtonElement>();
  private autoWeatherBtn!: HTMLButtonElement;
  private timeJumpBtn!: HTMLButtonElement;
  private timePauseBtn!: HTMLButtonElement;
  private lastWeaponCardKey = '';
  private lastWeatherActive: WeatherType | '' = '';
  private lastAutoWeatherState: boolean | null = null;
  private lastTimeBtnText = '';
  private lastTimePauseState: boolean | null = null;
  private lastCombatToggleKey = '';
  private lastEraKey = '';
  private lastCombatTelemetryText = '';
  private lastCombatBtnKey = '';
  private lastEscortCmd: EscortCommand | '' = '';
  private lastBattleLogKey = '';
  private lastDownedSitrepKey = '';
  private lastPausedState: boolean | null = null;

  constructor(container: HTMLElement, engine: GameEngine) {
    this.root = container;
    this.engine = engine;
    this.detectedTouch =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
    try {
      this.touchStickRight = window.localStorage?.getItem('airforce3d_touch_stick_side') === 'right';
    } catch {
      this.touchStickRight = false;
    }
    if (this.detectedTouch) {
      // 태블릿/초등 사용자 직관성: 스틱을 위로 밀면 기수 상승(▲상승)
      this.engine.input.arcadePitchInvert = true;
    }

    window.addEventListener(
      'touchstart',
      () => {
        if (!this.detectedTouch) {
          this.detectedTouch = true;
          this.syncTouchVisibility('on_foot');
        }
      },
      { passive: true, once: true }
    );

    this.buildDom();
    this.mpOverlay = new MultiplayerOverlay(this.root, this.engine);
  }

  public toggleLoadoutDrawer(): void {
    this.drawerOpen = !this.drawerOpen;
    this.drawerEl.classList.toggle('hidden', !this.drawerOpen);
    if (this.drawerOpen) {
      this.renderWeaponList();
    }
  }

  private lastBaseChoice = '';
  private refreshLog?: () => void;

  private aircraftSpec(id: AircraftId) {
    return fleetSpec(this.engine.homeTeam, id);
  }
  private bindLog(): void {
    const log = this.q('#flight-log');
    const club = this.engine.club;
    let modernFirst = true;
    const render = () => {
      const team = this.engine.homeTeam;
      this.q('#new-first').classList.toggle('active',modernFirst);
      const order = fleetOrder(team);
      this.q('#stamp-count').textContent = team + '연합 첫 비행 ' + order.filter(id => club.hasFlown(team,id)).length + '/' + order.length;
      this.q('#club-quest').textContent = '세 시대를 모두 날면 시간 여행자 배지' +
        (team === 'B' ? ' · 계단을 걸어 실내 탐험 ' + club.visitedCabins + '/' + order.length : '');
      this.q('#club-score').textContent = '최고 착륙 ' + (club.bestLanding ?? '—') + '점 · ' +
        (club.badges.join(' / ') || '첫 완주에 도전해 보세요');
      const list = this.q('#stamp-list');
      list.replaceChildren();
      const filter = (this.q('#log-era') as HTMLSelectElement).value;
      const ids = order.filter(id => !filter || filter === fleetEra(team,id));
      const modern = (id: AircraftId) => fleetEra(team,id) === 'modern';
      if (modernFirst) ids.sort((a,b) => Number(modern(b))-Number(modern(a)));
      for (const id of ids) {
        const item = document.createElement('button');
        const flown = club.hasFlown(team,id);
        item.className = 'btn' + (flown ? ' active' : '');
        const spec = this.aircraftSpec(id);
        item.title = spec.name + ' · ' + spec.role;
        item.textContent = (flown ? '✓ ' : '') + spec.shortName + (modern(id) ? ' ✦' : '');
        const detail = document.createElement('small');
        const visited = team === 'B' && club.hasExplored(id);
        detail.textContent = ERA_LABEL[fleetEra(team,id)] + ' · ' + Math.round(spec.physics.cruiseSpeedMps * 3.6) +
          ' km/h' + (visited ? ' · 탐험 ✓' : '');
        item.append(detail);
        item.disabled = this.lastPlayerMode !== 'on_foot';
        item.onclick = () => {
          this.drawerTab = id;
          this.engine.teleportNearAircraft(id);
          log.classList.add('hidden');
        };
        list.append(item);
      }
      for (const b of log.querySelectorAll<HTMLButtonElement>('[data-course]')) {
        b.disabled = b.dataset.course === 'formation' && !this.engine.mpClient.roomCode;
        b.classList.toggle('selected', club.course === b.dataset.course);
        b.onclick = () => {
          this.engine.chooseCourse(b.dataset.course as Course);
          log.classList.add('hidden');
        };
      }
    };
    this.refreshLog = () => { if (!log.classList.contains('hidden')) render(); };
    this.q('#log-era').onchange = render;
    this.q('#new-first').onclick = () => { modernFirst = !modernFirst; render(); };
    this.q('#log-close').onclick = () => log.classList.add('hidden');
    this.q('#btn-log').onclick = () => {
      this.engine.input.resetHeldControls();
      log.classList.toggle('hidden');
      if (!log.classList.contains('hidden')) render();
    };
    this.q('#free-flight').onclick = () => {
      this.engine.chooseCourse(null);
      log.classList.add('hidden');
    };
    this.q('#btn-auto-takeoff').onclick = () => this.engine.toggleTakeoffAssist();
  }

  private buildDom(): void {
    this.root.insertAdjacentHTML(
      'beforeend',
      `
      <aside class="flight-log hidden" id="flight-log" aria-label="비행 수첩">
        <header><strong>비행 수첩</strong><button class="btn" id="log-close">닫기 ×</button></header>
        <div class="course-options">
          <button data-course="tour"><strong>노을 등대 한 바퀴</strong><small>등대와 다리 850m 안을 지나 귀환 · 싱글 평화 비행</small></button>
          <button data-course="landing"><strong>부드러운 착륙</strong><small>중앙선 ±10m 안에 수동으로 착륙하기</small></button>
          <button data-course="formation"><strong>함께 귀환</strong><small>멀티 · 같은 연합 친구와 비행 후 둘 다 착륙하기</small></button>
        </div>
        <button id="free-flight" class="btn">코스 종료 · 자유 비행</button>
        <p id="club-score"></p>
        <header><strong id="stamp-count"></strong><select class="btn" id="log-era" aria-label="시대별 기체"><option value="">전 시대</option><option value="ww2">2차대전</option><option value="korean">초기 제트</option><option value="modern">현대</option></select><button id="new-first" class="btn">신형 우선</button></header>
        <small id="club-quest"></small>
        <div class="stamp-list" id="stamp-list"></div>
        <small>✦ 현대 기체 · 속도는 게임 내 순항 기준입니다. 도보 중 기체를 누르면 바로 이동합니다. 기록은 이 브라우저에 저장됩니다.</small>
      </aside>
      <div id="course-hint" class="hidden"><span id="course-arrow">↑</span><span id="course-text"></span></div>
      <div class="top-bar">
        <div class="bar-group" id="bar-aircraft-group">
          <div id="base-choice" role="group" aria-label="시작 연합">
            <button class="btn" id="home-a" aria-pressed="true">A연합 · 남부</button>
            <button class="btn" id="home-b" aria-pressed="false">B연합 · 북부</button>
          </div>
          <button class="btn" id="btn-log">비행 수첩</button>
          <button class="btn primary hidden" id="btn-auto-takeoff">자동 이륙</button>
          <span class="status-pill" id="hud-status">도보 · 공군 기지 주기장</span>
          <button class="btn" id="btn-menu-aircraft" title="기체 목록 및 활주로 이륙 열기/접기">✈ 기체 ▴</button>
          <span class="aircraft-bar-items" id="aircraft-bar-items">
            ${NORTH_ORDER.map(
              (id) => `<button class="btn" data-jump="${id}">${this.aircraftSpec(id).shortName}</button>`
            ).join('')}
            <button class="btn primary" id="btn-runway">활주로 이륙</button>
          </span>
        </div>

        <div class="bar-group" id="bar-quick-menus">
          <button class="btn" id="btn-menu-avatar" title="공군 캐릭터(1.3m/1.8m · 남/여) · 달리기 · 헬멧 메뉴">🧑‍✈️ 남 1.8m ▾</button>
          <button class="btn" id="btn-menu-env" title="날씨 · 30분 밤낮 시간 메뉴">☀ 09:30 맑음 ▾</button>
        </div>

        <div class="bar-group" id="bar-system-group">
          <button class="btn primary" id="btn-combat-toggle" title="공중전 교전 ON/OFF">⚔ 교전 ON</button>
          <button class="btn" id="btn-era-cycle" title="공중전 시대 프리셋 전환">시대: 자동</button>
          <button class="btn" id="btn-sp-diff" title="싱글플레이 난이도 전환 (쉬움 · 보통 · 전문)">🦅 보통</button>
          <button class="btn primary" id="btn-multiplayer" title="4v4 · 협동 멀티플레이">🌐 멀티</button>
          <button class="btn primary" id="btn-loadout" title="무장 장착 & 고증 구분">무장</button>
          <button class="btn" id="btn-cam" title="1인칭 / 3인칭 / 폭탄캠 시점 전환 [V]">3인칭</button>
          <button class="btn" id="btn-uimode" title="UI 조작 방식 (자동 / 터치 / PC)">UI: 자동</button>
          <button class="btn" id="btn-light-gfx" title="그림자·해상도·원거리 LOD 경량화 (CPU/발열 절감)">⚡ 경량</button>
          <button class="btn" id="btn-sound" title="사운드 ON/OFF">🔊</button>
          <button class="btn" id="btn-fullscreen" title="전체화면 전환 (태블릿·PC 몰입 모드)">⛶</button>
          <button class="btn" id="btn-pause" title="시뮬레이션 일시정지 [P]">⏸ [P]</button>
          <button class="btn warn" id="btn-reset" title="시뮬레이션 전체 초기화">초기화</button>
          <button class="btn" id="btn-help" title="조작법 안내">?</button>
        </div>
      </div>

      <div class="top-popover hidden" id="popover-avatar">
        <div class="top-popover-row">
          <span class="top-popover-label">조종사</span>
          ${CHARACTER_ORDER.map(
            (id) => `<button class="btn" data-char="${id}">${CHARACTER_PRESETS[id].shortLabel}</button>`
          ).join('')}
        </div>
        <div class="top-popover-row">
          <span class="top-popover-label">이동 · 복장</span>
          <button class="btn" id="btn-run">달리기 [R]</button>
          <button class="btn" id="btn-helmet">헬멧</button>
        </div>
      </div>

      <div class="top-popover hidden" id="popover-env">
        <div class="top-popover-row">
          <span class="top-popover-label">날씨</span>
          <button class="btn active" id="btn-weather-auto" title="날씨 자동 랜덤 변화 ON/OFF">🌦자동</button>
          ${WEATHER_ORDER.map(
            (w) => `<button class="btn" data-weather="${w}">${WEATHER_LABELS[w]}</button>`
          ).join('')}
        </div>
        <div class="top-popover-row">
          <span class="top-popover-label">시간</span>
          <button class="btn" id="btn-time-jump" title="시간대 전환 (새벽 · 정오 · 노을 · 야간)">☀ 09:30 오전</button>
          <button class="btn" id="btn-time-pause" title="밤낮 주기 (실제 30분 = 24시간)">30m▶</button>
        </div>
      </div>

      <div class="toast hidden" id="hud-toast"></div>
      <div class="iff-layer hidden" id="iff-layer"></div>
      <div class="hitmarker hidden" id="hud-hitmarker"></div>
      <div class="score-popup-stack" id="score-popup-stack"></div>

      <div class="pause-overlay hidden" id="pause-overlay">
        <div class="pause-card">
          <div class="pause-title">⏸ 일시정지 (PAUSED)</div>
          <div class="pause-summary" id="pause-summary">시뮬레이션이 정지되어 있습니다.</div>
          <div class="pause-actions">
            <button class="btn primary" id="btn-resume-pause">▶ 계속하기 [P]</button>
            <button class="btn warn" id="btn-reset-pause">전체 초기화</button>
          </div>
        </div>
      </div>

      <div class="service-banner hidden" id="ground-service-banner">
        <div class="service-banner-text" id="service-banner-text">⛽ 기지 급유 · 재무장 중</div>
        <div class="service-progress-track">
          <div class="service-progress-fill" id="service-progress-fill" style="width:0%"></div>
        </div>
      </div>

      <div class="onfoot-prompt hidden" id="onfoot-prompt">
        <span id="onfoot-prompt-text" style="font-size:13px;font-weight:700;"></span>
        <button class="btn primary" id="btn-board-prompt">탑승 · 출발 [F]</button>
        <button class="btn" id="board-here">제자리 탑승</button>
        <button class="btn" id="btn-ai-crew-prompt">🤖 AI 조종 사수 탑승</button>
        <button class="btn" id="btn-bay-prompt">문/램프 [B]</button>
        <button class="btn" id="btn-service-prompt">급유 · 재무장</button>
      </div>

      <div class="flight-hud hidden" id="flight-hud">
        <div class="g-vignette" id="g-vignette"></div>
        <div class="cockpit-visor-overlay hidden" id="cockpit-visor-overlay">
          <div class="cockpit-look-hint">마우스/드래그: 조종석 시선 회전 (±126°) · [V] 시점 전환</div>
        </div>

        <div class="target-lock-box hidden" id="target-lock-box">
          <div class="target-lock-label" id="target-lock-label">적기 · 2.4km</div>
        </div>
        <div class="target-lead-pip hidden" id="target-lead-pip"></div>

        <div class="compass-bar">
          <div class="compass-pointer">▼</div>
          <div class="compass-tape" id="compass-tape">N · 030 · 060 · E · 120 · 150 · S · 210 · 240 · W · 300 · 330</div>
        </div>

        <div class="autoland-banner hidden" id="autoland-banner">AUTOLAND</div>
        <div class="rwr-banner hidden" id="rwr-banner">⚠ RWR MISSILE LOCK — 플레어 [X] / 고도 &lt;90m 회피!</div>

        <div class="downed-tactical-panel hidden" id="downed-tactical-panel">
          <div class="downed-header">
            <span id="downed-title">🔧 추락 피격 — 긴급 정비 중 (20s)</span>
            <div class="downed-header-actions">
              <button class="btn active hidden" id="btn-mp-spectate">👁 관전</button>
              <button class="btn downed-collapse-btn" id="btn-downed-collapse" title="전황 상세 접기/펼치기">접기 ▾</button>
            </div>
          </div>
          <div class="downed-progress-track">
            <div class="downed-progress-fill" id="downed-progress-fill" style="width:0%"></div>
          </div>
          <div class="downed-sub" id="downed-sub">호위기 명령(F1~F5)은 계속 지휘 가능</div>
          <div class="downed-body" id="downed-body">
            <div class="downed-grid" id="downed-grid"></div>
            <div class="downed-repairs hidden" id="downed-repairs"></div>
            <div class="downed-feed" id="downed-feed"></div>
          </div>
        </div>

        <div class="combat-panel" id="combat-panel">
          <div class="combat-strip" id="combat-strip">
            <div class="hp-vbar-wrap" aria-label="HP">
              <div class="hp-vbar-fill" id="hp-fill" style="height:100%"></div>
            </div>
            <div class="combat-vinfo">
              <div class="hp-row">
                <span class="hp-lbl" id="hp-text">HP 185/185</span>
                <span class="hp-stage" id="hp-stage">정상</span>
              </div>
              <div class="combat-telemetry-rows" id="combat-telemetry"></div>
            </div>
          </div>
          <div class="escort-cmd-bar" id="escort-cmd-bar">
            <button class="btn active" data-escort-cmd="escort">F1 호위</button>
            <button class="btn" data-escort-cmd="engage_air">F2 요격</button>
            <button class="btn" data-escort-cmd="defend_base">F3 기지방어</button>
            <button class="btn" data-escort-cmd="strike_base">F4 기지공격</button>
            <button class="btn" data-escort-cmd="rtb">F5 귀환</button>
          </div>
          <div class="escort-cmd-bar hidden" id="mp-wingman-bar">
            <button class="btn active" data-mp-wingman="escort">호위 (따라와)</button>
            <button class="btn" data-mp-wingman="attack">공격해</button>
            <button class="btn" data-mp-wingman="defend_base">기지 지켜</button>
          </div>
          <div class="battle-feed hidden" id="battle-feed"></div>
        </div>

        <div class="hud-box hud-left">
          <div class="hud-lbl">TAS / IAS / MACH</div>
          <div class="hud-val" id="hud-speed">0 km/h</div>
          <div class="hud-lbl" id="hud-mach">IAS 0 · M 0.00</div>
          <div class="hud-lbl" style="margin-top:6px;">THROTTLE (SPOOL)</div>
          <div class="hud-val" id="hud-throttle">0%</div>
          <div class="hud-lbl" id="hud-fuel" style="margin-top:4px;">FUEL 100%</div>
        </div>

        <div class="hud-box hud-right">
          <div class="hud-lbl">ALTITUDE · VSI</div>
          <div class="hud-val" id="hud-alt">0 m</div>
          <div class="hud-lbl" id="hud-vsi">VSI +0 m/s · 1.0G</div>
          <div class="hud-lbl" id="hud-hdg" style="margin-top:5px;">HDG 000°</div>
          <div class="hud-lbl" id="hud-targets" style="margin-top:4px;">표적 0/4</div>
        </div>

        <div class="horizon-wrap">
          <div class="horizon-ring">
            <div class="horizon-line" id="horizon-line"></div>
            <div class="horizon-center-dot"></div>
          </div>
        </div>

        <div class="ccip-reticle hidden" id="ccip-reticle"></div>

        <div class="flight-bottom-bar">
          <div class="ammo-strip" id="flight-ammo-strip"></div>
          <div class="weapon-hud-card hidden" id="weapon-hud-card"></div>
          <div class="combat-quick-actions" id="combat-quick-actions">
            <button class="btn" id="btn-cannon-flight">기총 [J] 600</button>
            <button class="btn" id="btn-a2a-flight">공대공 [M] 6</button>
            <button class="btn" id="btn-flare-flight">플레어 [X] 20</button>
            <button class="btn" id="btn-target-flight">표적 [T]</button>
          </div>
          <div class="flight-quick-actions">
            <div class="flight-secondary-actions" id="flight-secondary-actions">
              <button class="btn" id="btn-bay-flight">문/폭탄창 [B]</button>
              <button class="btn" id="btn-gear-flight">기어 [G]</button>
              <button class="btn" id="btn-bombcam-flight">폭탄캠 [C]</button>
              <button class="btn" id="btn-autolevel">수평보조 ON</button>
              <button class="btn" id="btn-invert-pitch">피치정석</button>
              <button class="btn" id="btn-service-flight">급유 · 재무장</button>
            </div>
            <div class="flight-primary-actions" id="flight-primary-actions">
              <button class="btn primary" id="btn-autoland">자동 착륙 [L]</button>
              <button class="btn primary" id="btn-ai-pilot" title="AI가 기체를 조종하고 플레이어는 사수/폭격수 역할을 수행합니다 [H]">🤖 AI 조종·사수석 [H]</button>
              <button class="btn touch-only-btn" id="btn-flight-more" title="기어·문·수평·피치 메뉴 열기/접기">⚙ 기체 ▾</button>
              <button class="btn warn" id="btn-exit-flight">하차 [F]</button>
            </div>
          </div>
        </div>
      </div>

      <div class="sp-crew-hud hidden" id="sp-crew-hud">
        <div class="sp-crew-top">
          <div class="mp-gunner-top" id="sp-crew-info">🤖 AI 조종 중 · 사수석</div>
        </div>
        <div class="mp-gunner-crosshair" id="sp-crew-crosshair">+</div>
        <div class="sp-crew-bottom">
          <div class="ammo-strip sp-crew-ammo-strip" id="sp-crew-ammo-strip"></div>
          <div class="sp-crew-missions">
            <button class="btn active" data-sp-mission="strike">🎯 적기지 폭격</button>
            <button class="btn" data-sp-mission="range">🎯 사격장 폭격</button>
            <button class="btn" data-sp-mission="orbit">🔄 전장 선회</button>
            <button class="btn" data-sp-mission="rtb">🏠 기지 초계</button>
            <button class="btn" id="sp-crew-autoland" title="자동 착륙으로 기지 귀환 (사수석에서 후방 엄호 유지)">🛬 자동 착륙 [L]</button>
          </div>
          <div class="mp-gunner-actions">
            <button class="btn active" id="sp-crew-station">💣 폭격수석 [K]</button>
            <button class="btn warn" id="sp-crew-cannon">🔥 포탑 사격 [J/Space]</button>
            <button class="btn primary" id="sp-crew-bomb">💣 폭탄 투하</button>
            <button class="btn" id="sp-crew-missile">🚀 미사일 [M]</button>
            <button class="btn" id="sp-crew-flare">✨ 플레어 [X]</button>
            <button class="btn" id="sp-crew-cam">👁 1인칭 [V]</button>
            <button class="btn" id="sp-crew-bombcam">🎥 폭탄캠 [C]</button>
            <button class="btn primary" id="sp-crew-manual">✈ 직접 조종 [H]</button>
          </div>
        </div>
      </div>

      <div class="loadout-drawer hidden" id="loadout-drawer">
        <div class="drawer-header">
          <strong style="font-size:15px;">무장 장착 & 고증 구분</strong>
          <button class="btn" id="btn-close-drawer">닫기</button>
        </div>
        <div class="drawer-tabs">
          ${NORTH_ORDER.map(
            (id) => `<button class="btn" data-tab="${id}">${this.aircraftSpec(id).shortName}</button>`
          ).join('')}
        </div>
        <div class="legend-box">
          <div><span class="badge badge-historical">실제 고증</span> 공식 작전/시험 운용 무장</div>
          <div><span class="badge badge-variant">파생형 기반</span> 형제기(YF-12/M-21/AC-130) 및 과거 운용</div>
          <div><span class="badge badge-fictional">가상 · 게임적 허용</span> 재미를 위해 추가한 비고증 무장</div>
        </div>
        <div class="weapon-list" id="weapon-list"></div>
      </div>

      <div class="help-modal hidden" id="help-modal">
        <div class="help-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong style="font-size:16px;">조작 가이드 (PC · 태블릿/모바일 · 패드)</strong>
            <button class="btn" id="btn-close-help">닫기</button>
          </div>
          <p><strong>1) 지상 도보 & 기체 내부 탐험</strong><br/>
            • 상단에서 <strong>A연합 남부기지 / B연합 북부기지</strong>를 고르세요. 주기장에서 F 또는 탑승을 누르면 활주로로 이동합니다. 내부만 구경하려면 <strong>제자리 탑승</strong>을 누르세요.<br/>
            • <strong>비행 수첩</strong>에서 등대 관광과 착륙 도전, 첫 비행 기록을 확인할 수 있습니다. 쉬움에서는 활주로에서 자동 이륙도 가능합니다.<br/>
            • 이동: <code>WASD / 방향키</code> (또는 좌측 터치 조이스틱) · <strong>달리기: <code>Shift</code> (누르기) 또는 <code>R</code> (달리기 ON/OFF 토글)</strong> · 점프: <code>Space</code> · 앉기: <code>Ctrl</code><br/>
            • 시선: 화면 클릭 후 마우스(또는 드래그) · 1/3인칭 전환: <code>V</code><br/>
            • A연합 14종, B연합 17종입니다. B연합은 계단으로 걸어 들어가 실내를 탐험할 수 있습니다. <strong>기체</strong> 메뉴에서 선택하면 탑승 위치로 이동합니다.<br/>
            • <code>1~4</code> 키 또는 상단 버튼으로 <strong>남/여 · 1.3m/1.8m 한국 공군</strong>을 즉시 전환해 스케일을 비교할 수 있습니다.</p>
          <p><strong>2) 비행 조종 (심케이드) & 폭격</strong><br/>
            • 스로틀 가감: <code>Shift</code> (가속/AB) / <code>Ctrl</code> (감속/지상 브레이크)<br/>
            • 기체 조종: <code>W/S</code> (피치 — 하단 <em>피치정석/반전</em> 전환 가능), <code>A/D</code> (선회 롤), <code>Q/E</code> (러더)<br/>
            • 무장 투하 / 정찰: <code>Space</code> (Mk 82 연속 살보는 누르고 있기) · 폭탄창/램프: <code>B</code> · 랜딩기어: <code>G</code> · 폭탄캠: <code>C</code><br/>
            • <strong>자동 착륙 & 원위치 복귀</strong>: 비행 중 <code>L</code> 키 또는 하단 <em>자동 착륙 [L]</em> 버튼으로 활주로에 착륙해 원래 주기장 자리로 자동 주차합니다. 자동 착륙 중에도 <code>H</code> 키로 <strong>사수·후미 포탑석에 앉아 귀환 엄호</strong>를 할 수 있습니다.<br/>
            • <strong>AI 조종사 + 인간 사수/폭격수</strong>: <code>H</code> 키(또는 <em>🤖 AI 조종·사수석</em>)를 누르면 AI가 이륙·선회·폭격 항로를 맡고 플레이어는 포탑(<code>B-17</code>/<code>B-25</code>/<code>B-52</code>/<code>Ju 88</code>은 <strong>후미 테일 포탑 포함 3좌석</strong>)과 폭격수석(<code>K</code> 전환, <code>J</code>/<code>Space</code> 연사, <code>V</code> 1/3인칭)으로 전투할 수 있습니다.<br/>
            • 착륙 후 지상에서 정지하면 <code>F</code>로 다시 하차할 수 있고, 상단 난이도 버튼(<strong>🐣 쉬움 / 🦅 보통 / 🎖 전문</strong>), <code>P</code> 일시정지, <strong>⚡ 경량</strong>, <strong>전체 초기화</strong>를 지원합니다.</p>
          <p><strong>3) 14v14 공중전 · 호위기 지휘 · 방공망 · 복구 이벤트 (기본 교전 ON)</strong><br/>
            • 아군 기체와 <strong>실존 적군 AI 14종(Bf 109 · Fw 190 · A6M2 · He 111 · Il-2 · Me 262 · MiG-15/21/29/31 · Tu-95 · Su-25/27/47)</strong>이 북쪽 <strong>18.5km 적 항공기지</strong>를 중심으로 교전합니다 (상단 <em>⚔ 교전 ON / 🕊 평화</em> 및 <em>시대 프리셋</em> 전환 가능). 격추된 적기/호위기는 적정 인터벌 후 각 기지에서 자동 증원 출격합니다.<br/>
            • 공중전 조작: 전방 기총(누르기): <code>J</code> (A-10 30mm 어벤저 BRRRT / 발칸 / 기관포) · 공대공 미사일: <code>M</code> · 플레어/채프: <code>X</code> · 표적 전환: <code>T</code> (폭격기 B-52/B-17/B-25/Ju 88은 근접 적기 자동 방어포탑 사격).<br/>
            • <strong>아군 호위기 4기 명령</strong>: <code>F1</code> 밀착 호위 · <code>F2</code> 적기 요격 · <code>F3</code> 아군 기지 방어 · <code>F4</code> 적 기지 공격 · <code>F5</code> 편대 귀환.<br/>
            • <strong>피격 · 추락 복구 · 전황판</strong>: HP 60% 이하 시 엔진 연기, 30% 이하 중파 시 최대 스로틀 <strong>65% 제한</strong>, 0% 추락 시 <strong>한국 공군 긴급 정비병이 출동해 20초 후 기체를 100% 복구</strong>하며 수리 중 실시간 <strong>아군/적군 전황판</strong>을 통해 공중전과 기지/포대 수리 현황을 확인할 수 있습니다.<br/>
            • <strong>기지 · 포대 방공망 복구</strong>: 파괴된 대공포/SAM 포대(55~65초)와 기지 시설(60~75초)도 공병 복구 이벤트 후 자동으로 재가동됩니다. <strong>고도 90m 미만 초저공 침투 시 SAM 레이더 락온을 회피</strong>할 수 있으며, 미사일 경보(RWR) 시 <code>X</code> 플레어로 기만하세요.</p>
          <p><strong>4) 사격장 & 적 기지 위치</strong><br/>
            • 북쪽(<code>-Z</code>) <strong>4.2km ~ 9.0km</strong> 전방에 사격장 표적(과녁·활주로·벙커·해상함대)이, <strong>18.5km 전방</strong>에 적 항공기지 섬(활주로·격납고·지휘벙커·AAA/SAM)이 배치되어 있습니다.</p>
          <p><strong>5) 기상(자동 랜덤 · 맑음/흐림/비/눈) · 30분 밤낮 주기</strong><br/>
            • 기본적으로 날씨가 <strong>약 1.3~2.8분 간격으로 자연스럽게 자동 랜덤 변화</strong>(기본 ON)합니다. <strong>맑음 · 흐림 · 비 · 눈</strong> 버튼을 누르면 해당 날씨로 고정되며, <code>🌦자동</code> 버튼으로 언제든 자동 변화를 켜고 끌 수 있습니다.<br/>
            • 시간은 <strong>실제 30분 = 게임 내 24시간(48배속)</strong>으로 자동 흐르며, 시계 버튼으로 <strong>새벽 → 정오 → 노을 → 야간</strong> 이동 및 <code>30m▶/정지</code>(시간+자동기상 일시정지)가 가능합니다.</p>
          <p><strong>6) 자동 착륙 후 20초 내 주기장 복귀 · 보급 & 연속 출격 보너스</strong><br/>
            • 이륙 또는 폭격 임무 후 기지(활주로 · 주기장)로 돌아와 정지하거나 자동 착륙을 마치면 <strong>유조차 · 무장 카트 · 한국 공군 지상 정비 요원 5명</strong>이 출동해 급유 호스를 연결하고 무장·공대공 미사일·플레어·기체 HP를 100%까지 복구합니다.<br/>
            • 공중 출격 후 무사히 귀환해 재보급을 마칠 때마다 <strong>출격 보너스(+2 미사일 · +4 플레어 · 점수)</strong>가 지급되며, 2회차 출격부터는 <strong>아군 호위기 추가 증원</strong>도 출격합니다. 정비 중 <code>F</code>로 내려 가까이에서 구경하거나 기지 지상에서 <em>급유 · 재무장</em> 버튼으로 수동 호출도 가능합니다.</p>
        </div>
      </div>

      <div class="touch-layer hidden" id="touch-layer">
        <div id="touch-onfoot">
          <div class="v-stick-zone v-stick-left" id="stick-walk">
            <div class="v-stick-knob" id="knob-walk"></div>
            <div class="v-stick-label">이동 (외곽=달리기)</div>
          </div>
          <div class="touch-action-cluster">
            <button class="touch-btn" id="t-run-foot">달리기</button>
            <button class="touch-btn" id="t-jump">점프</button>
            <button class="touch-btn" id="t-crouch">앉기</button>
            <button class="touch-btn" id="t-bay-foot">문/램프</button>
            <button class="touch-btn" id="t-cam-foot">시점</button>
            <button class="touch-btn primary" id="t-board-foot">탑승 · 출발</button>
          </div>
        </div>

        <div id="touch-pilot" class="hidden">
          <div class="v-stick-zone touch-flight-stick" id="stick-flight">
            <span class="stick-dir-hint top">▲</span>
            <span class="stick-dir-hint bottom">▼</span>
            <span class="stick-dir-hint left">◀</span>
            <span class="stick-dir-hint right">▶</span>
            <div class="v-stick-knob" id="knob-flight"></div>
            <div class="v-stick-label" id="stick-flight-label">기수·선회 (▼상승)</div>
          </div>
          <div class="touch-throttle-wrap" id="touch-throttle">
            <div class="touch-throttle-fill" id="touch-throttle-fill" style="height:0%"></div>
            <span class="touch-throttle-text">▲100</span>
            <span class="touch-throttle-text" id="touch-throttle-pct">0%</span>
          </div>
          <button class="touch-aux-toggle" id="t-aux-toggle" title="러더 · 브레이크 · 자이로 · 스틱 좌우 전환">⚙ 보조 ▾</button>
          <div class="touch-aux-drawer hidden" id="touch-aux-drawer">
            <button class="touch-mini-btn" id="t-yaw-l">◀ 러더</button>
            <button class="touch-mini-btn" id="t-yaw-r">러더 ▶</button>
            <button class="touch-mini-btn" id="t-brake">브레이크</button>
            <button class="touch-mini-btn" id="t-gyro">자이로</button>
            <button class="touch-mini-btn" id="t-swap-hand">🕹 좌↔우</button>
            <button class="touch-mini-btn" id="t-pitch-flip">↕ ▼상승</button>
          </div>
          <div class="touch-combat-row">
            <button class="touch-mini-btn combat" id="t-a2a">🚀 미사일</button>
            <button class="touch-mini-btn combat" id="t-flare">✨ 플레어</button>
            <button class="touch-mini-btn combat" id="t-target">🎯 표적</button>
          </div>
          <button class="touch-gun-btn" id="t-gun">🔥<br/>기총</button>
          <button class="touch-fire-btn" id="t-fire">💣<br/>폭탄</button>
        </div>
      </div>
      `
    );

    // 캐시 & 이벤트 바인딩
    this.topBarEl = this.q('.top-bar');
    this.aircraftBarItemsEl = this.q('#aircraft-bar-items');
    this.aircraftMenuBtn = this.q('#btn-menu-aircraft') as HTMLButtonElement;
    this.avatarMenuBtn = this.q('#btn-menu-avatar') as HTMLButtonElement;
    this.envMenuBtn = this.q('#btn-menu-env') as HTMLButtonElement;
    this.avatarPopoverEl = this.q('#popover-avatar');
    this.envPopoverEl = this.q('#popover-env');
    this.statusEl = this.q('#hud-status');
    this.bindLog();
    this.q('#home-a').onclick = () => this.engine.selectTeam('A');
    this.q('#home-b').onclick = () => this.engine.selectTeam('B');
    this.q('#board-here').onclick = () => this.engine.boardInPlace();
    this.toastEl = this.q('#hud-toast');
    this.onfootPromptEl = this.q('#onfoot-prompt');
    this.promptTextEl = this.q('#onfoot-prompt-text');
    this.flightHudEl = this.q('#flight-hud');
    this.speedValEl = this.q('#hud-speed');
    this.throtValEl = this.q('#hud-throttle');
    this.altValEl = this.q('#hud-alt');
    this.hdgValEl = this.q('#hud-hdg');
    this.targetValEl = this.q('#hud-targets');
    this.horizonLineEl = this.q('#horizon-line');
    this.ccipEl = this.q('#ccip-reticle');
    this.weaponCardEl = this.q('#weapon-hud-card');
    this.drawerEl = this.q('#loadout-drawer');
    this.weaponListEl = this.q('#weapon-list');
    this.helpModalEl = this.q('#help-modal');
    this.touchLayerEl = this.q('#touch-layer');
    this.touchOnFootGroup = this.q('#touch-onfoot');
    this.touchPilotGroup = this.q('#touch-pilot');
    this.touchThrottleFill = this.q('#touch-throttle-fill');
    this.touchThrottleText = this.q('#touch-throttle-pct');

    this.uiModeBtn = this.q('#btn-uimode') as HTMLButtonElement;
    this.lightGfxBtn = this.q('#btn-light-gfx') as HTMLButtonElement;
    this.camBtn = this.q('#btn-cam') as HTMLButtonElement;
    this.helmetBtn = this.q('#btn-helmet') as HTMLButtonElement;
    this.soundBtn = this.q('#btn-sound') as HTMLButtonElement;
    this.invertBtn = this.q('#btn-invert-pitch') as HTMLButtonElement;
    this.autoLevelBtn = this.q('#btn-autolevel') as HTMLButtonElement;
    this.autoLandBtn = this.q('#btn-autoland') as HTMLButtonElement;
    this.aiPilotBtn = this.q('#btn-ai-pilot') as HTMLButtonElement;
    this.spCrewHudEl = this.q('#sp-crew-hud');
    this.spCrewInfoEl = this.q('#sp-crew-info');
    this.spCrewCrosshairEl = this.q('#sp-crew-crosshair');
    this.spCrewStationBtn = this.q('#sp-crew-station') as HTMLButtonElement;
    this.spCrewCamBtn = this.q('#sp-crew-cam') as HTMLButtonElement;
    this.flightBottomBarEl = this.q('.flight-bottom-bar');
    this.flightSecondaryActionsEl = this.q('#flight-secondary-actions');
    this.flightMoreBtn = this.q('#btn-flight-more') as HTMLButtonElement;
    this.autoLandBannerEl = this.q('#autoland-banner');
    this.gyroBtn = this.q('#t-gyro') as HTMLButtonElement;
    this.touchAuxDrawerEl = this.q('#touch-aux-drawer');
    this.touchAuxToggleBtn = this.q('#t-aux-toggle') as HTMLButtonElement;
    this.touchSwapHandBtn = this.q('#t-swap-hand') as HTMLButtonElement;
    this.touchPitchFlipBtn = this.q('#t-pitch-flip') as HTMLButtonElement;
    this.stickFlightLabelEl = this.q('#stick-flight-label');
    this.touchPilotGroup.classList.toggle('stick-right', this.touchStickRight);
    this.touchSwapHandBtn.classList.toggle('active', this.touchStickRight);
    this.runBtn = this.q('#btn-run') as HTMLButtonElement;
    this.touchRunBtn = this.q('#t-run-foot');
    this.autoWeatherBtn = this.q('#btn-weather-auto') as HTMLButtonElement;
    this.timeJumpBtn = this.q('#btn-time-jump') as HTMLButtonElement;
    this.timePauseBtn = this.q('#btn-time-pause') as HTMLButtonElement;
    this.compassBarEl = this.q('.compass-bar');
    this.compassTapeEl = this.q('#compass-tape');
    this.gVignetteEl = this.q('#g-vignette');
    this.iasValEl = this.q('#hud-mach');
    this.vsiValEl = this.q('#hud-vsi');
    this.fuelValEl = this.q('#hud-fuel');
    this.serviceBannerEl = this.q('#ground-service-banner');
    this.serviceBannerTextEl = this.q('#service-banner-text');
    this.serviceProgressFillEl = this.q('#service-progress-fill');
    this.servicePromptBtn = this.q('#btn-service-prompt') as HTMLButtonElement;
    this.serviceFlightBtn = this.q('#btn-service-flight') as HTMLButtonElement;
    this.combatToggleBtn = this.q('#btn-combat-toggle') as HTMLButtonElement;
    this.eraCycleBtn = this.q('#btn-era-cycle') as HTMLButtonElement;
    this.spDiffBtn = this.q('#btn-sp-diff') as HTMLButtonElement;
    this.combatPanelEl = this.q('#combat-panel');
    this.hpTextEl = this.q('#hp-text');
    this.hpStageEl = this.q('#hp-stage');
    this.hpFillEl = this.q('#hp-fill');
    this.combatTelemetryEl = this.q('#combat-telemetry');
    this.combatActionsEl = this.q('#combat-quick-actions');
    this.cannonFlightBtn = this.q('#btn-cannon-flight') as HTMLButtonElement;
    this.a2aFlightBtn = this.q('#btn-a2a-flight') as HTMLButtonElement;
    this.flareFlightBtn = this.q('#btn-flare-flight') as HTMLButtonElement;
    this.targetFlightBtn = this.q('#btn-target-flight') as HTMLButtonElement;
    this.rwrBannerEl = this.q('#rwr-banner');
    this.cockpitVisorEl = this.q('#cockpit-visor-overlay');
    this.pauseBtn = this.q('#btn-pause') as HTMLButtonElement;
    this.pauseOverlayEl = this.q('#pause-overlay');
    this.pauseSummaryEl = this.q('#pause-summary');
    this.battleFeedEl = this.q('#battle-feed');
    this.downedPanelEl = this.q('#downed-tactical-panel');
    this.downedTitleEl = this.q('#downed-title');
    this.downedProgressFillEl = this.q('#downed-progress-fill');
    this.downedGridEl = this.q('#downed-grid');
    this.downedRepairsEl = this.q('#downed-repairs');
    this.downedFeedEl = this.q('#downed-feed');
    this.downedBodyEl = this.q('#downed-body');
    this.downedCollapseBtn = this.q('#btn-downed-collapse') as HTMLButtonElement;
    this.hudRightEl = this.q('.hud-right');
    this.fullscreenBtn = this.q('#btn-fullscreen') as HTMLButtonElement;
    this.targetLockBoxEl = this.q('#target-lock-box');
    this.targetLockLabelEl = this.q('#target-lock-label');
    this.targetLeadPipEl = this.q('#target-lead-pip');
    this.iffLayerEl = this.q('#iff-layer');
    for (let i = 0; i < 16; i++) {
      const el = document.createElement('div');
      el.className = 'iff-marker hidden';
      const iconEl = document.createElement('span');
      iconEl.className = 'iff-icon';
      const tagEl = document.createElement('span');
      tagEl.className = 'iff-tag';
      el.append(iconEl, tagEl);
      this.iffLayerEl.appendChild(el);
      this.iffPool.push({ el, iconEl, tagEl });
    }
    this.hitmarkerEl = this.q('#hud-hitmarker');
    this.scorePopupStackEl = this.q('#score-popup-stack');
    this.flightAmmoStripEl = this.q('#flight-ammo-strip');
    this.spCrewAmmoStripEl = this.q('#sp-crew-ammo-strip');
    this.spCrewCannonBtn = this.q('#sp-crew-cannon') as HTMLButtonElement;
    this.spCrewBombBtn = this.q('#sp-crew-bomb') as HTMLButtonElement;
    this.spCrewMissileBtn = this.q('#sp-crew-missile') as HTMLButtonElement;
    this.spCrewFlareBtn = this.q('#sp-crew-flare') as HTMLButtonElement;
    this.spCrewAutolandBtn = this.q('#sp-crew-autoland') as HTMLButtonElement;
    this.spCrewManualBtn = this.q('#sp-crew-manual') as HTMLButtonElement;
    this.mpBtn = this.q('#btn-multiplayer') as HTMLButtonElement;
    this.escortCmdBarEl = this.q('#escort-cmd-bar');
    this.mpWingmanBarEl = this.q('#mp-wingman-bar');
    this.mpSpectateBtn = this.q('#btn-mp-spectate') as HTMLButtonElement;
    this.flightHudEl.appendChild(this.minimap.element);

    this.mpBtn.addEventListener('click', () => {
      if (this.engine.mpClient.connected || this.mpOverlay.modalOpen) {
        this.mpOverlay.setModalOpen(!this.mpOverlay.modalOpen);
      } else {
        this.mpOverlay.selectAlliance(this.engine.homeTeam);
        this.engine.enterMultiplayerMode();
        this.mpOverlay.setModalOpen(true);
      }
      this.mpBtn.blur();
    });
    this.mpSpectateBtn.addEventListener('click', () => {
      this.engine.mpCycleSpectate();
      this.mpSpectateBtn.blur();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-mp-wingman]').forEach((btn) => {
      const cmd = btn.dataset.mpWingman as MpWingmanCommand;
      this.mpWingmanButtons.set(cmd, btn);
      btn.addEventListener('click', () => {
        this.engine.mpSetWingmanCommand(cmd);
        btn.blur();
      });
    });

    this.runBtn.addEventListener('click', () => {
      const on = this.engine.input.toggleRun();
      this.engine.showToast(on ? '달리기 모드 ON (WASD 이동 시 빠르게 질주)' : '달리기 모드 OFF (기본 걷기)', 2.0);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.jump as AircraftId;
        this.drawerTab = id;
        this.openTopMenu = 'none';
        this.engine.teleportNearAircraft(id);
        this.syncTopMenusDom(this.lastPlayerMode);
        if (this.drawerOpen) this.renderWeaponList();
      });
    });

    this.aircraftMenuBtn.addEventListener('click', () => {
      if (this.lastPlayerMode === 'piloting' || this.detectedTouch) {
        this.openTopMenu = this.openTopMenu === 'aircraft' ? 'none' : 'aircraft';
      } else {
        this.openTopMenu = 'none';
        this.onFootAircraftExpanded = !this.onFootAircraftExpanded;
      }
      this.syncTopMenusDom(this.lastPlayerMode);
      this.syncTopBarLayoutFn?.();
      this.aircraftMenuBtn.blur();
    });

    this.avatarMenuBtn.addEventListener('click', () => {
      this.openTopMenu = this.openTopMenu === 'avatar' ? 'none' : 'avatar';
      this.syncTopMenusDom(this.lastPlayerMode);
      this.avatarMenuBtn.blur();
    });

    this.envMenuBtn.addEventListener('click', () => {
      this.openTopMenu = this.openTopMenu === 'env' ? 'none' : 'env';
      this.syncTopMenusDom(this.lastPlayerMode);
      this.envMenuBtn.blur();
    });

    document.addEventListener('pointerdown', (e) => {
      if (this.openTopMenu === 'none') return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.top-bar') || target.closest('.top-popover')) return;
      this.openTopMenu = 'none';
      this.syncTopMenusDom(this.lastPlayerMode);
    });

    this.flightAmmoStripEl.addEventListener('click', (e) => {
      if ((e.target as HTMLElement | null)?.closest('[data-weapon-info]')) {
        this.weaponCardExpanded = !this.weaponCardExpanded;
        this.weaponCardEl.classList.toggle('hidden', !this.weaponCardExpanded);
        this.lastFlightAmmoKey = '';
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-char]').forEach((btn) => {
      const cid = btn.dataset.char!;
      this.charButtons.set(cid, btn);
      btn.addEventListener('click', () => {
        this.engine.setCharacter(cid as keyof typeof CHARACTER_PRESETS);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      const id = btn.dataset.tab as AircraftId;
      this.tabButtons.set(id, btn);
      btn.addEventListener('click', () => {
        this.drawerTab = id;
        this.renderWeaponList();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      const w = btn.dataset.weather as WeatherType;
      this.weatherButtons.set(w, btn);
      btn.addEventListener('click', () => {
        this.engine.setWeather(w);
        btn.blur();
      });
    });

    this.autoWeatherBtn.addEventListener('click', () => {
      this.engine.toggleAutoWeather();
      this.autoWeatherBtn.blur();
    });
    this.timeJumpBtn.addEventListener('click', () => {
      this.engine.cycleTimePreset();
      this.timeJumpBtn.blur();
    });
    this.timePauseBtn.addEventListener('click', () => {
      this.engine.toggleTimePaused();
      this.timePauseBtn.blur();
    });

    this.q('#btn-runway').addEventListener('click', () => {
      this.openTopMenu = 'none';
      this.engine.prepareRunwayTakeoff(this.drawerTab);
      this.syncTopMenusDom(this.lastPlayerMode);
    });
    this.q('#btn-helmet').addEventListener('click', () => this.engine.toggleHelmet());
    this.q('#btn-loadout').addEventListener('click', () => this.toggleLoadoutDrawer());
    this.q('#btn-close-drawer').addEventListener('click', () => this.toggleLoadoutDrawer());
    this.combatToggleBtn.addEventListener('click', () => {
      this.engine.toggleCombatMode();
      this.combatToggleBtn.blur();
    });
    this.eraCycleBtn.addEventListener('click', () => {
      this.engine.cycleCombatEra();
      this.eraCycleBtn.blur();
    });
    this.spDiffBtn.addEventListener('click', () => {
      this.engine.cycleSingleDifficulty();
      this.spDiffBtn.blur();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-escort-cmd]').forEach((btn) => {
      const cmd = btn.dataset.escortCmd as EscortCommand;
      this.escortCmdButtons.set(cmd, btn);
      btn.addEventListener('click', () => {
        this.engine.setEscortCommand(cmd);
        btn.blur();
      });
    });

    const setGunHeld = (v: boolean) => {
      this.engine.input.touchGunHeld = v;
      this.cannonFlightBtn.classList.toggle('active', v);
    };
    this.cannonFlightBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        this.cannonFlightBtn.setPointerCapture(e.pointerId);
      } catch {
        // Firefox/터치 환경 폴백
      }
      setGunHeld(true);
    });
    this.cannonFlightBtn.addEventListener('pointerup', () => setGunHeld(false));
    this.cannonFlightBtn.addEventListener('pointercancel', () => setGunHeld(false));
    this.cannonFlightBtn.addEventListener('lostpointercapture', () => setGunHeld(false));
    this.a2aFlightBtn.addEventListener('click', () => {
      this.engine.fireA2AMissileAction();
      this.a2aFlightBtn.blur();
    });
    this.flareFlightBtn.addEventListener('click', () => {
      this.engine.deployFlareAction();
      this.flareFlightBtn.blur();
    });
    this.targetFlightBtn.addEventListener('click', () => {
      this.engine.cycleTargetAction();
      this.targetFlightBtn.blur();
    });
    this.q('#btn-cam').addEventListener('click', () => this.engine.input.triggerAction('toggleCamera'));
    this.pauseBtn.addEventListener('click', () => {
      this.engine.togglePause();
      this.pauseBtn.blur();
    });
    this.q('#btn-resume-pause').addEventListener('click', () => this.engine.setPaused(false));
    this.q('#btn-reset-pause').addEventListener('click', () => this.engine.resetSimulation());
    this.q('#btn-reset').addEventListener('click', () => this.engine.resetSimulation());

    this.q('#btn-board-prompt').addEventListener('click', () =>
      this.engine.input.triggerAction('boardOrExit')
    );
    this.q('#btn-ai-crew-prompt').addEventListener('click', () => {
      const targetId = this.engine.characterCtrl.nearbyAircraftId;
      this.engine.toggleSingleAiPilot(targetId ?? undefined);
    });
    this.q('#btn-bay-prompt').addEventListener('click', () =>
      this.engine.input.triggerAction('toggleBay')
    );
    this.servicePromptBtn.addEventListener('click', () => {
      this.engine.requestGroundService();
      this.servicePromptBtn.blur();
    });

    this.q('#btn-bay-flight').addEventListener('click', () =>
      this.engine.input.triggerAction('toggleBay')
    );
    this.q('#btn-gear-flight').addEventListener('click', () =>
      this.engine.input.triggerAction('toggleGear')
    );
    this.q('#btn-bombcam-flight').addEventListener('click', () =>
      this.engine.input.triggerAction('toggleBombCam')
    );
    this.serviceFlightBtn.addEventListener('click', () => {
      this.engine.requestGroundService();
      this.serviceFlightBtn.blur();
    });
    this.q('#btn-exit-flight').addEventListener('click', () =>
      this.engine.input.triggerAction('boardOrExit')
    );
    this.autoLevelBtn.addEventListener('click', () => this.engine.toggleAutoLevel());
    this.autoLandBtn.addEventListener('click', () => this.engine.toggleAutoLand());
    this.aiPilotBtn.addEventListener('click', () => {
      this.engine.toggleSingleAiPilot();
      this.aiPilotBtn.blur();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-sp-mission]').forEach((btn) => {
      const m = btn.dataset.spMission as AiPilotMission;
      this.spCrewMissionButtons.set(m, btn);
      btn.addEventListener('click', () => {
        this.engine.setSingleAiMission(m);
        btn.blur();
      });
    });
    this.spCrewStationBtn.addEventListener('click', () => this.engine.toggleCrewStation());
    const setSpGun = (v: boolean) => {
      this.engine.input.touchGunHeld = v;
      this.q('#sp-crew-cannon').classList.toggle('active', v);
    };
    const spCannonBtn = this.q('#sp-crew-cannon');
    spCannonBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        spCannonBtn.setPointerCapture(e.pointerId);
      } catch {
        // Firefox/터치 환경 폴백
      }
      setSpGun(true);
    });
    spCannonBtn.addEventListener('pointerup', () => setSpGun(false));
    spCannonBtn.addEventListener('pointercancel', () => setSpGun(false));
    spCannonBtn.addEventListener('lostpointercapture', () => setSpGun(false));
    this.spCrewAutolandBtn.addEventListener('click', () => {
      this.engine.toggleAutoLand();
      this.spCrewAutolandBtn.blur();
    });
    this.q('#sp-crew-bomb').addEventListener('click', () => this.engine.spCrewFire('bomb'));
    this.q('#sp-crew-missile').addEventListener('click', () => this.engine.spCrewFire('missile'));
    this.q('#sp-crew-flare').addEventListener('click', () => this.engine.spCrewFire('flare'));
    this.spCrewCamBtn.addEventListener('click', () => this.engine.toggleCameraMode());
    this.q('#sp-crew-bombcam').addEventListener('click', () =>
      this.engine.input.triggerAction('toggleBombCam')
    );
    this.spCrewManualBtn.addEventListener('click', () => this.engine.toggleSingleAiPilot());

    this.lightGfxBtn.addEventListener('click', () => {
      this.engine.setMobileLightGraphics(!this.engine.mpRenderer.mobileLightMode);
      this.lightGfxBtn.blur();
    });

    const syncPitchUi = () => {
      const inv = this.engine.input.arcadePitchInvert;
      setText(this.invertBtn, inv ? '피치반전(▲상승)' : '피치정석(▼상승)');
      this.invertBtn.classList.toggle('active', inv);
      setText(this.touchPitchFlipBtn, inv ? '↕ ▲상승' : '↕ ▼상승');
      this.touchPitchFlipBtn.classList.toggle('active', inv);
      setText(this.stickFlightLabelEl, inv ? '기수·선회 (▲상승)' : '기수·선회 (▼상승)');
    };
    syncPitchUi();
    this.invertBtn.addEventListener('click', () => {
      this.engine.input.arcadePitchInvert = !this.engine.input.arcadePitchInvert;
      syncPitchUi();
      this.invertBtn.blur();
    });
    this.flightMoreBtn.addEventListener('click', () => {
      this.flightMoreOpen = !this.flightMoreOpen;
      this.flightSecondaryActionsEl.classList.toggle('expanded', this.flightMoreOpen);
      this.flightMoreBtn.classList.toggle('active', this.flightMoreOpen);
      setText(this.flightMoreBtn, this.flightMoreOpen ? '⚙ 기체 ▴' : '⚙ 기체 ▾');
      this.flightMoreBtn.blur();
    });

    this.soundBtn.addEventListener('click', () => {
      this.engine.sound.unlock();
      const next = !this.engine.sound.isMuted();
      this.engine.sound.setMuted(next);
      this.soundBtn.textContent = next ? '🔇' : '🔊';
    });

    const getFsElement = () =>
      document.fullscreenElement ??
      (document as unknown as { webkitFullscreenElement?: Element | null }).webkitFullscreenElement ??
      null;
    const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    const canExpand = () => Boolean((typeof root.requestFullscreen === "function" && document.fullscreenEnabled !== false) ||
      (root.webkitRequestFullscreen && (document as Document & {webkitFullscreenEnabled?:boolean}).webkitFullscreenEnabled !== false));
    const syncFullscreenUi = () => {
      const isFs = Boolean(getFsElement());
      this.fullscreenBtn.classList.toggle('active', isFs);
      const supported = canExpand();
      this.fullscreenBtn.hidden = !supported && standalone();
      this.fullscreenBtn.title = isFs ? '전체화면 종료' : supported ? '전체화면' : '홈 화면에 추가하는 방법';
      this.fullscreenBtn.setAttribute('aria-label', this.fullscreenBtn.title);
      setText(this.fullscreenBtn, isFs ? '🗗' : supported ? '⛶' : '앱 설치');
      this.syncTopBarLayoutFn?.();
    };
    this.fullscreenBtn.addEventListener('click', async () => {
      try {
        if (getFsElement()) {
          const exitFn =
            document.exitFullscreen?.bind(document) ??
            (document as unknown as { webkitExitFullscreen?: () => Promise<void> }).webkitExitFullscreen?.bind(
              document
            );
          await exitFn?.();
        } else {
          const reqFn = document.fullscreenEnabled !== false && root.requestFullscreen
            ? root.requestFullscreen.bind(root) : root.webkitRequestFullscreen?.bind(root);
          if (!reqFn || !canExpand()) {
            installHelp();
          } else {
            await reqFn();
          }
        }
      } catch {
        this.engine.showToast('전체화면을 전환할 수 없습니다 (브라우저 정책/미지원 환경)', 2.4);
      }
      syncFullscreenUi();
      this.fullscreenBtn.blur();
    });
    syncFullscreenUi();
    document.addEventListener('fullscreenchange', syncFullscreenUi);
    document.addEventListener('webkitfullscreenchange', syncFullscreenUi);

    this.downedCollapseBtn.addEventListener('click', () => {
      this.downedCollapsed = !this.downedCollapsed;
      this.downedBodyEl.classList.toggle('hidden', this.downedCollapsed);
      setText(this.downedCollapseBtn, this.downedCollapsed ? '펼치기 ▴' : '접기 ▾');
      this.downedCollapseBtn.blur();
    });

    this.uiModeBtn.addEventListener('click', () => {
      this.uiPref =
        this.uiPref === 'auto' ? 'touch' : this.uiPref === 'touch' ? 'desktop' : 'auto';
      this.uiModeBtn.textContent =
        this.uiPref === 'auto'
          ? 'UI: 자동'
          : this.uiPref === 'touch'
          ? 'UI: 터치'
          : 'UI: PC';
    });

    this.q('#btn-help').addEventListener('click', () => {
      this.helpOpen = true;
      this.helpModalEl.classList.remove('hidden');
    });
    this.q('#btn-close-help').addEventListener('click', () => {
      this.helpOpen = false;
      this.helpModalEl.classList.add('hidden');
    });
    this.helpModalEl.addEventListener('click', (e) => {
      if (e.target === this.helpModalEl) {
        this.helpOpen = false;
        this.helpModalEl.classList.add('hidden');
      }
    });

    this.bindTouchControls();
  }

  private bindTouchControls(): void {
    // 좌측 도보 조이스틱
    this.bindVirtualStick(
      this.q('#stick-walk'),
      this.q('#knob-walk'),
      (nx, ny) => {
        this.engine.input.touchMoveX = nx;
        this.engine.input.touchMoveY = -ny;
        this.engine.input.touchSprint = Math.hypot(nx, ny) > 0.74;
      }
    );

    // 비행 피치/롤 조이스틱 (기본 왼손 · 좌↔우 전환 가능)
    this.bindVirtualStick(
      this.q('#stick-flight'),
      this.q('#knob-flight'),
      (nx, ny) => {
        this.engine.input.touchRoll = nx;
        this.engine.input.touchPitch = ny; // InputManager가 arcadePitchInvert 반영
      }
    );

    // 세로 스로틀 슬라이더
    const throtEl = this.q('#touch-throttle');
    let throtPid: number | null = null;
    const applyThrot = (clientY: number) => {
      const rect = throtEl.getBoundingClientRect();
      const frac = 1 - (clientY - rect.top) / rect.height;
      const clamped = Math.max(0, Math.min(1, frac));
      this.engine.input.touchThrottle = clamped;
      this.touchThrottleFill.style.height = `${Math.round(clamped * 100)}%`;
      this.touchThrottleText.textContent = `${Math.round(clamped * 100)}%`;
    };
    throtEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      throtPid = e.pointerId;
      try {
        throtEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      applyThrot(e.clientY);
    });
    throtEl.addEventListener('pointermove', (e) => {
      if (e.pointerId === throtPid) applyThrot(e.clientY);
    });
    const endThrot = (e: PointerEvent) => {
      if (e.pointerId === throtPid) throtPid = null;
    };
    throtEl.addEventListener('pointerup', endThrot);
    throtEl.addEventListener('pointercancel', endThrot);
    throtEl.addEventListener('lostpointercapture', endThrot);

    // 도보 터치 버튼
    const holdBtn = (id: string, onSet: (v: boolean) => void) => {
      const el = this.q(id);
      let activePid: number | null = null;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        activePid = e.pointerId;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        el.classList.add('pressed');
        onSet(true);
      });
      const release = (e: PointerEvent) => {
        if (activePid !== null && e.pointerId !== activePid && e.type !== 'lostpointercapture') return;
        activePid = null;
        el.classList.remove('pressed');
        onSet(false);
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('lostpointercapture', release);
    };

    holdBtn('#t-jump', (v) => (this.engine.input.touchJumpHeld = v));
    this.touchRunBtn.addEventListener('click', () => {
      const on = this.engine.input.toggleRun();
      this.engine.showToast(on ? '달리기 ON' : '달리기 OFF', 1.6);
    });
    this.q('#t-crouch').addEventListener('click', () => {
      this.engine.input.touchCrouchToggle = !this.engine.input.touchCrouchToggle;
      this.q('#t-crouch').classList.toggle('active', this.engine.input.touchCrouchToggle);
    });
    this.q('#t-bay-foot').addEventListener('click', () =>
      this.engine.input.triggerAction('toggleBay')
    );
    this.q('#t-cam-foot').addEventListener('click', () =>
      this.engine.input.triggerAction('toggleCamera')
    );
    this.q('#t-board-foot').addEventListener('click', () =>
      this.engine.input.triggerAction('boardOrExit')
    );

    // 비행 터치 버튼 (러더, 브레이크, 발사, 자이로)
    holdBtn('#t-yaw-l', (v) => (this.engine.input.touchYaw = v ? 1 : 0));
    holdBtn('#t-yaw-r', (v) => (this.engine.input.touchYaw = v ? -1 : 0));
    holdBtn('#t-brake', (v) => (this.engine.input.touchBrakeHeld = v));
    holdBtn('#t-fire', (v) => {
      if (v) this.engine.input.triggerAction('firePress');
      this.engine.input.touchFireHeld = v;
    });
    holdBtn('#t-gun', (v) => {
      this.engine.input.touchGunHeld = v;
    });
    this.q('#t-a2a').addEventListener('click', () => this.engine.fireA2AMissileAction());
    this.q('#t-flare').addEventListener('click', () => this.engine.deployFlareAction());
    this.q('#t-target').addEventListener('click', () => this.engine.cycleTargetAction());

    this.gyroBtn.addEventListener('click', async () => {
      const active = await this.engine.input.toggleGyro();
      this.gyroBtn.classList.toggle('active', active);
      this.engine.showToast(
        active ? '자이로 틸트 조종 ON (기기를 기울여 조종)' : '자이로 틸트 조종 OFF',
        2.2
      );
    });

    this.touchAuxToggleBtn.addEventListener('click', () => {
      this.touchAuxOpen = !this.touchAuxOpen;
      this.touchAuxDrawerEl.classList.toggle('hidden', !this.touchAuxOpen);
      this.touchAuxToggleBtn.classList.toggle('active', this.touchAuxOpen);
      setText(this.touchAuxToggleBtn, this.touchAuxOpen ? '⚙ 보조 ▴' : '⚙ 보조 ▾');
      this.touchAuxToggleBtn.blur();
    });

    this.touchSwapHandBtn.addEventListener('click', () => {
      this.touchStickRight = !this.touchStickRight;
      this.touchPilotGroup.classList.toggle('stick-right', this.touchStickRight);
      this.touchSwapHandBtn.classList.toggle('active', this.touchStickRight);
      try {
        window.localStorage?.setItem(
          'airforce3d_touch_stick_side',
          this.touchStickRight ? 'right' : 'left'
        );
      } catch {
        // ignore storage errors
      }
      this.engine.showToast(
        this.touchStickRight
          ? '🕹 오른손 스틱 · 왼손 무장 (HOTAS 스타일)'
          : '🕹 왼손 스틱 · 오른손 무장 (스위치 스타일)',
        2.4
      );
      this.touchSwapHandBtn.blur();
    });

    this.touchPitchFlipBtn.addEventListener('click', () => {
      this.engine.input.arcadePitchInvert = !this.engine.input.arcadePitchInvert;
      const inv = this.engine.input.arcadePitchInvert;
      setText(this.invertBtn, inv ? '피치반전(▲상승)' : '피치정석(▼상승)');
      this.invertBtn.classList.toggle('active', inv);
      setText(this.touchPitchFlipBtn, inv ? '↕ ▲상승' : '↕ ▼상승');
      this.touchPitchFlipBtn.classList.toggle('active', inv);
      setText(this.stickFlightLabelEl, inv ? '기수·선회 (▲상승)' : '기수·선회 (▼상승)');
      this.engine.showToast(
        inv
          ? '↕ 스틱 위로 밀면 기수 상승 (스위치/일반형)'
          : '↕ 스틱 아래로 당기면 기수 상승 (비행기 정석)',
        2.2
      );
      this.touchPitchFlipBtn.blur();
    });

    const syncTopBarOffset = () => {
      const bottom = this.topBarEl.getBoundingClientRect().bottom;
      if (bottom > 0) {
        this.root.style.setProperty('--hud-top-offset', `${Math.max(54, Math.ceil(bottom + 8))}px`);
      }
      if (this.openTopMenu === 'avatar') {
        this.alignPopover(this.avatarMenuBtn, this.avatarPopoverEl);
      } else if (this.openTopMenu === 'env') {
        this.alignPopover(this.envMenuBtn, this.envPopoverEl);
      }
    };
    this.syncTopBarLayoutFn = syncTopBarOffset;
    this.syncTopMenusDom(this.lastPlayerMode);
    syncTopBarOffset();
    requestAnimationFrame(syncTopBarOffset);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncTopBarOffset);
      ro.observe(this.topBarEl);
    }
    window.addEventListener('resize', syncTopBarOffset, { passive: true });
  }

  private bindVirtualStick(
    zone: HTMLElement,
    knob: HTMLElement,
    onChange: (nx: number, ny: number) => void
  ): void {
    let activePid: number | null = null;

    const update = (cx: number, cy: number) => {
      const rect = zone.getBoundingClientRect();
      const maxR = rect.width * 0.42;
      const dx = cx - (rect.left + rect.width / 2);
      const dy = cy - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      const scale = dist > maxR ? maxR / dist : 1;
      const kx = dx * scale;
      const ky = dy * scale;
      knob.style.transform = `translate(${kx}px, ${ky}px)`;
      onChange(kx / maxR, ky / maxR);
    };

    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      activePid = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      update(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId === activePid) update(e.clientX, e.clientY);
    });
    const reset = (e: PointerEvent) => {
      if (activePid === null) return;
      if (e.type !== 'lostpointercapture' && e.pointerId !== activePid) return;
      activePid = null;
      knob.style.transform = 'translate(0px, 0px)';
      onChange(0, 0);
    };
    zone.addEventListener('pointerup', reset);
    zone.addEventListener('pointercancel', reset);
    zone.addEventListener('lostpointercapture', reset);
  }

  private renderWeaponList(): void {
    for (const [id, btn] of this.tabButtons) {
      btn.classList.toggle('active', id === this.drawerTab);
    }

    const rt = this.engine.aircrafts.get(this.drawerTab)!;
    const list = getWeaponsForAircraft(this.drawerTab);
    this.weaponListEl.innerHTML = '';

    for (const w of list) {
      const meta = AUTHENTICITY_META[w.authenticity];
      const equipped = rt.equippedWeaponId === w.id;
      const item = document.createElement('button');
      item.className = `weapon-item ${equipped ? 'equipped' : ''}`;
      item.innerHTML = `
        <div class="weapon-item-top">
          <span>${w.name}</span>
          <span class="badge ${meta.badgeClass}">${w.authenticityLabel}</span>
        </div>
        <div class="weapon-item-sub">${w.categoryLabel} · 최대 ${w.maxCount}발 · ${w.massKg.toLocaleString()}kg</div>
        <div class="weapon-item-note">${w.authenticityNote}</div>
        <div class="weapon-item-note" style="color:#d6e4f0;">${w.description}</div>
      `;
      item.addEventListener('click', () => {
        this.engine.selectWeapon(this.drawerTab, w.id);
        this.renderWeaponList();
      });
      this.weaponListEl.appendChild(item);
    }
  }

  private alignPopover(anchor: HTMLElement, pop: HTMLElement): void {
    const aRect = anchor.getBoundingClientRect();
    const pWidth = Math.min(460, Math.max(240, pop.offsetWidth || 340));
    const maxLeft = Math.max(8, window.innerWidth - pWidth - 8);
    const left = Math.max(8, Math.min(maxLeft, aRect.left));
    pop.style.left = `${left}px`;
  }

  private syncTopMenusDom(mode: PlayerMode): void {
    const isPiloting = mode === 'piloting';
    const aircraftAsPopover = (isPiloting || this.detectedTouch) && this.openTopMenu === 'aircraft';
    const aircraftInlineShown = !isPiloting && !this.detectedTouch && this.onFootAircraftExpanded;
    const aircraftShown = aircraftAsPopover || aircraftInlineShown;

    this.aircraftBarItemsEl.classList.toggle('collapsed', !aircraftShown);
    this.aircraftBarItemsEl.classList.toggle('as-popover', aircraftAsPopover);
    this.q('#bar-aircraft-group').classList.toggle('popover-open', aircraftAsPopover);
    this.aircraftMenuBtn.classList.toggle('active', aircraftAsPopover);
    setText(this.aircraftMenuBtn, `✈ 기체 ${aircraftShown ? '▴' : '▾'}`);

    const avatarOpen = this.openTopMenu === 'avatar';
    const envOpen = this.openTopMenu === 'env';
    this.avatarPopoverEl.classList.toggle('hidden', !avatarOpen);
    this.envPopoverEl.classList.toggle('hidden', !envOpen);
    this.avatarMenuBtn.classList.toggle('active', avatarOpen);
    this.envMenuBtn.classList.toggle('active', envOpen);

    if (avatarOpen) this.alignPopover(this.avatarMenuBtn, this.avatarPopoverEl);
    if (envOpen) this.alignPopover(this.envMenuBtn, this.envPopoverEl);
  }

  private syncTouchVisibility(
    mode: 'on_foot' | 'piloting',
    easyMp = false,
    isCrewOrGunner = false
  ): void {
    const touchDeviceOrPref =
      this.uiPref === 'touch' || (this.uiPref === 'auto' && this.detectedTouch);
    const showTouchLayer = touchDeviceOrPref && !isCrewOrGunner;
    this.root.classList.toggle('touch-ui-active', touchDeviceOrPref);
    this.touchLayerEl.classList.toggle('hidden', !showTouchLayer);
    this.touchOnFootGroup.classList.toggle('hidden', mode !== 'on_foot' || !showTouchLayer);
    this.touchPilotGroup.classList.toggle('hidden', mode !== 'piloting' || !showTouchLayer);
    this.touchPilotGroup.classList.toggle('easy-touch', mode === 'piloting' && easyMp);
  }

  public update(snap: EngineSnapshot): void {
    // 1. 상단 상태 · 접이식 메뉴 · 버튼 활성화 동기화
    if (snap.playerMode !== this.lastPlayerMode) {
      this.lastPlayerMode = snap.playerMode;
      this.openTopMenu = 'none';
      if (snap.playerMode === 'piloting') {
        this.weaponCardExpanded = false;
        this.weaponCardEl.classList.add('hidden');
      } else {
        this.onFootAircraftExpanded = true;
        this.touchAuxOpen = false;
        this.touchAuxDrawerEl.classList.add('hidden');
        this.touchAuxToggleBtn.classList.remove('active');
        setText(this.touchAuxToggleBtn, '⚙ 보조 ▾');
        this.flightMoreOpen = false;
        this.flightSecondaryActionsEl.classList.remove('expanded');
        this.flightMoreBtn.classList.remove('active');
        setText(this.flightMoreBtn, '⚙ 기체 ▾');
      }
      this.syncTopMenusDom(snap.playerMode);
      this.syncTopBarLayoutFn?.();
    }

    if (snap.playerMode === 'on_foot') {
      const moveLabel = snap.isSprinting
        ? `달리기 ${snap.onFootSpeedKmh}km/h`
        : snap.onFootSpeedKmh > 2
        ? `도보 ${snap.onFootSpeedKmh}km/h`
        : '도보';
      setText(this.statusEl, `${moveLabel} · ${snap.surfaceLabel}`);
    } else {
      setText(this.statusEl, `조종 중 · ${this.aircraftSpec(snap.selectedAircraftId).shortName}`);
    }

    this.runBtn.classList.toggle('active', snap.runToggled || snap.isSprinting);
    this.touchRunBtn.classList.toggle('active', snap.runToggled || snap.isSprinting);

    for (const [cid, btn] of this.charButtons) {
      btn.classList.toggle('active', cid === snap.characterId);
    }
    this.helmetBtn.classList.toggle('active', snap.helmetEnabled);
    setText(
      this.avatarMenuBtn,
      `🧑‍✈️ ${CHARACTER_PRESETS[snap.characterId].shortLabel}${snap.helmetEnabled ? '🪖' : ''} ${
        this.openTopMenu === 'avatar' ? '▴' : '▾'
      }`
    );

    // 기상 & 30분=24시간 밤낮 시계 동기화 (변경 시에만 DOM 갱신)
    const env = snap.environment;
    if (env.weather !== this.lastWeatherActive) {
      this.lastWeatherActive = env.weather;
      for (const [w, btn] of this.weatherButtons) {
        btn.classList.toggle('active', w === env.weather);
      }
    }
    if (env.autoWeather !== this.lastAutoWeatherState) {
      this.lastAutoWeatherState = env.autoWeather;
      this.autoWeatherBtn.classList.toggle('active', env.autoWeather);
    }
    const timeIcon =
      env.phaseLabel === '야간' ? '🌙' : env.phaseLabel === '새벽' || env.phaseLabel === '노을' ? '🌅' : '☀';
    const nextTimeText = `${timeIcon} ${env.formattedTime} ${env.phaseLabel}`;
    if (nextTimeText !== this.lastTimeBtnText) {
      this.lastTimeBtnText = nextTimeText;
      setText(this.timeJumpBtn, nextTimeText);
    }
    setText(
      this.envMenuBtn,
      `${timeIcon} ${env.formattedTime} ${WEATHER_LABELS[env.weather]} ${
        this.openTopMenu === 'env' ? '▴' : '▾'
      }`
    );
    if (env.timePaused !== this.lastTimePauseState) {
      this.lastTimePauseState = env.timePaused;
      setText(this.timePauseBtn, env.timePaused ? '정지' : '30m▶');
      this.timePauseBtn.classList.toggle('active', !env.timePaused);
    }

    setText(
      this.camBtn,
      snap.cameraMode === 'first_person'
        ? '1인칭'
        : snap.cameraMode === 'bomb_cam'
        ? '폭탄캠'
        : '3인칭'
    );

    // 전체 시뮬레이션 일시정지 오버레이 동기화
    if (snap.paused !== this.lastPausedState) {
      this.lastPausedState = snap.paused;
      setText(this.pauseBtn, snap.paused ? '▶ [P]' : '⏸ [P]');
      this.pauseBtn.classList.toggle('active', snap.paused);
      this.pauseOverlayEl.classList.toggle('hidden', !snap.paused);
    }
    if (snap.paused) {
      const cPause = snap.combat;
      const modeText =
        snap.playerMode === 'piloting'
          ? `${this.aircraftSpec(snap.selectedAircraftId).shortName} 비행 중 (${Math.round(snap.telemetry.altitudeM)}m · ${Math.round(snap.telemetry.speedKmh)}km/h)`
          : `도보 · ${snap.surfaceLabel}`;
      setText(
        this.pauseSummaryEl,
        `${modeText} | 호위 ${cPause.friendlyEscortsAlive}/4 · 적기 ${cPause.enemiesAlive}/7 · 격추 ${cPause.kills}`
      );
    }

    // 교전 모드 & 시대 프리셋 동기화
    const c = snap.combat;
    const toggleKey = c.combatEnabled ? 'ON' : 'OFF';
    if (toggleKey !== this.lastCombatToggleKey) {
      this.lastCombatToggleKey = toggleKey;
      setText(this.combatToggleBtn, c.combatEnabled ? '⚔ 교전 ON' : '🕊 평화 OFF');
      this.combatToggleBtn.classList.toggle('primary', c.combatEnabled);
      this.combatToggleBtn.classList.toggle('warn', !c.combatEnabled);
    }
    const eraLabels: Record<CombatEraPreset, string> = {
      auto: '시대: 자동',
      ww2: '시대: 2차대전',
      korean: '시대: 6·25',
      modern: '시대: 현대',
      mixed: '시대: 혼합',
    };
    const eraKey = `${c.eraPreset}:${c.activeEra}`;
    if (eraKey !== this.lastEraKey) {
      this.lastEraKey = eraKey;
      setText(this.eraCycleBtn, eraLabels[c.eraPreset]);
    }

    const club = this.engine.club;
    const pilot = snap.playerMode === 'piloting';
    const ready = pilot && !snap.combat.downedRemainingSec && !snap.multiplayer.downedRemainingSec && snap.telemetry.onGround && !snap.groundService.active && !snap.autoLandActive && !snap.singleCrew.active;
    const guidance = ready ? (snap.telemetry.speedMps >= this.aircraftSpec(snap.selectedAircraftId).physics.takeoffSpeedMps ?
      '기수를 들어요' : '출력을 올려요') : '';
    const msg = guidance || club.hint;
    this.q('#course-hint').classList.toggle('hidden', !pilot || !msg || snap.autoLandActive || snap.groundService.active);
    this.q('#course-arrow').classList.toggle('hidden', !club.destination || !!guidance);
    this.q('#course-arrow').style.transform = 'rotate(' + Math.round(club.bearing) + 'deg)';
    setText(this.q('#course-text'), msg);
    setText(this.q('#btn-log'), club.course ? COURSES[club.course] : '비행 수첩');
    this.q('#btn-auto-takeoff').classList.toggle('hidden', !ready || snap.singleDifficulty !== 'easy' || snap.multiplayer.sessionMode !== 'single');
    const isMpTop = snap.multiplayer.sessionMode === 'multiplayer';
    this.spDiffBtn.classList.toggle('hidden', isMpTop);
    this.q('#base-choice').classList.toggle('hidden', isMpTop || snap.playerMode !== 'on_foot');
    this.q('#board-here').classList.toggle('hidden', isMpTop);
    if (this.lastBaseChoice !== this.engine.homeTeam) {
      this.lastBaseChoice = this.engine.homeTeam;
      const available = fleetOrder(this.engine.homeTeam);
      if (!available.includes(this.drawerTab)) this.drawerTab = 'c130';
      this.root.querySelectorAll<HTMLButtonElement>('[data-jump],[data-tab]').forEach(button => {
        const slot = (button.dataset.jump ?? button.dataset.tab) as AircraftId;
        button.classList.toggle('hidden', !available.includes(slot));
        if (!available.includes(slot)) return;
        const spec = this.aircraftSpec(slot);
        button.textContent = spec.shortName;
        button.title = spec.name;
        button.dataset.model = modelId(this.engine.homeTeam, slot);
      });
      this.refreshLog?.();
      if (this.drawerOpen) this.renderWeaponList();
      this.q('#home-a').setAttribute('aria-pressed', String(this.engine.homeTeam === 'A'));
      this.q('#home-b').setAttribute('aria-pressed', String(this.engine.homeTeam === 'B'));
    }
    if (!isMpTop && snap.singleDifficulty !== this.lastSpDiffKey) {
      this.lastSpDiffKey = snap.singleDifficulty;
      const diffLabels: Record<SingleDifficulty, string> = {
        easy: '🐣 쉬움',
        normal: '🦅 보통',
        expert: '🎖 전문',
      };
      setText(this.spDiffBtn, diffLabels[snap.singleDifficulty]);
      this.spDiffBtn.classList.toggle('active', snap.singleDifficulty !== 'normal');
    }

    // 히트마커 & 점수 팝업
    if (snap.hitMarker && snap.hitMarker.id !== this.lastHitMarkerId) {
      this.lastHitMarkerId = snap.hitMarker.id;
      window.clearTimeout(this.hitmarkerHideTimer);
      this.hitmarkerEl.classList.remove('hidden', 'hit', 'kill');
      void this.hitmarkerEl.offsetWidth;
      this.hitmarkerEl.classList.add(snap.hitMarker.kind);
      this.hitmarkerHideTimer = window.setTimeout(
        () => this.hitmarkerEl.classList.add('hidden'),
        snap.hitMarker.kind === 'kill' ? 300 : 160
      );
    }
    const nowMs = Date.now();
    const activePopups = snap.scorePopups.filter((p) => nowMs - p.createdAtMs < 2400);
    const popupKey = activePopups.map((p) => p.id).join(',');
    if (popupKey !== this.lastScorePopupKey) {
      this.lastScorePopupKey = popupKey;
      this.scorePopupStackEl.innerHTML = activePopups
        .map((p) => `<div class="score-popup ${p.kind}">${p.text}</div>`)
        .join('');
    }

    // 2. 토스트 메시지 & 기지 급유/재무장 배너
    if (snap.toastMessage) {
      setText(this.toastEl, snap.toastMessage);
      this.toastEl.classList.remove('hidden');
    } else {
      this.toastEl.classList.add('hidden');
    }

    const srv = snap.groundService;
    if (srv.active && srv.aircraftId) {
      const shortName = this.aircraftSpec(srv.aircraftId).shortName;
      setText(
        this.serviceBannerTextEl,
        `⛽ ${shortName} ${srv.phaseLabel} · ${srv.remainingSec}초 · 연료 ${Math.round(
          srv.fuelPct
        )}% · ${srv.weaponShortName} (${srv.ammoLoaded}/${srv.ammoMax})`
      );
      this.serviceProgressFillEl.style.width = `${srv.progressPct}%`;
      this.serviceBannerEl.classList.remove('hidden');
    } else {
      this.serviceBannerEl.classList.add('hidden');
    }

    this.servicePromptBtn.disabled = !snap.canRequestGroundService;
    this.servicePromptBtn.classList.toggle('primary', snap.canRequestGroundService);
    this.serviceFlightBtn.disabled = !snap.canRequestGroundService;
    this.serviceFlightBtn.classList.toggle('active', srv.active);

    // 3. 도보 근접 탑승 안내 (멀티 동승 사수 중에는 숨김)
    const showPrompt =
      snap.playerMode === 'on_foot' &&
      snap.nearbyAircraftId !== null &&
      snap.multiplayer.role !== 'gunner';
    this.onfootPromptEl.classList.toggle('hidden', !showPrompt);
    if (showPrompt && snap.nearbyAircraftId) {
      const spec = this.aircraftSpec(snap.nearbyAircraftId);
      const label = isOriginal(snap.nearbyAircraftId)
        ? spec.shortName + ' · ' + spec.manufacturer
        : spec.shortName + ' 근처';
      setText(
        this.promptTextEl,
        snap.multiplayer.sessionMode === 'multiplayer'
          ? `${label} ([F]로 이 기체로 멀티 출격)`
          : this.engine.homeTeam === 'B' ? label + ' · F 또는 탑승으로 활주로 이동'
          : `${label} (${spec.bayActionLabel} 가능)`
      );
    }

    // 4. 비행 HUD
    this.flightHudEl.classList.toggle('hidden', snap.playerMode !== 'piloting');
    if (snap.playerMode === 'piloting') {
      const t = snap.telemetry;
      setText(this.speedValEl, `${Math.round(t.speedKmh)} km/h`);
      setText(
        this.iasValEl,
        `IAS ${Math.round(t.iasKmh)} · M ${t.mach.toFixed(2)}${t.stalling ? ' STALL!' : ''}`
      );
      const engPct = Math.round(t.actualThrottle * 100);
      setText(
        this.throtValEl,
        `${engPct}%${t.afterburner ? ' AB' : ''}${t.airbrake ? ' BRK' : ''}`
      );
      setText(this.fuelValEl, `FUEL ${Math.round(snap.fuelPct)}%`);
      setText(this.altValEl, `${Math.round(t.altitudeM).toLocaleString()} m`);
      const vsiSign = t.verticalSpeedMps >= 0 ? '+' : '';
      setText(
        this.vsiValEl,
        `VSI ${vsiSign}${Math.round(t.verticalSpeedMps)}m/s · ${t.gLoad.toFixed(1)}G`
      );
      setText(this.hdgValEl, `HDG ${String(Math.round(t.headingDeg)).padStart(3, '0')}°`);
      setText(
        this.targetValEl,
        `표적 ${snap.destroyedCount}/${snap.totalTargets} · ${
          t.gearDeployed ? '기어▼' : '기어▲'
        } ${t.bayOpen ? '문열림' : '문닫힘'}`
      );

      // 상단 나침반 방위 띠 & 고중력 비네팅 & 전술 레이더 미니맵 업데이트
      setText(this.compassTapeEl, formatCompassStrip(t.headingDeg));
      const gOpacity = t.gLoad > 4.2 ? Math.min(0.55, (t.gLoad - 4.2) * 0.16) : 0;
      this.gVignetteEl.style.opacity = String(gOpacity);
      this.minimap.update(snap.minimap, snap.dtSec);

      this.horizonLineEl.style.transform = `translateY(${t.pitchDeg * 1.1}px) rotate(${t.rollDeg}deg)`;
      const inv = this.engine.input.arcadePitchInvert;
      setText(this.invertBtn, inv ? '피치반전(▲상승)' : '피치정석(▼상승)');
      this.invertBtn.classList.toggle('active', inv);
      setText(this.touchPitchFlipBtn, inv ? '↕ ▲상승' : '↕ ▼상승');
      this.touchPitchFlipBtn.classList.toggle('active', inv);
      setText(this.stickFlightLabelEl, inv ? '기수·선회 (▲상승)' : '기수·선회 (▼상승)');
      setText(this.autoLevelBtn, snap.autoLevelAssist ? '수평보조 ON' : '수평보조 OFF');
      this.autoLevelBtn.classList.toggle('active', snap.autoLevelAssist);
      setText(this.autoLandBtn, snap.autoLandActive ? '자동 착륙 중 [L]' : '자동 착륙 [L]');
      this.autoLandBtn.classList.toggle('active', snap.autoLandActive);

      if (snap.autoLandActive && snap.autoLandPhaseLabel) {
        setText(this.autoLandBannerEl, `AUTOLAND · ${snap.autoLandPhaseLabel} ([L] 취소)`);
        this.autoLandBannerEl.classList.remove('hidden');
      } else {
        this.autoLandBannerEl.classList.add('hidden');
      }

      if (snap.ccipScreenPos && snap.ccipScreenPos.visible) {
        this.ccipEl.classList.remove('hidden');
        this.ccipEl.style.left = `${snap.ccipScreenPos.x}%`;
        this.ccipEl.style.top = `${snap.ccipScreenPos.y}%`;
      } else {
        this.ccipEl.classList.add('hidden');
      }

      if (snap.singleCrew.active && this.weaponCardExpanded) {
        this.weaponCardExpanded = false;
      }
      this.weaponCardEl.classList.toggle('hidden', !this.weaponCardExpanded || snap.singleCrew.active);

      const w = snap.equippedWeapon;
      const cardKey = `${w.id}:${snap.ammoRemaining}`;
      if (cardKey !== this.lastWeaponCardKey) {
        this.lastWeaponCardKey = cardKey;
        const meta = AUTHENTICITY_META[w.authenticity];
        this.weaponCardEl.innerHTML = `
          <div class="weapon-hud-row">
            <span>${w.shortName} (${snap.ammoRemaining}/${w.maxCount})</span>
            <span class="badge ${meta.badgeClass}">${w.authenticityLabel}</span>
          </div>
          <div class="weapon-hud-note">${w.authenticityNote}</div>
        `;
      }

      const ammoKey = `${w.id}:${snap.ammoRemaining}:${c.combatEnabled}:${c.cannonAmmo}:${c.a2aAmmo}:${c.flares}:${snap.multiplayer.sessionMode === 'multiplayer'}:${this.weaponCardExpanded}`;
      if (ammoKey !== this.lastFlightAmmoKey) {
        this.lastFlightAmmoKey = ammoKey;
        this.flightAmmoStripEl.innerHTML = renderOrdnanceStripHtml(
          w.shortName,
          snap.ammoRemaining,
          w.maxCount,
          c,
          snap.multiplayer.sessionMode === 'multiplayer',
          true,
          this.weaponCardExpanded
        );
      }
      const spCrewAmmoKey = `${w.id}:${snap.ammoRemaining}:${c.combatEnabled}:${c.cannonAmmo}:${c.a2aAmmo}:${c.flares}`;
      if (snap.singleCrew.active && spCrewAmmoKey !== this.lastSpCrewAmmoKey) {
        this.lastSpCrewAmmoKey = spCrewAmmoKey;
        this.spCrewAmmoStripEl.innerHTML = renderOrdnanceStripHtml(
          w.shortName,
          snap.ammoRemaining,
          w.maxCount,
          c,
          false,
          false,
          false
        );
      }

      // 스로틀 UI 동기화
      this.touchThrottleFill.style.height = `${Math.round(t.throttle * 100)}%`;
      setText(this.touchThrottleText, `${Math.round(t.throttle * 100)}%`);

      // 1인칭 조종석 바이저 프레임 동기화 (AI 조종 사수 모드에서는 숨김)
      this.cockpitVisorEl.classList.toggle(
        'hidden',
        snap.cameraMode !== 'first_person' || snap.singleCrew.active
      );
      this.compassBarEl.classList.toggle('hidden', snap.singleCrew.active);
      this.flightBottomBarEl.classList.toggle('hidden', snap.singleCrew.active);
      this.q('.horizon-wrap').classList.toggle('hidden', snap.singleCrew.active);
      this.spCrewHudEl.classList.toggle('hidden', !snap.singleCrew.active);
      this.aiPilotBtn.classList.toggle('active', snap.singleCrew.active);

      if (snap.singleCrew.active) {
        const sc = snap.singleCrew;
        const wSpec = snap.equippedWeapon;
        const isBomb = sc.station === 'bombardier';
        const isTail = sc.station === 'tail_gunner';
        const is1st = snap.cameraMode === 'first_person';
        this.spCrewCrosshairEl.classList.toggle('bombardier', isBomb);
        this.spCrewCrosshairEl.classList.toggle('tail', isTail);
        setText(this.spCrewCrosshairEl, isBomb ? '◎' : isTail ? '⊗' : '+');

        const cycle = getCrewStationCycle(snap.selectedAircraftId);
        const curIdx = cycle.indexOf(sc.station);
        const nextSt = cycle[(curIdx + 1) % cycle.length];
        setText(
          this.spCrewStationBtn,
          nextSt === 'bombardier'
            ? '💣 폭격수석 [K]'
            : nextSt === 'tail_gunner'
            ? '🔫 후미 포탑 [K]'
            : '🔫 상부·부조종석 [K]'
        );
        this.spCrewStationBtn.classList.toggle('active', isBomb || isTail);
        setText(this.spCrewCamBtn, is1st ? '👁 3인칭 [V]' : '👁 1인칭 [V]');
        this.spCrewAutolandBtn.classList.toggle('active', snap.autoLandActive);
        setText(
          this.spCrewManualBtn,
          sc.autopilotMode === 'auto_land' ? '✈ 조종석 시점 [H]' : '✈ 직접 조종 [H]'
        );
        const pilotPrefix = sc.autopilotMode === 'auto_land' ? '🛬 자동 착륙' : '🤖 AI';
        setText(
          this.spCrewInfoEl,
          `${pilotPrefix}: ${sc.phaseLabel} · ${sc.stationLabel} · HP ${c.playerHpPct}%`
        );
        for (const [m, btn] of this.spCrewMissionButtons) {
          btn.classList.toggle('active', !snap.autoLandActive && m === sc.mission);
        }

        const crewBtnsKey = `${snap.ammoRemaining}:${wSpec.maxCount}:${c.combatEnabled}:${c.cannonAmmo}:${c.a2aAmmo}:${c.flares}:${sc.station}`;
        if (crewBtnsKey !== this.lastSpCrewBtnsKey) {
          this.lastSpCrewBtnsKey = crewBtnsKey;
          setText(
            this.spCrewCannonBtn,
            `🔥 포탑 사격 [J${isBomb ? '' : '/Space'}] (${c.combatEnabled ? c.cannonAmmo : '∞'})`
          );
          setText(this.spCrewBombBtn, `💣 폭탄 투하 (${snap.ammoRemaining}/${wSpec.maxCount})`);
          setText(this.spCrewMissileBtn, `🚀 미사일 [M] (${c.a2aAmmo})`);
          setText(this.spCrewFlareBtn, `✨ 플레어 [X] (${c.flares})`);
        }
      }

      // 전투 HUD 동기화 (싱글 AI vs 멀티플레이 룸 상태 분기)
      const isMp = snap.multiplayer.sessionMode === 'multiplayer';
      setText(
        this.mpBtn,
        isMp && snap.multiplayer.roomCode
          ? `🌐 방 ${snap.multiplayer.roomCode}`
          : '🌐 멀티'
      );
      this.escortCmdBarEl.classList.toggle('hidden', isMp);
      this.mpWingmanBarEl.classList.toggle('hidden', !isMp);
      this.mpSpectateBtn.classList.toggle('hidden', !isMp);

      let isDownedActive = false;
      if (isMp && snap.multiplayer.state) {
        const st = snap.multiplayer.state;
        const myPid = snap.multiplayer.playerId;
        const me = st.players.find((p) => p.playerId === myPid);
        const myPl = st.planes.find((pl) => pl.ownerPlayerId === myPid);
        this.combatPanelEl.classList.remove('hidden');
        this.combatActionsEl.classList.remove('hidden');

        const hp = Math.max(0, Math.round(myPl?.hp ?? 0));
        const maxHp = Math.max(1, Math.round(myPl?.maxHp ?? 150));
        const hpPct = Math.round((hp / maxHp) * 100);
        const downedSec = Math.ceil(snap.multiplayer.downedRemainingSec);

        this.hpFillEl.style.height = `${hpPct}%`;
        this.hpFillEl.classList.toggle('damaged', hpPct <= 60 && hpPct > 30);
        this.hpFillEl.classList.toggle('critical', hpPct <= 30 || downedSec > 0);
        setText(this.hpTextEl, `HP ${hp}/${maxHp}`);
        setText(this.hpStageEl, downedSec > 0 ? `정비 ${downedSec}s` : `${hpPct}%`);

        const timeLabel =
          st.config.roundDurationSec > 0
            ? `${Math.floor(st.remainingSec / 60)}:${String(st.remainingSec % 60).padStart(2, '0')}`
            : '∞';
        const mpTelemKey = `mp:${Math.round(st.teamABaseHpPct)}:${Math.round(st.teamBBaseHpPct)}:${timeLabel}:${me?.kills ?? 0}`;
        if (mpTelemKey !== this.lastCombatTelemetryText) {
          this.lastCombatTelemetryText = mpTelemKey;
          this.combatTelemetryEl.innerHTML = renderTelemetryRowsHtml([
            ['🔵 A기지', `${Math.round(st.teamABaseHpPct)}%`],
            ['🔴 B기지', `${Math.round(st.teamBBaseHpPct)}%`],
            ['⏱ 남은시간', timeLabel],
            ['🏆 내 격추', `${me?.kills ?? 0}킬`],
          ]);
        }

        if (me) {
          for (const [cmd, btn] of this.mpWingmanButtons) {
            btn.classList.toggle('active', cmd === me.wingmanCmd);
          }
        }

        const recent = st.feed.slice(-3);
        this.battleFeedEl.classList.toggle('hidden', recent.length === 0);
        this.battleFeedEl.innerHTML = recent
          .map((f) => `<div class="battle-feed-line ${f.team === 'A' ? 'friendly' : f.team === 'B' ? 'enemy' : 'system'}">${f.text}</div>`)
          .join('');

        setText(this.cannonFlightBtn, '기총 [J]');
        setText(this.a2aFlightBtn, '공대공 [M]');
        setText(this.flareFlightBtn, '플레어 [X]');
        setText(this.targetFlightBtn, '로비/교체');

        const showMpDowned = downedSec > 0;
        isDownedActive = showMpDowned;
        this.downedPanelEl.classList.toggle('hidden', !showMpDowned);
        if (showMpDowned) {
          setText(this.downedTitleEl, `🔧 추락 피격 — 멀티 긴급 정비 중 (${downedSec}s / 20s)`);
          setText(this.q('#downed-sub'), '20초 후 기지 복귀! 팀원 관전 · 윙맨 명령 가능');
          const pctDone = Math.round(
            ((MULTIPLAYER_REPAIR_DURATION_SEC - Math.min(MULTIPLAYER_REPAIR_DURATION_SEC, downedSec)) /
              MULTIPLAYER_REPAIR_DURATION_SEC) *
              100
          );
          this.downedProgressFillEl.style.width = `${pctDone}%`;
          const teamARows = st.players
            .filter((p) => p.team === 'A')
            .map((p) => `<div class="sitrep-unit friendly"><span>🔵 ${p.name}</span><span>${p.kills}킬</span></div>`)
            .join('');
          const teamBRows = st.players
            .filter((p) => p.team === 'B')
            .map((p) => `<div class="sitrep-unit enemy"><span>🔴 ${p.name}</span><span>${p.kills}킬</span></div>`)
            .join('');
          this.downedGridEl.innerHTML = `
            <div class="sitrep-col"><div class="sitrep-col-title friendly">A연합 (${st.teamAHumans}/4 + AI ${st.teamAEscorts})</div>${teamARows || '<div class="sitrep-empty">없음</div>'}</div>
            <div class="sitrep-col"><div class="sitrep-col-title enemy">B연합 (${st.teamBHumans}/4 + AI ${st.teamBEscorts})</div>${teamBRows || '<div class="sitrep-empty">AI 편대</div>'}</div>
          `;
          this.downedRepairsEl.classList.add('hidden');
          this.downedFeedEl.innerHTML = recent
            .map((f) => `<div class="battle-feed-line ${f.team === 'A' ? 'friendly' : f.team === 'B' ? 'enemy' : 'system'}">${f.text}</div>`)
            .join('');
        }

        this.rwrBannerEl.classList.add('hidden');
        this.targetLockBoxEl.classList.add('hidden');
        this.targetLeadPipEl.classList.add('hidden');
      } else {
        setText(this.q('#downed-sub'), '호위기 명령(F1~F5)은 계속 지휘 가능');
        this.combatPanelEl.classList.toggle('hidden', !c.combatEnabled);
        this.combatActionsEl.classList.toggle('hidden', !c.combatEnabled);
      if (c.combatEnabled) {
        this.hpFillEl.style.height = `${Math.max(0, Math.min(100, c.playerHpPct))}%`;
        this.hpFillEl.classList.toggle('damaged', c.damageStage === 'damaged');
        this.hpFillEl.classList.toggle(
          'critical',
          c.damageStage === 'critical' || c.damageStage === 'downed'
        );
        setText(this.hpTextEl, `HP ${c.playerHp}/${c.playerMaxHp}`);
        const stageText =
          c.damageStage === 'downed'
            ? `복구 ${c.downedRemainingSec}s`
            : c.damageStage === 'critical'
            ? '중파 65%'
            : c.damageStage === 'damaged'
            ? '연기'
            : `${c.playerHpPct}%`;
        setText(this.hpStageEl, stageText);
        this.hpStageEl.classList.toggle('damaged', c.damageStage === 'damaged');
        this.hpStageEl.classList.toggle(
          'critical',
          c.damageStage === 'critical' || c.damageStage === 'downed'
        );

        const nextTelemetry = `sp:${c.friendlyBaseHpPct}:${c.friendlyTurretsAlive}/${c.friendlyTurretsTotal}:${c.enemyBaseHpPct}:${c.enemyTurretsAlive}/${c.enemyTurretsTotal}:${c.friendlyEscortsAlive}/${c.friendlyEscortsTotal}:${c.enemiesAlive}/${c.enemiesTotal}:${snap.sortieCount}:${c.kills}:${snap.totalScore}`;
        if (nextTelemetry !== this.lastCombatTelemetryText) {
          this.lastCombatTelemetryText = nextTelemetry;
          this.combatTelemetryEl.innerHTML = renderTelemetryRowsHtml([
            ['🔵 아군기지', `${c.friendlyBaseHpPct}% (포${c.friendlyTurretsAlive}/${c.friendlyTurretsTotal})`],
            ['🔴 적군기지', `${c.enemyBaseHpPct}% (포${c.enemyTurretsAlive}/${c.enemyTurretsTotal})`],
            ['✈ 호위기', `${c.friendlyEscortsAlive}/${c.friendlyEscortsTotal}`],
            ['🔺 적기', `${c.enemiesAlive}/${c.enemiesTotal}`],
            [`🏆 출격#${snap.sortieCount + 1}`, `${c.kills}킬 · ${snap.totalScore.toLocaleString()}`],
          ]);
        }

        if (c.escortCommand !== this.lastEscortCmd) {
          this.lastEscortCmd = c.escortCommand;
          for (const [cmd, btn] of this.escortCmdButtons) {
            btn.classList.toggle('active', cmd === c.escortCommand);
          }
        }

        const logKey = c.battleLog.slice(-3).map((b) => b.id).join(',');
        if (logKey !== this.lastBattleLogKey) {
          this.lastBattleLogKey = logKey;
          const recent = c.battleLog.slice(-3);
          this.battleFeedEl.classList.toggle('hidden', recent.length === 0);
          this.battleFeedEl.innerHTML = recent
            .map((entry) => `<div class="battle-feed-line ${entry.faction}">${entry.text}</div>`)
            .join('');
        }

        const btnKey = `${c.cannonAmmo}:${c.a2aAmmo}:${c.flares}:${c.lockedTarget?.name ?? ''}`;
        if (btnKey !== this.lastCombatBtnKey) {
          this.lastCombatBtnKey = btnKey;
          setText(this.cannonFlightBtn, `기총 [J] ${c.cannonAmmo}`);
          setText(this.a2aFlightBtn, `공대공 [M] ${c.a2aAmmo}`);
          setText(this.flareFlightBtn, `플레어 [X] ${c.flares}`);
          setText(
            this.targetFlightBtn,
            c.lockedTarget ? `표적 [T] ${c.lockedTarget.name}` : '표적 [T]'
          );
        }

        const showRwr = c.rwrWarning || c.rwrLocked;
        this.rwrBannerEl.classList.toggle('hidden', !showRwr);
        if (showRwr) {
          this.rwrBannerEl.classList.toggle('locked', c.rwrLocked);
          setText(
            this.rwrBannerEl,
            c.rwrLocked
              ? '🚨 RWR MISSILE LAUNCH — 플레어 [X] / 고도 <90m 회피!'
              : '⚠ RWR RADAR LOCK — 플레어 [X] / 고도 <90m 유지 권장!'
          );
        }

        const showDowned = c.damageStage === 'downed';
        isDownedActive = showDowned;
        this.downedPanelEl.classList.toggle('hidden', !showDowned);
        if (showDowned) {
          setText(this.downedTitleEl, `🔧 추락 피격 — ROKAF 긴급 정비 중 (${c.downedRemainingSec}s)`);
          const pctDone = Math.round(
            ((SINGLEPLAYER_REPAIR_DURATION_SEC - Math.min(SINGLEPLAYER_REPAIR_DURATION_SEC, c.downedRemainingSec)) /
              SINGLEPLAYER_REPAIR_DURATION_SEC) *
              100
          );
          this.downedProgressFillEl.style.width = `${pctDone}%`;

          const sitrepKey = `${c.downedRemainingSec}:${c.friendlyEscortsAlive}:${c.enemiesAlive}:${c.friendlyBaseHpPct}:${c.enemyBaseHpPct}:${c.friendlyTurretsAlive}:${c.enemyTurretsAlive}:${c.nextEscortRespawnSec}:${c.nextEnemyRespawnSec}:${c.activeRepairs.length}:${logKey}`;
          if (sitrepKey !== this.lastDownedSitrepKey) {
            this.lastDownedSitrepKey = sitrepKey;
            const friendlyRows = c.escortStatuses
              .map((u) => `<div class="sitrep-unit friendly"><span>✈ ${u.name}</span><span>${u.taskLabel} · ${u.hpPct}%</span></div>`)
              .join('');
            const enemyRows = c.enemyStatuses
              .map((u) => `<div class="sitrep-unit enemy"><span>🔺 ${u.name}</span><span>${u.taskLabel} · ${u.hpPct}%</span></div>`)
              .join('');
            const escortWait = c.nextEscortRespawnSec !== null
              ? `<div class="sitrep-wait">⏳ 다음 호위기 출격 ${c.nextEscortRespawnSec}s</div>`
              : '';
            const enemyWait = c.nextEnemyRespawnSec !== null
              ? `<div class="sitrep-wait">⏳ 다음 적 증원 출격 ${c.nextEnemyRespawnSec}s</div>`
              : '';

            this.downedGridEl.innerHTML = `
              <div class="sitrep-col">
                <div class="sitrep-col-title friendly">아군 현황 · 기지 ${c.friendlyBaseHpPct}% · 포대 ${c.friendlyTurretsAlive}/${c.friendlyTurretsTotal}</div>
                ${friendlyRows || '<div class="sitrep-empty">출격 중인 호위기 없음</div>'}
                ${escortWait}
              </div>
              <div class="sitrep-col">
                <div class="sitrep-col-title enemy">적군 현황 · 기지 ${c.enemyBaseHpPct}% · 포대 ${c.enemyTurretsAlive}/${c.enemyTurretsTotal}</div>
                ${enemyRows || '<div class="sitrep-empty">공역 내 적기 없음</div>'}
                ${enemyWait}
              </div>
            `;

            if (c.activeRepairs.length > 0) {
              this.downedRepairsEl.classList.remove('hidden');
              this.downedRepairsEl.innerHTML = c.activeRepairs
                .slice(0, 4)
                .map((r) => `<span class="repair-chip ${r.faction}">🔧 ${r.name} (${r.remainingSec}s)</span>`)
                .join('');
            } else {
              this.downedRepairsEl.classList.add('hidden');
            }

            const recentDownedLogs = c.battleLog.slice(-5);
            this.downedFeedEl.innerHTML = recentDownedLogs
              .map((entry) => `<div class="battle-feed-line ${entry.faction}">${entry.text}</div>`)
              .join('');
          }
        }

        const lt = c.lockedTarget;
        if (lt) {
          this.targetLockBoxEl.classList.remove('hidden');
          this.targetLockBoxEl.style.left = `${lt.xPct}%`;
          this.targetLockBoxEl.style.top = `${lt.yPct}%`;
          const distLabel =
            lt.distanceM >= 1000 ? `${(lt.distanceM / 1000).toFixed(1)}km` : `${lt.distanceM}m`;
          setText(this.targetLockLabelEl, `${lt.name} · ${distLabel} · HP ${lt.hpPct}%`);
          if (lt.pipVisible) {
            this.targetLeadPipEl.classList.remove('hidden');
            this.targetLeadPipEl.style.left = `${lt.pipX}%`;
            this.targetLeadPipEl.style.top = `${lt.pipY}%`;
          } else {
            this.targetLeadPipEl.classList.add('hidden');
          }
        } else {
          this.targetLockBoxEl.classList.add('hidden');
          this.targetLeadPipEl.classList.add('hidden');
        }
      } else {
        this.rwrBannerEl.classList.add('hidden');
        this.downedPanelEl.classList.add('hidden');
        this.battleFeedEl.classList.add('hidden');
        this.targetLockBoxEl.classList.add('hidden');
        this.targetLeadPipEl.classList.add('hidden');
      }
      }
      this.minimap.element.classList.toggle('downed-occluded', isDownedActive);
      this.hudRightEl.classList.toggle('downed-occluded', isDownedActive);
      if (!isDownedActive && this.downedCollapsed) {
        this.downedCollapsed = false;
        this.downedBodyEl.classList.remove('hidden');
        setText(this.downedCollapseBtn, '접기 ▾');
      }
    }

    if (snap.multiplayer.sessionMode === 'multiplayer' && snap.multiplayer.roomCode) {
      setText(this.mpBtn, `🌐 방 ${snap.multiplayer.roomCode}`);
    } else if (snap.multiplayer.sessionMode === 'multiplayer') {
      setText(this.mpBtn, '🌐 대기');
    } else {
      setText(this.mpBtn, '🌐 멀티');
    }

    const isEasyMp =
      snap.multiplayer.sessionMode === 'multiplayer' &&
      snap.multiplayer.difficulty === 'easy';
    const isEasyTouch =
      isEasyMp || (snap.multiplayer.sessionMode === 'single' && snap.singleDifficulty === 'easy');
    const isGunner =
      snap.multiplayer.sessionMode === 'multiplayer' &&
      snap.multiplayer.role === 'gunner';
    if (snap.singleCrew.active && (this.touchAuxOpen || this.flightMoreOpen)) {
      this.touchAuxOpen = false;
      this.touchAuxDrawerEl.classList.add('hidden');
      this.touchAuxToggleBtn.classList.remove('active');
      setText(this.touchAuxToggleBtn, '⚙ 보조 ▾');
      this.flightMoreOpen = false;
      this.flightSecondaryActionsEl.classList.remove('expanded');
      this.flightMoreBtn.classList.remove('active');
      setText(this.flightMoreBtn, '⚙ 기체 ▾');
    }
    this.lightGfxBtn.setAttribute('aria-pressed', String(snap.multiplayer.mobileLightGraphics));
    this.lightGfxBtn.classList.toggle('active', snap.multiplayer.mobileLightGraphics);
    this.topBarEl.classList.toggle('hidden', isGunner);
    this.spCrewHudEl.classList.toggle(
      'hidden',
      !(snap.playerMode === 'piloting' && snap.singleCrew.active)
    );
    this.syncTouchVisibility(snap.playerMode, isEasyTouch, snap.singleCrew.active || isGunner);
    this.syncIffMarkers(snap);
    this.mpOverlay.update(snap);

    if (this.helpOpen && snap.playerMode === 'piloting') {
      // keep modal responsive if open
    }
  }

  private syncIffMarkers(snap: EngineSnapshot): void {
    const isMp = snap.multiplayer.sessionMode === 'multiplayer';
    const showIff =
      !snap.paused &&
      (isMp
        ? (snap.playerMode === 'piloting' || snap.multiplayer.role === 'gunner') &&
          snap.multiplayer.downedRemainingSec <= 0
        : snap.playerMode === 'piloting' &&
          snap.combat.combatEnabled &&
          snap.combat.damageStage !== 'downed');

    this.iffLayerEl.classList.toggle('hidden', !showIff);
    if (!showIff) return;

    const raw = isMp ? snap.mpIffMarkers : snap.combat.iffMarkers;
    const hasSpLockBox = !isMp && snap.combat.lockedTarget !== null;
    const filtered: IffMarkerInfo[] = [];
    for (const m of raw) {
      if (hasSpLockBox && m.isLocked && !m.offScreen) continue;
      filtered.push(m);
    }

    for (let i = 0; i < this.iffPool.length; i++) {
      const slot = this.iffPool[i];
      const m = filtered[i];
      if (!m) {
        slot.el.classList.add('hidden');
        continue;
      }
      slot.el.classList.remove('hidden', 'iff-friendly', 'iff-enemy', 'iff-offscreen', 'iff-locked');
      slot.el.classList.add(m.faction === 'friendly' ? 'iff-friendly' : 'iff-enemy');
      if (m.offScreen) slot.el.classList.add('iff-offscreen');
      if (m.isLocked) slot.el.classList.add('iff-locked');
      slot.el.style.left = `${m.xPct}%`;
      slot.el.style.top = `${m.yPct}%`;
      setText(slot.iconEl, m.offScreen ? '➤' : m.faction === 'friendly' ? '◇' : '▽');
      slot.iconEl.style.transform = m.offScreen ? `rotate(${m.edgeAngleDeg.toFixed(1)}deg)` : '';
      const distLabel =
        m.distanceM >= 1000 ? `${(m.distanceM / 1000).toFixed(1)}km` : `${m.distanceM}m`;
      setText(slot.tagEl, `${m.name} · ${distLabel}`);
    }
  }

  private q(sel: string): HTMLElement {
    const el = this.root.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`Missing HUD element: ${sel}`);
    return el;
  }
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) {
    el.textContent = text;
  }
}

function renderTelemetryRowsHtml(rows: Array<[string, string]>): string {
  return rows
    .map(([k, v]) => `<div class="ct-row"><span>${k}</span><span class="ct-val">${v}</span></div>`)
    .join('');
}

function renderOrdnanceStripHtml(
  weaponShortName: string,
  ammoRemaining: number,
  ammoMax: number,
  c: CombatSnapshot,
  isMp: boolean,
  interactivePrimary = false,
  primaryExpanded = false
): string {
  const pill = (icon: string, label: string, cur: number, max: number) => {
    const cls = cur <= 0 ? 'empty' : cur <= Math.max(1, Math.floor(max * 0.25)) ? 'low' : '';
    return `<span class="ammo-pill ${cls}">${icon} ${label} <strong>${cur}/${max}</strong></span>`;
  };
  const bombLowCls =
    ammoRemaining <= 0
      ? 'empty'
      : ammoRemaining <= Math.max(1, Math.floor(ammoMax * 0.25))
      ? 'low'
      : '';
  const primaryExtraCls = interactivePrimary
    ? ` ammo-pill-primary${primaryExpanded ? ' expanded' : ''}`
    : '';
  const primaryAttrs = interactivePrimary
    ? ' data-weapon-info="1" title="무장 상세·고증 설명 보기/접기"'
    : '';
  const infoSuffix = interactivePrimary ? ' ℹ' : '';
  const bombPill = `<span class="ammo-pill ${bombLowCls}${primaryExtraCls}"${primaryAttrs}>💣 ${weaponShortName} <strong>${ammoRemaining}/${ammoMax}</strong>${infoSuffix}</span>`;
  if (isMp || !c.combatEnabled) {
    return `${bombPill}<span class="ammo-pill">🕊 ${isMp ? '멀티 실전 무장' : '평화 포탑 연습 가능'}</span>`;
  }
  return [
    bombPill,
    pill('🚀', '미사일', c.a2aAmmo, c.a2aMaxAmmo),
    pill('🔥', '기총', c.cannonAmmo, c.cannonMaxAmmo),
    pill('✨', '플레어', c.flares, c.maxFlares),
  ].join('');
}

function formatCompassStrip(headingDeg: number): string {
  const cardinals: Record<number, string> = {
    0: 'N',
    45: 'NE',
    90: 'E',
    135: 'SE',
    180: 'S',
    225: 'SW',
    270: 'W',
    315: 'NW',
  };
  const center = Math.round(headingDeg / 15) * 15;
  const parts: string[] = [];
  for (let offset = -45; offset <= 45; offset += 15) {
    const deg = ((center + offset) % 360 + 360) % 360;
    const lbl = cardinals[deg] ?? String(deg).padStart(3, '0');
    parts.push(offset === 0 ? `[${lbl}]` : lbl);
  }
  return parts.join(' · ');
}
