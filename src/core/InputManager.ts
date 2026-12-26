import { EventBus } from './EventBus';

interface ActiveTouch {
  x: number;
  y: number;
  startX: number;
  startY: number;
  moved: boolean;
}

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly events: EventBus;

  private readonly keysDown = new Set<string>();
  private readonly keysPressed = new Set<string>();
  private readonly mouseButtons = new Set<number>();
  private readonly activeCanvasTouches = new Map<number, ActiveTouch>();

  public mouseX = 0;
  public mouseY = 0;
  public mouseNdcX = 0;
  public mouseNdcY = 0;
  public mouseDeltaX = 0;
  public mouseDeltaY = 0;
  public wheelDelta = 0;
  public isPointerLocked = false;

  // Сенсорные жесты на canvas (сбрасываются каждый кадр)
  public isTouchDevice = false;
  public touchPanX = 0;
  public touchPanY = 0;
  public touchPinchDelta = 0;
  public touchRotateDelta = 0;
  public touchLookDeltaX = 0;
  public touchLookDeltaY = 0;

  // Виртуальный джойстик и кнопки 3-го лица
  public virtualMoveX = 0;
  public virtualMoveY = 0;
  public virtualAdsActive = false;
  public virtualSprintActive = false;

  private prevPinchDist = 0;
  private prevPinchAngle = 0;

  private lastClickTime = 0;
  private lastTapTime = 0;
  private singleClickQueued = false;
  private doubleClickQueued = false;

  constructor(canvas: HTMLCanvasElement, events: EventBus) {
    this.canvas = canvas;
    this.events = events;
    this.isTouchDevice =
      navigator.maxTouchPoints > 0 ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);

    this.bindEvents();
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.keysDown.has(e.code)) {
      this.keysPressed.add(e.code);
    }
    this.keysDown.add(e.code);

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'AltLeft' ||
      e.code === 'AltRight'
    ) {
      e.preventDefault();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly onMouseDown = (e: MouseEvent): void => {
    this.mouseButtons.add(e.button);
    this.updatePointerFromClient(e.clientX, e.clientY);

    if (e.button === 1) {
      e.preventDefault();
    }

    if (e.button === 0 && !this.isPointerLocked) {
      const now = performance.now();
      if (now - this.lastClickTime < 280) {
        this.doubleClickQueued = true;
        this.lastClickTime = 0;
      } else {
        this.singleClickQueued = true;
        this.lastClickTime = now;
      }
    }
  };

  private readonly onMouseUp = (e: MouseEvent): void => {
    this.mouseButtons.delete(e.button);
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    this.mouseDeltaX += e.movementX;
    this.mouseDeltaY += e.movementY;
    this.updatePointerFromClient(e.clientX, e.clientY);
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.wheelDelta += Math.sign(e.deltaY);
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onTouchStart = (e: TouchEvent): void => {
    e.preventDefault();
    if (!this.isTouchDevice) {
      this.isTouchDevice = true;
      this.events.emit('input:touchDetected', { isTouch: true });
    }

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      this.activeCanvasTouches.set(t.identifier, {
        x: t.clientX,
        y: t.clientY,
        startX: t.clientX,
        startY: t.clientY,
        moved: false,
      });
    }

    if (this.activeCanvasTouches.size === 2) {
      this.initTwoFingerGesture();
    }
  };

  private readonly onTouchMove = (e: TouchEvent): void => {
    e.preventDefault();

    if (this.activeCanvasTouches.size === 1) {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        const prev = this.activeCanvasTouches.get(t.identifier);
        if (!prev) continue;

        const dx = t.clientX - prev.x;
        const dy = t.clientY - prev.y;

        if (!prev.moved && Math.hypot(t.clientX - prev.startX, t.clientY - prev.startY) > 12) {
          prev.moved = true;
        }

        prev.x = t.clientX;
        prev.y = t.clientY;

        this.touchPanX += dx;
        this.touchPanY += dy;
        this.touchLookDeltaX += dx;
        this.touchLookDeltaY += dy;
      }
      return;
    }

    // Обновляем координаты всех активных пальцев перед расчётом щипка и поворота
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const prev = this.activeCanvasTouches.get(t.identifier);
      if (!prev) continue;
      prev.x = t.clientX;
      prev.y = t.clientY;
      prev.moved = true;
    }

    if (this.activeCanvasTouches.size === 2) {
      const [a, b] = this.getTwoTouches();
      if (a && b) {
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const dAngle = Math.atan2(
          Math.sin(angle - this.prevPinchAngle),
          Math.cos(angle - this.prevPinchAngle)
        );

        this.touchPinchDelta += dist - this.prevPinchDist;
        this.touchRotateDelta += dAngle;

        this.prevPinchDist = dist;
        this.prevPinchAngle = angle;
      }
    }
  };

  private readonly onTouchEnd = (e: TouchEvent): void => {
    e.preventDefault();

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const stored = this.activeCanvasTouches.get(t.identifier);

      if (stored && !stored.moved && this.activeCanvasTouches.size === 1 && e.type === 'touchend') {
        this.updatePointerFromClient(t.clientX, t.clientY);
        const now = performance.now();
        if (now - this.lastTapTime < 320) {
          this.doubleClickQueued = true;
          this.lastTapTime = 0;
        } else {
          this.singleClickQueued = true;
          this.lastTapTime = now;
        }
      }

      this.activeCanvasTouches.delete(t.identifier);
    }

    if (this.activeCanvasTouches.size === 2) {
      this.initTwoFingerGesture();
    }
  };

  private getTwoTouches(): [ActiveTouch | undefined, ActiveTouch | undefined] {
    const iter = this.activeCanvasTouches.values();
    return [iter.next().value, iter.next().value];
  }

  private initTwoFingerGesture(): void {
    const [a, b] = this.getTwoTouches();
    if (!a || !b) return;
    a.moved = true;
    b.moved = true;
    this.prevPinchDist = Math.hypot(b.x - a.x, b.y - a.y);
    this.prevPinchAngle = Math.atan2(b.y - a.y, b.x - a.x);
  }

  private readonly onPointerLockChange = (): void => {
    this.isPointerLocked = document.pointerLockElement === this.canvas;
    this.events.emit('pointerlock:changed', { locked: this.isPointerLocked });
  };

  private readonly onBlur = (): void => {
    this.keysDown.clear();
    this.keysPressed.clear();
    this.mouseButtons.clear();
    this.activeCanvasTouches.clear();
    this.resetVirtualControls();
  };

  private updatePointerFromClient(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseX = clientX - rect.left;
    this.mouseY = clientY - rect.top;
    this.mouseNdcX = (this.mouseX / Math.max(1, rect.width)) * 2 - 1;
    this.mouseNdcY = -(this.mouseY / Math.max(1, rect.height)) * 2 + 1;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.onTouchEnd, { passive: false });
    this.canvas.addEventListener('touchcancel', this.onTouchEnd, { passive: false });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  public isKeyDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  public triggerKeyPress(code: string): void {
    this.keysPressed.add(code);
  }

  public consumeKeyPress(code: string): boolean {
    if (this.keysPressed.has(code)) {
      this.keysPressed.delete(code);
      return true;
    }
    return false;
  }

  public isMouseDown(button: number): boolean {
    return this.mouseButtons.has(button);
  }

  public consumeSingleClick(): boolean {
    if (this.singleClickQueued) {
      this.singleClickQueued = false;
      return true;
    }
    return false;
  }

  public consumeDoubleClick(): boolean {
    if (this.doubleClickQueued) {
      this.doubleClickQueued = false;
      this.singleClickQueued = false;
      return true;
    }
    return false;
  }

  public resetVirtualControls(): void {
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    this.virtualAdsActive = false;
    this.virtualSprintActive = false;
  }

  public requestPointerLock(): void {
    if (this.isTouchDevice || document.pointerLockElement === this.canvas) return;
    try {
      const maybePromise = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          // Пользовательский жест может потребоваться повторно кликом по canvas
        });
      }
    } catch {
      // Игнорируем отказ браузера вне события жеста
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  public endFrame(): void {
    this.keysPressed.clear();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.wheelDelta = 0;
    this.touchPanX = 0;
    this.touchPanY = 0;
    this.touchPinchDelta = 0;
    this.touchRotateDelta = 0;
    this.touchLookDeltaX = 0;
    this.touchLookDeltaY = 0;
    this.singleClickQueued = false;
    this.doubleClickQueued = false;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('touchstart', this.onTouchStart);
    this.canvas.removeEventListener('touchmove', this.onTouchMove);
    this.canvas.removeEventListener('touchend', this.onTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.onTouchEnd);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }
}
