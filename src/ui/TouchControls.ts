import { CameraMode, EventBus } from '../core/EventBus';
import { InputManager } from '../core/InputManager';

export class TouchControls {
  private readonly input: InputManager;
  private readonly events: EventBus;

  private readonly root = document.getElementById('touch-controls') as HTMLElement;
  private readonly joyZone = document.getElementById('touch-joy-zone') as HTMLElement;
  private readonly joyKnob = document.getElementById('touch-joy-knob') as HTMLElement;
  private readonly btnAds = document.getElementById('touch-btn-ads') as HTMLButtonElement;
  private readonly btnSprint = document.getElementById('touch-btn-sprint') as HTMLButtonElement;
  private readonly btnCrouch = document.getElementById('touch-btn-crouch') as HTMLButtonElement;
  private readonly btnProne = document.getElementById('touch-btn-prone') as HTMLButtonElement;

  private currentMode: CameraMode = 'RTS';
  private joyTouchId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private readonly joyMaxRadius = 44;

  constructor(input: InputManager, events: EventBus) {
    this.input = input;
    this.events = events;

    this.bindEvents();
    this.updateVisibility();
  }

  private bindEvents(): void {
    this.joyZone.addEventListener('touchstart', this.onJoyStart, { passive: false });
    this.joyZone.addEventListener('touchmove', this.onJoyMove, { passive: false });
    this.joyZone.addEventListener('touchend', this.onJoyEnd, { passive: false });
    this.joyZone.addEventListener('touchcancel', this.onJoyEnd, { passive: false });

    this.btnAds.addEventListener('touchstart', this.onAdsTap, { passive: false });
    this.btnSprint.addEventListener('touchstart', this.onSprintTap, { passive: false });
    this.btnCrouch.addEventListener('touchstart', this.onCrouchTap, { passive: false });
    this.btnProne.addEventListener('touchstart', this.onProneTap, { passive: false });

    this.events.on('camera:modeChanged', this.onModeChanged);
    this.events.on('input:touchDetected', this.onTouchDetected);
    this.events.on('soldier:stanceChanged', this.onStanceChanged);
  }

  private readonly onModeChanged = ({ mode }: { mode: CameraMode }): void => {
    this.currentMode = mode;
    if (mode !== 'THIRD_PERSON') {
      this.resetJoystick();
      this.btnAds.classList.remove('active');
      this.btnSprint.classList.remove('active');
    }
    this.updateVisibility();
  };

  private readonly onTouchDetected = (): void => {
    this.updateVisibility();
  };

  private readonly onStanceChanged = ({ stance }: { stance: 'STAND' | 'CROUCH' | 'PRONE' }): void => {
    this.btnCrouch.classList.toggle('active', stance === 'CROUCH');
    this.btnProne.classList.toggle('active', stance === 'PRONE');
    if (stance === 'PRONE' && this.input.virtualSprintActive) {
      this.input.virtualSprintActive = false;
      this.btnSprint.classList.remove('active');
    }
  };

  private updateVisibility(): void {
    const show = this.input.isTouchDevice && this.currentMode === 'THIRD_PERSON';
    this.root.classList.toggle('hidden', !show);
  }

  private readonly onJoyStart = (e: TouchEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    if (this.joyTouchId !== null) return;

    const touch = e.changedTouches[0];
    if (!touch) return;

    this.joyTouchId = touch.identifier;
    const rect = this.joyZone.getBoundingClientRect();
    this.joyCenterX = rect.left + rect.width * 0.5;
    this.joyCenterY = rect.top + rect.height * 0.5;
    this.updateJoystickFromPoint(touch.clientX, touch.clientY);
  };

  private readonly onJoyMove = (e: TouchEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    if (this.joyTouchId === null) return;

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.joyTouchId) {
        this.updateJoystickFromPoint(t.clientX, t.clientY);
        break;
      }
    }
  };

  private readonly onJoyEnd = (e: TouchEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    if (this.joyTouchId === null) return;

    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.joyTouchId) {
        this.resetJoystick();
        break;
      }
    }
  };

  private updateJoystickFromPoint(clientX: number, clientY: number): void {
    const dx = clientX - this.joyCenterX;
    const dy = clientY - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.joyMaxRadius);
    const angle = Math.atan2(dy, dx);

    const knobX = Math.cos(angle) * clamped;
    const knobY = Math.sin(angle) * clamped;
    this.joyKnob.style.transform = `translate(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px)`;

    // Ось Y инвертирована: вверх по экрану = движение вперёд (+1)
    this.input.virtualMoveX = knobX / this.joyMaxRadius;
    this.input.virtualMoveY = -knobY / this.joyMaxRadius;
  }

  private resetJoystick(): void {
    this.joyTouchId = null;
    this.joyKnob.style.transform = 'translate(0px, 0px)';
    this.input.virtualMoveX = 0;
    this.input.virtualMoveY = 0;
  }

  private readonly onAdsTap = (e: TouchEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    this.input.virtualAdsActive = !this.input.virtualAdsActive;
    this.btnAds.classList.toggle('active', this.input.virtualAdsActive);
    if (this.input.virtualAdsActive && this.input.virtualSprintActive) {
      this.input.virtualSprintActive = false;
      this.btnSprint.classList.remove('active');
    }
  };

  private readonly onSprintTap = (e: TouchEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    this.input.virtualSprintActive = !this.input.virtualSprintActive;
    this.btnSprint.classList.toggle('active', this.input.virtualSprintActive);
    if (this.input.virtualSprintActive && this.input.virtualAdsActive) {
      this.input.virtualAdsActive = false;
      this.btnAds.classList.remove('active');
    }
  };

  private readonly onCrouchTap = (e: TouchEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    this.input.triggerKeyPress('KeyC');
  };

  private readonly onProneTap = (e: TouchEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    this.input.triggerKeyPress('KeyZ');
  };

  public dispose(): void {
    this.joyZone.removeEventListener('touchstart', this.onJoyStart);
    this.joyZone.removeEventListener('touchmove', this.onJoyMove);
    this.joyZone.removeEventListener('touchend', this.onJoyEnd);
    this.joyZone.removeEventListener('touchcancel', this.onJoyEnd);

    this.btnAds.removeEventListener('touchstart', this.onAdsTap);
    this.btnSprint.removeEventListener('touchstart', this.onSprintTap);
    this.btnCrouch.removeEventListener('touchstart', this.onCrouchTap);
    this.btnProne.removeEventListener('touchstart', this.onProneTap);

    this.events.off('camera:modeChanged', this.onModeChanged);
    this.events.off('input:touchDetected', this.onTouchDetected);
    this.events.off('soldier:stanceChanged', this.onStanceChanged);
  }
}
