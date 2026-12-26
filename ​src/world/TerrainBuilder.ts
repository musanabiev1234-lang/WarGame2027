import * as THREE from 'three';
import { ProceduralTextures } from '../graphics/ProceduralTextures';

export interface TrenchSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface CraterDef {
  x: number;
  z: number;
  radius: number;
  depth: number;
  hasWater: boolean;
}

export class TerrainBuilder {
  public readonly size = 200;
  public readonly halfSize = 100;
  public readonly segments = 180;

  public readonly group = new THREE.Group();
  public terrainMesh!: THREE.Mesh;

  private readonly heights: Float32Array;
  private readonly textures: ProceduralTextures;
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  public readonly trenchSegments: TrenchSegment[] = [
    // Первая (передняя) зигзагообразная линия окопов
    { x1: -58, z1: 24, x2: -40, z2: 20 },
    { x1: -40, z1: 20, x2: -24, z2: 28 },
    { x1: -24, z1: 28, x2: -4, z2: 22 },
    { x1: -4, z1: 22, x2: 14, z2: 29 },
    { x1: 14, z1: 29, x2: 34, z2: 21 },
    { x1: 34, z1: 21, x2: 52, z2: 27 },
    // Ходы сообщения
    { x1: -24, z1: 28, x2: -28, z2: 52 },
    { x1: 14, z1: 29, x2: 12, z2: 54 },
    // Тыловая линия опорного пункта
    { x1: -52, z1: 54, x2: -28, z2: 52 },
    { x1: -28, z1: 52, x2: -6, z2: 58 },
    { x1: -6, z1: 58, x2: 12, z2: 54 },
    { x1: 12, z1: 54, x2: 40, z2: 59 },
  ];

  public readonly craters: CraterDef[] = [
    { x: -12, z: 6, radius: 4.8, depth: 1.35, hasWater: true },
    { x: 6, z: 11, radius: 3.6, depth: 1.05, hasWater: true },
    { x: 24, z: 4, radius: 5.2, depth: 1.45, hasWater: true },
    { x: -34, z: 9, radius: 4.2, depth: 1.15, hasWater: true },
    { x: -48, z: -2, radius: 3.4, depth: 0.95, hasWater: true },
    { x: -6, z: -8, radius: 4.5, depth: 1.25, hasWater: true },
    { x: 18, z: -7, radius: 3.2, depth: 0.9, hasWater: false },
    { x: 44, z: 8, radius: 4.0, depth: 1.15, hasWater: true },
    { x: -16, z: 40, radius: 3.8, depth: 1.05, hasWater: true },
    { x: 28, z: 41, radius: 4.4, depth: 1.25, hasWater: true },
    { x: -46, z: 39, radius: 3.1, depth: 0.85, hasWater: false },
    { x: 2, z: 39, radius: 3.5, depth: 1.0, hasWater: true },
    { x: 56, z: 44, radius: 4.6, depth: 1.3, hasWater: true },
    { x: -64, z: 16, radius: 3.9, depth: 1.1, hasWater: true },
    { x: 42, z: -10, radius: 3.5, depth: 0.95, hasWater: false },
    { x: -24, z: -12, radius: 3.0, depth: 0.85, hasWater: false },
  ];

  constructor(textures: ProceduralTextures) {
    this.textures = textures;
    const count = (this.segments + 1) * (this.segments + 1);
    this.heights = new Float32Array(count);

    this.buildTerrainSurface();
    this.buildCraterWater();
    this.buildTrenchFortifications();
    this.buildDugouts();
    this.buildAutumnForest();
  }

