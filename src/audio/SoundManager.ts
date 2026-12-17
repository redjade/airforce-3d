import type { AircraftId } from '../types';

export type CannonSoundProfile = 'brrrt' | 'vulcan' | 'autocannon';

/**
 * Web Audio API 기반 다층 프로시저럴 항공기 · 무장 · 전장 사운드 매니저.
 * 마스터 다이나믹 컴프레서 + 음속 지연 공중전 폭발/파괴 + 도플러 플라이바이 + 캐노피 차음.
 * 브라우저 자동재생 정책을 준수하며, Headless(Node) 테스트 환경에서도 안전하게 동작합니다.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private engineCanopyFilter: BiquadFilterNode | null = null;

  // 다층 엔진 오디오 그래프
  private propGain: GainNode | null = null;
  private propOsc1: OscillatorNode | null = null;
  private propOsc2: OscillatorNode | null = null;
  private bladeLfo: OscillatorNode | null = null;

  private turbineGain: GainNode | null = null;
  private turbineOsc: OscillatorNode | null = null;

  private jetRoarGain: GainNode | null = null;
  private jetRoarFilter: BiquadFilterNode | null = null;

  private airframeGain: GainNode | null = null;
  private airframeFilter: BiquadFilterNode | null = null;

  private weatherGain: GainNode | null = null;
  private serviceGain: GainNode | null = null;
  private runwayGain: GainNode | null = null;
  private runwayLfo: OscillatorNode | null = null;

  private whiteBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;

  private muted = false;
  private paused = false;
  private lastStallBeepMs = 0;
  private lastFlybyMs = 0;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.16;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted || this.paused ? 0 : 0.48;
      this.masterGain.connect(this.compressor);

      // 화이트 노이즈 & 핑크 노이즈 공용 버퍼 (2초)
      const bufSize = this.ctx.sampleRate * 2;
      this.whiteBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      this.pinkBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const whiteCh = this.whiteBuf.getChannelData(0);
      const pinkCh = this.pinkBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        whiteCh[i] = w;
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        pinkCh[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.1848) * 0.19));
      }

      // 1인칭 캐노피 차음 필터 (3인칭 개방 12kHz vs 1인칭 밀폐 1.55kHz)
      this.engineCanopyFilter = this.ctx.createBiquadFilter();
      this.engineCanopyFilter.type = 'lowpass';
      this.engineCanopyFilter.frequency.value = 12000;
      this.engineCanopyFilter.Q.value = 0.7;
      this.engineCanopyFilter.connect(this.masterGain);

      // 1) 피스톤 / 프로펠러 레이어 + 블레이드 패스 LFO
      this.propOsc1 = this.ctx.createOscillator();
      this.propOsc1.type = 'sawtooth';
      this.propOsc1.frequency.value = 46;
      this.propOsc2 = this.ctx.createOscillator();
      this.propOsc2.type = 'triangle';
      this.propOsc2.frequency.value = 92;

      const propToneFilter = this.ctx.createBiquadFilter();
      propToneFilter.type = 'lowpass';
      propToneFilter.frequency.value = 320;

      const propModGain = this.ctx.createGain();
      propModGain.gain.value = 0.85;
      this.bladeLfo = this.ctx.createOscillator();
      this.bladeLfo.type = 'sine';
      this.bladeLfo.frequency.value = 24;
      const bladeDepth = this.ctx.createGain();
      bladeDepth.gain.value = 0.15;
      this.bladeLfo.connect(bladeDepth);
      bladeDepth.connect(propModGain.gain);

      this.propGain = this.ctx.createGain();
      this.propGain.gain.value = 0;

      this.propOsc1.connect(propToneFilter);
      this.propOsc2.connect(propToneFilter);
      propToneFilter.connect(propModGain);
      propModGain.connect(this.propGain);
      this.propGain.connect(this.engineCanopyFilter);
      this.propOsc1.start();
      this.propOsc2.start();
      this.bladeLfo.start();

      // 2) 제트 터빈 압축기 휘슬 레이어
      this.turbineOsc = this.ctx.createOscillator();
      this.turbineOsc.type = 'sine';
      this.turbineOsc.frequency.value = 680;
      this.turbineGain = this.ctx.createGain();
      this.turbineGain.gain.value = 0;
      this.turbineOsc.connect(this.turbineGain);
      this.turbineGain.connect(this.engineCanopyFilter);
      this.turbineOsc.start();

      // 3) 제트 배기 및 애프터버너 저역 포효 레이어 (핑크 노이즈)
      const pinkSrc = this.ctx.createBufferSource();
      pinkSrc.buffer = this.pinkBuf;
      pinkSrc.loop = true;

      this.jetRoarFilter = this.ctx.createBiquadFilter();
      this.jetRoarFilter.type = 'lowpass';
      this.jetRoarFilter.frequency.value = 460;
      this.jetRoarFilter.Q.value = 0.9;
      this.jetRoarGain = this.ctx.createGain();
      this.jetRoarGain.gain.value = 0;
      pinkSrc.connect(this.jetRoarFilter);
      this.jetRoarFilter.connect(this.jetRoarGain);
      this.jetRoarGain.connect(this.engineCanopyFilter);
      pinkSrc.start();

      // 4) 공력 / 기체 기류 및 기상 / 지상정비 노이즈 채널 (화이트 노이즈)
      const whiteSrc = this.ctx.createBufferSource();
      whiteSrc.buffer = this.whiteBuf;
      whiteSrc.loop = true;

      this.airframeFilter = this.ctx.createBiquadFilter();
      this.airframeFilter.type = 'bandpass';
      this.airframeFilter.frequency.value = 680;
      this.airframeFilter.Q.value = 0.65;
      this.airframeGain = this.ctx.createGain();
      this.airframeGain.gain.value = 0;
      whiteSrc.connect(this.airframeFilter);
      this.airframeFilter.connect(this.airframeGain);
      this.airframeGain.connect(this.engineCanopyFilter);

      const weatherFilter = this.ctx.createBiquadFilter();
      weatherFilter.type = 'lowpass';
      weatherFilter.frequency.value = 950;
      this.weatherGain = this.ctx.createGain();
      this.weatherGain.gain.value = 0;
      whiteSrc.connect(weatherFilter);
      weatherFilter.connect(this.weatherGain);
      this.weatherGain.connect(this.masterGain);

      const srvFilter = this.ctx.createBiquadFilter();
      srvFilter.type = 'lowpass';
      srvFilter.frequency.value = 240;
      this.serviceGain = this.ctx.createGain();
      this.serviceGain.gain.value = 0;
      whiteSrc.connect(srvFilter);
      srvFilter.connect(this.serviceGain);
      this.serviceGain.connect(this.masterGain);

      whiteSrc.start();

      // 5) 활주로 콘크리트 이음매 타이어 공진 진동 레이어
      const runwayOsc = this.ctx.createOscillator();
      runwayOsc.type = 'triangle';
      runwayOsc.frequency.value = 54;
      const runwayFilter = this.ctx.createBiquadFilter();
      runwayFilter.type = 'lowpass';
      runwayFilter.frequency.value = 135;
      const runwayModGain = this.ctx.createGain();
      runwayModGain.gain.value = 0.55;
      this.runwayLfo = this.ctx.createOscillator();
      this.runwayLfo.type = 'sine';
      this.runwayLfo.frequency.value = 2.5;
      const runwayLfoDepth = this.ctx.createGain();
      runwayLfoDepth.gain.value = 0.45;
      this.runwayLfo.connect(runwayLfoDepth);
      runwayLfoDepth.connect(runwayModGain.gain);

      this.runwayGain = this.ctx.createGain();
      this.runwayGain.gain.value = 0;

      runwayOsc.connect(runwayFilter);
      runwayFilter.connect(runwayModGain);
      runwayModGain.connect(this.runwayGain);
      this.runwayGain.connect(this.engineCanopyFilter);
      runwayOsc.start();
      this.runwayLfo.start();
    }

    if (this.ctx && this.ctx.state === 'suspended' && !this.paused) {
      void this.ctx.resume();
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (paused) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.03);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } else {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.48, now, 0.04);
    }
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const target = muted || this.paused ? 0 : 0.48;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateEngine(
    active: boolean,
    aircraftId: AircraftId,
    throttle: number,
    afterburner: boolean,
    dragNoiseFactor = 0,
    speedMps = 0,
    firstPerson = false,
    onGround = false
  ): void {
    if (
      !this.ctx ||
      !this.engineCanopyFilter ||
      !this.propGain ||
      !this.propOsc1 ||
      !this.propOsc2 ||
      !this.bladeLfo ||
      !this.turbineGain ||
      !this.turbineOsc ||
      !this.jetRoarGain ||
      !this.jetRoarFilter ||
      !this.airframeGain ||
      !this.airframeFilter
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!active) {
      this.propGain.gain.setTargetAtTime(0, now, 0.08);
      this.turbineGain.gain.setTargetAtTime(0, now, 0.08);
      this.jetRoarGain.gain.setTargetAtTime(0, now, 0.08);
      this.airframeGain.gain.setTargetAtTime(0, now, 0.08);
      this.runwayGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const isPureProp =
      aircraftId === 'p51d' ||
      aircraftId === 'ju88' ||
      aircraftId === 'b25' ||
      aircraftId === 'b17';
    const isTurboprop = aircraftId === 'c130';
    const isJet = !isPureProp;
    const isA10 = aircraftId === 'a10';
    const isStealthBomber = aircraftId === 'b2';

    // 1인칭 캐노피 내에서는 고주파 차음, 3인칭에서는 개방
    this.engineCanopyFilter.frequency.setTargetAtTime(firstPerson ? 1550 : 12000, now, 0.08);

    // 1) 프로펠러 / 피스톤 레이어
    if (isPureProp || isTurboprop) {
      const propBase =
        aircraftId === 'b17'
          ? 38
          : aircraftId === 'b25'
          ? 42
          : aircraftId === 'ju88'
          ? 45
          : aircraftId === 'p51d'
          ? 49
          : 56;
      const pFreq = propBase + throttle * (aircraftId === 'p51d' ? 68 : 48);
      this.propOsc1.frequency.setTargetAtTime(pFreq, now, 0.08);
      this.propOsc2.frequency.setTargetAtTime(pFreq * 2.01, now, 0.08);
      this.bladeLfo.frequency.setTargetAtTime(16 + throttle * 36, now, 0.08);
      const pVol = (isTurboprop ? 0.07 : 0.11) + throttle * (isTurboprop ? 0.09 : 0.14);
      this.propGain.gain.setTargetAtTime(pVol, now, 0.08);
    } else {
      this.propGain.gain.setTargetAtTime(0, now, 0.08);
    }

    // 2) 제트 압축기 터빈 휘슬 (A-10 TF34 고바이패스 팬음 / B-2 S-덕트 차폐 저소음 반영)
    if (isJet) {
      const highPerfJet =
        aircraftId === 'sr71' ||
        aircraftId === 'f16' ||
        aircraftId === 'f15' ||
        aircraftId === 'f22';
      const baseWhine = isTurboprop
        ? 520
        : isA10
        ? 940
        : isStealthBomber
        ? 480
        : highPerfJet
        ? 720
        : 580;
      const whineSpan = isA10 ? 1850 : isStealthBomber ? 780 : highPerfJet ? 1550 : 1080;
      const whineFreq = baseWhine + throttle * whineSpan;
      this.turbineOsc.frequency.setTargetAtTime(whineFreq, now, 0.08);
      const tBase = isTurboprop ? 0.014 : isA10 ? 0.032 : isStealthBomber ? 0.012 : 0.024;
      const tSlope = isTurboprop ? 0.02 : isA10 ? 0.05 : isStealthBomber ? 0.022 : 0.042;
      this.turbineGain.gain.setTargetAtTime(tBase + throttle * tSlope, now, 0.08);
    } else {
      this.turbineGain.gain.setTargetAtTime(0, now, 0.08);
    }

    // 3) 제트 배기 및 애프터버너 핑크 노이즈 포효
    const roarBaseCutoff = isPureProp ? 220 : isStealthBomber ? 210 : 280;
    const roarCutoff = roarBaseCutoff + throttle * 780 + (afterburner ? 640 : 0);
    this.jetRoarFilter.frequency.setTargetAtTime(roarCutoff, now, 0.08);
    const roarBaseVol = isPureProp
      ? 0.025 + throttle * 0.05
      : isStealthBomber
      ? 0.034 + throttle * 0.095
      : 0.045 + throttle * 0.13;
    const abBoost = afterburner ? 0.15 : 0;
    this.jetRoarGain.gain.setTargetAtTime(roarBaseVol + abBoost, now, 0.08);

    // 4) 속도 및 항력 기반 공력 기류음
    const speedRatio = Math.min(1, Math.max(0, speedMps / 420));
    this.airframeFilter.frequency.setTargetAtTime(480 + speedRatio * 900, now, 0.1);
    const airVol = speedRatio * 0.065 + Math.min(0.085, dragNoiseFactor * 0.07);
    this.airframeGain.gain.setTargetAtTime(airVol, now, 0.08);

    // 5) 지상 활주로 콘크리트 이음매 타이어 공진 진동
    if (this.runwayGain && this.runwayLfo) {
      if (onGround && speedMps > 6) {
        const slabRate = Math.min(14, Math.max(0.9, speedMps / 12.5));
        const rVol = Math.min(0.11, ((speedMps - 6) / 65) * 0.095);
        this.runwayLfo.frequency.setTargetAtTime(slabRate, now, 0.08);
        this.runwayGain.gain.setTargetAtTime(rVol, now, 0.08);
      } else {
        this.runwayGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }
  }

  public updateWeatherAudio(rainIntensity: number, snowIntensity: number, altitudeM: number): void {
    if (!this.ctx || !this.weatherGain) return;
    const altAtten = altitudeM > 5500 ? 0 : Math.max(0, 1 - Math.max(0, altitudeM - 3200) / 2300);
    const targetVol = (rainIntensity * 0.075 + snowIntensity * 0.022) * altAtten;
    this.weatherGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.15);
  }

  public updateServiceAudio(active: boolean): void {
    if (!this.ctx || !this.serviceGain) return;
    this.serviceGain.gain.setTargetAtTime(active ? 0.032 : 0, this.ctx.currentTime, 0.12);
  }

  public playOrdnanceLatch(): void {
    this.playTone(320, 145, 0.09, 'triangle', 0.14);
  }

  public playServiceComplete(): void {
    if (typeof window === 'undefined') return;
    this.playTone(523.25, 523.25, 0.11, 'sine', 0.12);
    window.setTimeout(() => {
      this.playTone(659.25, 659.25, 0.18, 'sine', 0.13);
    }, 110);
  }

  public playBayToggle(): void {
    // 유압 작동기 펌프 구동음 + 묵직한 래치 록킹 기계음
    this.playTone(240, 410, 0.18, 'sawtooth', 0.055);
    this.playNoiseBurst(this.whiteBuf, 'bandpass', 1850, 920, 1.4, 0.05, 0.22);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        this.playTone(145, 58, 0.09, 'triangle', 0.13);
      }, 160);
    }
  }

  public playBombRelease(): void {
    this.playTone(145, 52, 0.15, 'triangle', 0.2);
    this.playNoiseBurst(this.pinkBuf, 'bandpass', 420, 140, 1.1, 0.09, 0.14);
  }

  public playReconShutter(): void {
    this.playTone(1250, 900, 0.09, 'square', 0.12);
  }

  public playFootstep(sprinting: boolean): void {
    this.playTone(sprinting ? 115 : 88, 42, 0.055, 'triangle', sprinting ? 0.065 : 0.04);
  }

  public playTouchdown(): void {
    // 타이어 스핀업 스키드 스퀴치 + 올레오 스트럿 유압 착지 충격음
    this.playNoiseBurst(this.whiteBuf, 'bandpass', 2550, 1280, 4.5, 0.16, 0.15);
    this.playTone(112, 34, 0.19, 'triangle', 0.25);
    this.playNoiseBurst(this.pinkBuf, 'lowpass', 380, 95, 0.8, 0.22, 0.16);
  }

  public playSonicBoom(): void {
    this.playExplosionNow(0.45, 0.55, 80);
  }

  public playStallBeep(): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastStallBeepMs < 520) return;
    this.lastStallBeepMs = nowMs;
    // 조종간 진동(스틱 셰이커) + 받음각 실속 경보음
    this.playNoiseBurst(this.whiteBuf, 'bandpass', 180, 95, 1.8, 0.15, 0.24);
    this.playTone(42, 28, 0.22, 'sawtooth', 0.12);
    this.playTone(980, 860, 0.15, 'sawtooth', 0.065);
  }

  public playCannonShot(rapid = true, profile: CannonSoundProfile | boolean = 'vulcan'): void {
    const mode: CannonSoundProfile =
      typeof profile === 'boolean' ? (profile ? 'vulcan' : 'autocannon') : profile;
    const jitter = 0.94 + Math.random() * 0.12;

    if (mode === 'brrrt') {
      // A-10 GAU-8/A 30mm 어벤저 흉부 저역 개틀링 버즈("BRRRT") + 탄두 포구음
      this.playTone(74 * jitter, 56 * jitter, 0.085, 'sawtooth', 0.18);
      this.playTone(128 * jitter, 42 * jitter, 0.07, 'triangle', 0.16);
      this.playNoiseBurst(this.whiteBuf, 'bandpass', 1650 * jitter, 480, 0.9, 0.15, 0.065);
      return;
    }

    if (mode === 'vulcan') {
      // M61A1/A2 20mm 6,000rpm 고속 회전식 개틀링 버즈
      this.playTone(106 * jitter, 88 * jitter, 0.05, 'sawtooth', 0.11);
      this.playNoiseBurst(this.whiteBuf, 'bandpass', 2350 * jitter, 760, 1.2, 0.11, 0.042);
      return;
    }

    // 제2차대전/6.25 단총신 기관총 및 기관포
    this.playNoiseBurst(
      this.whiteBuf,
      'bandpass',
      1550 * jitter,
      460 * jitter,
      1.1,
      rapid ? 0.12 : 0.14,
      0.055
    );
    this.playTone(168 * jitter, 44 * jitter, 0.065, 'triangle', rapid ? 0.12 : 0.14);
  }

  public playMissileLaunch(): void {
    // 초기 점화 충격 + 고체 로켓 추진 화염 0.92초 지속 분사음
    this.playNoiseBurst(this.whiteBuf, 'bandpass', 1650, 620, 1.0, 0.16, 0.08);
    this.playNoiseBurst(this.pinkBuf, 'bandpass', 2400, 560, 0.85, 0.24, 0.92);
    this.playTone(175, 58, 0.45, 'sawtooth', 0.13);
  }

  public playFlarePop(): void {
    this.playTone(360, 140, 0.05, 'triangle', 0.09);
    this.playNoiseBurst(this.whiteBuf, 'highpass', 2200, 2600, 0.7, 0.11, 0.26);
  }

  public playFlakBurst(distanceM = 350): void {
    const atten = Math.max(0.18, 1 - distanceM / 5500);
    const cutoffHi = Math.max(420, 1550 * (0.45 + 0.55 * atten));
    this.playNoiseBurst(this.whiteBuf, 'bandpass', cutoffHi, 240, 1.2, 0.19 * atten, 0.11);
    this.playTone(125, 36, 0.21, 'triangle', 0.16 * atten);
    this.playNoiseBurst(this.pinkBuf, 'lowpass', 2200 * atten, 680, 0.7, 0.1 * atten, 0.18);
  }

  public playRwrBeep(urgent: boolean): void {
    if (urgent) {
      // 미사일 락온/발사 PRF 더블 스트로브 경보
      this.playTone(2680, 2520, 0.042, 'square', 0.075);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          this.playTone(2680, 2520, 0.042, 'square', 0.075);
        }, 75);
      }
      return;
    }
    // 레이더 탐색 스위프 펄스 핑
    this.playTone(2180, 2140, 0.045, 'sine', 0.065);
    this.playTone(3270, 3210, 0.035, 'triangle', 0.025);
  }

  public playHitImpact(): void {
    // 기체 외피 도탄/파편 금속 피격음 + 동체 구조 충격음
    this.playTone(2150, 980, 0.095, 'triangle', 0.09);
    this.playNoiseBurst(this.whiteBuf, 'bandpass', 3200, 1400, 2.2, 0.14, 0.06);
    this.playTone(135, 38, 0.15, 'sawtooth', 0.17);
  }

  public playKillConfirm(): void {
    // 아케이드 멜로디 대신 짧은 전술 무전 스퀠치 클릭
    this.playNoiseBurst(this.whiteBuf, 'bandpass', 2450, 1850, 2.6, 0.06, 0.085);
    this.playTone(1720, 960, 0.038, 'square', 0.03);
  }

  public playHitMarker(isKill = false): void {
    if (!this.ctx || !this.masterGain || this.muted || this.paused) return;
    // 경쾌한 금속 히트마커 클릭 + 격파 시 확인 톤
    this.playTone(1750, 2450, 0.045, 'triangle', 0.14);
    if (isKill) {
      this.playTone(1180, 1780, 0.09, 'sine', 0.18);
      this.playTone(210, 95, 0.08, 'triangle', 0.15);
    }
  }

  public playAircraftShootdown(distanceM: number, isFriendly = false): void {
    if (!this.ctx || this.muted || this.paused || typeof window === 'undefined') return;
    const delayMs = Math.min(3500, (Math.max(0, distanceM) / 343) * 1000);
    const airFactor = Math.max(0.24, 1 - distanceM / 14000);
    const atten = Math.max(0.16, 1 - distanceM / 17000);

    window.setTimeout(() => {
      if (!this.ctx || !this.masterGain || this.muted || this.paused) return;
      // 1) 동체 금속 파단·절단 충격음
      this.playTone(210 * airFactor + 60, 42, 0.22, 'sawtooth', 0.2 * atten);
      this.playNoiseBurst(this.whiteBuf, 'bandpass', 2400 * airFactor, 480, 1.5, 0.24 * atten, 0.14);
      // 2) 연료 탱크 화구 폭발음
      this.playExplosionNow(0.42 * atten, 1.65, distanceM);
      // 3) 엔진 화염소실(Flameout) 하강 휘슬음
      this.playTone(isFriendly ? 820 : 1140, 145, 1.35, 'sine', 0.085 * atten);
      // 4) 파편 낙하·연소 치직거리는 잔향
      this.playNoiseBurst(this.pinkBuf, 'bandpass', 1450 * airFactor, 260, 0.75, 0.15 * atten, 1.1);
      // 5) 적기 격추 시 짧은 전술 무전 스퀠치(비프음 없음)
      if (!isFriendly) {
        window.setTimeout(() => {
          this.playKillConfirm();
        }, 260);
      }
    }, delayMs);
  }

  public playPlayerCrash(): void {
    if (!this.ctx || !this.masterGain || this.muted || this.paused) return;
    // 지면/피격 추락 파손 충격 + 금속 긁힘 + 화구 폭발 + 조종석 마스터 코션 경보
    this.playTone(110, 28, 0.35, 'sawtooth', 0.36);
    this.playNoiseBurst(this.whiteBuf, 'bandpass', 2200, 290, 0.85, 0.32, 0.45);
    this.playExplosionNow(0.55, 1.9, 25);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        this.playTone(820, 620, 0.26, 'sawtooth', 0.11);
      }, 280);
    }
  }

  public playJetFlyby(isProp: boolean, speedMps: number): void {
    if (!this.ctx || !this.masterGain || this.muted || this.paused) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastFlybyMs < 450) return;
    this.lastFlybyMs = nowMs;

    const now = this.ctx.currentTime;
    const dur = Math.max(0.45, Math.min(0.95, 130 / Math.max(80, speedMps)));
    const mid = dur * 0.44;

    // 도플러 공력 풍절 스윕 (핑크 노이즈 피크 엔벨로프)
    if (this.pinkBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkBuf;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.15;
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.exponentialRampToValueAtTime(isProp ? 920 : 1950, now + mid);
      filter.frequency.exponentialRampToValueAtTime(isProp ? 190 : 260, now + dur);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.002, now);
      g.gain.linearRampToValueAtTime(0.24, now + mid);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      const offset = Math.random() * Math.max(0.1, this.pinkBuf.duration - 0.15);
      src.start(now, offset);
      src.stop(now + dur + 0.02);
    }

    // 도플러 음높이 하강 통과음
    const osc = this.ctx.createOscillator();
    osc.type = isProp ? 'sawtooth' : 'triangle';
    const fHigh = isProp ? 165 : Math.min(720, 380 + speedMps * 0.7);
    const fLow = isProp ? 78 : Math.min(310, 175 + speedMps * 0.25);
    osc.frequency.setValueAtTime(fHigh, now);
    osc.frequency.exponentialRampToValueAtTime(fHigh * 0.85, now + mid);
    osc.frequency.exponentialRampToValueAtTime(fLow, now + dur);

    const toneFilter = this.ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = isProp ? 420 : 1250;

    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.002, now);
    tg.gain.linearRampToValueAtTime(isProp ? 0.1 : 0.085, now + mid);
    tg.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(toneFilter);
    toneFilter.connect(tg);
    tg.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playExplosionDelayed(distanceM: number, blastRadiusM: number): void {
    if (this.muted || this.paused || !this.ctx) return;
    // 음속(343 m/s) 지연 (체감용 최대 3.5초 클램프)
    const delayMs = Math.min(3500, (distanceM / 343) * 1000);
    const vol = Math.min(
      0.65,
      (0.2 + blastRadiusM / 400) * Math.max(0.18, 1 - distanceM / 18000)
    );
    window.setTimeout(() => {
      this.playExplosionNow(vol, Math.min(2.4, 0.65 + blastRadiusM / 160), distanceM);
    }, delayMs);
  }

  private playExplosionNow(volume: number, durationSec: number, distanceM = 150): void {
    if (!this.ctx || !this.masterGain || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const airFactor = Math.max(0.28, 1 - distanceM / 14000);

    // 1) 폭압 초저음 충격파
    this.playTone(95, 24, Math.min(0.45, durationSec * 0.45), 'triangle', volume * 0.55);

    // 2) 근거리 날카로운 파열 크랙
    if (distanceM < 2500) {
      this.playNoiseBurst(
        this.whiteBuf,
        'bandpass',
        1800 * airFactor,
        320,
        0.9,
        volume * 0.35 * airFactor,
        0.12
      );
    }

    // 3) 핑크 노이즈 장거리 잔향 폭음
    const len = Math.max(64, Math.floor(this.ctx.sampleRate * durationSec));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    const srcPink = this.pinkBuf?.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.65);
      const raw = srcPink ? srcPink[i % srcPink.length] : Math.random() * 2 - 1;
      ch[i] = raw * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520 * airFactor, now);
    filter.frequency.exponentialRampToValueAtTime(48, now + durationSec);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  private playNoiseBurst(
    buf: AudioBuffer | null,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    vol: number,
    durationSec: number
  ): void {
    if (!this.ctx || !this.masterGain || !buf || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, vol), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);

    const offset = Math.random() * Math.max(0.1, buf.duration - 0.15);
    src.start(now, offset);
    src.stop(now + durationSec + 0.02);
  }

  private playTone(
    fStart: number,
    fEnd: number,
    durationSec: number,
    type: OscillatorType,
    vol: number
  ): void {
    if (!this.ctx || !this.masterGain || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), now + durationSec);

    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }
}
