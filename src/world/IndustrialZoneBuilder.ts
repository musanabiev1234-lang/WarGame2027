import * as THREE from 'three';
import { ProceduralTextures } from '../graphics/ProceduralTextures';
import { TerrainBuilder } from './TerrainBuilder';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export class IndustrialZoneBuilder {
  public readonly group = new THREE.Group();
  public readonly colliders: BoxCollider[] = [];

  private readonly textures: ProceduralTextures;
  private readonly terrain: TerrainBuilder;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly concreteMat: THREE.MeshStandardMaterial;
  private readonly darkInteriorMat: THREE.MeshStandardMaterial;
  private readonly brickMat: THREE.MeshStandardMaterial;
  private readonly rustMat: THREE.MeshStandardMaterial;
  private readonly rubbleMat: THREE.MeshStandardMaterial;

  constructor(textures: ProceduralTextures, terrain: TerrainBuilder) {
    this.textures = textures;
    this.terrain = terrain;

    this.concreteMat = new THREE.MeshStandardMaterial({
      map: this.textures.concrete.map,
      roughnessMap: this.textures.concrete.roughnessMap,
      bumpMap: this.textures.concrete.bumpMap,
      bumpScale: 0.09,
      roughness: 0.9,
    });

    this.darkInteriorMat = new THREE.MeshStandardMaterial({
      color: '#17191a',
      roughness: 0.98,
    });

    this.brickMat = new THREE.MeshStandardMaterial({
      map: this.textures.brick.map,
      roughnessMap: this.textures.brick.roughnessMap,
      bumpMap: this.textures.brick.bumpMap,
      bumpScale: 0.1,
      roughness: 0.92,
    });

    this.rustMat = new THREE.MeshStandardMaterial({
      map: this.textures.rustMetal.map,
      roughnessMap: this.textures.rustMetal.roughnessMap,
      bumpMap: this.textures.rustMetal.bumpMap,
      bumpScale: 0.08,
      metalness: 0.45,
      roughness: 0.78,
    });

    this.rubbleMat = new THREE.MeshStandardMaterial({
      color: '#6a6963',
      roughness: 0.95,
    });

    this.materials.push(
      this.concreteMat,
      this.darkInteriorMat,
      this.brickMat,
      this.rustMat,
      this.rubbleMat
    );

    this.buildPanelBuildings();
    this.buildFactoryComplex();
    this.buildConcreteFence();
    this.buildPowerPylons();
    this.buildBarricades();
  }

  private registerBox(cx: number, cz: number, w: number, d: number): void {
    this.colliders.push({
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
    });
  }

  private createPanelBuilding(
    x: number,
    z: number,
    floors: number,
    width: number,
    depth: number,
    damagedCorner: boolean
  ): void {
    const g = new THREE.Group();
    const baseY = this.terrain.getHeightAt(x, z);
    const floorH = 3.0;
    const totalH = floors * floorH;

    // Основная коробка панельки
    const bodyGeom = new THREE.BoxGeometry(width, totalH, depth);
    this.geometries.push(bodyGeom);
    const body = new THREE.Mesh(bodyGeom, this.concreteMat);
    body.position.y = totalH * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Парапет крыши
    const parapetGeom = new THREE.BoxGeometry(width + 0.3, 0.7, depth + 0.3);
    this.geometries.push(parapetGeom);
    const parapet = new THREE.Mesh(parapetGeom, this.concreteMat);
    parapet.position.y = totalH + 0.35;
    parapet.castShadow = true;
    g.add(parapet);

    // Оконные проёмы (InstancedMesh для 1 draw call на здание)
    const cols = Math.floor(width / 3.4);
    const winGeom = new THREE.BoxGeometry(1.5, 1.55, 0.25);
    this.geometries.push(winGeom);
    const matrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (let f = 0; f < floors; f++) {
      const wy = f * floorH + 1.65;
      for (let c = 0; c < cols; c++) {
        const wx = -width * 0.5 + (c + 0.5) * (width / cols);
        // Пропускаем часть верхнего угла при обрушении
        if (damagedCorner && f >= floors - 2 && c >= cols - 2) continue;

        for (const side of [-1, 1]) {
          dummy.position.set(wx, wy, side * (depth * 0.5 + 0.02));
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          matrices.push(dummy.matrix.clone());
        }
      }
    }

    const windows = new THREE.InstancedMesh(winGeom, this.darkInteriorMat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      windows.setMatrixAt(i, matrices[i]);
    }
    windows.instanceMatrix.needsUpdate = true;
    g.add(windows);

    // Обрушение угла и завал бетонных плит
    if (damagedCorner) {
      const breachGeom = new THREE.BoxGeometry(5.5, 6.2, 5.2);
      this.geometries.push(breachGeom);
      const breach = new THREE.Mesh(breachGeom, this.darkInteriorMat);
      breach.position.set(width * 0.5 - 2.4, totalH - 2.8, depth * 0.5 - 2.2);
      g.add(breach);

      const slabGeom = new THREE.BoxGeometry(3.4, 0.35, 2.4);
      this.geometries.push(slabGeom);
      for (let i = 0; i < 6; i++) {
        const slab = new THREE.Mesh(slabGeom, this.rubbleMat);
        slab.position.set(
          width * 0.5 - 1.2 + (i % 3) * 1.4,
          0.6 + (i % 2) * 0.7,
          depth * 0.5 + 1.1 + (i * 0.35)
        );
        slab.rotation.set(0.35 * i, 0.5 * i, 0.25);
        slab.castShadow = true;
        slab.receiveShadow = true;
        g.add(slab);
      }
    }

    g.position.set(x, baseY - 0.15, z);
    this.group.add(g);
    this.registerBox(x, z, width + 0.6, depth + 0.6);
  }

  private buildPanelBuildings(): void {
    // 5-этажные панельные дома на северо-востоке окраины
    this.createPanelBuilding(20, -42, 5, 24, 11, true);
    this.createPanelBuilding(58, -36, 5, 22, 11, false);
    this.createPanelBuilding(42, -72, 5, 28, 12, true);
  }

  private buildFactoryComplex(): void {
    const fx = -42;
    const fz = -46;
    const baseY = this.terrain.getHeightAt(fx, fz);
    const factory = new THREE.Group();
    factory.position.set(fx, baseY - 0.15, fz);

    const w = 30;
    const h = 10.5;
    const d = 16;

    // Кирпичные стены цеха
    const wallSideGeom = new THREE.BoxGeometry(w, h, 0.7);
    const wallEndGeom = new THREE.BoxGeometry(0.7, h, d);
    this.geometries.push(wallSideGeom, wallEndGeom);

    const northWall = new THREE.Mesh(wallSideGeom, this.brickMat);
    northWall.position.set(0, h * 0.5, -d * 0.5);
    northWall.castShadow = true;
    northWall.receiveShadow = true;

    const southWall = new THREE.Mesh(wallSideGeom, this.brickMat);
    southWall.position.set(0, h * 0.5, d * 0.5);
    southWall.castShadow = true;
    southWall.receiveShadow = true;

    const westWall = new THREE.Mesh(wallEndGeom, this.brickMat);
    westWall.position.set(-w * 0.5, h * 0.5, 0);
    westWall.castShadow = true;

    const eastWall = new THREE.Mesh(wallEndGeom, this.brickMat);
    eastWall.position.set(w * 0.5, h * 0.5, 0);
    eastWall.castShadow = true;

    factory.add(northWall, southWall, westWall, eastWall);

    // Двускатная крыша с проломом в центральной секции
    const roofHalfGeom = new THREE.BoxGeometry(10.5, 0.35, d * 0.56);
    this.geometries.push(roofHalfGeom);

    const roofOffsets = [-9.5, 9.5];
    for (const rx of roofOffsets) {
      for (const side of [-1, 1]) {
        const panel = new THREE.Mesh(roofHalfGeom, this.rustMat);
        panel.position.set(rx, h + 1.5, side * (d * 0.25));
        panel.rotation.x = side * 0.32;
        panel.castShadow = true;
        panel.receiveShadow = true;
        factory.add(panel);
      }
    }

    // Стальные фермы, оголённые в проломе крыши
    const trussGeom = new THREE.BoxGeometry(0.3, 0.35, d);
    this.geometries.push(trussGeom);
    for (const tx of [-3.5, 0, 3.5]) {
      const truss = new THREE.Mesh(trussGeom, this.rustMat);
      truss.position.set(tx, h + 0.4, 0);
      truss.castShadow = true;
      factory.add(truss);
    }

    // Высокая заводская труба
    const stackGeom = new THREE.CylinderGeometry(1.1, 2.2, 34, 12);
    this.geometries.push(stackGeom);
    const stack = new THREE.Mesh(stackGeom, this.brickMat);
    stack.position.set(-19, 17, -14);
    stack.castShadow = true;
    factory.add(stack);

    this.group.add(factory);
    this.registerBox(fx, fz, w + 0.8, d + 0.8);
    this.registerBox(fx - 19, fz - 14, 4.8, 4.8);
  }

  private buildConcreteFence(): void {
    // Бетонный забор вдоль границы промзоны (z = -20) с брешами для техники и штурма
    const fenceSegments: Array<{ x1: number; x2: number; z: number }> = [
      { x1: -76, x2: -24, z: -20 },
      { x1: -2, x2: 18, z: -20 },
      { x1: 30, x2: 78, z: -20 },
    ];

    const slabW = 3.2;
    const slabH = 2.5;
    const slabGeom = new THREE.BoxGeometry(slabW - 0.08, slabH, 0.26);
    this.geometries.push(slabGeom);

    const matrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const seg of fenceSegments) {
      const count = Math.floor((seg.x2 - seg.x1) / slabW);
      for (let i = 0; i < count; i++) {
        const sx = seg.x1 + (i + 0.5) * slabW;
        const sy = this.terrain.getHeightAt(sx, seg.z);
        dummy.position.set(sx, sy + slabH * 0.5 - 0.1, seg.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
      this.registerBox((seg.x1 + seg.x2) * 0.5, seg.z, seg.x2 - seg.x1, 0.8);
    }

    const inst = new THREE.InstancedMesh(slabGeom, this.concreteMat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    this.group.add(inst);
  }

  private buildPowerPylons(): void {
    const pylonCoords: Array<[number, number]> = [
      [-68, -58],
      [-72, -8],
    ];

    const legGeom = new THREE.CylinderGeometry(0.12, 0.22, 22, 5);
    const armGeom = new THREE.BoxGeometry(9.5, 0.28, 0.28);
    this.geometries.push(legGeom, armGeom);

    for (const [px, pz] of pylonCoords) {
      const g = new THREE.Group();
      const baseY = this.terrain.getHeightAt(px, pz);
      g.position.set(px, baseY, pz);

      const offsets: Array<[number, number, number, number]> = [
        [-1.3, -1.3, 0.08, -0.08],
        [1.3, -1.3, 0.08, 0.08],
        [-1.3, 1.3, -0.08, -0.08],
        [1.3, 1.3, -0.08, 0.08],
      ];

      for (const [ox, oz, rx, rz] of offsets) {
        const leg = new THREE.Mesh(legGeom, this.rustMat);
        leg.position.set(ox, 10.5, oz);
        leg.rotation.set(rx, 0, rz);
        leg.castShadow = true;
        g.add(leg);
      }

      for (const ay of [15, 19]) {
        const arm = new THREE.Mesh(armGeom, this.rustMat);
        arm.position.y = ay;
        arm.castShadow = true;
        g.add(arm);
      }

      this.group.add(g);
      this.registerBox(px, pz, 3.6, 3.6);
    }
  }

  private buildBarricades(): void {
    // Противотанковые ежи и бетонные блоки у въезда в промзону
    const beamGeom = new THREE.BoxGeometry(0.18, 2.2, 0.18);
    const blockGeom = new THREE.BoxGeometry(2.4, 0.95, 0.75);
    this.geometries.push(beamGeom, blockGeom);

    const hedgehogs: Array<[number, number]> = [
      [-18, -16],
      [-14, -18],
      [22, -16],
      [26, -18],
    ];

    for (const [hx, hz] of hedgehogs) {
      const hh = new THREE.Group();
      const y = this.terrain.getHeightAt(hx, hz);
      hh.position.set(hx, y + 0.72, hz);

      const rots: Array<[number, number, number]> = [
        [0.65, 0, 0.65],
        [-0.65, 0, 0.65],
        [0, 0.65, -0.65],
      ];
      for (const [rx, ry, rz] of rots) {
        const beam = new THREE.Mesh(beamGeom, this.rustMat);
        beam.rotation.set(rx, ry, rz);
        beam.castShadow = true;
        hh.add(beam);
      }
      this.group.add(hh);
      this.registerBox(hx, hz, 1.4, 1.4);
    }

    const blocks: Array<[number, number, number]> = [
      [-6, -15, 0.25],
      [4, -17, -0.35],
      [12, -14, 0.15],
    ];
    for (const [bx, bz, rot] of blocks) {
      const y = this.terrain.getHeightAt(bx, bz);
      const block = new THREE.Mesh(blockGeom, this.concreteMat);
      block.position.set(bx, y + 0.44, bz);
      block.rotation.y = rot;
      block.castShadow = true;
      block.receiveShadow = true;
      this.group.add(block);
      this.registerBox(bx, bz, 2.2, 1.2);
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
  }
}