  private rand(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  private distToSegment(
    px: number,
    pz: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
  ): { dist: number; side: number } {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
    const cx = ax + abx * t;
    const cz = az + abz * t;
    const dx = px - cx;
    const dz = pz - cz;
    const cross = abx * (pz - az) - abz * (px - ax);
    return { dist: Math.hypot(dx, dz), side: Math.sign(cross) };
  }

  private distToMudRoad(x: number, z: number): number {
    // Извилистая разбитая танковая дорога от опорника к промзоне
    const roadCenterX1 = -8 + Math.sin(z * 0.045) * 14;
    const d1 = Math.abs(x - roadCenterX1);

    // Боковое ответвление на восток к жилым панельным домам
    const roadCenterZ2 = 2 + Math.sin(x * 0.05) * 6;
    const d2 = x > -15 && x < 72 ? Math.abs(z - roadCenterZ2) : 999;

    return Math.min(d1, d2);
  }

  private evaluateRawHeight(x: number, z: number): {
    y: number;
    inTrench: number;
    inCrater: number;
    onRoad: number;
  } {
    // Выравниваем северную промзону (z < -18), оставляя плавный рельеф в полевой зоне
    const industrialBlend = THREE.MathUtils.smoothstep(z, -24, -6);
    let y =
      (Math.sin(x * 0.028) * Math.cos(z * 0.032) * 1.15 +
        Math.sin(x * 0.075 + 1.2) * Math.sin(z * 0.065) * 0.32) *
      industrialBlend;

    // Разбитые колеи
    const roadDist = this.distToMudRoad(x, z);
    let onRoad = 0;
    if (roadDist < 4.8) {
      onRoad = 1 - roadDist / 4.8;
      const rut = Math.exp(-Math.pow((roadDist - 1.35) / 0.65, 2));
      y -= rut * 0.22 * industrialBlend;
    }

    // Зигзагообразные окопы
    let inTrench = 0;
    let minTrenchDist = 999;
    for (let i = 0; i < this.trenchSegments.length; i++) {
      const seg = this.trenchSegments[i];
      const { dist } = this.distToSegment(x, z, seg.x1, seg.z1, seg.x2, seg.z2);
      if (dist < minTrenchDist) minTrenchDist = dist;
    }

    if (minTrenchDist < 3.4) {
      if (minTrenchDist < 1.05) {
        y -= 1.35;
        inTrench = 1;
      } else if (minTrenchDist < 1.95) {
        const k = (minTrenchDist - 1.05) / 0.9;
        const smooth = k * k * (3 - 2 * k);
        y -= 1.35 * (1 - smooth);
        inTrench = 1 - smooth;
      } else {
        // Небольшой бруствер по краям окопа
        const k = (minTrenchDist - 1.95) / 1.45;
        y += Math.sin(k * Math.PI) * 0.28;
      }
    }

    // Воронки от снарядов
    let inCrater = 0;
    for (let i = 0; i < this.craters.length; i++) {
      const c = this.craters[i];
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < c.radius * 1.35) {
        const norm = d / c.radius;
        if (norm < 1.0) {
          const bowl = (1 - norm * norm) * c.depth;
          y -= bowl;
          inCrater = Math.max(inCrater, 1 - norm);
        } else {
          const rim = (norm - 1.0) / 0.35;
          y += Math.sin(rim * Math.PI) * c.depth * 0.18;
        }
      }
    }

    return { y, inTrench, inCrater, onRoad };
  }

