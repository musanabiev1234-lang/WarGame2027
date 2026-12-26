import * as THREE from 'three';
import { EventBus } from '../core/EventBus';
import { InputManager } from '../core/InputManager';
import { ProceduralTextures } from '../graphics/ProceduralTextures';
import { TerrainBuilder } from '../world/TerrainBuilder';
import { BoxCollider } from '../world/IndustrialZoneBuilder';

export type Stance = 'STAND' | 'CROUCH' | 'PRONE';

export class TestSoldier {
  public readonly root = new THREE.Group();
  public readonly hitMesh: THREE.Mesh;

  private readonly bodyPivot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly selectionRing: THREE.Mesh;

  private readonly events: EventBus;
  private readonly terrain: TerrainBuilder;
  private readonly colliders: BoxCollider[];

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  public stance: Stance = 'STAND';
  public selected = true;

  private yaw = Math.PI; // Лицом на север (в сторону промзоны)
  private animPhase = 0;
  private currentStanceOffset = 0;
  private currentBodyPitch = 0;

  // Переиспользуемые векторы (нулевые аллокации в update)
  private readonly _moveDir = new THREE.Vector3();
  private readonly _forward = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _worldPos = new THREE.Vector3();

  constructor(
    textures: ProceduralTextures,
    terrain: TerrainBuilder,
    colliders: BoxCollider[],
    events: EventBus,
    spawnX: number,
    spawnZ: number
  ) {
    this.terrain = terrain;
    this.colliders = colliders;
    this.events = events;

    const uniformMat = new THREE.MeshStandardMaterial({
      map: textures.multicam.map,
      roughnessMap: textures.multicam.roughnessMap,
      bumpMap: textures.multicam.bumpMap,
      bumpScale: 0.03,
      roughness: 0.9,
    });
    const gearMat = new THREE.MeshStandardMaterial({
      color: '#5a563f',
      roughness: 0.88,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#b88f74',
      roughness: 0.8,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: '#252726',
      metalness: 0.65,
      roughness: 0.45,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: '#3f3528',
      roughness: 0.92,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#b8c98a',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.materials.push(uniformMat, gearMat, skinMat, darkMetalMat, bootMat, ringMat);

    // Кольцо выделения у ног
    const ringGeom = new THREE.RingGeometry(0.45, 0.56, 24);
    ringGeom.rotateX(-Math.PI / 2);
    this.geometries.push(ringGeom);
    this.selectionRing = new THREE.Mesh(ringGeom, ringMat);
    this.selectionRing.position.y = 0.06;
    this.root.add(this.selectionRing);

    // Невидимый хитбокс для удобного клика в RTS-режиме
    const hitGeom = new THREE.CylinderGeometry(0.48, 0.48, 1.85, 8);
    hitGeom.translate(0, 0.92, 0);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.geometries.push(hitGeom);
    this.materials.push(hitMat);
    this.hitMesh = new THREE.Mesh(hitGeom, hitMat);
    this.hitMesh.userData.entity = this;
    this.root.add(this.hitMesh);

    this.root.add(this.bodyPivot);

    // Ноги (сочленение от бёдер)
    const legUpperGeom = new THREE.BoxGeometry(0.18, 0.46, 0.19);
    const legLowerGeom = new THREE.BoxGeometry(0.15, 0.42, 0.16);
    const bootGeom = new THREE.BoxGeometry(0.15, 0.14, 0.28);
    this.geometries.push(legUpperGeom, legLowerGeom, bootGeom);

    const buildLeg = (target: THREE.Group, xOffset: number): void => {
      target.position.set(xOffset, 0.92, 0);
      const thigh = new THREE.Mesh(legUpperGeom, uniformMat);
      thigh.position.y = -0.23;
      thigh.castShadow = true;

      const shin = new THREE.Mesh(legLowerGeom, uniformMat);
      shin.position.y = -0.64;
      shin.castShadow = true;

      const boot = new THREE.Mesh(bootGeom, bootMat);
      boot.position.set(0, -0.85, 0.05);
      boot.castShadow = true;

      target.add(thigh, shin, boot);
      this.bodyPivot.add(target);
    };

    buildLeg(this.leftLeg, -0.12);
    buildLeg(this.rightLeg, 0.12);

    // Торс + плитник + подсумки + рюкзак
    this.torsoGroup.position.set(0, 0.94, 0);
    const torsoGeom = new THREE.BoxGeometry(0.42, 0.56, 0.25);
    const vestGeom = new THREE.BoxGeometry(0.46, 0.44, 0.31);
    const pouchGeom = new THREE.BoxGeometry(0.1, 0.16, 0.08);
    const packGeom = new THREE.BoxGeometry(0.32, 0.4, 0.18);
    this.geometries.push(torsoGeom, vestGeom, pouchGeom, packGeom);

    const torso = new THREE.Mesh(torsoGeom, uniformMat);
    torso.position.y = 0.28;
    torso.castShadow = true;

    const vest = new THREE.Mesh(vestGeom, gearMat);
    vest.position.y = 0.31;
    vest.castShadow = true;

    // 3 магазинных подсумка спереди
    for (let i = -1; i <= 1; i++) {
      const pouch = new THREE.Mesh(pouchGeom, gearMat);
      pouch.position.set(i * 0.12, 0.22, 0.18);
      this.torsoGroup.add(pouch);
    }

    const backpack = new THREE.Mesh(packGeom, gearMat);
    backpack.position.set(0, 0.31, -0.22);
    backpack.castShadow = true;

    this.torsoGroup.add(torso, vest, backpack);
    this.bodyPivot.add(this.torsoGroup);

    // Голова + шлем FAST + баллистические очки + активные наушники
    this.headGroup.position.set(0, 0.62, 0);
    const headGeom = new THREE.BoxGeometry(0.21, 0.23, 0.22);
    const helmetGeom = new THREE.SphereGeometry(0.165, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const gogglesGeom = new THREE.BoxGeometry(0.2, 0.07, 0.06);
    const earproGeom = new THREE.CylinderGeometry(0.055, 0.055, 0.06, 8);
    earproGeom.rotateZ(Math.PI / 2);
    this.geometries.push(headGeom, helmetGeom, gogglesGeom, earproGeom);

    const head = new THREE.Mesh(headGeom, skinMat);
    head.position.y = 0.1;
    head.castShadow = true;

    const helmet = new THREE.Mesh(helmetGeom, gearMat);
    helmet.position.set(0, 0.14, -0.01);
    helmet.castShadow = true;

    const goggles = new THREE.Mesh(gogglesGeom, darkMetalMat);
    goggles.position.set(0, 0.15, 0.12);

    const earL = new THREE.Mesh(earproGeom, darkMetalMat);
    earL.position.set(-0.13, 0.11, 0);
    const earR = new THREE.Mesh(earproGeom, darkMetalMat);
    earR.position.set(0.13, 0.11, 0);

    this.headGroup.add(head, helmet, goggles, earL, earR);
    this.torsoGroup.add(this.headGroup);

    // Руки + детализированный штурмовой автомат с коллиматором и глушителем
    const armGeom = new THREE.BoxGeometry(0.13, 0.46, 0.13);
    this.geometries.push(armGeom);

    this.leftArm.position.set(-0.28, 0.5, 0.04);
    const lArmMesh = new THREE.Mesh(armGeom, uniformMat);
    lArmMesh.position.set(0.06, -0.16, 0.18);
    lArmMesh.rotation.set(-1.15, 0, -0.35);
    lArmMesh.castShadow = true;
    this.leftArm.add(lArmMesh);

    this.rightArm.position.set(0.28, 0.5, 0.04);
    const rArmMesh = new THREE.Mesh(armGeom, uniformMat);
    rArmMesh.position.set(-0.04, -0.18, 0.15);
    rArmMesh.rotation.set(-1.05, 0, 0.15);
    rArmMesh.castShadow = true;
    this.rightArm.add(rArmMesh);

    const rifle = this.buildRifle(darkMetalMat);
    rifle.position.set(-0.09, -0.24, 0.36);
    this.rightArm.add(rifle);

    this.torsoGroup.add(this.leftArm, this.rightArm);

    const spawnY = this.terrain.getHeightAt(spawnX, spawnZ);
    this.root.position.set(spawnX, spawnY, spawnZ);
    this.root.rotation.y = this.yaw;
  }

  private buildRifle(metalMat: THREE.Material): THREE.Group {
    const gun = new THREE.Group();
    const recGeom = new THREE.BoxGeometry(0.06, 0.09, 0.42);
    const barrelGeom = new THREE.CylinderGeometry(0.015, 0.015, 0.38, 6);
    barrelGeom.rotateX(Math.PI / 2);
    const magGeom = new THREE.BoxGeometry(0.042, 0.18, 0.08);
    const opticGeom = new THREE.BoxGeometry(0.045, 0.055, 0.09);
    const stockGeom = new THREE.BoxGeometry(0.05, 0.11, 0.24);
    this.geometries.push(recGeom, barrelGeom, magGeom, opticGeom, stockGeom);

    const rec = new THREE.Mesh(recGeom, metalMat);
    const barrel = new THREE.Mesh(barrelGeom, metalMat);
    barrel.position.set(0, 0.01, 0.37);

    const mag = new THREE.Mesh(magGeom, metalMat);
    mag.position.set(0, -0.11, 0.06);
    mag.rotation.x = 0.22;

    const optic = new THREE.Mesh(opticGeom, metalMat);
    optic.position.set(0, 0.07, -0.02);

    const stock = new THREE.Mesh(stockGeom, metalMat);
    stock.position.set(0, -0.01, -0.28);

    gun.add(rec, barrel, mag, optic, stock);
    gun.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    return gun;
  }

  public setSelected(selected: boolean): void {
    this.selected = selected;
    this.selectionRing.visible = selected;
    this.events.emit('soldier:selected', { selected });
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.root.position);
  }

  public getEyeHeight(): number {
    if (this.stance === 'PRONE') return 0.48;
    if (this.stance === 'CROUCH') return 1.12;
    return 1.62;
  }

  public updateDirectControl(
    dt: number,
    input: InputManager,
    cameraYaw: number,
    cameraPitch: number
  ): void {
    // Переключение стоек (C — присед, Z — лёжа)
    if (input.consumeKeyPress('KeyC')) {
      this.stance = this.stance === 'CROUCH' ? 'STAND' : 'CROUCH';
      this.events.emit('soldier:stanceChanged', { stance: this.stance });
    }
    if (input.consumeKeyPress('KeyZ')) {
      this.stance = this.stance === 'PRONE' ? 'STAND' : 'PRONE';
      this.events.emit('soldier:stanceChanged', { stance: this.stance });
    }

    // Векторы движения относительно направления камеры 3-го лица
    this._forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    this._right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    this._moveDir.set(0, 0, 0);

    if (input.isKeyDown('KeyW')) this._moveDir.add(this._forward);
    if (input.isKeyDown('KeyS')) this._moveDir.sub(this._forward);
    if (input.isKeyDown('KeyD')) this._moveDir.add(this._right);
    if (input.isKeyDown('KeyA')) this._moveDir.sub(this._right);

    const isMoving = this._moveDir.lengthSq() > 0.001;
    const isSprinting =
      isMoving && input.isKeyDown('ShiftLeft') && this.stance !== 'PRONE' && !input.isMouseDown(2);

    if (isSprinting && this.stance === 'CROUCH') {
      this.stance = 'STAND';
      this.events.emit('soldier:stanceChanged', { stance: this.stance });
    }

    let speed = 3.6;
    if (this.stance === 'CROUCH') speed = 2.2;
    if (this.stance === 'PRONE') speed = 1.15;
    if (isSprinting) speed = 6.2;
    if (input.isMouseDown(2)) speed *= 0.65;

    if (isMoving) {
      this._moveDir.normalize().multiplyScalar(speed * dt);
      const nextX = THREE.MathUtils.clamp(this.root.position.x + this._moveDir.x, -96, 96);
      const nextZ = THREE.MathUtils.clamp(this.root.position.z + this._moveDir.z, -96, 96);

      // Разрешение коллизий по осям X и Z (скольжение вдоль стен)
      if (!this.collides(nextX, this.root.position.z)) {
        this.root.position.x = nextX;
      }
      if (!this.collides(this.root.position.x, nextZ)) {
        this.root.position.z = nextZ;
      }
    }

    // Привязка к высоте ландшафта (включая окопы и воронки)
    const groundY = this.terrain.getHeightAt(this.root.position.x, this.root.position.z);
    this.root.position.y = THREE.MathUtils.lerp(
      this.root.position.y,
      groundY,
      1 - Math.exp(-22 * dt)
    );

    // Плавный поворот корпуса по лучу камеры
    const targetYaw = cameraYaw + Math.PI;
    const deltaYaw = Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw));
    this.yaw += deltaYaw * (1 - Math.exp(-14 * dt));
    this.root.rotation.y = this.yaw;

    // Вертикальное прицеливание руками и головой
    const aimPitch = THREE.MathUtils.clamp(-cameraPitch * 0.7, -0.55, 0.55);
    this.rightArm.rotation.x = aimPitch;
    this.leftArm.rotation.x = aimPitch;
    this.headGroup.rotation.x = aimPitch * 0.5;

    this.updateProceduralAnimation(dt, isMoving ? speed : 0);
  }

