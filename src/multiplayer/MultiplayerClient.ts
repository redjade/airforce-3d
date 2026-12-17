import { multiplayerEndpoints } from './endpoints';
import { applyRoomDelta } from './roomDelta';
import { AI_TAKEOVER_GRACE_SEC, DELTA_PROTOCOL } from './protocol';
import type { AircraftId } from '../types';
import type {
  ClientToServerMessage,
  LanInfoResponse,
  MpDifficulty,
  MpEventPayload,
  MpRoomConfig,
  MpRoomStateSnapshot,
  MpWingmanCommand,
  ServerToClientMessage,
  TeamId,
} from './protocol';

export interface MultiplayerClientHandlers {
  onWelcome?: (playerId: string, roomCode: string, reconnected: boolean) => void;
  onState?: (state: MpRoomStateSnapshot) => void;
  onEvent?: (event: MpEventPayload) => void;
  onRtcSignal?: (fromPlayerId: string, channel: 'team' | 'all', signal: unknown) => void;
  onError?: (message: string) => void;
  onConnectionChange?: (connected: boolean) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: MultiplayerClientHandlers;
  private connectingPromise: Promise<void> | null = null;
  private state: MpRoomStateSnapshot | null = null;
  private token: string | null = null;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private retryUntil = 0;
  private retryDelay = 1000;
  public connected = false;
  public playerId: string | null = null;
  public roomCode: string | null = null;
  public inviteKey?: string;
  public lastError: string | null = null;

  constructor(handlers: MultiplayerClientHandlers = {}) {
    this.handlers = handlers;
  }

  public setHandlers(handlers: MultiplayerClientHandlers): void {
    this.handlers = handlers;
  }

  public get internet(): boolean {
    return Boolean(import.meta.env.VITE_MP_SERVER_URL?.trim());
  }

  private get endpoints() {
    const origin = typeof window === 'undefined' ? 'http://127.0.0.1:4173' : window.location.origin;
    return multiplayerEndpoints(origin, import.meta.env.VITE_MP_SERVER_URL);
  }

  public resolveWsUrl(): string {
    return this.endpoints.ws;
  }

  private savedToken(room: string) {
    try { return sessionStorage.getItem(this.endpoints.sessionKey + room) ?? undefined; }
    catch { return undefined; }
  }

  private saveToken(room: string, token: string | null) {
    try {
      const key = this.endpoints.sessionKey + room;
      if (token) sessionStorage.setItem(key, token);
      else sessionStorage.removeItem(key);
    } catch { /* In-memory reconnect also works without storage. */ }
  }

  public get offlineMessage() {
    return this.internet || (typeof location !== 'undefined' && location.protocol === 'https:')
      ? '멀티 서버에 연결할 수 없습니다. 싱글플레이는 계속 이용할 수 있습니다.'
      : '멀티 서버에 연결할 수 없습니다. 싱글플레이는 계속 이용할 수 있습니다.';
  }

  private fail(message: string) {
    this.lastError = message;
    this.handlers.onError?.(message);
  }

  private retry() {
    if (!this.roomCode || !this.token) return;
    if (!this.retryUntil) this.retryUntil = Date.now() + AI_TAKEOVER_GRACE_SEC * 1000;
    const remaining = this.retryUntil - Date.now();
    if (remaining <= 0) {
      this.disconnect();
      this.fail('재접속 시간이 지났습니다. 방 코드로 다시 입장하세요.');
      return;
    }
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(async () => {
      this.retryTimer = undefined;
      if (Date.now() >= this.retryUntil) return this.retry();
      try {
        await this.connect();
        if (this.roomCode && this.token) this.send({ type: 'join_room', roomCode: this.roomCode,
          name: '', sessionToken: this.token, resumeOnly: true });
      } catch {
        // A failed handshake schedules its next attempt in the close handler.
        if (!this.retryTimer) this.retry();
      }
    }, Math.min(this.retryDelay, remaining));
    this.retryDelay = Math.min(8000, this.retryDelay * 2);
  }