  private buildTerrainSurface(): void {
    const geom = new THREE.PlaneGeometry(this.size, this.size, this.segments, this.segments);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();

    const grassCol = new THREE.Color('#5a5b3e');
    const mudCol = new THREE.Color('#3b3228');
    const trenchCol = new THREE.Color('#2f271f');
    const concreteGroundCol = new THREE.Color('#5e615b');

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const { y, inTrench, inCrater, onRoad } = this.evaluateRawHeight(x, z);

      pos.setY(i, y);
      this.heights[i] = y;

      // Базовый цвет грунта + переход к бетону промзоны
      const indFactor = 1 - THREE.MathUtils.smoothstep(z, -24, -10);
      col.copy(grassCol).lerp(concreteGroundCol, indFactor * 0.85);

      // Грязь на дорогах и в воронках
      const mudMix = Math.min(1, onRoad * 0.9 + inCrater * 0.95);
      col.lerp(mudCol, mudMix);

      // Тёмный перерытый грунт в окопах
      if (inTrench > 0.05) {
        col.lerp(trenchCol, inTrench * 0.85);
      }

      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.textures.mud.map,
      roughnessMap: this.textures.mud.roughnessMap,
      bumpMap: this.textures.mud.bumpMap,
      bumpScale: 0.14,
      roughness: 0.92,
      metalness: 0.04,
    });

    this.terrainMesh = new THREE.Mesh(geom, mat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.name = 'terrain';

    this.disposableGeometries.push(geom);
    this.disposableMaterials.push(mat);
    this.group.add(this.terrainMesh);
  }

  public getHeightAt(x: number, z: number): number {
    const clampedX = THREE.MathUtils.clamp(x, -this.halfSize, this.halfSize);
    const clampedZ = THREE.MathUtils.clamp(z, -this.halfSize, this.halfSize);

    const u = ((clampedX + this.halfSize) / this.size) * this.segments;
    const v = ((clampedZ + this.halfSize) / this.size) * this.segments;

    const x0 = Math.floor(u);
    const z0 = Math.floor(v);
    const x1 = Math.min(this.segments, x0 + 1);
    const z1 = Math.min(this.segments, z0 + 1);

    const fx = u - x0;
    const fz = v - z0;
    const stride = this.segments + 1;

    const h00 = this.heights[z0 * stride + x0];
    const h10 = this.heights[z0 * stride + x1];
    const h01 = this.heights[z1 * stride + x0];
    const h11 = this.heights[z1 * stride + x1];

    const h0 = h00 + (h10 - h00) * fx;
    const h1 = h01 + (h11 - h01) * fx;
    return h0 + (h1 - h0) * fz;
  }

  private buildCraterWater(): void {
    const waterGeom = new THREE.CircleGeometry(1, 18);
    waterGeom.rotateX(-Math.PI / 2);

    const waterMat = new THREE.MeshStandardMaterial({
      color: '#465154',
      roughness: 0.09,
      metalness: 0.45,
      transparent: true,
      opacity: 0.86,
    });

    this.disposableGeometries.push(waterGeom);
    this.disposableMaterials.push(waterMat);

    for (const c of this.craters) {
      if (!c.hasWater) continue;
      const centerH = this.getHeightAt(c.x, c.z);
      const water = new THREE.Mesh(waterGeom, waterMat);
      water.position.set(c.x, centerH + c.depth * 0.46, c.z);
      water.scale.set(c.radius * 0.62, 1, c.radius * 0.62);
      water.receiveShadow = true;
      this.group.add(water);
    }
  }

  private buildTrenchFortifications(): void {
    const dummy = new THREE.Object3D();
    const plankMatrices: THREE.Matrix4[] = [];
    const wallMatrices: THREE.Matrix4[] = [];
    const bagMatrices: THREE.Matrix4[] = [];
    const prng = this.rand(9001);

    for (const seg of this.trenchSegments) {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const length = Math.hypot(dx, dz);
      const angle = Math.atan2(dx, dz);
      const nx = -dz / length;
      const nz = dx / length;

      // Деревянные настилы на дне окопа
      const plankStep = 0.65;
      const plankCount = Math.floor(length / plankStep);
      for (let i = 1; i < plankCount; i++) {
        const t = i / plankCount;
        const px = seg.x1 + dx * t;
        const pz = seg.z1 + dz * t;
        const py = this.getHeightAt(px, pz);

        dummy.position.set(px, py + 0.05, pz);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(1.15, 0.06, 0.42);
        dummy.updateMatrix();
        plankMatrices.push(dummy.matrix.clone());
      }

      // Деревянная обшивка стенок окопа
      const wallStep = 1.9;
      const wallCount = Math.floor(length / wallStep);
      for (let i = 0; i < wallCount; i++) {
        const t = (i + 0.5) / wallCount;
        const cx = seg.x1 + dx * t;
        const cz = seg.z1 + dz * t;

        for (const side of [-1, 1]) {
          const wx = cx + nx * side * 1.02;
          const wz = cz + nz * side * 1.02;
          const floorY = this.getHeightAt(cx, cz);

          dummy.position.set(wx, floorY + 0.58, wz);
          dummy.rotation.set(0, angle, 0);
          dummy.scale.set(0.14, 1.15, wallStep * 0.96);
          dummy.updateMatrix();
          wallMatrices.push(dummy.matrix.clone());
        }
      }

      // Мешки с песком на бруствере
      const bagStep = 0.78;
      const bagCount = Math.floor(length / bagStep);
      for (let i = 0; i < bagCount; i++) {
        const t = (i + 0.5) / bagCount;
        const cx = seg.x1 + dx * t;
        const cz = seg.z1 + dz * t;

        // Вдоль северного края бруствера складываем 2 ряда мешков
        const side = nz < 0 ? 1 : -1;
        const bx = cx + nx * side * 1.48;
        const bz = cz + nz * side * 1.48;
        const by = this.getHeightAt(bx, bz);

        for (let row = 0; row < 2; row++) {
          const jitter = (prng() - 0.5) * 0.08;
          dummy.position.set(bx + jitter, by + 0.14 + row * 0.21, bz + jitter);
          dummy.rotation.set(0, angle + (prng() - 0.5) * 0.14, 0);
          dummy.scale.set(0.42, 0.22, 0.74);
          dummy.updateMatrix();
          bagMatrices.push(dummy.matrix.clone());
        }
      }
    }

    const boxGeom = new THREE.BoxGeometry(1, 1, 1);
    const bagGeom = new THREE.BoxGeometry(1, 1, 1);
    const timberMat = new THREE.MeshStandardMaterial({
      map: this.textures.timber.map,
      roughnessMap: this.textures.timber.roughnessMap,
      bumpMap: this.textures.timber.bumpMap,
      bumpScale: 0.08,
      roughness: 0.9,
    });
    const bagMat = new THREE.MeshStandardMaterial({
      map: this.textures.sandbag.map,
      roughnessMap: this.textures.sandbag.roughnessMap,
      bumpMap: this.textures.sandbag.bumpMap,
      bumpScale: 0.07,
      roughness: 0.95,
    });

    this.disposableGeometries.push(boxGeom, bagGeom);
    this.disposableMaterials.push(timberMat, bagMat);

    const createInstanced = (
      geom: THREE.BufferGeometry,
      mat: THREE.Material,
      matrices: THREE.Matrix4[],
      castShadow: boolean
    ): void => {
      const mesh = new THREE.InstancedMesh(geom, mat, matrices.length);
      for (let i = 0; i < matrices.length; i++) {
        mesh.setMatrixAt(i, matrices[i]);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    };

    createInstanced(boxGeom, timberMat, plankMatrices, false);
    createInstanced(boxGeom, timberMat, wallMatrices, true);
    createInstanced(bagGeom, bagMat, bagMatrices, true);
  }

  private buildDugouts(): void {
    const dugoutCoords: Array<{ x: number; z: number; rot: number }> = [
      { x: -24, z: 28, rot: 0.2 },
      { x: 14, z: 29, rot: -0.3 },
      { x: -6, z: 58, rot: 0.1 },
    ];

    const postGeom = new THREE.CylinderGeometry(0.08, 0.09, 2.2, 6);
    const roofGeom = new THREE.PlaneGeometry(4.4, 3.6, 4, 4);
    roofGeom.rotateX(-Math.PI / 2);

    // Лёгкое провисание масксети
    const rPos = roofGeom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i);
      const rz = rPos.getZ(i);
      const sag = -0.18 * (1 - Math.min(1, (rx * rx + rz * rz) / 8));
      rPos.setY(i, sag);
    }
    roofGeom.computeVertexNormals();

    const postMat = new THREE.MeshStandardMaterial({
      map: this.textures.timber.map,
      roughness: 0.92,
    });
    const netMat = new THREE.MeshStandardMaterial({
      map: this.textures.camoNetMap,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      roughness: 0.95,
    });

    this.disposableGeometries.push(postGeom, roofGeom);
    this.disposableMaterials.push(postMat, netMat);

    for (const d of dugoutCoords) {
      const g = new THREE.Group();
      const baseY = this.getHeightAt(d.x, d.z);
      g.position.set(d.x, baseY, d.z);
      g.rotation.y = d.rot;

      const corners: Array<[number, number]> = [
        [-1.9, -1.5],
        [1.9, -1.5],
        [-1.9, 1.5],
        [1.9, 1.5],
      ];
      for (const [cx, cz] of corners) {
        const post = new THREE.Mesh(postGeom, postMat);
        post.position.set(cx, 1.1, cz);
        post.castShadow = true;
        g.add(post);
      }

      const canopy = new THREE.Mesh(roofGeom, netMat);
      canopy.position.y = 2.15;
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      g.add(canopy);

      this.group.add(g);
    }
  }

  private buildAutumnForest(): void {
    const prng = this.rand(4242);
    const treePositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];

    const addCluster = (
      count: number,
      minX: number,
      maxX: number,
      minZ: number,
      maxZ: number
    ): void => {
      for (let i = 0; i < count; i++) {
        const x = minX + prng() * (maxX - minX);
        const z = minZ + prng() * (maxZ - minZ);
        if (this.distToMudRoad(x, z) < 6) continue;
        treePositions.push({
          x,
          z,
          scale: 0.78 + prng() * 0.65,
          rot: prng() * Math.PI * 2,
        });
      }
    };

    // Западная, южная и восточная лесополосы
    addCluster(65, -94, -64, -15, 88);
    addCluster(60, -70, 75, 68, 94);
    addCluster(55, 62, 94, -10, 88);

    const trunkGeom = new THREE.CylinderGeometry(0.11, 0.24, 5.2, 6);
    trunkGeom.translate(0, 2.6, 0);

    const branchGeom = new THREE.CylinderGeometry(0.03, 0.08, 2.6, 5);
    branchGeom.translate(0, 1.3, 0);

    const foliageGeom = new THREE.IcosahedronGeometry(1.15, 0);

    const barkMat = new THREE.MeshStandardMaterial({
      color: '#3c352d',
      roughness: 0.96,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      color: '#6e5233',
      roughness: 0.94,
    });

    this.disposableGeometries.push(trunkGeom, branchGeom, foliageGeom);
    this.disposableMaterials.push(barkMat, foliageMat);

    const count = treePositions.length;
    const trunks = new THREE.InstancedMesh(trunkGeom, barkMat, count);
    const branches = new THREE.InstancedMesh(branchGeom, barkMat, count * 3);
    const foliages = new THREE.InstancedMesh(foliageGeom, foliageMat, count * 2);

    const dummy = new THREE.Object3D();
    let bIdx = 0;
    let fIdx = 0;

    for (let i = 0; i < count; i++) {
      const t = treePositions[i];
      const y = this.getHeightAt(t.x, t.z);

      dummy.position.set(t.x, y - 0.15, t.z);
      dummy.rotation.set((prng() - 0.5) * 0.08, t.rot, (prng() - 0.5) * 0.08);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      for (let b = 0; b < 3; b++) {
        const bAngle = t.rot + b * 2.1 + prng() * 0.4;
        const h = (2.6 + b * 0.75) * t.scale;
        dummy.position.set(t.x, y + h, t.z);
        dummy.rotation.set(0.65 + prng() * 0.35, bAngle, 0);
        dummy.scale.setScalar(t.scale * (0.75 + prng() * 0.35));
        dummy.updateMatrix();
        branches.setMatrixAt(bIdx++, dummy.matrix);
      }

      // Редкие осенние кроны
      for (let f = 0; f < 2; f++) {
        const ox = (prng() - 0.5) * 2.1 * t.scale;
        const oz = (prng() - 0.5) * 2.1 * t.scale;
        dummy.position.set(t.x + ox, y + (4.5 + f * 1.1) * t.scale, t.z + oz);
        dummy.rotation.set(prng(), prng(), prng());
        dummy.scale.set(t.scale * 1.15, t.scale * 0.72, t.scale * 1.1);
        dummy.updateMatrix();
        foliages.setMatrixAt(fIdx++, dummy.matrix);
      }
    }

    trunks.instanceMatrix.needsUpdate = true;
    branches.instanceMatrix.needsUpdate = true;
    foliages.instanceMatrix.needsUpdate = true;

    trunks.castShadow = true;
    trunks.receiveShadow = true;
    branches.castShadow = true;
    foliages.castShadow = true;

    this.group.add(trunks, branches, foliages);
  }

  public dispose(): void {
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    this.disposableGeometries.length = 0;
    this.disposableMaterials.length = 0;
  }
}