  public updateIdle(dt: number): void {
    const groundY = this.terrain.getHeightAt(this.root.position.x, this.root.position.z);
    this.root.position.y = groundY;
    this.updateProceduralAnimation(dt, 0);
  }

  private updateProceduralAnimation(dt: number, moveSpeed: number): void {
    const targetOffset = this.stance === 'PRONE' ? -0.74 : this.stance === 'CROUCH' ? -0.34 : 0;
    const targetPitch = this.stance === 'PRONE' ? 1.38 : this.stance === 'CROUCH' ? 0.22 : 0;

    const k = 1 - Math.exp(-12 * dt);
    this.currentStanceOffset = THREE.MathUtils.lerp(this.currentStanceOffset, targetOffset, k);
    this.currentBodyPitch = THREE.MathUtils.lerp(this.currentBodyPitch, targetPitch, k);

    this.bodyPivot.position.y = this.currentStanceOffset;
    this.bodyPivot.rotation.x = this.currentBodyPitch;

    if (moveSpeed > 0.1) {
      this.animPhase += dt * (4.5 + moveSpeed * 1.45);
      const swing = Math.sin(this.animPhase) * (this.stance === 'PRONE' ? 0.25 : 0.62);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.torsoGroup.position.y = 0.94 + Math.abs(Math.cos(this.animPhase)) * 0.035;
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, k);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, k);
      this.torsoGroup.position.y = THREE.MathUtils.lerp(this.torsoGroup.position.y, 0.94, k);
    }
  }

  private collides(x: number, z: number): boolean {
    const radius = 0.45;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (
        x + radius > c.minX &&
        x - radius < c.maxX &&
        z + radius > c.minZ &&
        z - radius < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  public getWorldPositionRef(): THREE.Vector3 {
    return this._worldPos.copy(this.root.position);
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
  }
}
