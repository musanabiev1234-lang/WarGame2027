import * as THREE from 'three';
import { CameraMode, EventBus } from './EventBus';
import { InputManager } from './InputManager';
import { ProceduralTextures } from '../graphics/ProceduralTextures';
import { AssetLoader } from '../graphics/AssetLoader';
import { TerrainBuilder } from '../world/TerrainBuilder';
import { IndustrialZoneBuilder } from '../world/IndustrialZoneBuilder';
import { TestSoldier } from '../entities/TestSoldier';
import { CameraController } from '../camera/CameraController';
import { TouchControls } from '../ui/TouchControls';

export class Engine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private readonly events: EventBus;
  private readonly input: InputManager;
  private readonly textures: ProceduralTextures;
  public readonly assetLoader: AssetLoader;
  private readonly terrain: TerrainBuilder;
  private readonly industrial: IndustrialZoneBuilder;
  private readonly soldier: TestSoldier;
  private readonly cameraController: CameraController;
  private readonly touchControls: TouchControls;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private readonly skyGeom: THREE.SphereGeometry;
  private readonly skyMat: THREE.ShaderMaterial;

  private readonly modeBadge = document.getElementById('mode-badge') as HTMLElement;
  private readonly perfLine = document.getElementById('perf-line') as HTMLElement;
  private readonly btnToggleMode = document.getElementById('btn-toggle-mode') as HTMLButtonElement;
  private readonly crosshair = document.getElementById('crosshair') as HTMLElement;
  private readonly pointerHint = document.getElementById('pointer-hint') as HTMLElement;
  private readonly controlsPanel = document.getElementById('controls-panel') as HTMLElement;
  private readonly unitStatus = document.getElementById('unit-status') as HTMLElement;
  private readonly controlsTitle = document.getElementById('controls-title') as HTMLElement;
  private readonly controlsBody = document.getElementById('controls-body') as HTMLElement;
  private readonly unitStance = document.getElementById('unit-stance') as HTMLElement;

  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private readonly fixedStep = 1 / 60;
  private fpsFrames = 0;
  private fpsTimer = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.events = new EventBus();
    this.input = new InputManager(canvas, this.events);
    this.assetLoader = new AssetLoader();

    const context = canvas.getContext('webgl2', {
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context: context ?? undefined,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.applyPixelRatio();
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7f878a');
    this.scene.fog = new THREE.FogExp2('#7c8486', 0.0082);

    this.camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.2,
      360
    );

    this.skyGeom = new THREE.SphereGeometry(240, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#4f575c') },
        horizonColor: { value: new THREE.Color('#8e9698') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.65));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(this.skyGeom, this.skyMat));

    this.setupLighting();

    this.textures = new ProceduralTextures();
    this.terrain = new TerrainBuilder(this.textures);
    this.industrial = new IndustrialZoneBuilder(this.textures, this.terrain);
    this.scene.add(this.terrain.group, this.industrial.group);

    this.soldier = new TestSoldier(
      this.textures,
      this.terrain,
      this.industrial.colliders,
      this.events,
      4,
      35
    );
    this.scene.add(this.soldier.root);

    this.cameraController = new CameraController(
      this.camera,
      this.input,
      this.events,
      this.terrain,
      this.soldier
    );
    this.touchControls = new TouchControls(this.input, this.events);

    this.bindUIEvents();
    this.updateModeUI(this.cameraController.mode);
    window.addEventListener('resize', this.onResize);
  }

  private applyPixelRatio(): void {
    // На смартфонах ограничиваем DPR до 1.5 для стабильных 60 FPS
    const maxDpr = this.input.isTouchDevice ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxDpr));
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#b5c0c7', '#423c31', 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#dfe5ea', 1.45);
    sun.position.set(55, 78, 35);
    sun.castShadow = true;
    const shadowSize = this.input.isTouchDevice ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 260;
    const d = 105;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);
  }

  private bindUIEvents(): void {
    this.btnToggleMode.addEventListener('click', this.onToggleButtonClick);
    this.canvas.addEventListener('mousedown', this.onCanvasMouseDown);

    this.events.on('camera:modeChanged', ({ mode }) => this.updateModeUI(mode));
    this.events.on('input:touchDetected', () => {
      this.applyPixelRatio();
      this.updateModeUI(this.cameraController.mode);
    });
    this.events.on('pointerlock:changed', ({ locked }) => {
      if (this.cameraController.mode === 'THIRD_PERSON' && !this.input.isTouchDevice) {
        this.pointerHint.classList.toggle('hidden', locked);
      } else {
        this.pointerHint.classList.add('hidden');
      }
    });
    this.events.on('soldier:stanceChanged', ({ stance }) => {
      const label = stance === 'STAND' ? 'СТОЯ' : stance === 'CROUCH' ? 'ПРИСЕД' : 'ЛЁЖА';
      this.unitStance.textContent = `СТОЙКА: ${label}`;
    });
  }

  private readonly onToggleButtonClick = (): void => {
    this.cameraController.toggleDirectControl();
  };

  private readonly onCanvasMouseDown = (): void => {
    if (
      !this.input.isTouchDevice &&
      this.cameraController.mode === 'THIRD_PERSON' &&
      !this.input.isPointerLocked
    ) {
      this.input.requestPointerLock();
    }
  };

  private updateModeUI(mode: CameraMode): void {
    const isDirect = mode === 'THIRD_PERSON';
    const isTouch = this.input.isTouchDevice;

    this.modeBadge.textContent = isDirect
      ? 'РЕЖИМ: 3-Е ЛИЦО (DIRECT)'
      : 'РЕЖИМ: ТАКТИЧЕСКИЙ (RTS)';
    this.modeBadge.classList.toggle('direct', isDirect);

    if (isTouch) {
      this.btnToggleMode.textContent = isDirect ? 'ВЕРНУТЬСЯ В RTS' : '3-Е ЛИЦО';
    } else {
      this.btnToggleMode.textContent = isDirect ? '[F / Esc] ВЕРНУТЬСЯ В RTS' : '[F] ПРЯМОЕ УПРАВЛЕНИЕ';
    }

    this.crosshair.classList.toggle('hidden', !isDirect);
    this.pointerHint.classList.toggle('hidden', isTouch || !isDirect || this.input.isPointerLocked);

    // В 3-м лице на смартфоне скрываем нижние инфо-панели, чтобы не перекрывать джойстик и кнопки
    const hideBottomPanels = isTouch && isDirect;
    this.controlsPanel.classList.toggle('hidden', hideBottomPanels);
    this.unitStatus.classList.toggle('hidden', hideBottomPanels);

    if (isDirect) {
      this.controlsTitle.textContent = 'УПРАВЛЕНИЕ 3-Е ЛИЦО (DIRECT CONTROL)';
      this.controlsBody.innerHTML =
        '<b>WASD</b> — движение &nbsp;|&nbsp; <b>Shift</b> — спринт &nbsp;|&nbsp; <b>C</b> — присед &nbsp;|&nbsp; <b>Z</b> — лёжа<br />' +
        '<b>ПКМ</b> — прицеливание (FOV) &nbsp;|&nbsp; <b>F / Esc</b> — выход в RTS';
    } else if (isTouch) {
      this.controlsTitle.textContent = 'УПРАВЛЕНИЕ RTS (СЕНСОР)';
      this.controlsBody.innerHTML =
        '<b>1 палец</b> — сдвиг камеры &nbsp;|&nbsp; <b>2 пальца</b> — зум и поворот<br />' +
        '<b>Двойной тап по бойцу</b> или кнопка сверху — 3-е лицо';
    } else {
      this.controlsTitle.textContent = 'УПРАВЛЕНИЕ RTS';
      this.controlsBody.innerHTML =
        '<b>WASD / Стрелки / СКМ</b> — камера &nbsp;|&nbsp; <b>Колесо</b> — зум &nbsp;|&nbsp; <b>Q/E или Alt+Мышь</b> — поворот<br />' +
        '<b>ЛКМ по бойцу</b> — выбор &nbsp;|&nbsp; <b>Двойной клик или F</b> — прямое управление от 3-го лица';
    }
  }

  private readonly onResize = (): void => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyPixelRatio();
    this.renderer.setSize(w, h, false);
  };

  public start(): void {
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private readonly loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const frameDt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    this.handleModeInput();

    this.accumulator += frameDt;
    while (this.accumulator >= this.fixedStep) {
      this.fixedUpdate(this.fixedStep);
      this.accumulator -= this.fixedStep;
    }

    this.cameraController.update(frameDt);
    this.crosshair.classList.toggle('ads', this.cameraController.isADS);

    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();

    this.fpsFrames++;
    this.fpsTimer += frameDt;
    if (this.fpsTimer >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsTimer);
      this.perfLine.textContent = `FPS: ${fps} | DRAW: ${this.renderer.info.render.calls}`;
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }
  };

  private handleModeInput(): void {
    if (this.input.consumeKeyPress('KeyF')) {
      this.cameraController.toggleDirectControl();
      return;
    }

    if (this.input.consumeKeyPress('Escape') && this.cameraController.mode === 'THIRD_PERSON') {
      this.cameraController.setMode('RTS');
      return;
    }

    if (this.cameraController.mode !== 'RTS') return;

    const dblClick = this.input.consumeDoubleClick();
    const click = this.input.consumeSingleClick();

    if (dblClick || click) {
      this.pointerNdc.set(this.input.mouseNdcX, this.input.mouseNdcY);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObject(this.soldier.hitMesh, false);

      if (hits.length > 0) {
        this.soldier.setSelected(true);
        if (dblClick) {
          this.cameraController.setMode('THIRD_PERSON');
        }
      } else if (click) {
        this.soldier.setSelected(false);
      }
    }
  }

  private fixedUpdate(dt: number): void {
    if (this.cameraController.mode === 'THIRD_PERSON') {
      this.soldier.updateDirectControl(
        dt,
        this.input,
        this.cameraController.getThirdPersonYaw(),
        this.cameraController.getThirdPersonPitch()
      );
    } else {
      this.soldier.updateIdle(dt);
    }
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    this.btnToggleMode.removeEventListener('click', this.onToggleButtonClick);
    this.canvas.removeEventListener('mousedown', this.onCanvasMouseDown);

    this.touchControls.dispose();
    this.input.dispose();
    this.events.clear();
    this.soldier.dispose();
    this.terrain.dispose();
    this.industrial.dispose();
    this.textures.dispose();
    this.assetLoader.dispose();
    this.skyGeom.dispose();
    this.skyMat.dispose();
    this.renderer.dispose();
  }
}
