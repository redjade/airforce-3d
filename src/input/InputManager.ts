import type { ActionTriggers, CharacterId, ControlState, EscortCommand, PlayerMode } from '../types';

export interface InputCallbacks {
  onFirstGesture?: () => void;
  onSelectCharacter?: (id: CharacterId) => void;
  onToggleLoadout?: () => void;
  onEscortCommand?: (cmd: EscortCommand) => void;
  onTogglePause?: () => void;
}

export class InputManager {
  private readonly keys = new Set<string>();
  private lookDeltaX = 0;
  private lookDeltaY = 0;

  private readonly pendingActions: ActionTriggers = {
    toggleCamera: false,
    toggleBay: false,
    toggleGear: false,
    boardOrExit: false,
    firePress: false,
    toggleBombCam: false,
    toggleAutoLand: false,
    fireA2AMissile: false,
    deployFlare: false,
    cycleTarget: false,
    toggleAiPilot: false,
    toggleCrewStation: false,
  };

  // 터치 오버레이에서 직접 주입하는 가상 조이스틱/버튼 상태
  public touchMoveX = 0;
  public touchMoveY = 0;
  public touchSprint = false;
  public touchCrouchToggle = false;
  public touchJumpHeld = false;

  public touchPitch = 0;
  public touchRoll = 0;
  public touchYaw = 0;
  public touchThrottle: number | null = null;
  public touchFireHeld = false;
  public touchBrakeHeld = false;
  public touchGunHeld = false;

  // 옵션: 피치 반전 (기본 false = 항공기 정석 S/Down 기수 들기, true = W/Up 기수 들기)
  public arcadePitchInvert = false;
  public runToggle = false;

  // 자이로 틸트
  public gyroEnabled = false;
  private gyroBaseBeta: number | null = null;
  private gyroBaseGamma: number | null = null;
  private gyroPitch = 0;
  private gyroRoll = 0;

  private isMouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private dragLookPointerId: number | null = null;
  private wheelThrottleSign = 0;
  private wheelThrottleSteps = 0;

  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputCallbacks;
  private gestureTriggered = false;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  private notifyGesture(): void {
    if (!this.gestureTriggered) {
      this.gestureTriggered = true;
      this.callbacks.onFirstGesture?.();
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('deviceorientation', this.handleDeviceOrientation);

    this.canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.canvas.addEventListener('wheel', this.handleCanvasWheel, { passive: true });
    window.addEventListener('pointermove', this.handleCanvasPointerMove);
    window.addEventListener('pointerup', this.handleCanvasPointerUp);
    window.addEventListener('pointercancel', this.handleCanvasPointerUp);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('deviceorientation', this.handleDeviceOrientation);

    this.canvas.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.canvas.removeEventListener('wheel', this.handleCanvasWheel);
    window.removeEventListener('pointermove', this.handleCanvasPointerMove);
    window.removeEventListener('pointerup', this.handleCanvasPointerUp);
    window.removeEventListener('pointercancel', this.handleCanvasPointerUp);
  }

  public resetHeldControls(): void {
    this.keys.clear();
    this.isMouseDragging = false;
    this.dragLookPointerId = null;
    this.wheelThrottleSteps = 0;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.touchJumpHeld = false;
    this.touchFireHeld = false;
    this.touchBrakeHeld = false;
    this.touchGunHeld = false;
    for (const k of Object.keys(this.pendingActions) as Array<keyof ActionTriggers>) {
      this.pendingActions[k] = false;
    }
  }

  public triggerAction(action: keyof ActionTriggers): void {
    this.notifyGesture();
    this.pendingActions[action] = true;
  }

  public addLookDelta(dx: number, dy: number): void {
    this.lookDeltaX += dx;
    this.lookDeltaY += dy;
  }

  public toggleRun(): boolean {
    this.notifyGesture();
    this.runToggle = !this.runToggle;
    return this.runToggle;
  }

  public isRunToggled(): boolean {
    return this.runToggle;
  }

  public async toggleGyro(): Promise<boolean> {
    this.notifyGesture();
    if (this.gyroEnabled) {
      this.gyroEnabled = false;
      this.gyroBaseBeta = null;
      this.gyroBaseGamma = null;
      this.gyroPitch = 0;
      this.gyroRoll = 0;
      return false;
    }

    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      try {
        const res = await DevOrient.requestPermission();
        if (res !== 'granted') return false;
      } catch {
        return false;
      }
    }
    this.gyroEnabled = true;
    this.gyroBaseBeta = null;
    this.gyroBaseGamma = null;
    return true;
  }

