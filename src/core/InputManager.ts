import { EventBus } from './EventBus';

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly events: EventBus;

  private readonly keysDown = new Set<string>();
  private readonly keysPressed = new Set<string>();
  private readonly mouseButtons = new Set<number>();

  public mouseX = 0;
  public mouseY = 0;
  public mouseNdcX = 0;
  public mouseNdcY = 0;
  public mouseDeltaX = 0;
  public mouseDeltaY = 0;
  public wheelDelta = 0;
  public isPointerLocked = false;

  private lastClickTime = 0;
  private singleClickQueued = false;
  private doubleClickQueued = false;

  constructor(canvas: HTMLCanvasElement, events: EventBus) {
    this.canvas = canvas;
    this.events = events;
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
    this.updatePointerPosition(e);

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
    this.updatePointerPosition(e);
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.wheelDelta += Math.sign(e.deltaY);
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onPointerLockChange = (): void => {
    this.isPointerLocked = document.pointerLockElement === this.canvas;
    this.events.emit('pointerlock:changed', { locked: this.isPointerLocked });
  };

  private readonly onBlur = (): void => {
    this.keysDown.clear();
    this.keysPressed.clear();
    this.mouseButtons.clear();
  };

  private updatePointerPosition(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseX = e.clientX - rect.left;
    this.mouseY = e.clientY - rect.top;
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
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  public isKeyDown(code: string): boolean {
    return this.keysDown.has(code);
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

  public requestPointerLock(): void {
    if (document.pointerLockElement === this.canvas) return;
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
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }
}
