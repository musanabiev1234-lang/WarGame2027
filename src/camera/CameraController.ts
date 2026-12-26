import * as THREE from 'three';
import { CameraMode, EventBus } from '../core/EventBus';
import { InputManager } from '../core/InputManager';
import { TerrainBuilder } from '../world/TerrainBuilder';
import { TestSoldier } from '../entities/TestSoldier';

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'RTS';

  private readonly input: InputManager;
  private readonly events: EventBus;
  private readonly terrain: TerrainBuilder;
  private targetSoldier: TestSoldier;

  private readonly rtsFocus = new THREE.Vector3(0, 0, 32);
  private rtsYaw = 0;
  private rtsDistance = 42;
  private rtsTargetDistance = 42;

  private tpYaw = 0;
  private tpPitch = -0.14;
  private adsBlend = 0;

  private readonly currentPos = new THREE.Vector3(0, 32, 62);
  private readonly currentLookAt = new THREE.Vector3(0, 0, 32);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly _panForward = new THREE.Vector3();
  private readonly _panRight = new THREE.Vector3();
  private readonly _soldierPos = new THREE.Vector3();
  private readonly _aimDir = new THREE.Vector3();

  constructor(
    camera: THREE.PerspectiveCamera,
    input: InputManager,
    events: EventBus,
    terrain: TerrainBuilder,
    soldier: TestSoldier
  ) {
    this.camera = camera;
    this.input = input;
    this.events = events;
    this.terrain = terrain;
    this.targetSoldier = soldier;

    this.rtsFocus.y = this.terrain.getHeightAt(this.rtsFocus.x, this.rtsFocus.z);
    this.computeRtsVectors(this.currentPos, this.currentLookAt);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);

    this.events.on('pointerlock:changed', ({ locked }) => {
      if (!locked && !this.input.isTouchDevice && this.mode === 'THIRD_PERSON') {
        this.setMode('RTS');
      }
    });
  }

  public setMode(nextMode: CameraMode): void {
    if (this.mode === nextMode) return;
    this.mode = nextMode;

    if (nextMode === 'THIRD_PERSON') {
      this.tpYaw = this.targetSoldier.root.rotation.y - Math.PI;
      this.tpPitch = -0.1;
      if (!this.input.isTouchDevice) {
        this.input.requestPointerLock();
      }
    } else if (nextMode === 'RTS') {
      this.input.exitPointerLock();
      this.input.resetVirtualControls();
      this.targetSoldier.getPosition(this.rtsFocus);
      this.rtsTargetDistance = THREE.MathUtils.clamp(this.rtsTargetDistance, 22, 54);
    }

    this.events.emit('camera:modeChanged', { mode: this.mode });
  }

  public toggleDirectControl(): void {
    this.setMode(this.mode === 'RTS' ? 'THIRD_PERSON' : 'RTS');
  }

  public get isADS(): boolean {
    return this.mode === 'THIRD_PERSON' && (this.input.isMouseDown(2) || this.input.virtualAdsActive);
  }

  public getThirdPersonYaw(): number {
    return this.tpYaw;
  }

  public getThirdPersonPitch(): number {
    return this.tpPitch;
  }

  public update(dt: number): void {
    if (this.mode === 'RTS') {
      this.updateRTS(dt);
    } else if (this.mode === 'THIRD_PERSON') {
      this.updateThirdPerson(dt);
    }

    const posLerp = this.mode === 'THIRD_PERSON' ? 1 - Math.exp(-15 * dt) : 1 - Math.exp(-10 * dt);
    const lookLerp = this.mode === 'THIRD_PERSON' ? 1 - Math.exp(-22 * dt) : 1 - Math.exp(-12 * dt);

    this.currentPos.lerp(this.desiredPos, posLerp);
    this.currentLookAt.lerp(this.desiredLookAt, lookLerp);

    const minGroundY = this.terrain.getHeightAt(this.currentPos.x, this.currentPos.z) + 0.45;
    if (this.currentPos.y < minGroundY) {
      this.currentPos.y = minGroundY;
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
  }

  private updateRTS(dt: number): void {
    const panSpeed = (18 + this.rtsDistance * 0.62) * dt;
    this._panForward.set(-Math.sin(this.rtsYaw), 0, -Math.cos(this.rtsYaw));
    this._panRight.set(Math.cos(this.rtsYaw), 0, -Math.sin(this.rtsYaw));

    if (this.input.isKeyDown('KeyW') || this.input.isKeyDown('ArrowUp')) {
      this.rtsFocus.addScaledVector(this._panForward, panSpeed);
    }
    if (this.input.isKeyDown('KeyS') || this.input.isKeyDown('ArrowDown')) {
      this.rtsFocus.addScaledVector(this._panForward, -panSpeed);
    }
    if (this.input.isKeyDown('KeyD') || this.input.isKeyDown('ArrowRight')) {
      this.rtsFocus.addScaledVector(this._panRight, panSpeed);
    }
    if (this.input.isKeyDown('KeyA') || this.input.isKeyDown('ArrowLeft')) {
      this.rtsFocus.addScaledVector(this._panRight, -panSpeed);
    }

    if (this.input.isKeyDown('KeyQ')) this.rtsYaw += 1.65 * dt;
    if (this.input.isKeyDown('KeyE')) this.rtsYaw -= 1.65 * dt;

    const altHeld = this.input.isKeyDown('AltLeft') || this.input.isKeyDown('AltRight');
    if (altHeld && (this.input.isMouseDown(0) || this.input.isMouseDown(2))) {
      this.rtsYaw -= this.input.mouseDeltaX * 0.0055;
    }

    if (this.input.isMouseDown(1)) {
      const dragScale = this.rtsDistance * 0.0022;
      this.rtsFocus.addScaledVector(this._panRight, -this.input.mouseDeltaX * dragScale);
      this.rtsFocus.addScaledVector(this._panForward, this.input.mouseDeltaY * dragScale);
    }

    // Сенсорное перемещение RTS-камеры 1 пальцем
    if (this.input.touchPanX !== 0 || this.input.touchPanY !== 0) {
      const touchDragScale = this.rtsDistance * 0.0028;
      this.rtsFocus.addScaledVector(this._panRight, -this.input.touchPanX * touchDragScale);
      this.rtsFocus.addScaledVector(this._panForward, this.input.touchPanY * touchDragScale);
    }

    // Сенсорный зум (щипок 2 пальцами)
    if (this.input.touchPinchDelta !== 0) {
      this.rtsTargetDistance = THREE.MathUtils.clamp(
        this.rtsTargetDistance - this.input.touchPinchDelta * 0.14,
        14,
        92
      );
    }

    // Сенсорное вращение 2 пальцами
    if (this.input.touchRotateDelta !== 0) {
      this.rtsYaw -= this.input.touchRotateDelta * 1.15;
    }

    if (this.input.wheelDelta !== 0) {
      this.rtsTargetDistance = THREE.MathUtils.clamp(
        this.rtsTargetDistance + this.input.wheelDelta * 4.5,
        14,
        92
      );
    }

    this.rtsDistance = THREE.MathUtils.lerp(
      this.rtsDistance,
      this.rtsTargetDistance,
      1 - Math.exp(-10 * dt)
    );

    this.rtsFocus.x = THREE.MathUtils.clamp(this.rtsFocus.x, -92, 92);
    this.rtsFocus.z = THREE.MathUtils.clamp(this.rtsFocus.z, -92, 92);
    this.rtsFocus.y = THREE.MathUtils.lerp(
      this.rtsFocus.y,
      this.terrain.getHeightAt(this.rtsFocus.x, this.rtsFocus.z),
      1 - Math.exp(-8 * dt)
    );

    this.computeRtsVectors(this.desiredPos, this.desiredLookAt);

    if (Math.abs(this.camera.fov - 52) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 52, 1 - Math.exp(-10 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  private computeRtsVectors(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const t = THREE.MathUtils.clamp((this.rtsDistance - 14) / (92 - 14), 0, 1);
    const pitchRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(44, 56, t));
    const horizDist = Math.cos(pitchRad) * this.rtsDistance;
    const height = Math.sin(pitchRad) * this.rtsDistance;

    outPos.set(
      this.rtsFocus.x + Math.sin(this.rtsYaw) * horizDist,
      this.rtsFocus.y + height,
      this.rtsFocus.z + Math.cos(this.rtsYaw) * horizDist
    );
    outLook.copy(this.rtsFocus);
  }

  private updateThirdPerson(dt: number): void {
    const mouseSens = this.isADS ? 0.0014 : 0.0023;
    if (this.input.isPointerLocked) {
      this.tpYaw -= this.input.mouseDeltaX * mouseSens;
      this.tpPitch = THREE.MathUtils.clamp(
        this.tpPitch - this.input.mouseDeltaY * mouseSens,
        -0.95,
        1.05
      );
    }

    // Сенсорный обзор в 3-м лице (правая область экрана)
    if (this.input.touchLookDeltaX !== 0 || this.input.touchLookDeltaY !== 0) {
      const touchSens = this.isADS ? 0.0028 : 0.0048;
      this.tpYaw -= this.input.touchLookDeltaX * touchSens;
      this.tpPitch = THREE.MathUtils.clamp(
        this.tpPitch - this.input.touchLookDeltaY * touchSens,
        -0.95,
        1.05
      );
    }

    const adsTarget = this.isADS ? 1 : 0;
    this.adsBlend = THREE.MathUtils.lerp(this.adsBlend, adsTarget, 1 - Math.exp(-14 * dt));

    const targetFov = THREE.MathUtils.lerp(60, 36, this.adsBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.04) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    this.targetSoldier.getPosition(this._soldierPos);
    const shoulderHeight = this.targetSoldier.getEyeHeight() + 0.1;

    const distBack = THREE.MathUtils.lerp(2.75, 1.35, this.adsBlend);
    const rightOffset = THREE.MathUtils.lerp(0.62, 0.42, this.adsBlend);

    const cosP = Math.cos(this.tpPitch);
    const sinP = Math.sin(this.tpPitch);
    const sinY = Math.sin(this.tpYaw);
    const cosY = Math.cos(this.tpYaw);

    this._aimDir.set(-sinY * cosP, sinP, -cosY * cosP);
    this._panRight.set(cosY, 0, -sinY);

    const pivotX = this._soldierPos.x + this._panRight.x * rightOffset;
    const pivotY = this._soldierPos.y + shoulderHeight;
    const pivotZ = this._soldierPos.z + this._panRight.z * rightOffset;

    this.desiredPos.set(
      pivotX - this._aimDir.x * distBack,
      pivotY - this._aimDir.y * distBack,
      pivotZ - this._aimDir.z * distBack
    );

    this.desiredLookAt.set(
      pivotX + this._aimDir.x * 28,
      pivotY + this._aimDir.y * 28,
      pivotZ + this._aimDir.z * 28
    );
  }
}