  private receive(msg: ServerToClientMessage) {
    switch (msg.type) {
      case 'welcome':
        this.retryUntil = 0;
        this.retryDelay = 1000;
        this.playerId = msg.playerId;
        this.roomCode = msg.roomCode;
        this.inviteKey = msg.inviteKey;
        this.token = msg.sessionToken;
        this.saveToken(msg.roomCode, msg.sessionToken);
        this.handlers.onWelcome?.(msg.playerId, msg.roomCode, msg.reconnected);
        return;
      case 'room_state':
        if (msg.state.roomCode !== this.roomCode) return;
        this.state = msg.state;
        this.handlers.onState?.(this.state);
        return;
      case 'room_delta':
        if (!this.state) return;
        this.state = applyRoomDelta(this.state, msg);
        this.handlers.onState?.(this.state);
        return;
      case 'event': this.handlers.onEvent?.(msg.event); return;
      case 'rtc_signal': this.handlers.onRtcSignal?.(msg.fromPlayerId, msg.channel, msg.signal); return;
      case 'error':
        if (this.retryUntil) this.disconnect();
        this.fail(msg.message);
    }
  }

  public async connect(): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN) return;
    if (this.connectingPromise) return this.connectingPromise;

    const ws = new WebSocket(this.resolveWsUrl(), DELTA_PROTOCOL);
    this.ws = ws;
    this.connectingPromise = new Promise<void>((resolve, reject) => {
      let lastPacket = Date.now();
      let heartbeat: ReturnType<typeof setInterval> | undefined;
      const timeout = setTimeout(() => ws.close(), 6000);
      ws.addEventListener('open', () => {
        clearTimeout(timeout);
        if (this.ws !== ws) return ws.close();
        this.lastError = null;
        this.connectingPromise = null;
        this.connected = true;
        lastPacket = Date.now();
        heartbeat = setInterval(() => {
          if (ws !== this.ws || ws.readyState !== WebSocket.OPEN) return;
          const idle = Date.now() - lastPacket;
          if (idle >= 20_000) ws.close();
          else if (idle >= 5000) this.send({ type: 'ping', t: Date.now() });
        }, 5000);
        this.handlers.onConnectionChange?.(true);
        resolve();
      });
      ws.addEventListener('message', ev => {
        if (this.ws !== ws) return;
        lastPacket = Date.now();
        let msg: ServerToClientMessage;
        try { msg = JSON.parse(String(ev.data)); }
        catch { return; }
        this.receive(msg);
      });
      ws.addEventListener('close', ev => {
        clearTimeout(timeout);
        clearInterval(heartbeat);
        reject(new Error(this.offlineMessage));
        if (this.ws !== ws) return;
        this.ws = null;
        this.state = null;
        this.connectingPromise = null;
        this.connected = false;
        if (ev.code === 4001 || ev.code === 1008 || ev.code === 1009) {
          this.disconnect();
          this.fail(ev.code === 4001 ? '다른 창에서 이 방에 접속했습니다.' : '접속이 종료되었습니다. 다시 입장하세요.');
          return;
        }
        this.handlers.onConnectionChange?.(false);
        this.retry();
      });
    });
    return this.connectingPromise;
  }

  public send(msg: ClientToServerMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (!this.state && msg.type !== 'ping' && msg.type !== 'create_room' && msg.type !== 'join_room' && msg.type !== 'leave_room') return;
    this.ws.send(JSON.stringify(msg));
  }

  public async createRoom(opts: {
    name: string;
    team?: TeamId;
    difficulty?: MpDifficulty;
    aircraftId?: AircraftId;
    config?: Partial<MpRoomConfig>;
  }): Promise<void> {
    await this.connect();
    this.send({ type: 'create_room', ...opts });
  }

  public async joinRoom(opts: {
    inviteKey?: string;
    roomCode: string;
    name: string;
    team?: TeamId;
    difficulty?: MpDifficulty;
    aircraftId?: AircraftId;
  }): Promise<void> {
    await this.connect();
    this.send({ type: 'join_room', ...opts, sessionToken: this.savedToken(opts.roomCode) });
  }

  public updateConfig(config: Partial<MpRoomConfig>): void {
    this.send({ type: 'update_config', config });
  }

  public startMatch(): void {
    this.send({ type: 'start_match' });
  }

  public launchSortie(opts: {
    team?: TeamId;
    aircraftId: AircraftId;
    difficulty: MpDifficulty;
    airStart?: boolean;
  }): void {
    this.send({ type: 'launch_sortie', ...opts });
  }

  public joinAsGunner(
    target:
      | string
      | {
          hostPilotId?: string;
          hostPlaneId?: string;
          spawnAiAircraftId?: AircraftId;
          difficulty?: MpDifficulty;
        },
    difficulty?: MpDifficulty
  ): void {
    if (typeof target === 'string') {
      this.send({ type: 'join_as_gunner', hostPilotId: target, difficulty });
    } else {
      this.send({ type: 'join_as_gunner', ...target, difficulty: target.difficulty ?? difficulty });
    }
  }

  public returnToSightseeing(): void {
    this.send({ type: 'return_to_sightseeing' });
  }

  public sendPilotState(state: Omit<Extract<ClientToServerMessage, { type: 'pilot_state' }>, 'type'>): void {
    this.send({ type: 'pilot_state', ...state });
  }

  public sendFireCannon(
    pos: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    asGunner = false
  ): void {
    this.send({
      type: 'fire_cannon',
      x: pos.x,
      y: pos.y,
      z: pos.z,
      dx: dir.x,
      dy: dir.y,
      dz: dir.z,
      asGunner,
    });
  }

  public sendFireMissile(
    pos: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    targetPlaneId?: string,
    asGunner = false
  ): void {
    this.send({
      type: 'fire_missile',
      x: pos.x,
      y: pos.y,
      z: pos.z,
      dx: dir.x,
      dy: dir.y,
      dz: dir.z,
      targetPlaneId,
      asGunner,
    });
  }

  public sendDropBomb(
    pos: { x: number; y: number; z: number },
    damage: number,
    blastRadiusM: number,
    asGunner = false
  ): void {
    this.send({
      type: 'drop_bomb',
      x: pos.x,
      y: pos.y,
      z: pos.z,
      damage,
      blastRadiusM,
      asGunner,
    });
  }

  public sendDeployFlare(pos: { x: number; y: number; z: number }): void {
    this.send({ type: 'deploy_flare', ...pos });
  }

  public sendWingmanCommand(cmd: MpWingmanCommand): void {
    this.send({ type: 'wingman_cmd', cmd });
  }

  public sendRtcSignal(toPlayerId: string, channel: 'team' | 'all', signal: unknown): void {
    this.send({ type: 'rtc_signal', toPlayerId, channel, signal });
  }

  public leaveRoom(): void {
    clearTimeout(this.retryTimer);
    this.retryUntil = 0;
    this.retryDelay = 1000;
    if (this.roomCode) {
      this.send({ type: 'leave_room' });
      if (this.savedToken(this.roomCode) === this.token) this.saveToken(this.roomCode, null);
    }
    this.token = null;
    this.state = null;
    this.roomCode = null;
    this.inviteKey = undefined;
    this.playerId = null;
  }

  public disconnect(): void {
    this.leaveRoom();
    this.connectingPromise = null;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }

  public async fetchLanInfo(roomCode?: string): Promise<LanInfoResponse | null> {
    if (typeof fetch === 'undefined') return null;
    try {
      const qs = roomCode ? `?room=${encodeURIComponent(roomCode)}` : '';
      const res = await fetch(this.endpoints.api + '/lan-info' + qs, {
        headers: this.internet && roomCode && roomCode === this.roomCode && this.inviteKey
          ? { Authorization: 'Bearer ' + this.inviteKey } : undefined,
        credentials: 'omit', signal: AbortSignal.timeout(4500), redirect: 'error',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as Partial<LanInfoResponse> & { offline?: boolean };
      if (!data || typeof data !== 'object' || data.offline || typeof data.primaryUrl !== 'string') {
        return null;
      }
      return data as LanInfoResponse;
    } catch {
      return null;
    }
  }
}
