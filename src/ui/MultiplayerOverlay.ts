import { fleetOrder, fleetEra, ERA_LABEL, isOriginal, fleetSlot, fleetSpec, modelId } from '../data/fleets';
import type { EngineSnapshot, GameEngine } from '../engine/GameEngine';
import {
  getCrewStationCycle,
  getCrewStationLabel,
} from '../multiplayer/gunnerStations';
import {
  CO_PILOT_RECOMMENDED_AIRCRAFT,
  type LanInfoResponse,
  type MpDifficulty,
  type MpEraPreset,
  type MpGameMode,
  type MpWingmanCommand,
  type TeamId,
} from '../multiplayer/protocol';
import type { AircraftId, EnemyAircraftId } from '../types';

import { inviteUrl } from '../multiplayer/endpoints';

function playerText(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export class MultiplayerOverlay {
  private readonly root: HTMLElement;
  private readonly engine: GameEngine;

  public modalOpen = false;
  private awardsDismissedRoundKey = '';

  private selectedTeam: TeamId = 'A';
  private selectedDifficulty: MpDifficulty = 'easy';
  private selectedAircraftId: AircraftId = 'f16';

  private hostMode: MpGameMode = 'coop_pve';
  private hostEra: MpEraPreset = 'modern';
  private hostDurationSec = 480;
  private hostVoice = false;

  private modalEl!: HTMLElement;
  private preJoinBoxEl!: HTMLElement;
  private inRoomBoxEl!: HTMLElement;
  private nameInputEl!: HTMLInputElement;
  private joinCodeInputEl!: HTMLInputElement;
  private aircraftSelectEl!: HTMLSelectElement;
  private roomAircraftSelectEl!: HTMLSelectElement;
  private rosterGridEl!: HTMLElement;
  private gunnerListEl!: HTMLElement;
  private qrImgEl!: HTMLImageElement;
  private qrRoomImgEl!: HTMLImageElement;
  private lanUrlEl!: HTMLElement;
  private roomLanUrlEl!: HTMLElement;
  private roomCodeBigEl!: HTMLElement;
  private voiceBtnEl!: HTMLButtonElement;
  private muteBtnEl!: HTMLButtonElement;
  private lightBtnEl!: HTMLButtonElement;
  private hostControlsEl!: HTMLElement;
  private errorBoxEl!: HTMLElement;

  private sightseePillEl!: HTMLElement;
  private sightseePillTextEl!: HTMLElement;
  private gunnerHudEl!: HTMLElement;
  private gunnerInfoEl!: HTMLElement;
  private gunnerCrosshairEl!: HTMLElement;
  private gunnerViewBtnEl!: HTMLButtonElement;
  private gunnerStationBtnEl!: HTMLButtonElement;
  private gunnerAiRoutesEl!: HTMLElement;
  private gunnerAmmoStripEl!: HTMLElement;
  private awardsModalEl!: HTMLElement;
  private awardsBodyEl!: HTMLElement;

  private lastRoomCodeForQr: string | null = '__init__';
  private invitation?: { code: string; key: string };
  private lanQrInFlight = false;
  private lastLanQrFailMs = 0;
  private lastRosterKey = '';
  private lastPillKey = '';
  private lastGunnerKey = '';
  private lastMpAmmoKey = '';
  private lastAwardsKey = '';

  constructor(root: HTMLElement, engine: GameEngine) {
    this.root = root;
    this.engine = engine;
    this.buildDom();
    this.selectAlliance(this.engine.homeTeam);
    if (this.engine.mpClient.internet) {
      this.joinCodeInputEl.readOnly = true;
      this.joinCodeInputEl.placeholder = '초대 링크로 열어 주세요';
      (this.q('#mp-join-btn') as HTMLButtonElement).disabled = true;
    }

    if (typeof window !== 'undefined') {
      const roomParam = new URLSearchParams(window.location.search).get('room');
      if (roomParam && /^\d{4}$/.test(roomParam) &&
          (this.engine.mpClient.internet || !location.hostname.endsWith('.github.io'))) {
        const key = /^#invite=([a-f0-9]{32})$/.exec(location.hash)?.[1];
        if (key && this.engine.mpClient.internet) {
          this.invitation = { code: roomParam, key };
          (this.q('#mp-join-btn') as HTMLButtonElement).disabled = false;
          history.replaceState(history.state, '', location.pathname + location.search);
        }
        this.joinCodeInputEl.value = roomParam;
        this.engine.enterMultiplayerMode();
        this.setModalOpen(true);
      }
    }
  }

  public selectAlliance(team: TeamId): void {
    this.selectedTeam = team;
    this.updateFleetOptions(team);
    this.root.querySelectorAll<HTMLButtonElement>('[data-mp-team]').forEach(b =>
      b.classList.toggle('active', b.dataset.mpTeam === team));
    if (team === 'B') this.q('[data-host-mode="pvp_4v4"]').click();
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    this.modalEl.classList.toggle('hidden', !open);
    if (open) {
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        try {
          document.exitPointerLock?.();
        } catch {
          // ignore
        }
      }
      this.engine.input.resetHeldControls();
      void this.refreshLanQr(this.engine.mpClient.roomCode, true);
    }
  }

  private async refreshLanQr(roomCode: string | null, force = false): Promise<void> {
    if (this.lanQrInFlight) return;
    if (!force && roomCode === this.lastRoomCodeForQr) {
      if (!this.lastLanQrFailMs && this.qrImgEl.src) return;
      if (Date.now() - this.lastLanQrFailMs < 10_000) return;
    }
    this.lanQrInFlight = true;
    try {
      this.lastRoomCodeForQr = roomCode;
      this.q('#mp-copy-result').textContent = '';
      this.qrRoomImgEl.removeAttribute('src');
      this.qrImgEl.removeAttribute('src');
      this.qrRoomImgEl.classList.add('hidden');
      this.qrImgEl.classList.add('hidden');
      this.roomLanUrlEl.textContent = this.lanUrlEl.textContent = '멀티 서버 확인 중…';
      const info: LanInfoResponse | null = await this.engine.mpClient.fetchLanInfo(roomCode ?? undefined);
      if (roomCode !== this.engine.mpClient.roomCode) return;
      if (!info) {
        this.lastLanQrFailMs = Date.now();
        this.lanUrlEl.textContent = this.roomLanUrlEl.textContent = this.engine.mpClient.offlineMessage;
        return;
      }
      this.lastLanQrFailMs = 0;
      const joinUrl = inviteUrl(info.primaryUrl, roomCode ?? undefined, this.engine.mpClient.inviteKey);
      this.lanUrlEl.textContent = '접속 가능 · ' + joinUrl;
      this.roomLanUrlEl.textContent = joinUrl;
      if (info.qrDataUrl) {
        this.qrImgEl.src = info.qrDataUrl;
        this.qrRoomImgEl.src = info.qrDataUrl;
        this.qrImgEl.classList.remove('hidden');
        this.qrRoomImgEl.classList.remove('hidden');
      }
    } finally {
      this.lanQrInFlight = false;
    }
  }

  private updateFleetOptions(team: TeamId): void {
    const order = fleetOrder(team);
    if (!order.includes(this.selectedAircraftId)) this.selectedAircraftId = 'f16';
    for (const select of [this.aircraftSelectEl, this.roomAircraftSelectEl]) {
      if (select.dataset.team === team) continue;
      select.dataset.team = team;
      select.replaceChildren(...order.map(slot => {
        const spec = fleetSpec(team, slot);
        const recommended = team === 'A' ? CO_PILOT_RECOMMENDED_AIRCRAFT.includes(slot)
          : slot === 'b52' || slot === 'c130';
        const detail = isOriginal(slot) ? spec.manufacturer + ' · 창작 기체' : spec.name;
        return new Option(spec.shortName + ' — ' + ERA_LABEL[fleetEra(team, slot)] + ' · ' + detail + (recommended ? ' [다인승 추천]' : ''), modelId(team, slot));
      }));
      select.value = modelId(team, this.selectedAircraftId);
    }
  }

  private buildDom(): void {
    this.root.insertAdjacentHTML(
      'beforeend',
      `
      <div class="mp-sightsee-pill hidden" id="mp-sightsee-pill">
        <span id="mp-sightsee-pill-text">🌐 방 대기 · 기지 구경 중</span>
        <button class="btn primary" id="mp-pill-open-btn">출격 / 로비</button>
        <button class="btn" id="mp-pill-single-btn">싱글 복귀</button>
      </div>

      <div class="mp-gunner-hud hidden" id="mp-gunner-hud">
        <div class="sp-crew-top">
          <div class="mp-gunner-top" id="mp-gunner-info">🎯 동승 사수 탑승 중</div>
        </div>
        <div class="mp-gunner-crosshair" id="mp-gunner-crosshair">+</div>
        <div class="sp-crew-bottom">
          <div class="ammo-strip sp-crew-ammo-strip" id="mp-gun-ammo-strip"></div>
          <div class="mp-gunner-ai-routes hidden" id="mp-gun-ai-routes">
            <button class="btn active" data-mp-gun-route="attack">🎯 AI 폭격 항로</button>
            <button class="btn" data-mp-gun-route="escort">🔄 AI 전장 선회</button>
            <button class="btn" data-mp-gun-route="defend_base">🏠 AI 기지 방어</button>
          </div>
          <div class="mp-gunner-actions">
            <button class="btn active" id="mp-gun-station">💣 폭격수석 [K]</button>
            <button class="btn warn" id="mp-gun-cannon">🔥 포탑 사격</button>
            <button class="btn primary" id="mp-gun-missile">🚀 미사일 [M]</button>
            <button class="btn" id="mp-gun-bomb">💣 폭격 투하</button>
            <button class="btn" id="mp-gun-flare">✨ 플레어 [X]</button>
            <button class="btn active" id="mp-gun-view">👁 1인칭 [V]</button>
            <button class="btn" id="mp-gun-sightsee">🚶 기지 구경</button>
            <button class="btn active" id="mp-gun-lobby">⚙ 로비/출격</button>
          </div>
        </div>
      </div>

      <div class="mp-modal hidden" id="mp-modal">
        <div class="mp-card">
          <div class="mp-header">
            <div>
              <strong style="font-size:16px;">🌐 ${this.engine.mpClient.internet ? '인터넷' : '로컬 Wi-Fi'} 4v4 · 협동 멀티플레이</strong>
              <div class="mp-sub">방에 들어가도 출격 전에는 주기장을 걸으며 기체를 구경할 수 있습니다 · 추락 정비 20초</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn" id="mp-light-btn">📱 경량 그래픽</button>
              <button class="btn warn" id="mp-exit-single-btn">🏠 싱글 복귀</button>
              <button class="btn" id="mp-close-btn">닫기</button>
            </div>
          </div>

          <div class="mp-error hidden" id="mp-error-box"></div>

          <div id="mp-prejoin-box">
            <div class="mp-grid-2">
              <div class="mp-panel">
                <div class="mp-panel-title">1. 내 조종사 설정</div>
                <label class="mp-label">콜사인 (닉네임)
                  <input class="mp-input" id="mp-name-input" type="text" maxlength="14" value="파일럿" placeholder="예: 아빠 / 지민" />
                </label>

                <div class="mp-label">조종 난이도 (연령·숙련도 맞춤)
                  <div class="mp-btn-row" id="mp-diff-row">
                    <button class="btn active" data-mp-diff="easy">🐣 쉬움<br/><small>자동수평·저공방지·보조</small></button>
                    <button class="btn" data-mp-diff="normal">🦅 보통<br/><small>심케이드 표준</small></button>
                    <button class="btn" data-mp-diff="pro">🎖 전문<br/><small>수동 시뮬</small></button>
                  </div>
                </div>

                <div class="mp-label">희망 연합 (대항전 시 선택)
                  <div class="mp-btn-row" id="mp-team-row">
                    <button class="btn active" data-mp-team="A">🔵 A연합 (남부기지)</button>
                    <button class="btn" data-mp-team="B">🔴 B연합 (북부기지)</button>
                  </div>
                </div>

                <label class="mp-label">출격 희망 기종
                  <select class="mp-select" id="mp-aircraft-select"></select>
                </label>
              </div>

              <div class="mp-panel">
                <div class="mp-panel-title">2. ${this.engine.mpClient.internet ? '새 방 만들기 또는 초대 링크·QR로 입장' : '방 만들기 또는 QR/방코드 입장'}</div>
                <div class="mp-host-settings">
                  <div class="mp-chip-group">
                    <span>방식</span>
                    <button class="btn active" data-host-mode="coop_pve">모두 협동(PvE)</button>
                    <button class="btn" data-host-mode="pvp_4v4">4v4 대항전</button>
                  </div>
                  <div class="mp-chip-group">
                    <span>시대</span>
                    <button class="btn active" data-host-era="modern">현대</button>
                    <button class="btn" data-host-era="ww2">2차대전</button>
                    <button class="btn" data-host-era="mixed">혼합</button>
                  </div>
                  <div class="mp-chip-group">
                    <span>시간</span>
                    <button class="btn active" data-host-dur="480">8분 단판</button>
                    <button class="btn" data-host-dur="0">무제한</button>
                  </div>
                  <div class="mp-chip-group">
                    <span>무전</span>
                    <button class="btn active" data-host-voice="0">직접 대화(추천)</button>
                    <button class="btn" data-host-voice="1">팀 무전(HTTPS)</button>
                  </div>
                </div>
                <button class="btn primary mp-big-btn" id="mp-create-btn">🏠 새 방 만들기 (초대 QR 생성)</button>

                <div class="mp-divider">또는 가족/친구 방 참여</div>
                <div class="mp-join-row">
                  <input class="mp-input" id="mp-join-code" type="text" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required placeholder="4자리 방 코드" />
                  <button class="btn active" id="mp-join-btn">🚪 방 입장</button>
                </div>

                <div class="mp-qr-box" id="mp-lan-card">
                  <img id="mp-qr-img" class="mp-qr-img hidden" alt="LAN QR" />
                  <div>
                    <div style="font-weight:700;font-size:12px;">📱 휴대폰 무설치 QR 접속</div>
                    <div id="mp-lan-url" style="font-size:11px;color:#93c5fd;word-break:break-all;">조회 중...</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="hidden" id="mp-inroom-box">
            <div class="mp-room-banner" id="mp-room-banner">
              <div>
                <span class="mp-room-code-big" id="mp-room-code-big">방 0000</span>
                <span id="mp-room-meta" style="margin-left:8px;font-size:12px;color:#cbd5e1;"></span>
              </div>
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                <button class="btn" id="mp-voice-btn">🔊 무전 OFF</button>
                <button class="btn hidden" id="mp-mute-btn">🎙 마이크 ON</button>
                <span id="mp-host-controls"></span>
              </div>
            </div>

            <div class="mp-qr-strip">
              <img id="mp-qr-room-img" class="mp-qr-mini hidden" alt="Room QR" />
              <div style="font-size:11.5px;">
                <div><strong>${this.engine.mpClient.internet ? '이 QR과 링크는 함께할 사람에게만 공유하세요.' : 'QR을 스캔하면 방 코드가 입력됩니다.'}</strong>
                  <button class="btn" id="mp-copy-invite">초대 링크 복사</button><span id="mp-copy-result" aria-live="polite"></span></div>
                <div id="mp-room-lan-url" style="color:#7dd3fc;word-break:break-all;user-select:text;"></div>
                <div id="mp-voice-status" style="color:#94a3b8;font-size:11px;"></div>
              </div>
            </div>

            <div class="mp-roster-grid" id="mp-roster-grid"></div>

            <div class="mp-action-card">
              <div class="mp-row-wrap">
                <label class="mp-inline-label">기종
                  <select class="mp-select" id="mp-room-aircraft-select"></select>
                </label>
                <div class="mp-btn-row" id="mp-room-diff-row">
                  <button class="btn active" data-mp-room-diff="easy">🐣 쉬움</button>
                  <button class="btn" data-mp-room-diff="normal">🦅 보통</button>
                  <button class="btn" data-mp-room-diff="pro">🎖 전문</button>
                </div>
              </div>

              <div class="mp-launch-row">
                <button class="btn primary mp-big-btn" id="mp-launch-runway-btn">✈ 활주로 직접 출격</button>
                <button class="btn active mp-big-btn" id="mp-launch-air-btn">☁ 공중 즉시 출격</button>
                <button class="btn mp-big-btn" id="mp-launch-ai-crew-btn">🤖 AI 조종 · 사수/폭격수 출격</button>
                <button class="btn mp-big-btn" id="mp-sightsee-btn">🚶 기지 구경하기 (도보)</button>
              </div>
            </div>

            <div class="mp-gunner-panel">
              <div class="mp-panel-title">🎯 부조종 · 사수 · 폭격수 동승 (사람 파일럿 또는 아군 AI 기체에 바로 동승 가능)</div>
              <div id="mp-gunner-list" class="mp-gunner-list"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="mp-modal hidden" id="mp-awards-modal">
        <div class="mp-card mp-awards-card">
          <div id="mp-awards-body"></div>
        </div>
      </div>
      `
    );

    this.modalEl = this.q('#mp-modal');
    this.preJoinBoxEl = this.q('#mp-prejoin-box');
    this.inRoomBoxEl = this.q('#mp-inroom-box');
    this.nameInputEl = this.q('#mp-name-input') as HTMLInputElement;
    this.joinCodeInputEl = this.q('#mp-join-code') as HTMLInputElement;
    this.aircraftSelectEl = this.q('#mp-aircraft-select') as HTMLSelectElement;
    this.roomAircraftSelectEl = this.q('#mp-room-aircraft-select') as HTMLSelectElement;
    this.rosterGridEl = this.q('#mp-roster-grid');
    this.gunnerListEl = this.q('#mp-gunner-list');
    this.qrImgEl = this.q('#mp-qr-img') as HTMLImageElement;
    this.qrRoomImgEl = this.q('#mp-qr-room-img') as HTMLImageElement;
    this.lanUrlEl = this.q('#mp-lan-url');
    this.roomLanUrlEl = this.q('#mp-room-lan-url');
    this.roomCodeBigEl = this.q('#mp-room-code-big');
    this.voiceBtnEl = this.q('#mp-voice-btn') as HTMLButtonElement;
    this.muteBtnEl = this.q('#mp-mute-btn') as HTMLButtonElement;
    this.lightBtnEl = this.q('#mp-light-btn') as HTMLButtonElement;
    this.hostControlsEl = this.q('#mp-host-controls');
    this.errorBoxEl = this.q('#mp-error-box');

    this.sightseePillEl = this.q('#mp-sightsee-pill');
    this.sightseePillTextEl = this.q('#mp-sightsee-pill-text');
    this.gunnerHudEl = this.q('#mp-gunner-hud');
    this.gunnerInfoEl = this.q('#mp-gunner-info');
    this.gunnerCrosshairEl = this.q('#mp-gunner-crosshair');
    this.gunnerViewBtnEl = this.q('#mp-gun-view') as HTMLButtonElement;
    this.gunnerStationBtnEl = this.q('#mp-gun-station') as HTMLButtonElement;
    this.gunnerAiRoutesEl = this.q('#mp-gun-ai-routes');
    this.gunnerAmmoStripEl = this.q('#mp-gun-ammo-strip');
    this.awardsModalEl = this.q('#mp-awards-modal');
    this.awardsBodyEl = this.q('#mp-awards-body');

    this.bindEvents();
  }

  private bindEvents(): void {
    this.q('#mp-close-btn').addEventListener('click', () => {
      this.setModalOpen(false);
    });
    this.q('#mp-exit-single-btn').addEventListener('click', () => {
      this.setModalOpen(false);
      this.engine.exitMultiplayerToSingle();
    });
    this.lightBtnEl.addEventListener('click', () => {
      const next = !this.engine.mpRenderer.mobileLightMode;
      this.engine.setMobileLightGraphics(next);
    });

    this.q('#mp-pill-open-btn').addEventListener('click', () => this.setModalOpen(true));
    this.q('#mp-pill-single-btn').addEventListener('click', () => this.engine.exitMultiplayerToSingle());

    this.aircraftSelectEl.addEventListener('change', () => {
      this.selectedAircraftId = fleetSlot(this.aircraftSelectEl.value as AircraftId | EnemyAircraftId);
      this.roomAircraftSelectEl.value = this.aircraftSelectEl.value;
    });
    this.roomAircraftSelectEl.addEventListener('change', () => {
      this.selectedAircraftId = fleetSlot(this.roomAircraftSelectEl.value as AircraftId | EnemyAircraftId);
      this.aircraftSelectEl.value = this.roomAircraftSelectEl.value;
    });

    const syncDiffBtns = (diff: MpDifficulty) => {
      this.selectedDifficulty = diff;
      this.root.querySelectorAll<HTMLButtonElement>('[data-mp-diff]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mpDiff === diff);
      });
      this.root.querySelectorAll<HTMLButtonElement>('[data-mp-room-diff]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mpRoomDiff === diff);
      });
    };
    this.root.querySelectorAll<HTMLButtonElement>('[data-mp-diff]').forEach((b) => {
      b.addEventListener('click', () => syncDiffBtns(b.dataset.mpDiff as MpDifficulty));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-mp-room-diff]').forEach((b) => {
      b.addEventListener('click', () => syncDiffBtns(b.dataset.mpRoomDiff as MpDifficulty));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-mp-team]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectAlliance(b.dataset.mpTeam as TeamId);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-host-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        this.hostMode = b.dataset.hostMode as MpGameMode;
        if (this.hostMode === 'coop_pve') this.selectAlliance('A');
        this.root.querySelectorAll<HTMLButtonElement>('[data-host-mode]').forEach((o) =>
          o.classList.toggle('active', o.dataset.hostMode === this.hostMode)
        );
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-host-era]').forEach((b) => {
      b.addEventListener('click', () => {
        this.hostEra = b.dataset.hostEra as MpEraPreset;
        this.root.querySelectorAll<HTMLButtonElement>('[data-host-era]').forEach((o) =>
          o.classList.toggle('active', o.dataset.hostEra === this.hostEra)
        );
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-host-dur]').forEach((b) => {
      b.addEventListener('click', () => {
        this.hostDurationSec = Number(b.dataset.hostDur || 480);
        this.root.querySelectorAll<HTMLButtonElement>('[data-host-dur]').forEach((o) =>
          o.classList.toggle('active', Number(o.dataset.hostDur) === this.hostDurationSec)
        );
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-host-voice]').forEach((b) => {
      b.addEventListener('click', () => {
        this.hostVoice = b.dataset.hostVoice === '1';
        this.root.querySelectorAll<HTMLButtonElement>('[data-host-voice]').forEach((o) =>
          o.classList.toggle('active', (o.dataset.hostVoice === '1') === this.hostVoice)
        );
      });
    });

    this.q('#mp-copy-invite').addEventListener('click', async () => {
      const url = this.roomLanUrlEl.textContent ?? '';
      const result = this.q('#mp-copy-result');
      if (!/^https?:/.test(url)) return;
      try {
        await navigator.clipboard.writeText(url);
        result.textContent = ' 복사했습니다.';
      } catch {
        result.textContent = ' 아래 주소를 직접 복사하세요.';
      }
    });
    this.q('#mp-create-btn').addEventListener('click', () => {
      void this.engine.mpCreateRoom({
        name: this.nameInputEl.value || '편대장',
        team: this.selectedTeam,
        difficulty: this.selectedDifficulty,
        aircraftId: this.selectedAircraftId,
        config: {
          mode: this.hostMode,
          era: this.hostEra,
          roundDurationSec: this.hostDurationSec,
          voiceEnabled: this.hostVoice,
        },
      });
    });

    this.q('#mp-join-btn').addEventListener('click', () => {
      const code = this.joinCodeInputEl.value.trim();
      if (!this.joinCodeInputEl.reportValidity()) return;
      void this.engine.mpJoinRoom({
        roomCode: code,
        inviteKey: this.invitation?.code === code ? this.invitation.key : undefined,
        name: this.nameInputEl.value || '파일럿',
        team: this.selectedTeam,
        difficulty: this.selectedDifficulty,
        aircraftId: this.selectedAircraftId,
      });
    });

    this.q('#mp-launch-runway-btn').addEventListener('click', () => {
      this.engine.mpLaunchSortie(this.selectedAircraftId, this.selectedDifficulty, false);
      this.setModalOpen(false);
    });
    this.q('#mp-launch-air-btn').addEventListener('click', () => {
      this.engine.mpLaunchSortie(this.selectedAircraftId, this.selectedDifficulty, true);
      this.setModalOpen(false);
    });
    this.q('#mp-launch-ai-crew-btn').addEventListener('click', () => {
      this.engine.mpLaunchAiCrewGunner(this.selectedAircraftId, this.selectedDifficulty);
      this.setModalOpen(false);
    });
    this.q('#mp-sightsee-btn').addEventListener('click', () => {
      this.engine.mpReturnToSightseeing();
      this.setModalOpen(false);
    });

    this.voiceBtnEl.addEventListener('click', () => void this.engine.mpToggleVoice());
    this.muteBtnEl.addEventListener('click', () => this.engine.mpToggleMuteVoice());

    // 동승 사수 · 폭격수 버튼 바
    this.gunnerStationBtnEl.addEventListener('click', () => this.engine.toggleCrewStation());
    const mpCannonBtn = this.q('#mp-gun-cannon') as HTMLButtonElement;
    const setMpGun = (v: boolean) => {
      this.engine.input.touchGunHeld = v;
      mpCannonBtn.classList.toggle('active', v);
    };
    mpCannonBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        mpCannonBtn.setPointerCapture(e.pointerId);
      } catch {
        // Firefox/터치 환경 폴백
      }
      setMpGun(true);
    });
    mpCannonBtn.addEventListener('pointerup', () => setMpGun(false));
    mpCannonBtn.addEventListener('pointercancel', () => setMpGun(false));
    mpCannonBtn.addEventListener('lostpointercapture', () => setMpGun(false));
    this.q('#mp-gun-missile').addEventListener('click', () => this.engine.mpGunnerFire('missile'));
    this.q('#mp-gun-bomb').addEventListener('click', () => this.engine.mpGunnerFire('bomb'));
    this.q('#mp-gun-flare').addEventListener('click', () => this.engine.mpGunnerFire('flare'));
    this.gunnerViewBtnEl.addEventListener('click', () => this.engine.toggleCameraMode());
    this.q('#mp-gun-sightsee').addEventListener('click', () => this.engine.mpReturnToSightseeing());
    this.q('#mp-gun-lobby').addEventListener('click', () => this.setModalOpen(true));
    this.root.querySelectorAll<HTMLButtonElement>('[data-mp-gun-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cmd = btn.dataset.mpGunRoute as MpWingmanCommand;
        this.engine.mpSetWingmanCommand(cmd);
        btn.blur();
      });
    });
  }

  public update(snap: EngineSnapshot): void {
    const mp = snap.multiplayer;
    const isMp = mp.sessionMode === 'multiplayer';

    this.lightBtnEl.classList.toggle('active', mp.mobileLightGraphics);
    this.errorBoxEl.classList.toggle('hidden', !mp.errorMessage);
    if (mp.errorMessage && this.errorBoxEl.textContent !== mp.errorMessage) {
      this.errorBoxEl.textContent = mp.errorMessage;
    }

    // 입장 전/후 패널 전환
    const inRoom = Boolean(mp.roomCode && mp.state);
    this.preJoinBoxEl.classList.toggle('hidden', inRoom);
    this.inRoomBoxEl.classList.toggle('hidden', !inRoom);

    if (inRoom && mp.state) {
      if (this.invitation) {
        this.invitation = undefined;
        this.joinCodeInputEl.value = '';
        (this.q('#mp-join-btn') as HTMLButtonElement).disabled = true;
      }
      if (this.roomAircraftSelectEl.dataset.team !== mp.team) this.selectAlliance(mp.team);
      void this.refreshLanQr(mp.state.roomCode, false);
      const st = mp.state;
      const metaEl = this.q('#mp-room-meta');
      const roomCodeText = `방 ${st.roomCode}`;
      if (this.roomCodeBigEl.textContent !== roomCodeText) {
        this.roomCodeBigEl.textContent = roomCodeText;
      }
      const timeStr =
        st.config.roundDurationSec > 0
          ? `${Math.floor(st.remainingSec / 60)}:${String(st.remainingSec % 60).padStart(2, '0')}`
          : '무제한';
      const nextMetaText = `${st.config.mode === 'coop_pve' ? '모두 협동(PvE)' : '4v4 대항'} · ${st.config.era} · ⏱ ${timeStr} · A기지 ${Math.round(st.teamABaseHpPct)}% vs B기지 ${Math.round(st.teamBBaseHpPct)}%`;
      if (metaEl.textContent !== nextMetaText) {
        metaEl.textContent = nextMetaText;
      }

      const nextVoiceText = mp.voiceEnabled ? '🔊 무전 ON' : '🔊 무전 OFF';
      if (this.voiceBtnEl.textContent !== nextVoiceText) {
        this.voiceBtnEl.textContent = nextVoiceText;
      }
      this.voiceBtnEl.disabled = !st.config.voiceEnabled;
      this.voiceBtnEl.classList.toggle('active', mp.voiceEnabled);
      this.muteBtnEl.classList.toggle('hidden', !mp.voiceEnabled);
      const nextMuteText = mp.voiceMuted ? '🔇 음소거됨' : '🎙 마이크 ON';
      if (this.muteBtnEl.textContent !== nextMuteText) {
        this.muteBtnEl.textContent = nextMuteText;
      }
      const voiceStatusEl = this.q('#mp-voice-status');
      if (voiceStatusEl.textContent !== mp.voiceStatus) {
        voiceStatusEl.textContent = mp.voiceStatus;
      }

      const isHost = st.hostPlayerId === mp.playerId;
      const hostKey = `${isHost}:${st.phase}`;
      if (this.hostControlsEl.dataset.key !== hostKey) {
        this.hostControlsEl.dataset.key = hostKey;
        this.hostControlsEl.innerHTML = isHost
          ? `<button class="btn primary" id="mp-host-restart-btn">🔄 새 라운드</button>`
          : '';
        this.hostControlsEl.querySelector('#mp-host-restart-btn')?.addEventListener('click', () => {
          this.engine.mpStartMatch();
        });
      }

      // 편대 로스터 및 동승 가능 파일럿 렌더 (변경 시에만 DOM 갱신)
      const rosterKey = [
        st.teamAHumans,
        st.teamAEscorts,
        st.teamBHumans,
        st.teamBEscorts,
        ...st.players.map((p) => `${p.playerId}:${p.team}:${p.role}:${p.aircraftId}:${p.connected}:${p.aiControlled}:${Math.round(p.downedSec)}:${p.kills}:${p.assignedEscortCount}`),
      ].join('|');

      if (rosterKey !== this.lastRosterKey) {
        this.lastRosterKey = rosterKey;
        const renderTeamCol = (team: TeamId, label: string, aiCount: number) => {
          const list = st.players.filter((p) => p.team === team);
          const rows = list
            .map((p) => {
              const roleBadge = !p.connected
                ? '🤖 AI 대리조종'
                : p.role === 'pilot'
                ? `✈ ${fleetSpec(p.team, p.aircraftId).shortName}`
                : p.role === 'gunner'
                ? '🎯 동승 사수'
                : '🚶 기지 구경';
              const downedTag = p.downedSec > 0 ? ` · 🔧${Math.ceil(p.downedSec)}s` : '';
              return `<div class="mp-player-row">
                <span><strong>${playerText(p.name)}</strong> <small>${roleBadge}${downedTag}</small></span>
                <span>호위 ${p.assignedEscortCount} · ${p.kills}킬</span>
              </div>`;
            })
            .join('');
          return `<div class="mp-roster-col ${team}">
            <div class="mp-roster-title">${label} (${list.length}/4명 + AI ${aiCount}기)</div>
            ${rows || '<div class="mp-empty">참여 인원 없음 (AI 편대 가동 중)</div>'}
          </div>`;
        };
        this.rosterGridEl.innerHTML =
          renderTeamCol('A', '🔵 A연합', st.teamAEscorts) +
          renderTeamCol('B', st.config.mode === 'coop_pve' ? '🔴 적군 AI' : '🔴 B연합', st.teamBEscorts);

        // 같은 팀의 탑승 가능한 아군기 목록 (인간 파일럿 + AI 조종 폭격기/호위기 모두 포함)
        const rideablePlanes = st.planes.filter(
          (pl) =>
            pl.team === mp.team &&
            pl.ownerPlayerId !== mp.playerId &&
            pl.downedSec <= 0
        );
        if (rideablePlanes.length === 0) {
          this.gunnerListEl.innerHTML =
            '<div class="mp-empty">현재 탑승 가능한 같은 팀 항공기가 없습니다. 상단 [🤖 AI 조종 · 사수/폭격수 출격]을 누르면 혼자서도 바로 AI 기체에 탈 수 있습니다!</div>';
        } else {
          this.gunnerListEl.innerHTML = rideablePlanes
            .map((pl) => {
              const isHuman = pl.kind === 'human';
              const badge = isHuman
                ? '<span class="badge badge-variant">조종사 비행 중</span>'
                : '<span class="badge badge-historical">🤖 AI 조종</span>';
              const rec = CO_PILOT_RECOMMENDED_AIRCRAFT.includes(pl.aircraftId as AircraftId)
                ? '<span class="badge badge-historical">다인승 추천</span>'
                : '';
              const crewTag = pl.gunnerCount > 0 ? ` · 동승 ${pl.gunnerCount}명` : '';
              return `<div class="mp-gunner-item">
                <span><strong>${playerText(pl.ownerName)}</strong> · ${pl.shortName} ${badge} ${rec}${crewTag}</span>
                <button class="btn primary" data-mp-gunner-plane="${pl.id}">🎯 같이 타기</button>
              </div>`;
            })
            .join('');
          this.gunnerListEl.querySelectorAll<HTMLButtonElement>('[data-mp-gunner-plane]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const planeId = btn.dataset.mpGunnerPlane!;
              const pl = st.planes.find((x) => x.id === planeId);
              this.engine.mpJoinPlaneAsGunner(planeId, this.selectedDifficulty, pl?.ownerPlayerId ?? null);
              this.setModalOpen(false);
            });
          });
        }
      }
    } else if (this.lastRoomCodeForQr && this.lastRoomCodeForQr !== '__init__') {
      this.lastRoomCodeForQr = null;
      this.qrImgEl.removeAttribute('src');
      this.qrRoomImgEl.removeAttribute('src');
      this.roomLanUrlEl.textContent = this.lanUrlEl.textContent = '';
      if (this.modalOpen) void this.refreshLanQr(null, true);
    }

    // 2. 기지 구경 플로팅 배너 (멀티 중 sightseeing 역할이고 모달이 닫혀 있을 때)
    const showPill = isMp && mp.role === 'sightseeing' && !this.modalOpen;
    this.sightseePillEl.classList.toggle('hidden', !showPill);
    if (showPill) {
      const st = mp.state;
      const key = st
        ? `${st.roomCode}:${st.teamAHumans}:${st.teamAEscorts}:${st.teamBHumans}:${st.teamBEscorts}:${Math.round(st.teamABaseHpPct)}:${Math.round(st.teamBBaseHpPct)}`
        : 'offline';
      if (key !== this.lastPillKey) {
        this.lastPillKey = key;
        const nextPill = st
          ? `🌐 방 ${st.roomCode} · ${mp.team}연합 기지 구경 중 · A ${st.teamAHumans}/4(+AI ${st.teamAEscorts}) vs B ${st.teamBHumans}/4(+AI ${st.teamBEscorts})`
          : '🌐 멀티플레이 대기 · 기지 구경 중 (방 만들기 또는 입장)';
        if (this.sightseePillTextEl.textContent !== nextPill) {
          this.sightseePillTextEl.textContent = nextPill;
        }
      }
    }

    // 3. 동승 사수 · 폭격수 HUD
    const showGunner = isMp && mp.role === 'gunner';
    this.gunnerHudEl.classList.toggle('hidden', !showGunner);
    if (showGunner && mp.state) {
      const targetPlaneId = mp.hostPlaneId ?? (mp.hostPilotId ? `p_${mp.hostPilotId}` : null);
      const hostPlane = targetPlaneId
        ? mp.state.planes.find((pl) => pl.id === targetPlaneId)
        : mp.state.planes.find((pl) => pl.ownerPlayerId === mp.hostPilotId);
      const me = mp.state.players.find((p) => p.playerId === mp.playerId);
      const hostAircraftId = hostPlane?.aircraftId ?? me?.aircraftId ?? 'b2';
      const isBomb = mp.crewStation === 'bombardier';
      const isTail = mp.crewStation === 'tail_gunner';
      const is1st = snap.cameraMode === 'first_person';
      const isOwnAiCrew = Boolean(hostPlane?.id.startsWith('ai_crew_'));
      const gKey = `${hostPlane?.ownerName ?? ''}:${hostAircraftId}:${Math.round(hostPlane?.hp ?? 0)}:${Math.ceil(mp.downedRemainingSec)}:${snap.cameraMode}:${mp.crewStation}:${me?.wingmanCmd ?? ''}`;
      if (gKey !== this.lastGunnerKey) {
        this.lastGunnerKey = gKey;
        this.gunnerCrosshairEl.classList.toggle('bombardier', isBomb);
        this.gunnerCrosshairEl.classList.toggle('tail', isTail);
        this.gunnerCrosshairEl.textContent = isBomb ? '◎' : isTail ? '⊗' : '+';
        const cycle = getCrewStationCycle(hostAircraftId);
        const nextSt = cycle[(cycle.indexOf(mp.crewStation) + 1) % cycle.length];
        this.gunnerStationBtnEl.textContent =
          nextSt === 'bombardier'
            ? '💣 폭격수석 [K]'
            : nextSt === 'tail_gunner'
            ? '🔫 후미 포탑 [K]'
            : '🔫 사수석 [K]';
        this.gunnerStationBtnEl.classList.toggle('active', isBomb || isTail);
        this.gunnerViewBtnEl.textContent = is1st ? '👁 1인칭 → 3인칭 [V]' : '👁 3인칭 → 1인칭 [V]';
        this.gunnerViewBtnEl.classList.toggle('active', is1st && !isBomb && !isTail);
        this.gunnerAiRoutesEl.classList.toggle('hidden', !isOwnAiCrew);
        if (me) {
          this.gunnerAiRoutesEl.querySelectorAll<HTMLButtonElement>('[data-mp-gun-route]').forEach((b) => {
            b.classList.toggle('active', b.dataset.mpGunRoute === me.wingmanCmd);
          });
        }
        const stationLabel = getCrewStationLabel(hostAircraftId, mp.crewStation);
        const viewLabel = isBomb ? '하방 조준' : isTail ? '후방 포탑 1인칭' : is1st ? '1인칭' : '3인칭 추적';
        const pilotLabel = hostPlane?.ownerName ?? '조종사';
        this.gunnerInfoEl.textContent =
          mp.downedRemainingSec > 0
            ? `🔧 기체 피격 — 긴급 정비 중 (${Math.ceil(mp.downedRemainingSec)}s)`
            : `🎯 ${hostPlane?.shortName ?? ''} ${stationLabel} (${viewLabel}) · 조종 ${pilotLabel} · HP ${Math.round(hostPlane?.hp ?? 0)}/${hostPlane?.maxHp ?? 0} · 꾹 눌러 연사`;
      }

      const cd = snap.mpGunnerCooldowns;
      const mText = cd.missile > 0.05 ? `${cd.missile.toFixed(1)}s` : 'READY';
      const bText = cd.bomb > 0.05 ? `${cd.bomb.toFixed(1)}s` : 'READY';
      const fText = cd.flare > 0.05 ? `${cd.flare.toFixed(1)}s` : 'READY';
      const mpAmmoKey = `${mText}:${bText}:${fText}`;
      if (mpAmmoKey !== this.lastMpAmmoKey) {
        this.lastMpAmmoKey = mpAmmoKey;
        this.gunnerAmmoStripEl.innerHTML = [
          `<span class="ammo-pill">🔥 포탑 기관총 <strong>∞ 연사</strong></span>`,
          `<span class="ammo-pill ${cd.missile > 0.05 ? 'cooling' : ''}">🚀 미사일 <strong>${mText}</strong></span>`,
          `<span class="ammo-pill ${cd.bomb > 0.05 ? 'cooling' : ''}">💣 폭격 <strong>${bText}</strong></span>`,
          `<span class="ammo-pill ${cd.flare > 0.05 ? 'cooling' : ''}">✨ 플레어 <strong>${fText}</strong></span>`,
        ].join('');
      }
    }

    // 4. 라운드 종료 훈장 모달
    const stEnded = isMp && mp.state?.phase === 'ended' ? mp.state : null;
    const roundEndKey = stEnded ? `${stEnded.roomCode}:${Math.round(stEnded.elapsedSec)}:${stEnded.awards.length}` : '';
    const showAwards = Boolean(stEnded && roundEndKey !== this.awardsDismissedRoundKey);
    this.awardsModalEl.classList.toggle('hidden', !showAwards);
    if (showAwards && stEnded && roundEndKey !== this.lastAwardsKey) {
      this.lastAwardsKey = roundEndKey;
      const winText =
        stEnded.winnerTeam === 'draw'
          ? '🤝 무승부!'
          : stEnded.winnerTeam === 'A'
          ? '🏆 A연합 승리!'
          : '🏆 B연합 승리!';
      const isHost = stEnded.hostPlayerId === mp.playerId;
      this.awardsBodyEl.innerHTML = `
        <div class="mp-awards-title">${winText}</div>
        <div class="mp-sub" style="margin-bottom:10px;">A연합 기지 ${Math.round(stEnded.teamABaseHpPct)}% · B연합 기지 ${Math.round(stEnded.teamBBaseHpPct)}%</div>
        <div class="mp-awards-grid">
          ${stEnded.awards
            .map(
              (a) => `<div class="mp-award-card ${a.team}">
                <div class="mp-award-badge">${a.badge}</div>
                <div class="mp-award-name">${playerText(a.playerName)} (${a.team}연합)</div>
                <div class="mp-award-title">${a.title}</div>
                <div class="mp-award-desc">${a.description}</div>
                <div class="mp-award-stat">${a.statText}</div>
              </div>`
            )
            .join('')}
        </div>
        <div class="mp-launch-row" style="margin-top:12px;">
          ${isHost ? '<button class="btn primary mp-big-btn" id="mp-awards-restart">🔄 새 라운드 시작</button>' : ''}
          <button class="btn mp-big-btn" id="mp-awards-sightsee">🚶 기지 구경하며 대기</button>
        </div>
      `;
      this.awardsBodyEl.querySelector('#mp-awards-restart')?.addEventListener('click', () => {
        this.engine.mpStartMatch();
      });
      this.awardsBodyEl.querySelector('#mp-awards-sightsee')?.addEventListener('click', () => {
        this.awardsDismissedRoundKey = roundEndKey;
        this.engine.mpReturnToSightseeing();
      });
    }
  }

  private q(sel: string): HTMLElement {
    const el = this.root.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`Missing MP HUD element: ${sel}`);
    return el;
  }
}
