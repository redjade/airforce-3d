import type { MultiplayerClient } from './MultiplayerClient';
import type { MpPlayerSummary, TeamId } from './protocol';

/**
 * 별도 음성 서버 없이 로컬 Wi-Fi 상에서 WebRTC P2P(팀별 최대 3연결) 오디오를 연결합니다.
 * 일반 HTTP 접속 시 브라우저 보안 정책상 마이크 접근이 제한되므로 안전하게 상태를 안내합니다.
 */
export class VoiceChatManager {
  private readonly peers = new Map<string, RTCPeerConnection>();
  private readonly audios = new Map<string, HTMLAudioElement>();
  private localStream: MediaStream | null = null;
  private client: MultiplayerClient;

  public enabled = false;
  public muted = false;
  public available = true;
  public statusText = '음성 무전 대기 (직접 대화 권장)';

  constructor(client: MultiplayerClient) {
    this.client = client;
    if (
      typeof window === 'undefined' ||
      !window.isSecureContext ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof RTCPeerConnection === 'undefined'
    ) {
      this.available = false;
      this.statusText = '로컬 HTTP에서는 직접 대화 권장 (무전은 HTTPS 필요)';
    }
  }

  public async setEnabled(
    on: boolean,
    myPlayerId: string | null,
    myTeam: TeamId,
    players: MpPlayerSummary[]
  ): Promise<void> {
    if (!on) {
      this.stopAll();
      this.enabled = false;
      this.statusText = this.available
        ? '무전 OFF (직접 대화)'
        : '로컬 HTTP에서는 직접 대화 권장 (무전은 HTTPS 필요)';
      return;
    }

    if (!this.available) {
      this.enabled = false;
      this.statusText = '로컬 HTTP에서는 마이크 차단됨 (같은 공간 직접 대화 사용)';
      return;
    }

    try {
      if (!this.localStream) {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      }
      this.enabled = true;
      this.applyMuteState();
      this.statusText = `${myTeam}연합 팀 무전 연결됨`;
      await this.syncPeers(myPlayerId, myTeam, players);
    } catch {
      this.enabled = false;
      this.statusText = '마이크 권한이 거부되어 무전을 켤 수 없습니다.';
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMuteState();
  }

  private applyMuteState(): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !this.muted;
    }
  }

  public async syncPeers(
    myPlayerId: string | null,
    myTeam: TeamId,
    players: MpPlayerSummary[]
  ): Promise<void> {
    if (!this.enabled || !myPlayerId || !this.localStream) return;

    const wantIds = new Set(
      players
        .filter((p) => p.connected && p.team === myTeam && p.playerId !== myPlayerId)
        .map((p) => p.playerId)
    );

    for (const [pid, pc] of Array.from(this.peers.entries())) {
      if (!wantIds.has(pid)) {
        pc.close();
        this.peers.delete(pid);
        this.removeAudio(pid);
      }
    }

    for (const pid of wantIds) {
      if (!this.peers.has(pid) && myPlayerId < pid) {
        const pc = this.createPeer(pid);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.client.sendRtcSignal(pid, 'team', { sdp: pc.localDescription });
      }
    }
  }

  public async handleSignal(fromPlayerId: string, signal: unknown): Promise<void> {
    if (!this.enabled || !this.localStream) return;
    const data = signal as { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
    let pc = this.peers.get(fromPlayerId);
    if (!pc) {
      pc = this.createPeer(fromPlayerId);
    }
    try {
      if (data.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        if (data.sdp.type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.client.sendRtcSignal(fromPlayerId, 'team', { sdp: pc.localDescription });
        }
      } else if (data.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
      }
    } catch {
      // 일시적 ICE 경합 무시
    }
  }

  private createPeer(peerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: [] });
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.client.sendRtcSignal(peerId, 'team', { candidate: ev.candidate });
      }
    };
    pc.ontrack = (ev) => {
      const stream = ev.streams[0];
      if (!stream || typeof document === 'undefined') return;
      let audio = this.audios.get(peerId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        this.audios.set(peerId, audio);
      }
      audio.srcObject = stream;
    };
    this.peers.set(peerId, pc);
    return pc;
  }

  private removeAudio(peerId: string): void {
    const audio = this.audios.get(peerId);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      this.audios.delete(peerId);
    }
  }

  public stopAll(): void {
    this.enabled = false;
    for (const pc of this.peers.values()) {
      pc.close();
    }
    this.peers.clear();
    for (const pid of Array.from(this.audios.keys())) {
      this.removeAudio(pid);
    }
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) track.stop();
      this.localStream = null;
    }
  }
}
