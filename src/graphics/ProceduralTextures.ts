import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export class ProceduralTextures {
  private readonly textures: THREE.Texture[] = [];

  public readonly mud: PBRTextureSet;
  public readonly concrete: PBRTextureSet;
  public readonly brick: PBRTextureSet;
  public readonly rustMetal: PBRTextureSet;
  public readonly timber: PBRTextureSet;
  public readonly sandbag: PBRTextureSet;
  public readonly multicam: PBRTextureSet;
  public readonly camoNetMap: THREE.CanvasTexture;

  constructor() {
    this.mud = this.createMudSet();
    this.concrete = this.createConcreteSet();
    this.brick = this.createBrickSet();
    this.rustMetal = this.createRustMetalSet();
    this.timber = this.createTimberSet();
    this.sandbag = this.createSandbagSet();
    this.multicam = this.createMulticamSet();
    this.camoNetMap = this.createCamoNetTexture();
  }

  private hash(x: number, y: number, seed: number): number {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  private valueNoise(x: number, y: number, period: number, seed: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;

    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);

    const x0 = ((xi % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y0 = ((yi % period) + period) % period;
    const y1 = (y0 + 1) % period;

    const a = this.hash(x0, y0, seed);
    const b = this.hash(x1, y0, seed);
    const c = this.hash(x0, y1, seed);
    const d = this.hash(x1, y1, seed);

    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  private fbm(x: number, y: number, basePeriod: number, seed: number): number {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < 4; i++) {
      val += amp * this.valueNoise(x * freq, y * freq, basePeriod * freq, seed + i * 19);
      freq *= 2;
      amp *= 0.5;
    }
    return val;
  }

  private makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Не удалось создать 2D-контекст для процедурной текстуры');
    return [canvas, ctx];
  }

  private finalizeTexture(
    canvas: HTMLCanvasElement,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1
  ): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  private createMudSet(): PBRTextureSet {
    const size = 256;
    const [cAlb, ctxAlb] = this.makeCanvas(size);
    const [cRough, ctxRough] = this.makeCanvas(size);
    const [cBump, ctxBump] = this.makeCanvas(size);

    const imgAlb = ctxAlb.createImageData(size, size);
    const imgRough = ctxRough.createImageData(size, size);
    const imgBump = ctxBump.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x / size) * 8;
        const ny = (y / size) * 8;
        const n1 = this.fbm(nx, ny, 8, 11);
        const n2 = this.fbm(nx * 2, ny * 2, 16, 47);
        const wet = n1 < 0.42 ? 1 : 0;

        const idx = (y * size + x) * 4;
        const baseR = 94 + n1 * 48 + n2 * 18;
        const baseG = 86 + n1 * 42 + n2 * 15;
        const baseB = 68 + n1 * 30 + n2 * 10;

        const dampFactor = wet ? 0.72 : 1.0;
        imgAlb.data[idx] = Math.min(255, baseR * dampFactor);
        imgAlb.data[idx + 1] = Math.min(255, baseG * dampFactor);
        imgAlb.data[idx + 2] = Math.min(255, baseB * dampFactor);
        imgAlb.data[idx + 3] = 255;

        const roughVal = wet ? 85 + n2 * 45 : 195 + n2 * 50;
        imgRough.data[idx] = roughVal;
        imgRough.data[idx + 1] = roughVal;
        imgRough.data[idx + 2] = roughVal;
        imgRough.data[idx + 3] = 255;

        const bumpVal = Math.floor((n1 * 0.6 + n2 * 0.4) * 255);
        imgBump.data[idx] = bumpVal;
        imgBump.data[idx + 1] = bumpVal;
        imgBump.data[idx + 2] = bumpVal;
        imgBump.data[idx + 3] = 255;
      }
    }

    ctxAlb.putImageData(imgAlb, 0, 0);
    ctxRough.putImageData(imgRough, 0, 0);
    ctxBump.putImageData(imgBump, 0, 0);

    return {
      map: this.finalizeTexture(cAlb, true, 24, 24),
      roughnessMap: this.finalizeTexture(cRough, false, 24, 24),
      bumpMap: this.finalizeTexture(cBump, false, 24, 24),
    };
  }

  private createConcreteSet(): PBRTextureSet {
    const size = 256;
    const [cAlb, ctxAlb] = this.makeCanvas(size);
    const [cRough, ctxRough] = this.makeCanvas(size);
    const [cBump, ctxBump] = this.makeCanvas(size);

    const imgAlb = ctxAlb.createImageData(size, size);
    const imgRough = ctxRough.createImageData(size, size);
    const imgBump = ctxBump.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x / size) * 8;
        const ny = (y / size) * 8;
        const grain = this.fbm(nx, ny, 8, 101);
        const streak = this.fbm(nx * 2, ny * 0.5, 16, 131);

        const panelEdgeX = x % 128 < 3 ? 0.65 : 1;
        const panelEdgeY = y % 64 < 3 ? 0.68 : 1;
        const seam = Math.min(panelEdgeX, panelEdgeY);

        const stain = streak < 0.36 ? 0.82 : 1.0;
        const base = (118 + grain * 42) * seam * stain;

        const idx = (y * size + x) * 4;
        imgAlb.data[idx] = base * 0.99;
        imgAlb.data[idx + 1] = base * 1.0;
        imgAlb.data[idx + 2] = base * 0.96;
        imgAlb.data[idx + 3] = 255;

        const rough = Math.min(255, 195 + grain * 55);
        imgRough.data[idx] = rough;
        imgRough.data[idx + 1] = rough;
        imgRough.data[idx + 2] = rough;
        imgRough.data[idx + 3] = 255;

        const bump = Math.floor(grain * 220 * seam);
        imgBump.data[idx] = bump;
        imgBump.data[idx + 1] = bump;
        imgBump.data[idx + 2] = bump;
        imgBump.data[idx + 3] = 255;
      }
    }

    ctxAlb.putImageData(imgAlb, 0, 0);
    ctxRough.putImageData(imgRough, 0, 0);
    ctxBump.putImageData(imgBump, 0, 0);

    return {
      map: this.finalizeTexture(cAlb, true, 2, 2),
      roughnessMap: this.finalizeTexture(cRough, false, 2, 2),
      bumpMap: this.finalizeTexture(cBump, false, 2, 2),
    };
  }

  private createBrickSet(): PBRTextureSet {
    const size = 256;
    const [cAlb, ctxAlb] = this.makeCanvas(size);
    const [cRough, ctxRough] = this.makeCanvas(size);
    const [cBump, ctxBump] = this.makeCanvas(size);

    ctxAlb.fillStyle = '#5f5b53';
    ctxAlb.fillRect(0, 0, size, size);
    ctxRough.fillStyle = '#e5e5e5';
    ctxRough.fillRect(0, 0, size, size);
    ctxBump.fillStyle = '#383838';
    ctxBump.fillRect(0, 0, size, size);

    const rows = 16;
    const cols = 8;
    const brickH = size / rows;
    const brickW = size / cols;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (brickW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * brickW + offset;
        const by = r * brickH;
        const h = this.hash(c + 10, r + 20, 211);
        const soot = this.fbm(c * 0.4, r * 0.4, 8, 223);
        const shade = 0.72 + soot * 0.35;

        const red = Math.floor((112 + h * 34) * shade);
        const green = Math.floor((66 + h * 22) * shade);
        const blue = Math.floor((52 + h * 16) * shade);

        ctxAlb.fillStyle = `rgb(${red},${green},${blue})`;
        ctxAlb.fillRect(bx + 1.5, by + 1.5, brickW - 3, brickH - 3);

        const bumpVal = Math.floor(170 + h * 65);
        ctxBump.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
        ctxBump.fillRect(bx + 1.5, by + 1.5, brickW - 3, brickH - 3);

        const rVal = Math.floor(205 + h * 40);
        ctxRough.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        ctxRough.fillRect(bx + 1.5, by + 1.5, brickW - 3, brickH - 3);
      }
    }

    return {
      map: this.finalizeTexture(cAlb, true, 3, 2),
      roughnessMap: this.finalizeTexture(cRough, false, 3, 2),
      bumpMap: this.finalizeTexture(cBump, false, 3, 2),
    };
  }

  private createRustMetalSet(): PBRTextureSet {
    const size = 256;
    const [cAlb, ctxAlb] = this.makeCanvas(size);
    const [cRough, ctxRough] = this.makeCanvas(size);
    const [cBump, ctxBump] = this.makeCanvas(size);

    const imgAlb = ctxAlb.createImageData(size, size);
    const imgRough = ctxRough.createImageData(size, size);
    const imgBump = ctxBump.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const rib = Math.sin((x / size) * Math.PI * 32) * 0.5 + 0.5;
        const rustNoise = this.fbm((x / size) * 8, (y / size) * 8, 8, 307);
        const isRust = rustNoise > 0.52;

        const idx = (y * size + x) * 4;
        if (isRust) {
          const t = (rustNoise - 0.52) / 0.48;
          imgAlb.data[idx] = Math.floor((95 + t * 50) * (0.8 + rib * 0.2));
          imgAlb.data[idx + 1] = Math.floor((54 + t * 24) * (0.8 + rib * 0.2));
          imgAlb.data[idx + 2] = Math.floor((38 + t * 12) * (0.8 + rib * 0.2));
          const rVal = 220;
          imgRough.data[idx] = rVal;
          imgRough.data[idx + 1] = rVal;
          imgRough.data[idx + 2] = rVal;
        } else {
          const metal = Math.floor((68 + rustNoise * 38) * (0.82 + rib * 0.18));
          imgAlb.data[idx] = metal;
          imgAlb.data[idx + 1] = metal + 3;
          imgAlb.data[idx + 2] = metal + 5;
          const rVal = 135;
          imgRough.data[idx] = rVal;
          imgRough.data[idx + 1] = rVal;
          imgRough.data[idx + 2] = rVal;
        }
        imgAlb.data[idx + 3] = 255;
        imgRough.data[idx + 3] = 255;

        const bump = Math.floor((rib * 0.7 + rustNoise * 0.3) * 255);
        imgBump.data[idx] = bump;
        imgBump.data[idx + 1] = bump;
        imgBump.data[idx + 2] = bump;
        imgBump.data[idx + 3] = 255;
      }
    }

    ctxAlb.putImageData(imgAlb, 0, 0);
    ctxRough.putImageData(imgRough, 0, 0);
    ctxBump.putImageData(imgBump, 0, 0);

    return {
      map: this.finalizeTexture(cAlb, true, 2, 2),
      roughnessMap: this.finalizeTexture(cRough, false, 2, 2),
      bumpMap: this.finalizeTexture(cBump, false, 2, 2),
    };
  }

  private createTimberSet(): PBRTextureSet {
    const size = 256;
    const [cAlb, ctxAlb] = this.makeCanvas(size);
    const [cRough, ctxRough] = this.makeCanvas(size);
    const [cBump, ctxBump] = this.makeCanvas(size);

    const imgAlb = ctxAlb.createImageData(size, size);
    const imgRough = ctxRough.createImageData(size, size);
    const imgBump = ctxBump.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const grain = this.fbm((x / size) * 24, (y / size) * 4, 8, 409);
        const plankSeam = x % 64 < 2 ? 0.55 : 1.0;

        const idx = (y * size + x) * 4;
        imgAlb.data[idx] = Math.floor((96 + grain * 42) * plankSeam);
        imgAlb.data[idx + 1] = Math.floor((80 + grain * 34) * plankSeam);
        imgAlb.data[idx + 2] = Math.floor((58 + grain * 24) * plankSeam);
        imgAlb.data[idx + 3] = 255;

        const rVal = 215;
        imgRough.data[idx] = rVal;
        imgRough.data[idx + 1] = rVal;
        imgRough.data[idx + 2] = rVal;
        imgRough.data[idx + 3] = 255;

        const bVal = Math.floor(grain * 240 * plankSeam);
        imgBump.data[idx] = bVal;
        imgBump.data[idx + 1] = bVal;
        imgBump.data[idx + 2] = bVal;
        imgBump.data[idx + 3] = 255;
      }
    }

    ctxAlb.putImageData(imgAlb, 0, 0);
    ctxRough.putImageData(imgRough, 0, 0);
    ctxBump.putImageData(imgBump, 0, 0);

    return {
      map: this.finalizeTexture(cAlb, true, 1, 1),
      roughnessMap: this.finalizeTexture(cRough, false, 1, 1),
      bumpMap: this.finalizeTexture(cBump, false, 1, 1),
    };
  }

  private createSandbagSet(): PBRTextureSet {
    const size = 128;
    const [cAlb, ctxAlb] = this.makeCanvas(size);
    const [cRough, ctxRough] = this.makeCanvas(size);
    const [cBump, ctxBump] = this.makeCanvas(size);

    const imgAlb = ctxAlb.createImageData(size, size);
    const imgRough = ctxRough.createImageData(size, size);
    const imgBump = ctxBump.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const weave = ((x % 4 < 2 ? 1 : 0) ^ (y % 4 < 2 ? 1 : 0)) ? 0.92 : 1.04;
        const dirt = this.fbm((x / size) * 6, (y / size) * 6, 8, 503);

        const idx = (y * size + x) * 4;
        imgAlb.data[idx] = Math.min(255, (118 + dirt * 34) * weave);
        imgAlb.data[idx + 1] = Math.min(255, (110 + dirt * 30) * weave);
        imgAlb.data[idx + 2] = Math.min(255, (84 + dirt * 22) * weave);
        imgAlb.data[idx + 3] = 255;

        const rVal = 235;
        imgRough.data[idx] = rVal;
        imgRough.data[idx + 1] = rVal;
        imgRough.data[idx + 2] = rVal;
        imgRough.data[idx + 3] = 255;

        const bVal = Math.floor((weave * 0.5 + dirt * 0.5) * 200);
        imgBump.data[idx] = bVal;
        imgBump.data[idx + 1] = bVal;
        imgBump.data[idx + 2] = bVal;
        imgBump.data[idx + 3] = 255;
      }
    }

    ctxAlb.putImageData(imgAlb, 0, 0);
    ctxRough.putImageData(imgRough, 0, 0);
    ctxBump.putImageData(imgBump, 0, 0);

    return {
      map: this.finalizeTexture(cAlb, true, 1, 1),
      roughnessMap: this.finalizeTexture(cRough, false, 1, 1),
      bumpMap: this.finalizeTexture(cBump, false, 1, 1),
    };
  }

  private createMulticamSet(): PBRTextureSet {
    const size = 256;
    const [cAlb, ctxAlb] = this.makeCanvas(size);
    const [cRough, ctxRough] = this.makeCanvas(size);
    const [cBump, ctxBump] = this.makeCanvas(size);

    ctxAlb.fillStyle = '#7e7657';
    ctxAlb.fillRect(0, 0, size, size);

    const palette = ['#5c5e42', '#494735', '#968b67', '#6c5a44', '#a79f80'];
    for (let i = 0; i < 160; i++) {
      const cx = this.hash(i, 1, 601) * size;
      const cy = this.hash(i, 2, 601) * size;
      const rx = 8 + this.hash(i, 3, 601) * 26;
      const ry = 5 + this.hash(i, 4, 601) * 16;
      const rot = this.hash(i, 5, 601) * Math.PI;
      ctxAlb.fillStyle = palette[i % palette.length];
      ctxAlb.save();
      ctxAlb.translate(cx, cy);
      ctxAlb.rotate(rot);
      ctxAlb.beginPath();
      ctxAlb.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctxAlb.fill();
      ctxAlb.restore();
    }

    ctxRough.fillStyle = '#dcdcdc';
    ctxRough.fillRect(0, 0, size, size);

    ctxBump.fillStyle = '#808080';
    ctxBump.fillRect(0, 0, size, size);
    ctxBump.fillStyle = '#929292';
    for (let y = 0; y < size; y += 4) {
      ctxBump.fillRect(0, y, size, 1);
    }

    return {
      map: this.finalizeTexture(cAlb, true, 1, 1),
      roughnessMap: this.finalizeTexture(cRough, false, 1, 1),
      bumpMap: this.finalizeTexture(cBump, false, 1, 1),
    };
  }

  private createCamoNetTexture(): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = this.makeCanvas(size);
    ctx.clearRect(0, 0, size, size);

    const colors = ['#4b5338', '#3c432e', '#656446', '#564d39'];
    for (let i = 0; i < 420; i++) {
      const x = this.hash(i, 1, 709) * size;
      const y = this.hash(i, 2, 709) * size;
      const w = 5 + this.hash(i, 3, 709) * 10;
      const h = 3 + this.hash(i, 4, 709) * 8;
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(x, y, w, h);
    }

    return this.finalizeTexture(canvas, true, 2, 2);
  }

  public dispose(): void {
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.length = 0;
  }
}