  private handleDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.gyroEnabled || e.beta === null || e.gamma === null) return;
    if (this.gyroBaseBeta === null || this.gyroBaseGamma === null) {
      this.gyroBaseBeta = e.beta;
      this.gyroBaseGamma = e.gamma;
      return;
    }
    const dBeta = e.beta - this.gyroBaseBeta;
    const dGamma = e.gamma - this.gyroBaseGamma;
    this.gyroPitch = Math.max(-1, Math.min(1, dBeta / 28));
    this.gyroRoll = Math.max(-1, Math.min(1, dGamma / 32));
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.isMouseDragging = false;
    this.dragLookPointerId = null;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.notifyGesture();
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }

    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'PageUp' ||
      code === 'PageDown' ||
      code === 'Tab' ||
      code === 'F1' ||
      code === 'F2' ||
      code === 'F3' ||
      code === 'F4' ||
      code === 'F5'
    ) {
      e.preventDefault();
    }

    const isFresh = !this.keys.has(code);
    this.keys.add(code);

    if (!isFresh) return;

    if (code === 'KeyV') this.pendingActions.toggleCamera = true;
    else if (code === 'KeyB') this.pendingActions.toggleBay = true;
    else if (code === 'KeyG') this.pendingActions.toggleGear = true;
    else if (code === 'KeyF') this.pendingActions.boardOrExit = true;
    else if (code === 'KeyC') this.pendingActions.toggleBombCam = true;
    else if (code === 'KeyL') this.pendingActions.toggleAutoLand = true;
    else if (code === 'KeyM') this.pendingActions.fireA2AMissile = true;
    else if (code === 'KeyX') this.pendingActions.deployFlare = true;
    else if (code === 'KeyT') this.pendingActions.cycleTarget = true;
    else if (code === 'KeyH') this.pendingActions.toggleAiPilot = true;
    else if (code === 'KeyK') this.pendingActions.toggleCrewStation = true;
    else if (code === 'KeyP') this.callbacks.onTogglePause?.();
    else if (code === 'KeyR') this.runToggle = !this.runToggle;
    else if (code === 'Space') this.pendingActions.firePress = true;
    else if (code === 'Tab') this.callbacks.onToggleLoadout?.();
    else if (code === 'F1') this.callbacks.onEscortCommand?.('escort');
    else if (code === 'F2') this.callbacks.onEscortCommand?.('engage_air');
    else if (code === 'F3') this.callbacks.onEscortCommand?.('defend_base');
    else if (code === 'F4') this.callbacks.onEscortCommand?.('strike_base');
    else if (code === 'F5') this.callbacks.onEscortCommand?.('rtb');
    else if (code === 'Digit1') this.callbacks.onSelectCharacter?.('male_180');
    else if (code === 'Digit2') this.callbacks.onSelectCharacter?.('female_180');
    else if (code === 'Digit3') this.callbacks.onSelectCharacter?.('male_130');
    else if (code === 'Digit4') this.callbacks.onSelectCharacter?.('female_130');
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleCanvasWheel = (e: WheelEvent): void => {
    this.notifyGesture();
    if (Math.abs(e.deltaY) < 1) return;
    this.wheelThrottleSign = e.deltaY < 0 ? 1 : -1;
    this.wheelThrottleSteps = 6;
  };

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    this.notifyGesture();
    if (e.pointerType === 'mouse') {
      this.isMouseDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      // 좌클릭 시 데스크톱 도보 FPS에서 PointerLock 시도 (지원 안 되는 환경은 드래그로 자연 폴백)
      if (e.button === 0 && document.pointerLockElement !== this.canvas) {
        try {
          const maybePromise = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {});
          }
        } catch {
          // ignore
        }
      }
    } else {
      // 터치로 캔버스 빈 영역을 드래그하면 시선 회전
      if (this.dragLookPointerId === null) {
        this.dragLookPointerId = e.pointerId;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    }
  };

  private handleCanvasPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement === this.canvas) return;
      if (!this.isMouseDragging) return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.lookDeltaX += dx * 1.15;
      this.lookDeltaY += dy * 1.15;
    } else if (e.pointerId === this.dragLookPointerId) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.lookDeltaX += dx * 1.65;
      this.lookDeltaY += dy * 1.65;
    }
  };

  private handleCanvasPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      this.isMouseDragging = false;
    } else if (e.pointerId === this.dragLookPointerId) {
      this.dragLookPointerId = null;
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (document.pointerLockElement === this.canvas) {
      this.lookDeltaX += e.movementX;
      this.lookDeltaY += e.movementY;
    }
  };

  public consumeActions(): ActionTriggers {
    const out: ActionTriggers = { ...this.pendingActions };
    this.pendingActions.toggleCamera = false;
    this.pendingActions.toggleBay = false;
    this.pendingActions.toggleGear = false;
    this.pendingActions.boardOrExit = false;
    this.pendingActions.firePress = false;
    this.pendingActions.toggleBombCam = false;
    this.pendingActions.toggleAutoLand = false;
    this.pendingActions.fireA2AMissile = false;
    this.pendingActions.deployFlare = false;
    this.pendingActions.cycleTarget = false;
    this.pendingActions.toggleAiPilot = false;
    this.pendingActions.toggleCrewStation = false;
    return out;
  }

  public sampleControlState(mode: PlayerMode): ControlState {
    const kbMoveX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const kbMoveY =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);

    // 게임패드 폴링
    let gpX = 0;
    let gpY = 0;
    let gpRx = 0;
    let gpRy = 0;
    let gpThrottle = 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads?.[0];
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
      gpX = dz(pad.axes[0] ?? 0);
      gpY = dz(-(pad.axes[1] ?? 0));
      gpRx = dz(pad.axes[2] ?? 0);
      gpRy = dz(-(pad.axes[3] ?? 0));
      gpThrottle = (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0);
      if (pad.buttons[0]?.pressed) this.pendingActions.firePress = true;
    }

    const moveX = clamp1(kbMoveX + this.touchMoveX + gpX);
    const moveY = clamp1(kbMoveY + this.touchMoveY + gpY);

    // 피치: 정석 비행(S/ArrowDown = +1 기수 들기) vs 아케이드 반전(W/ArrowUp = +1 기수 들기)
    const rawPitchKey =
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0);
    const keyPitch = this.arcadePitchInvert ? -rawPitchKey : rawPitchKey;
    const touchPitchSigned = this.arcadePitchInvert ? -this.touchPitch : this.touchPitch;

    const pitch = clamp1(keyPitch + touchPitchSigned + gpRy + (this.gyroEnabled ? this.gyroPitch : 0));
    const roll = clamp1(kbMoveX + this.touchRoll + gpRx + (this.gyroEnabled ? this.gyroRoll : 0));
    const yaw = clamp1(
      (this.keys.has('KeyQ') ? 1 : 0) -
        (this.keys.has('KeyE') ? 1 : 0) +
        this.touchYaw
    );

    const wheelDelta =
      mode === 'piloting' && this.wheelThrottleSteps > 0 ? this.wheelThrottleSign : 0;
    if (this.wheelThrottleSteps > 0) {
      this.wheelThrottleSteps--;
    }

    const throttleDelta =
      (this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('Equal') ||
      this.keys.has('NumpadAdd') ||
      this.keys.has('PageUp')
        ? 1
        : 0) -
      (this.keys.has('ControlLeft') ||
      this.keys.has('ControlRight') ||
      this.keys.has('Minus') ||
      this.keys.has('NumpadSubtract') ||
      this.keys.has('PageDown')
        ? 1
        : 0) +
      gpThrottle +
      wheelDelta;

    const throttleAbsolute = mode === 'piloting' ? this.touchThrottle : null;
    this.touchThrottle = null;

    const dx = this.lookDeltaX;
    const dy = this.lookDeltaY;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;

    return {
      moveX,
      moveY,
      lookDeltaX: dx,
      lookDeltaY: dy,
      pitch,
      roll,
      yaw,
      throttleDelta: clamp1(throttleDelta),
      throttleAbsolute,
      sprint:
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.runToggle ||
        this.touchSprint,
      jump: this.keys.has('Space') || this.touchJumpHeld,
      crouch: this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.touchCrouchToggle,
      fireHeld: this.keys.has('Space') || this.touchFireHeld,
      brakeHeld: this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.touchBrakeHeld,
      gunHeld: this.keys.has('KeyJ') || this.touchGunHeld,
    };
  }
}

function clamp1(v: number): number {
  return Math.max(-1, Math.min(1, v));
}
